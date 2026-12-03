const app = getApp();
const ai = require('../../utils/ai.js');
const store = require('../../utils/store.js');
const bank = require('../../data/question-bank.js');

// 去掉空白、标点、符号后还剩多少有效字符——用来拦截"???"这类无意义输入
function meaningfulLen(s) {
  return (s || '').replace(/[\s\p{P}\p{S}]/gu, '').length;
}

Page({
  data: {
    modeLabel: '',
    modeClass: 'mock',
    question: '',
    learned: '',
    stuck: '',
    tried: '',
    questionId: '',
    topicId: '',
    stuckTags: ['不知道从哪下手', '某一步推不下去', '概念本身就不懂', '会但是总做错'],
    photoPath: '',
    ocrTip: '',
    canSubmit: false,
    suggestions: []
  },

  onLoad() {
    const app = getApp();
    this.setData({ modeLabel: app.getModeLabel(), modeClass: app.getModeClass() });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    const patch = { [field]: e.detail.value };
    // 手动改过题目，就不再认原来抽到的那道题
    if (field === 'question') {
      patch.questionId = '';
      patch.topicId = '';
    }
    this.setData(patch, () => this.checkCanSubmit());
  },

  onTagTap(e) {
    const tag = e.currentTarget.dataset.tag;
    this.setData({ stuck: tag }, () => this.checkCanSubmit());
  },

  // 新手不会填：一键填入一份完整示例
  onFillSample() {
    this.setData({
      question: '化简 √((√3 − 2)²)',
      learned: '高一 · 根式化简',
      stuck: '某一步推不下去',
      tried: '直接写成 √3 − 2，老师说不对',
      questionId: '',
      topicId: ''
    }, () => this.checkCanSubmit());
    wx.showToast({ title: '已填入示例，可直接点下一步', icon: 'none' });
  },

  // 函数图像演示：填入固定演示题（仅用于演示，不影响其他题目）
  onFillFuncDemo() {
    this.setData({
      question: '已知函数 f(x) = x² − 2x + 3，求它在区间 [0, 3] 上的值域',
      learned: '高一 · 二次函数在闭区间上的值域',
      stuck: '某一步推不下去',
      tried: '只算了两个端点，没看顶点',
      questionId: '',
      topicId: ''
    }, () => this.checkCanSubmit());
    wx.showToast({ title: '已填入函数演示题', icon: 'none' });
  },

  // 拍照/相册识题：选图 → 识别 → 回填题目（离线模式为演示识别）
  // 在线编辑器/未授权相机相册时可能拿不到图片，此时退回示例题，保证流程不断
  onPickImage() {
    const that = this;
    const finish = (p) => {
      that.setData({ photoPath: p, ocrTip: '识别中…' });
      ai.ocrQuestion(p).then((r) => {
        that.setData({
          ocrTip: r.demo ? '演示识别结果，可手动修改文字' : '已识别，请核对题目文字',
          question: r.text || that.data.question,
          questionId: '',
          topicId: ''
        }, () => that.checkCanSubmit());
        if (r.demo) {
          wx.showModal({
            title: '当前为演示识别',
            content: '真实识题需要云端 OCR（账号认证后启用）。现在先填入一道示例题目，演示「拍题 → 讲解」的完整流程。',
            showCancel: false
          });
        }
      }).catch(() => {
        that.setData({ ocrTip: '识别失败，请手动输入题目' });
      });
    };

    // 拿不到图片时：mock 模式直接填示例题，不让演示卡在选图
    const useDemo = () => {
      if (app.globalData.aiMode === 'real') {
        wx.showToast({ title: '当前环境无法选图，请手动输入题目', icon: 'none', duration: 2500 });
        return;
      }
      const r = ai.demoOcr();
      that.setData({
        photoPath: '',
        ocrTip: '当前环境不支持拍照，已用示例题演示',
        question: r.text || that.data.question,
        questionId: '',
        topicId: ''
      }, () => that.checkCanSubmit());
      wx.showToast({ title: '已填入示例题目，可直接演示', icon: 'none', duration: 2500 });
    };

    // 旧接口兜底：部分环境不支持 chooseMedia
    const fallbackToChooseImage = () => {
      if (typeof wx.chooseImage !== 'function') { useDemo(); return; }
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success(res) {
          const p = (res.tempFilePaths && res.tempFilePaths[0]) || '';
          if (p) finish(p); else useDemo();
        },
        fail(res) {
          if (res && /cancel/i.test(res.errMsg || '')) return;
          useDemo();
        }
      });
    };

    if (typeof wx.chooseMedia !== 'function') {
      fallbackToChooseImage();
      return;
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success(res) {
        const f = (res.tempFiles && res.tempFiles[0]) || {};
        const p = f.tempFilePath || '';
        if (p) finish(p); else useDemo();
      },
      fail(res) {
        // 用户主动取消不算失败，避免又弹一次相册
        if (res && /cancel/i.test(res.errMsg || '')) return;
        fallbackToChooseImage();
      }
    });
  },

  onRemovePhoto() {
    this.setData({ photoPath: '', ocrTip: '' });
  },

  // 按知识点抽题：进入题库目录页（章节 / 年级 / 题型筛选，1502 题 / 354 个知识点）
  onPickQuestion() {
    wx.navigateTo({ url: '/pages/topics/topics' });
  },

  // 每次显示：更新复习建议 + 可能从题库选了题返回
  onShow() {
    const app = getApp();
    this.loadSuggestions();
    const p = app.globalData.pickedQuestion;
    if (!p) return;
    app.globalData.pickedQuestion = null;
    this.setData({
      question: p.question,
      learned: p.learned,
      questionId: p.questionId || '',
      topicId: p.topicId || ''
    }, () => this.checkCanSubmit());
    wx.showToast({ title: '已抽取：' + (p.topicName || '随机一题'), icon: 'none' });
  },

  // 今日复习建议：按记录里 topicId 的累计重试取前 3，各抽 1 道题
  loadSuggestions() {
    let records = [];
    try { records = store.list() || []; } catch (e) { records = []; }
    const map = {};
    records.forEach((r) => {
      const tid = r.topicId;
      if (!tid) return;
      const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
      if (!map[tid]) map[tid] = 0;
      map[tid] += retry;
    });
    const suggestions = Object.keys(map)
      .filter((tid) => map[tid] > 0)
      .sort((a, b) => map[b] - map[a])
      .slice(0, 3)
      .map((tid) => {
        const tp = bank.TOPICS.find((t) => t.id === tid);
        return tp ? { topicId: tid, topicName: tp.name, retry: map[tid] } : null;
      })
      .filter(Boolean);
    this.setData({ suggestions });
  },

  // 从题库目录选知识点（跳转 topics 页，选完自动回填）
  onPickTopic() {
    wx.navigateTo({ url: '/pages/topics/topics' });
  },

  // 复习建议：点一下抽该知识点的一道题
  onPickSuggest(e) {
    const tid = e.currentTarget.dataset.tid;
    const pool = bank.QUESTIONS.filter((q) => q.tid === tid);
    if (!pool.length) { wx.showToast({ title: '该知识点暂无题目', icon: 'none' }); return; }
    const q = pool[Math.floor(Math.random() * pool.length)];
    this.setData({
      question: q.stem,
      learned: q.topic,
      questionId: q.id,
      topicId: q.tid
    }, () => this.checkCanSubmit());
    wx.showToast({ title: '已抽题：' + q.topic, icon: 'none' });
  },

  checkCanSubmit() {
    const q = this.data.question.trim();
    const ok = q.length > 3 && meaningfulLen(q) >= 2 && this.data.stuck.trim().length > 1;
    this.setData({ canSubmit: ok });
  },

  onSubmit() {
    if (!this.data.canSubmit) {
      const q = this.data.question.trim();
      if (!q) { wx.showToast({ title: '先把题目抄进来', icon: 'none' }); return; }
      if (meaningfulLen(q) < 2) { wx.showToast({ title: '题目好像只有符号，写具体一点', icon: 'none' }); return; }
      if (!this.data.stuck.trim()) { wx.showToast({ title: '选一下你卡在哪一步', icon: 'none' }); return; }
      return;
    }

    const session = {
      subject: '数学',
      questionId: this.data.questionId,
      topicId: this.data.topicId,
      question: this.data.question.trim(),
      learned: this.data.learned.trim(),
      stuck: this.data.stuck.trim(),
      tried: this.data.tried.trim(),
      createdAt: Date.now()
    };

    app.globalData.session = session;
    wx.navigateTo({ url: '/pages/explain/explain' });
  },

  onHistory() {
    wx.navigateTo({ url: '/pages/history/history' });
  },

  onTeacher() {
    wx.navigateTo({ url: '/pages/teacher/teacher' });
  }
});
