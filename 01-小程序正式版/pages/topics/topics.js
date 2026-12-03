const bank = require('../../data/diagnose-bank.js');
const E = require('../../utils/diagnose-engine.js');
const store = require('../../utils/store.js');

const TYPE_LABEL = { choice: '选择', numeric: '填空', short: '解答', self: '自评' };
const DIFF_LABEL = { basic: '基础', standard: '标准', advanced: '进阶' };
const STATUS_META = {
  mastered: { label: '已掌握', cls: 'mastered' },
  shaky: { label: '不稳', cls: 'shaky' },
  weak: { label: '薄弱', cls: 'weak' },
  untested: { label: '未测', cls: 'untested' }
};
const STAGES = [
  { k: 'all', l: '全部' },
  { k: 'p', l: '小学' },
  { k: 'j', l: '初中' },
  { k: 'h', l: '高中' }
];
// 只保留题库里真正有知识点的学段，避免点进去是空列表
const STAGE_KEYS = {};
bank.TOPICS.forEach((t) => {
  const s = E.stageOfGrade(t.grade);
  if (s) STAGE_KEYS[s] = true;
});
const STAGES_AVAILABLE = STAGES.filter((s) => s.k === 'all' || STAGE_KEYS[s.k]);
const KEY_SESSION = 'diag.session.v1';
const KEY_SETTINGS = 'diag.settings.v1';

function clampLimit(v) {
  v = parseInt(v, 10);
  if (!(v >= E.LIMIT_MIN)) return E.DEFAULT_LIMIT;
  if (v > E.LIMIT_MAX) return E.LIMIT_MAX;
  return v;
}

function gradeLabel(grade) {
  if (grade === 9) return '九年级';
  if (grade === 10) return '高一';
  if (grade === 11) return '高二';
  return '高三';
}

Page({
  data: {
    view: 'catalog',
    keyword: '',
    stage: 'all',
    stages: STAGES_AVAILABLE,
    limit: E.DEFAULT_LIMIT,
    volumes: [],
    qHits: [],
    weak: [],
    total: bank.QUESTIONS.length,
    topicCount: bank.TOPICS.length,
    hitCount: 0,
    saved: null,
    sessionLabel: '',
    answerInput: '',
    practice: null,
    result: null
  },

  onLoad() {
    this.index = E.buildIndex({
      topics: bank.TOPICS,
      dependencies: bank.DEPENDENCIES,
      questions: bank.QUESTIONS
    });
    this.session = null;
    this.feedback = null;
    this.volOpen = {};
    this.qOpen = {};

    try {
      const settings = wx.getStorageSync(KEY_SETTINGS);
      if (settings && settings.limit) this.data.limit = clampLimit(settings.limit);
    } catch (e) { /* 存储不可用时用默认值 */ }

    this.loadSaved();
    this.rebuild();
    this.loadWeak();
  },

  /* ---------------- 存档 ---------------- */

  loadSaved() {
    let raw = null;
    try { raw = wx.getStorageSync(KEY_SESSION); } catch (e) { raw = null; }
    if (!raw || !raw.snapshot) return;
    const replayed = E.replay(this.index, raw.snapshot);
    if (!replayed.error && E.currentItem(this.index, replayed.session)) {
      this.setData({
        saved: {
          label: raw.label || '',
          answered: (raw.snapshot.answers || []).length,
          snapshot: raw.snapshot
        }
      });
    } else {
      try { wx.removeStorageSync(KEY_SESSION); } catch (e) { /* ignore */ }
    }
  },

  saveSession() {
    if (!this.session) return;
    if (!E.currentItem(this.index, this.session)) {
      try { wx.removeStorageSync(KEY_SESSION); } catch (e) { /* ignore */ }
      return;
    }
    try {
      wx.setStorageSync(KEY_SESSION, {
        label: this.data.sessionLabel,
        answered: this.session.asked.length,
        snapshot: E.snapshot(this.session)
      });
    } catch (e) { /* 存储满时仅影响续做 */ }
  },

  onResume() {
    const saved = this.data.saved;
    if (!saved) return;
    const r = E.replay(this.index, saved.snapshot);
    if (r.error) {
      this.onDiscardSaved();
      wx.showToast({ title: '存档无法恢复', icon: 'none' });
      return;
    }
    this.session = r.session;
    this.feedback = null;
    this.setData({ sessionLabel: saved.label, saved: null, view: 'practice', answerInput: '' });
    this.renderPractice();
  },

  onDiscardSaved() {
    try { wx.removeStorageSync(KEY_SESSION); } catch (e) { /* ignore */ }
    this.setData({ saved: null });
  },

  /* ---------------- 目录 ---------------- */

  rebuild() {
    const kw = (this.data.keyword || '').trim().toLowerCase();
    const stage = this.data.stage;
    const volumes = [];
    const volMap = {};
    let hitCount = 0;
    let openedOne = false;

    this.index.topics.forEach((t) => {
      if (stage !== 'all' && E.stageOfGrade(t.grade) !== stage) return;
      const hay = (t.name + ' ' + (t.description || '') + ' ' + t.chapter).toLowerCase();
      if (kw && hay.indexOf(kw) < 0) return;
      const volName = E.volumeOf(t);
      if (!volMap[volName]) {
        volMap[volName] = { name: volName, count: 0, chapters: [], chapterMap: {} };
        volumes.push(volMap[volName]);
      }
      const vol = volMap[volName];
      const chapterKey = E.chapterKeyOf(t);
      if (!vol.chapterMap[chapterKey]) {
        vol.chapterMap[chapterKey] = {
          key: chapterKey,
          label: chapterKey.indexOf(volName + ' ') === 0 ? chapterKey.slice(volName.length + 1) : chapterKey,
          topics: []
        };
        vol.chapters.push(vol.chapterMap[chapterKey]);
      }
      const chapter = vol.chapterMap[chapterKey];
      const topic = {
        id: t.id,
        name: t.name,
        section: t.section || '',
        count: (this.index.questionsByTopic[t.id] || []).length,
        qopen: !!this.qOpen[t.id],
        qs: []
      };
      if (topic.qopen) {
        topic.qs = (this.index.questionsByTopic[t.id] || []).map((q) => ({
          id: q.id,
          text: q.prompt.length > 40 ? q.prompt.slice(0, 40) + '…' : q.prompt,
          meta: TYPE_LABEL[q.type] + ' · ' + DIFF_LABEL[q.difficulty]
        }));
      }
      chapter.topics.push(topic);
      vol.count += 1;
      hitCount += 1;
    });

    volumes.forEach((v) => {
      v.open = kw ? true : (this.volOpen[v.name] != null ? !!this.volOpen[v.name] : !openedOne);
      if (v.open) openedOne = true;
      delete v.chapterMap;
    });

    const qHits = [];
    if (kw) {
      for (let i = 0; i < bank.QUESTIONS.length && qHits.length < 30; i++) {
        const q = bank.QUESTIONS[i];
        const t = this.index.topicById[q.topicId];
        if (!t) continue;
        if (stage !== 'all' && E.stageOfGrade(t.grade) !== stage) continue;
        if (q.prompt.toLowerCase().indexOf(kw) < 0) continue;
        qHits.push({
          id: q.id,
          topic: t.name,
          text: q.prompt.length > 42 ? q.prompt.slice(0, 42) + '…' : q.prompt,
          meta: TYPE_LABEL[q.type] + ' · ' + DIFF_LABEL[q.difficulty]
        });
      }
    }

    this.setData({ volumes, qHits, hitCount });
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value }, () => this.rebuild());
  },

  onClear() {
    this.setData({ keyword: '' }, () => this.rebuild());
  },

  onStage(e) {
    this.setData({ stage: e.currentTarget.dataset.k }, () => this.rebuild());
  },

  onLimit(e) {
    const limit = clampLimit(e.detail.value);
    this.setData({ limit });
    try { wx.setStorageSync(KEY_SETTINGS, { limit }); } catch (e) { /* ignore */ }
  },

  onVolToggle(e) {
    const name = e.currentTarget.dataset.vol;
    const current = this.data.volumes.filter((v) => v.name === name)[0];
    this.volOpen[name] = !(current && current.open);
    this.rebuild();
  },

  // 点知识点展开题目列表，点具体题目直接进入答题
  onPick(e) {
    const tid = e.currentTarget.dataset.tid;
    this.qOpen[tid] = !this.qOpen[tid];
    this.rebuild();
  },

  // 题库里点某道题：直接进入答题（题型分别有选项 / 输入框 / 自评按钮）
  onPickQuestion(e) {
    const q = this.index.questionById[e.currentTarget.dataset.id];
    if (q) this.pickPractice(q);
  },

  pickPractice(q) {
    const t = this.index.topicById[q.topicId];
    if (!t) return;
    this.startSession([q.topicId], t.name, q.id);
  },

  onRandom() {
    const stage = this.data.stage;
    const pool = bank.QUESTIONS.filter((q) => {
      const t = this.index.topicById[q.topicId];
      return t && (stage === 'all' || E.stageOfGrade(t.grade) === stage);
    });
    if (!pool.length) {
      wx.showToast({ title: '当前学段没有题目', icon: 'none' });
      return;
    }
    this.pickPractice(pool[Math.floor(Math.random() * pool.length)]);
  },

  /* ---------------- 我的薄弱（沿用练习记录） ---------------- */

  loadWeak() {
    let records = [];
    try { records = store.list() || []; } catch (e) { records = []; }
    const map = {};
    records.forEach((r) => {
      if (!r.topicId) return;
      const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
      map[r.topicId] = (map[r.topicId] || 0) + retry;
    });
    const weak = Object.keys(map)
      .filter((tid) => map[tid] > 0 && this.index.topicById[tid])
      .sort((a, b) => map[b] - map[a])
      .slice(0, 3)
      .map((tid) => ({ id: tid, name: this.index.topicById[tid].name, retry: map[tid] }));
    this.setData({ weak });
  },

  onWeak(e) {
    this.startSession([e.currentTarget.dataset.tid], this.index.topicById[e.currentTarget.dataset.tid].name);
  },

  /* ---------------- 诊断会话 ---------------- */

  onTarget(e) {
    const tid = e.currentTarget.dataset.tid;
    this.startSession([tid], this.index.topicById[tid].name);
  },

  onChapterTarget(e) {
    const key = e.currentTarget.dataset.key;
    const topics = this.index.topicsByChapter[key] || [];
    this.startSession(topics.map((t) => t.id), key + '（整章）');
  },

  startSession(targets, label, pin) {
    try {
      this.session = E.createSession(this.index, { targets, limit: this.data.limit, pin });
    } catch (e) {
      wx.showToast({ title: e.message || '无法开始诊断', icon: 'none' });
      return;
    }
    this.feedback = null;
    this.setData({ view: 'practice', sessionLabel: label || '', answerInput: '', practice: null, result: null });
    this.saveSession();
    this.renderPractice();
  },

  reasonFor(item) {
    const s = this.session;
    const tid = item.topicId;
    const fromBacktrack = s.backtracks.some((b) => b.added.indexOf(tid) >= 0);
    if (s.targets.indexOf(tid) >= 0 && !fromBacktrack) {
      return item.attemptNo > 1 ? '这个知识点还有题没答完，继续确认。' : '这是你选择的目标知识点，先从它开始测。';
    }
    for (let i = s.backtracks.length - 1; i >= 0; i--) {
      if (s.backtracks[i].added.indexOf(tid) >= 0) {
        const from = this.index.topicById[s.backtracks[i].from];
        return '「' + (from ? from.name : s.backtracks[i].from) + '」没通过，先补同一章的先修。';
      }
    }
    return '目标点已测完，在同一章内补测还没测到的知识点。';
  },

  renderPractice() {
    const s = this.session;
    const item = this.feedback ? this.feedback.item : E.currentItem(this.index, s);
    if (!item) {
      this.renderResult();
      return;
    }
    const answered = !!this.feedback;
    const q = item.question;
    const topic = item.topic;
    const result = answered ? this.feedback.result : null;
    const hasNext = !!E.currentItem(this.index, s);
    const chapter = E.chapterKeyOf(topic);
    const vol = E.volumeOf(topic);
    const chapterLabel = chapter.indexOf(vol + ' ') === 0 ? chapter.slice(vol.length + 1) : chapter;

    this.setData({
      view: 'practice',
      practice: {
        topicName: topic.name,
        chapter: vol + ' · ' + chapterLabel + (topic.section ? ' · ' + topic.section : ''),
        reason: this.reasonFor(item),
        attemptNo: item.attemptNo,
        prompt: q.prompt,
        type: q.type,
        choices: q.choices || [],
        answered,
        picked: answered ? this.feedback.input : '',
        asked: s.asked.length,
        limit: s.limit,
        percent: Math.min(100, Math.round(s.asked.length * 100 / s.limit)),
        correct: result ? result.correct : false,
        expected: result ? result.expected : '',
        explanation: result ? result.explanation : '',
        verdictLabel: result && result.verdict ? STATUS_META[result.verdict].label : '',
        verdictClass: result && result.verdict ? STATUS_META[result.verdict].cls : '',
        nextLabel: hasNext ? '下一题' : '查看汇总',
        topicId: topic.id,
        // 本题判定完、且这个知识点没通过时，就地提供进入三步闭环的入口
        canExplain: !!(result && (result.verdict === 'weak' || result.verdict === 'shaky'))
      }
    });
  },

  onAnswerInput(e) {
    this.setData({ answerInput: e.detail.value });
  },

  onChoice(e) {
    if (this.feedback) return;
    this.doSubmit(e.currentTarget.dataset.key);
  },

  onSelf(e) {
    if (this.feedback) return;
    this.doSubmit(e.currentTarget.dataset.v);
  },

  onSubmit() {
    if (this.feedback) return;
    this.doSubmit(this.data.answerInput);
  },

  doSubmit(input) {
    const res = E.submit(this.index, this.session, input);
    if (!res.item) return;
    this.session = res.session;
    this.feedback = {
      item: res.item,
      result: res.result,
      input: String(input == null ? '' : input)
    };
    this.recordAttempt(res.item, res.result, input);
    this.saveSession();
    this.renderPractice();
  },

  // 诊断/自由答的每一题都落到学习记录：知识点、对错、时间
  recordAttempt(item, result, input) {
    const q = item.question;
    const correct = !!(result && result.correct);
    store.addAsync({
      subject: '数学 · 诊断',
      source: 'diagnose',
      questionId: q.id,
      topicId: item.topicId,
      topic: item.topic.name,
      question: q.prompt,
      stuck: correct ? '' : ('诊断答错：' + item.topic.name),
      input: String(input == null ? '' : input),
      expected: result ? result.expected : '',
      correct: correct,
      retryCount: correct ? 0 : 1,
      total: 1,
      time: Date.now()
    });
  },

  onNext() {
    this.feedback = null;
    this.setData({ answerInput: '' });
    this.renderPractice();
  },

  onFinishEarly() {
    this.feedback = null;
    this.renderResult();
  },

  /* ---------------- 结果 ---------------- */

  renderResult() {
    if (!this.session) {
      this.onBackCatalog();
      return;
    }
    const sum = E.summary(this.index, this.session);
    const groups = E.STATUSES.map((st) => ({
      status: st,
      label: STATUS_META[st].label,
      cls: STATUS_META[st].cls,
      items: sum.items[st].map((it) => {
        const n = it.attempts.length;
        return {
          id: it.id,
          name: it.name,
          chapter: it.chapter,
          inferred: it.inferred,
          attempts: it.attempts,
          attemptText: n ? (st === 'untested' ? '答 ' + n + ' 题 · 未定论' : n + ' 题') : '未测'
        };
      })
    })).filter((g) => g.items.length);

    // 定位卡点：优先薄弱，其次不稳；推断出来的先修点、因题量上限没测到的点都不算卡点
    let next = null;
    ['weak', 'shaky'].some((st) => {
      const hit = sum.items[st].filter((it) => !it.inferred)[0];
      if (!hit) return false;
      next = { id: hit.id, name: hit.name, label: STATUS_META[st].label };
      return true;
    });

    this.setData({
      view: 'result',
      result: {
        label: this.data.sessionLabel || this.session.targets.map((id) => this.index.topicById[id].name).join('、'),
        next,
        answered: sum.answered,
        correct: sum.correct,
        accuracy: Math.round(sum.accuracy * 100),
        inferredMastered: sum.inferredMastered,
        stats: E.STATUSES.map((st) => ({ label: STATUS_META[st].label, cls: STATUS_META[st].cls, count: sum.counts[st] })),
        path: sum.learningPath.map((p) => ({
          id: p.id,
          name: p.name,
          grade: gradeLabel(p.grade),
          chapter: p.chapter,
          weak: p.weak
        })),
        groups
      }
    });
  },

  onBackCatalog() {
    this.session = null;
    this.feedback = null;
    try { wx.removeStorageSync(KEY_SESSION); } catch (e) { /* ignore */ }
    this.setData({ view: 'catalog', saved: null, practice: null, result: null, answerInput: '' });
    this.rebuild();
    this.loadWeak();
  },

  onRetry() {
    if (!this.session) return;
    this.startSession(this.session.targets.slice(), this.data.sessionLabel);
  },

  /* ---------------- 诊断 → 讲解与复述 ---------------- */

  // 把诊断定位到的卡点知识点交给三步闭环：带题目和卡点进入讲解，讲完强制复述
  onExplainTopic(e) {
    const tid = e.currentTarget.dataset.tid;
    const topic = this.index.topicById[tid];
    if (!topic) return;

    const attempts = (this.session && this.session.attempts[tid]) || [];
    let q = null;
    if (attempts.length) {
      const last = attempts[attempts.length - 1];
      q = this.index.questionById[last.questionId] || null;
    }
    if (!q) q = (this.index.questionsByTopic[tid] || [])[0];
    if (!q) {
      wx.showToast({ title: '这个知识点暂时没有题目', icon: 'none' });
      return;
    }

    const wrong = attempts.filter((a) => !a.correct).length;
    const status = this.session ? E.statusOf(this.session, tid) : null;
    const statusLabel = status ? STATUS_META[status].label : '未测';

    getApp().globalData.session = {
      subject: '数学',
      questionId: q.id,
      topicId: tid,
      question: q.prompt,
      learned: (topic.grade === 9 ? '初三 · ' : '高中 · ') + topic.name,
      stuck: wrong
        ? '诊断里「' + topic.name + '」答错 ' + wrong + ' 题，这一步还没通'
        : '诊断判为「' + statusLabel + '」，这个点还没能稳定讲清楚',
      tried: attempts.length
        ? '诊断做了 ' + attempts.length + ' 题，答对 ' + (attempts.length - wrong) + ' 题'
        : '',
      createdAt: Date.now()
    };
    wx.navigateTo({ url: '/pages/explain/explain' });
  }
});
