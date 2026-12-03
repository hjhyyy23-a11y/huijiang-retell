const app = getApp();
const ai = require('../../utils/ai.js');
const { matchCard } = require('../../data/knowledge-cards.js');
const topicCards = require('../../data/topic-cards.js');

// 延伸学习：B 站讲解视频链接；留空则「讲到点」里的整张延伸卡隐藏
const VIDEO_URL = 'https://search.bilibili.com/all?keyword=%E4%BA%8C%E6%AC%A1%E5%87%BD%E6%95%B0%20%E5%80%BC%E5%9F%9F%203%E5%88%86%E9%92%9F';

// —— 演示题专用：函数图像互动 ——
// 只认固定演示题，不解析任意公式。
function isFuncDemoQuestion(question) {
  const s = String(question || '')
    .replace(/\s+/g, '')
    .replace(/[−－–—]/g, '-')
    .replace(/²/g, '2')
    .replace(/\^/g, '')
    .toLowerCase();
  return s.indexOf('x2-2x+3') >= 0 && (s.indexOf('值域') >= 0 || s.indexOf('0,3]') >= 0 || s.indexOf('[0,3') >= 0);
}

function fmtNum(n) {
  return String(Math.round(n * 100) / 100);
}

function fmtText(n) {
  return fmtNum(n).replace('-', '−');
}

function signedNum(n) {
  const v = Math.round(n * 10) / 10;
  if (Math.abs(v) < 1e-9) return '0';
  return v > 0 ? fmtText(v) : '−' + fmtText(Math.abs(v));
}

// 图像所需信息：顶点、判别式与交点、区间内候选值
function calcFigMeta(a, b, L, R) {
  const f = (x) => a * x * x + b * x + 3;
  const linear = Math.abs(a) < 1e-9;
  const delta = b * b - 12 * a;
  const roots = [];
  let vertex = null;
  let line1;
  let line2 = '';
  if (linear) {
    line1 = 'a = 0：二次项消失，退化为一次函数';
    if (Math.abs(b) > 1e-9) roots.push(-3 / b);
  } else {
    const xv = -b / (2 * a);
    const yv = f(xv);
    vertex = { x: xv, y: yv };
    line1 = '顶点 x = ' + fmtText(xv) + ' ｜ ' + (a > 0 ? '最小值' : '最大值') + ' = ' + fmtText(yv);
    if (delta > 1e-9) {
      const sq = Math.sqrt(delta);
      const r1 = (-b - sq) / (2 * a);
      const r2 = (-b + sq) / (2 * a);
      roots.push(Math.min(r1, r2), Math.max(r1, r2));
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 两个交点';
    } else if (Math.abs(delta) <= 1e-9) {
      roots.push(-b / (2 * a));
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 一个交点（相切）';
    } else {
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 与 x 轴无交点';
    }
  }
  const st = calcFuncRange(a, b, L, R);
  const vertexInside = !!(vertex && vertex.x >= L && vertex.x <= R);
  const intervalText = '[' + fmtText(L) + ', ' + fmtText(R) + ']';
  const lVal = f(L);
  const rVal = f(R);
  const candidatesText = vertexInside
    ? '端点 L ' + fmtText(lVal) + '、端点 R ' + fmtText(rVal) + '、顶点 ' + fmtText(vertex.y)
    : '端点 L ' + fmtText(lVal) + '、端点 R ' + fmtText(rVal);
  const rangeLine = '比较' + candidatesText +
    ' → 最小值 ' + fmtText(st.min) + '、最大值 ' + fmtText(st.max) +
    ' → 值域 [' + fmtText(st.min) + ', ' + fmtText(st.max) + ']';
  let reasonLine = '';
  if (!linear) {
    if (vertexInside) {
      reasonLine = '开口' + (a > 0 ? '向上' : '向下') + '；顶点 x = ' + fmtText(vertex.x) +
        ' 在 ' + intervalText + ' 内，所以' + (a > 0 ? '最小值' : '最大值') + '落在顶点。';
    } else {
      reasonLine = '开口' + (a > 0 ? '向上' : '向下') + '；顶点 x = ' + fmtText(vertex.x) +
        ' 不在 ' + intervalText + ' 内，最值落在端点。';
    }
  }
  return {
    linear: linear,
    line1: line1,
    line2: line2,
    rangeLine: rangeLine,
    reasonLine: reasonLine,
    roots: roots,
    vertex: vertex,
    delta: delta
  };
}

// y = ax² + bx + 3 在 [L,R] 上的最小/最大值：端点 + 区间内顶点
function calcFuncRange(a, b, L, R) {
  const f = (x) => a * x * x + b * x + 3;
  const vals = [f(L), f(R)];
  if (a !== 0) {
    const xv = -b / (2 * a);
    if (xv >= L && xv <= R) vals.push(f(xv));
  }
  const min = Math.min.apply(null, vals);
  const max = Math.max.apply(null, vals);
  return { min, max, minText: fmtNum(min), maxText: fmtNum(max), rangeText: '[' + fmtNum(min) + ', ' + fmtNum(max) + ']' };
}

Page({
  data: {
    modeLabel: '',
    modeClass: 'mock',
    loading: true,
    blocks: [],
    current: 0,
    finished: false,
    progress: '',
    redo: false,
    // 复述没过跳回来时的提示：为什么回来、缺什么
    redoNotice: '',
    question: '',
    knowledgeCard: null,
    // 延伸学习：B 站讲解链接（空字符串时整张卡隐藏）
    videoUrl: VIDEO_URL,
    // 演示题专用：函数图像互动
    isFuncDemo: false,
    figL: 0,
    figR: 3,
    figLVal: 'L = 0',
    figRVal: 'R = 3',
    figLine1: '顶点 x = 1 ｜ 最小值 = 2',
    figLine2: 'Δ = b² − 12a = −8 → 与 x 轴无交点',
    figRangeLine: '比较端点 L 3、端点 R 6、顶点 2 → 最小值 2、最大值 6 → 值域 [2, 6]',
    figReasonLine: '开口向上；顶点 x = 1 在 [0, 3] 内，所以最小值落在顶点。'
  },

  onLoad(options) {
    this.setData({ modeLabel: app.getModeLabel(), modeClass: app.getModeClass() });
    const session = app.globalData.session;
    if (!session) {
      wx.showToast({ title: '请先填写问题', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 800);
      return;
    }

    // 知识点小卡片：优先按题目带的知识点ID精确取（354 张），取不到再用关键词匹配
    const text = [session.question, session.learned, session.stuck, session.tried].filter(Boolean).join(' ');
    const card = (session.topicId && topicCards[session.topicId]) || matchCard(text);
    // 复述没过被送回来：带上「缺什么」的提示
    const resume = app.globalData.recallResume;
    const redoNotice = (resume && resume.session === session && resume.notice) ? resume.notice : '';
    this.setData({ redo: options && options.redo === '1', redoNotice, question: session.question || '', knowledgeCard: card });
    this.syncFuncDemo(session.question);
    ai.getExplain(session).then((blocks) => {
      this.setData({
        loading: false,
        blocks,
        progress: `第 1 块 / 共 ${blocks.length} 块`
      }, () => this.syncFuncDemo(session.question));
    }).catch(() => {
      wx.showToast({ title: '讲解生成失败', icon: 'none' });
      this.setData({ loading: false }, () => this.syncFuncDemo(session.question));
    });
  },

  // 进入讲解时判断是否为固定演示题；是则初始化画布
  syncFuncDemo(question) {
    if (!isFuncDemoQuestion(question)) {
      if (this.data.isFuncDemo) this.setData({ isFuncDemo: false });
      return;
    }
    this._fig = null;
    this._figRaf = null;
    const L = Number(this.data.figL);
    const R = Number(this.data.figR);
    const meta = calcFigMeta(1, -2, L, R);
    this.setData({
      isFuncDemo: true,
      figLVal: 'L = ' + signedNum(L),
      figRVal: 'R = ' + signedNum(R),
      figLine1: meta.line1,
      figLine2: meta.line2,
      figRangeLine: meta.rangeLine,
      figReasonLine: meta.reasonLine
    }, () => {
      if (wx.nextTick) wx.nextTick(() => this.initFuncCanvas());
      else setTimeout(() => this.initFuncCanvas(), 30);
    });
  },

  initFuncCanvas() {
    if (!this.data.isFuncDemo) return;
    wx.createSelectorQuery().in(this).select('#funcCanvas').fields({ node: true, size: true }).exec((res) => {
      const info = res && res[0];
      if (!info || !info.node || !info.width || !info.height) return;
      const canvas = info.node;
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const dpr = (win && win.pixelRatio) || 1;
      if (this._fig && this._fig.canvas === canvas && this._fig.width === info.width) {
        this.drawFuncGraph();
        return;
      }
      canvas.width = info.width * dpr;
      canvas.height = info.height * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      this._fig = { canvas, ctx, width: info.width, height: info.height };
      this.drawFuncGraph();
    });
  },

  onFigChange(e) {
    const key = e.currentTarget.dataset.key;
    if (key !== 'figL' && key !== 'figR') return;
    const val = Math.round(Number(e.detail.value) * 2) / 2;
    let L = key === 'figL' ? val : Number(this.data.figL);
    let R = key === 'figR' ? val : Number(this.data.figR);
    if (L >= R) {
      if (key === 'figL') {
        R = L + 0.5;
        if (R > 4) { R = 4; L = 3.5; }
      } else {
        L = R - 0.5;
        if (L < -1) { L = -1; R = -0.5; }
      }
    }
    const meta = calcFigMeta(1, -2, L, R);
    const patch = {
      figL: L,
      figR: R,
      figLVal: 'L = ' + signedNum(L),
      figRVal: 'R = ' + signedNum(R),
      figLine1: meta.line1,
      figLine2: meta.line2,
      figRangeLine: meta.rangeLine,
      figReasonLine: meta.reasonLine
    };
    this.setData(patch, () => this.scheduleFuncDraw());
  },

  // 拖动时一帧只重绘一次，避免 bindchanging 高频触发堆积
  scheduleFuncDraw() {
    const fig = this._fig;
    if (!fig) { this.initFuncCanvas(); return; }
    if (this._figRaf) return;
    const raf = fig.canvas.requestAnimationFrame
      ? (cb) => fig.canvas.requestAnimationFrame(cb)
      : (cb) => setTimeout(cb, 16);
    this._figRaf = raf(() => {
      this._figRaf = null;
      this.drawFuncGraph();
    });
  },

  drawFuncGraph() {
    const fig = this._fig;
    if (!fig || !this.data.isFuncDemo) return;
    const ctx = fig.ctx;
    const W = fig.width;
    const H = fig.height;
    const a = 1;
    const b = -2;
    const L = Number(this.data.figL);
    const R = Number(this.data.figR);
    const f = (x) => a * x * x + b * x + 3;
    const meta = calcFigMeta(a, b, L, R);
    const range = calcFuncRange(a, b, L, R);
    const vertexInside = !!(meta.vertex && meta.vertex.x >= L && meta.vertex.x <= R);
    const yCandidates = [f(L), f(R)];
    if (vertexInside) yCandidates.push(meta.vertex.y);
    const isCandidateY = (v) => yCandidates.some((c) => Math.abs(v - c) < 1e-9);

    ctx.clearRect(0, 0, W, H);

    // 视窗：必须同时包含区间 [L,R] 与顶点；顶点在区间外也要画进来
    const xv = a !== 0 ? -b / (2 * a) : null;
    let xMin = L;
    let xMax = R;
    if (xv != null && isFinite(xv)) {
      if (xv < xMin) xMin = xv;
      if (xv > xMax) xMax = xv;
    }
    // 与 x 轴有交点时也纳入视窗，保证交点能标出来
    meta.roots.forEach((r) => {
      if (!isFinite(r)) return;
      if (r < xMin) xMin = r;
      if (r > xMax) xMax = r;
    });
    const xSpan = Math.max(0.001, xMax - xMin);
    const xPad = Math.max(0.35, xSpan * 0.12);
    const x0 = xMin - xPad;
    const x1 = xMax + xPad;
    const N = 160;

    const pts = [];
    let dLo = Infinity;
    let dHi = -Infinity;
    for (let i = 0; i <= N; i++) {
      const x = x0 + (x1 - x0) * i / N;
      const y = f(x);
      pts.push({ x, y });
      if (y < dLo) dLo = y;
      if (y > dHi) dHi = y;
    }
    // 纵轴始终包含 0，x 轴与原点才看得到
    let lo = Math.min(0, dLo);
    let hi = Math.max(0, dHi);
    if (!isFinite(lo) || !isFinite(hi) || hi - lo < 0.001) { lo = -1; hi = 1; }
    const yPad = (hi - lo) * 0.12;
    hi += yPad;
    if (lo < 0) lo -= yPad;

    const padL = 34;
    const padR = 16;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const sx = (x) => padL + (x - x0) / (x1 - x0) * plotW;
    const sy = (y) => H - padB - (y - lo) / (hi - lo) * plotH;

    // 合适步长：默认 a=1,b=-2 时 x 得 0/1/2/3，y 得 2/4/6 左右
    const niceStep = (span, target) => {
      const raw = Math.max(1e-6, span / (target || 5));
      const pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
      const n = raw / pow;
      let m;
      if (n <= 1) m = 1;
      else if (n <= 2) m = 2;
      else if (n <= 5) m = 5;
      else m = 10;
      return m * pow;
    };
    const stepX = niceStep(x1 - x0, 6);
    const stepY = niceStep(hi - lo, 6);

    // [L,R] 淡色带 + 两端竖直虚线 + 区间文字
    const bandX0 = sx(L);
    const bandX1 = sx(R);
    ctx.fillStyle = 'rgba(91, 255, 168, 0.08)';
    ctx.fillRect(bandX0, padT, bandX1 - bandX0, plotH);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(91, 255, 168, 0.55)';
    ctx.lineWidth = 1;
    [L, R].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(sx(x), padT);
      ctx.lineTo(sx(x), padT + plotH);
      ctx.stroke();
    });
    ctx.restore();
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bandLabel = '区间 [' + fmtText(L) + ',' + fmtText(R) + ']';
    const bandLabelW = ctx.measureText(bandLabel).width;
    const bandLabelX = (bandX0 + bandX1) / 2;
    const bandLabelY = padT + plotH / 2;
    ctx.fillStyle = 'rgba(9, 20, 38, 0.72)';
    ctx.fillRect(bandLabelX - bandLabelW / 2 - 4, bandLabelY - 8, bandLabelW + 8, 16);
    ctx.fillStyle = 'rgba(230, 240, 255, 0.75)';
    ctx.fillText(bandLabel, bandLabelX, bandLabelY);

    // y 轴上的值域带（区别于区间色带）
    const rangeTop = sy(range.max);
    const rangeBottom = sy(range.min);
    ctx.fillStyle = 'rgba(143, 166, 201, 0.18)';
    ctx.fillRect(sx(0) - 4, rangeTop, 8, rangeBottom - rangeTop);
    ctx.strokeStyle = 'rgba(143, 166, 201, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx(0) - 4, rangeTop, 8, rangeBottom - rangeTop);

    // 候选值向 y 轴的水平虚线（端点蓝、顶点绿）
    const drawCandidateLine = (x, y, color) => {
      if (Math.abs(x) < 1e-9) return;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx(x), sy(y));
      ctx.lineTo(sx(0), sy(y));
      ctx.stroke();
      ctx.restore();
    };
    drawCandidateLine(L, f(L), 'rgba(143, 166, 201, 0.75)');
    drawCandidateLine(R, f(R), 'rgba(143, 166, 201, 0.75)');
    if (vertexInside) drawCandidateLine(meta.vertex.x, meta.vertex.y, 'rgba(91, 255, 168, 0.8)');

    // 坐标轴（带箭头），轴色 #8FA6C9
    const arrow = (ax, ay, bx, by) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      const ang = Math.atan2(by - ay, bx - ax);
      const size = 5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - size * Math.cos(ang - Math.PI / 7), by - size * Math.sin(ang - Math.PI / 7));
      ctx.lineTo(bx - size * Math.cos(ang + Math.PI / 7), by - size * Math.sin(ang + Math.PI / 7));
      ctx.closePath();
      ctx.fill();
    };
    ctx.strokeStyle = '#8FA6C9';
    ctx.fillStyle = '#8FA6C9';
    ctx.lineWidth = 1;
    arrow(padL, sy(0), W - padR, sy(0));
    arrow(sx(0), H - padB, sx(0), padT);

    // x 轴刻度数字
    ctx.fillStyle = '#8FA6C9';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let xCount = 0;
    for (let v = Math.ceil(x0 / stepX) * stepX; v <= x1 + 1e-9 && xCount < 4; v += stepX, xCount++) {
      if (Math.abs(v - L) < 1e-9 || Math.abs(v - R) < 1e-9) continue;
      const px = sx(v);
      ctx.beginPath();
      ctx.moveTo(px, sy(0) - 3);
      ctx.lineTo(px, sy(0) + 3);
      ctx.stroke();
      ctx.fillText(fmtText(v), px, Math.min(sy(0) + 6, H - 14));
    }
    // 区间端点 L、R 单独标出
    ctx.fillStyle = '#5BFFA8';
    ctx.strokeStyle = '#5BFFA8';
    [L, R].forEach((v) => {
      const px = sx(v);
      ctx.beginPath();
      ctx.moveTo(px, sy(0) - 3);
      ctx.lineTo(px, sy(0) + 3);
      ctx.stroke();
      ctx.fillText(fmtText(v), px, Math.min(sy(0) + 6, H - 14));
    });
    ctx.fillStyle = '#8FA6C9';
    ctx.strokeStyle = '#8FA6C9';

    // y 轴刻度数字（0 由原点 O 表示）
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let yCount = 0;
    for (let v = Math.ceil(lo / stepY) * stepY; v <= hi + 1e-9 && yCount < 6; v += stepY, yCount++) {
      const py = sy(v);
      ctx.beginPath();
      ctx.moveTo(sx(0) - 3, py);
      ctx.lineTo(sx(0) + 3, py);
      ctx.stroke();
      if (Math.abs(v) < 1e-9 || isCandidateY(v)) continue;
      ctx.fillText(fmtText(v), sx(0) - 6, py);
    }

    // 原点
    ctx.beginPath();
    ctx.arc(sx(0), sy(0), 2, 0, Math.PI * 2);
    ctx.fill();

    // 曲线：一条线，不区分区间内外
    ctx.beginPath();
    pts.forEach((p, i) => { if (i) ctx.lineTo(sx(p.x), sy(p.y)); else ctx.moveTo(sx(p.x), sy(p.y)); });
    ctx.strokeStyle = '#5BFFA8';
    ctx.lineWidth = 2;
    ctx.stroke();

    const inView = (x) => x >= x0 && x <= x1;
    const dot = (x, y) => {
      ctx.beginPath();
      ctx.arc(sx(x), sy(y), 3.2, 0, Math.PI * 2);
      ctx.fill();
    };
    const label = (x, y, text, preferRight) => {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#E6F0FF';
      let lx = sx(x) + 7;
      let ly = sy(y) - 6;
      if (preferRight || sx(x) > W - 68) {
        ctx.textAlign = 'right';
        lx = sx(x) - 7;
      } else {
        ctx.textAlign = 'left';
      }
      if (ly < padT + 11) {
        ctx.textBaseline = 'top';
        ly = sy(y) + 15;
      } else {
        ctx.textBaseline = 'bottom';
      }
      ctx.fillText(text, lx, ly);
    };

    // 区间两端点 (L, f(L))、(R, f(R))
    ctx.fillStyle = '#E6F0FF';
    const closeBand = Math.abs(bandX1 - bandX0) < 70;
    dot(L, f(L));
    label(L, f(L), '(' + fmtText(L) + ', ' + fmtText(f(L)) + ')', closeBand);
    dot(R, f(R));
    label(R, f(R), '(' + fmtText(R) + ', ' + fmtText(f(R)) + ')', !closeBand);

    // 轴端候选值数字（端点蓝、顶点绿）
    const candidateLabel = (y, color) => {
      ctx.font = '10px sans-serif';
      ctx.fillStyle = color;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtText(y), sx(0) - 6, sy(y));
    };
    candidateLabel(f(L), '#8FA6C9');
    candidateLabel(f(R), '#8FA6C9');
    if (vertexInside) candidateLabel(meta.vertex.y, '#5BFFA8');

    // 顶点（标坐标 + 在区间内/外）
    if (meta.vertex && inView(meta.vertex.x)) {
      ctx.fillStyle = '#FFC97A';
      dot(meta.vertex.x, meta.vertex.y);
      const inside = meta.vertex.x >= L && meta.vertex.x <= R;
      label(meta.vertex.x, meta.vertex.y, '(' + fmtText(meta.vertex.x) + ', ' + fmtText(meta.vertex.y) + ') ' + (inside ? '在区间内' : '在区间外'), false);
    }

    // 与 x 轴交点：Δ≥0 时只画点
    ctx.fillStyle = '#8FA6C9';
    meta.roots.forEach((r) => {
      if (inView(r)) dot(r, 0);
    });

    // a = 0：额外标出与 x 轴交点坐标
    if (meta.linear && meta.roots.length) {
      ctx.fillStyle = '#8FA6C9';
      label(meta.roots[0], 0, '(' + fmtText(meta.roots[0]) + ', 0)', true);
    }
  },

  onNext() {
    const next = this.data.current + 1;
    if (next >= this.data.blocks.length) {
      this.setData({ finished: true });
      return;
    }
    this.setData({
      current: next,
      progress: `第 ${next + 1} 块 / 共 ${this.data.blocks.length} 块`
    });
  },

  // 延伸学习：复制 B 站讲解链接
  onCopyVideo() {
    const url = this.data.videoUrl;
    if (!url) return;
    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({ title: '链接已复制，去 B 站打开', icon: 'none' });
      }
    });
  },

  onStartRecall() {
    wx.redirectTo({ url: '/pages/recall/recall' });
  },

  // 已经懂了：跳过讲解，直接回到复述输入（复述页会恢复上次写的文字）
  onSkipExplain() {
    wx.redirectTo({ url: '/pages/recall/recall' });
  },

  // 后退一块：第一块停住
  onPrev() {
    if (this.data.current === 0) return;
    const prev = this.data.current - 1;
    this.setData({
      current: prev,
      progress: `第 ${prev + 1} 块 / 共 ${this.data.blocks.length} 块`
    });
  },

  // 退出本题：允许放弃，避免卡死
  onQuit() {
    wx.showModal({
      title: '退出这一题？',
      content: '退出后这题不算讲回，不会被记成已学会。',
      confirmText: '退出',
      cancelText: '继续',
      success: (r) => {
        if (r.confirm) {
          app.globalData.recallResume = null;
          app.globalData.session = null;
          wx.reLaunch({ url: '/pages/index/index' });
        }
      }
    });
  }
});
