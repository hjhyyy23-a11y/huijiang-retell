const app = getApp();
const ai = require('../../utils/ai.js');
const store = require('../../utils/store.js');
const recallJudge = require('../../utils/recall-judge.js');

// 复述要点：题目自带的 points 与说法组一一对应，只用于展示，不参与判分
function pointMeta(item) {
  const pts = (item && Array.isArray(item.points)) ? item.points : [];
  const n = pts.length;
  const need = n ? Math.max(1, Math.ceil(n * 0.6)) : 0;
  const needMin = n ? Math.max(1, Math.ceil(n * 0.4)) : 0;
  let curPassLine = '';
  if (n) {
    curPassLine = '通过线：这一问共 ' + n + ' 个要点，覆盖 ' + need + ' 个并把理由讲清楚算过';
    if (needMin < need) curPassLine += '；覆盖 ' + needMin + ' 个但说清因果、篇幅够，也算过';
    curPassLine += '。';
  }
  return { curPoints: pts, curNeed: need, curNeedMin: needMin, curPassLine };
}

// 按要点说法组的命中情况，生成「讲到 x/n 个要点」的展示数据
function pointStats(answer, item, pass) {
  return recallJudge.scorePoints(answer, item, pass);
}

// 复述没过被送回讲解时，顶部提示要写清「为什么回来、缺什么」
function buildExplainNotice(pr) {
  if (pr && pr.missText) {
    return '还没讲清：还缺『' + pr.missText + '』，看完这一块再讲一次。';
  }
  if (pr && pr.total) {
    return '还没讲清：要点都提到了，但理由还没讲完整，看完这一块再讲一次。';
  }
  return '还没讲清：刚才那一问没讲到关键处，看完这一块再讲一次。';
}

Page({
  data: {
    modeLabel: '',
    modeClass: 'mock',
    loading: true,
    questions: [],
    qIndex: 0,
    answer: '',
    feedback: '',
    passed: false,
    hint: '',
    showDemo: false,
    allDone: false,
    retryCount: 0,
    judging: false,
    errs: {},
    answers: [],
    // 「怎么讲」可折叠卡 + 要点判定结果
    howOpen: false,
    curPoints: [],
    curNeed: 0,
    curNeedMin: 0,
    curPassLine: '',
    pointResult: null
  },

  onLoad() {
    this.setData({ modeLabel: app.getModeLabel(), modeClass: app.getModeClass() });
    const session = app.globalData.session;
    if (!session) {
      wx.showToast({ title: '请先填写问题', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 800);
      return;
    }

    // 从讲解页跳回来：恢复上次的题号与复述文字，不清空
    const resume = app.globalData.recallResume;
    if (resume && resume.session === session && Array.isArray(resume.questions) && resume.questions.length) {
      app.globalData.recallResume = null;
      const qi = Math.min(Math.max(0, resume.qIndex || 0), resume.questions.length - 1);
      this.setData(Object.assign({
        loading: false,
        questions: resume.questions,
        qIndex: qi,
        answer: resume.answer || '',
        answers: resume.answers || [],
        errs: {},
        retryCount: resume.retryCount || 0,
        feedback: '',
        hint: '',
        showDemo: false,
        passed: false,
        pointResult: null
      }, pointMeta(resume.questions[qi] || {})));
      return;
    }

    ai.getRecallQuestions(session).then((questions) => {
      this.setData(Object.assign({ loading: false, questions }, pointMeta(questions[0] || {})));
    }).catch(() => {
      wx.showToast({ title: '题目生成失败', icon: 'none' });
      this.setData({ loading: false });
    });
  },

  onInput(e) {
    this.setData({ answer: e.detail.value, feedback: '', pointResult: null });
  },

  // 展开 / 收起「怎么讲」提示卡
  onToggleHow() {
    this.setData({ howOpen: !this.data.howOpen });
  },

  // 不会说：展开一句示范
  onShowDemo() {
    this.setData({ showDemo: true });
  },

  // 照示范填入，学生再改成自己的话
  onUseDemo() {
    const item = this.data.questions[this.data.qIndex] || {};
    this.setData({ answer: item.demo || '', feedback: '', showDemo: true, pointResult: null });
    wx.showToast({ title: '已填入，建议改成你自己的话', icon: 'none' });
  },

  // 手动标记通过：AI 判定只是辅助引导，学生确认自己讲清楚了就放行，避免判定过严卡死
  onManualPass() {
    if (this.data.passed) return;
    const curAnswer = this.data.answer.trim();
    wx.showModal({
      title: '手动标记通过',
      content: 'AI 判定只做辅助引导，不是绝对评分。确认你已经能用自己的话讲清楚这一问了吗？',
      confirmText: '确认通过',
      cancelText: '再讲讲',
      success: (r) => {
        if (r.confirm) {
          // 手动通过也存这轮原文
          if (curAnswer) {
            const ansList = this.data.answers.slice();
            ansList.push({ q: this.data.qIndex, text: curAnswer, t: Date.now(), pass: true, manual: true });
            this.setData({ answers: ansList });
          }
          this.setData({
            passed: true,
            feedback: '✓ 你自己确认已讲清楚（手动通过）',
            hint: '',
            showDemo: false,
            pointResult: null
          });
        }
      }
    });
  },

  // 后退一题：已答过的题可以回看
  onPrev() {
    if (this.data.qIndex === 0) return;
    const prev = this.data.qIndex - 1;
    this.setData(Object.assign({
      qIndex: prev,
      answer: '',
      feedback: '',
      hint: '',
      showDemo: false,
      passed: false,
      pointResult: null
    }, pointMeta(this.data.questions[prev] || {})));
  },

  // 退出本题：不通过就不能算学会，但必须允许放弃，避免卡死
  onQuit() {
    wx.showModal({
      title: '退出这一题？',
      content: '退出后这题不算讲回，不会被记成已学会。',
      confirmText: '退出',
      cancelText: '继续',
      success: (r) => {
        if (r.confirm) {
          app.globalData.session = null;
          wx.reLaunch({ url: '/pages/index/index' });
        }
      }
    });
  },

  onSubmit() {
    if (this.data.judging) return;

    const { questions, qIndex, answer } = this.data;
    if (!answer.trim()) {
      wx.showToast({ title: '先说点什么', icon: 'none' });
      return;
    }

    // 存这轮复述原文（按题分桶，记录 qIndex + answer + pass 状态）
    const ansList = this.data.answers.slice();
    ansList.push({ q: qIndex, text: answer.trim(), t: Date.now(), pass: false });
    this.setData({ answers: ansList });

    this.setData({ judging: true });
    ai.judgeAnswerAsync(answer, questions[qIndex]).then((result) => {
      // 判定后更新这条记录的 pass 状态
      const upd = ansList.slice();
      if (upd.length) upd[upd.length - 1].pass = !!result.pass;
      this.setData({ judging: false, answers: upd });
      this.handleResult(result);
    });
  },

  // 判定结果统一在这里处理：过关 / 三级纠错
  handleResult(result) {
    const { qIndex, errs, questions, answer } = this.data;
    const item = questions[qIndex] || {};
    const pr = pointStats(answer, item, result.pass);

    // 讲对了，进入下一问
    if (result.pass) {
      this.setData({
        passed: true,
        feedback: '✓ ' + result.msg,
        hint: '',
        pointResult: pr
      });
      return;
    }

    // 答错：按三级处理
    const nextErrs = Object.assign({}, errs);
    const count = (nextErrs[qIndex] || 0) + 1;
    nextErrs[qIndex] = count;

    // 第三次错：回看讲解，绝不给答案
    if (count >= 3) {
      // 暂存复述现场：讲解页据此显示「缺什么」，回到复述页时恢复文字与题号
      app.globalData.recallResume = {
        session: app.globalData.session,
        questions,
        qIndex,
        answer: this.data.answer,
        answers: this.data.answers,
        errs: nextErrs,
        retryCount: this.data.retryCount,
        notice: buildExplainNotice(pr)
      };
      this.setData({ errs: nextErrs });
      wx.showModal({
        title: '回去再看一遍',
        content: '这道题反复卡住，说明那一块还没通。我们回去重看讲解，不给你答案。',
        showCancel: false,
        confirmText: '去看讲解',
        success: () => {
          wx.redirectTo({ url: '/pages/explain/explain?redo=1' });
        }
      });
      return;
    }

    // 第一次只提示方向，第二次才给具体提示
    this.setData({
      errs: nextErrs,
      retryCount: this.data.retryCount + 1,
      passed: false,
      showDemo: true,
      pointResult: pr,
      feedback: count === 1
        ? '✗ 还没说到关键处，再想想。'
        : '✗ 还差一点。',
      hint: count >= 2 ? (result.hint || '') : ''
    });
  },

  onNext() {
    const next = this.data.qIndex + 1;
    if (next >= this.data.questions.length) {
      this.saveRecord();
      this.setData({ allDone: true });
      return;
    }
    this.setData(Object.assign({
      qIndex: next,
      answer: '',
      feedback: '',
      passed: false,
      hint: '',
      showDemo: false,
      pointResult: null
    }, pointMeta(this.data.questions[next] || {})));
  },

  saveRecord() {
    app.globalData.recallResume = null;
    const session = app.globalData.session || {};
    store.addAsync({
      subject: session.subject,
      questionId: session.questionId || '',
      topicId: session.topicId || '',
      question: session.question,
      stuck: session.stuck,
      retryCount: this.data.retryCount,
      total: this.data.questions.length,
      time: Date.now(),
      answers: this.data.answers
    });
  },

  onRestart() {
    app.globalData.recallResume = null;
    app.globalData.session = null;
    wx.reLaunch({ url: '/pages/index/index' });
  },

  onHistory() {
    wx.reLaunch({ url: '/pages/history/history' });
  }
});
