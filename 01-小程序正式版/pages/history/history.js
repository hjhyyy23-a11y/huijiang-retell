const store = require('../../utils/store.js');
const topicCards = require('../../data/topic-cards.js');

Page({
  data: {
    modeLabel: '',
    modeClass: 'mock',
    records: [],
    stats: null,
    expandedIdx: -1,
    topicGroups: [],
    showTopicPicker: false
  },

  onShow() {
    const app = getApp();
    this.setData({ modeLabel: app.getModeLabel(), modeClass: app.getModeClass() });
    store.listAsync().then((records) => {
      this.setData({
        records: records.map(formatTime),
        stats: buildStats(records),
        expandedIdx: -1,
        topicGroups: buildTopicGroups(records),
        showTopicPicker: false
      });
    });
  },

  toggleRec(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    this.setData({ expandedIdx: this.data.expandedIdx === idx ? -1 : idx });
  },

  toggleTopicPicker() {
    this.setData({ showTopicPicker: !this.data.showTopicPicker });
  },

  onClear() {
    wx.showModal({
      title: '清空全部记录',
      content: '确定要清空全部学习记录吗？此操作不可恢复。',
      confirmText: '全部清空',
      confirmColor: '#e54d42',
      success: (res) => {
        if (res.confirm) {
          wx.showModal({
            title: '再次确认',
            content: '真的要清空全部记录吗？',
            confirmText: '是，全部删',
            confirmColor: '#e54d42',
            success: (r2) => {
              if (r2.confirm) {
                store.clearAsync().then(() => {
                  this.setData({ records: [], topicGroups: [], stats: null, showTopicPicker: false });
                  wx.showToast({ title: '已清空', icon: 'success' });
                });
              }
            }
          });
        }
      }
    });
  },

  // 记录页可能是 reLaunch 进来的（没有系统返回），给一个明确的回首页出口
  onHome() {
    wx.reLaunch({ url: '/pages/index/index' });
  },

  onClearByTopic(e) {
    const tid = e.currentTarget.dataset.tid;
    const name = e.currentTarget.dataset.name;
    wx.showModal({
      title: '清空该知识点',
      content: '确定要清空知识点「' + name + '」的所有练习记录吗？',
      confirmText: '清空',
      confirmColor: '#e54d42',
      success: (res) => {
        if (res.confirm) {
          store.listAsync().then((records) => {
            const filtered = records.filter((r) => (r.topicId || '') !== tid);
            store.saveAsync(filtered).then(() => {
              this.setData({
                records: filtered.map(formatTime),
                stats: buildStats(filtered),
                topicGroups: buildTopicGroups(filtered),
                showTopicPicker: filtered.length > 0
              });
              wx.showToast({ title: '已清空', icon: 'success' });
            });
          });
        }
      }
    });
  }
});

function formatTime(r) {
  const d = new Date(r.time);
  const hh = d.getHours() < 10 ? '0' + d.getHours() : d.getHours();
  const mm = d.getMinutes() < 10 ? '0' + d.getMinutes() : d.getMinutes();
  const timeText = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hh + ':' + mm;
  return Object.assign({}, r, { timeText });
}

// 学情统计：聚合计数 + 算条形图百分比，纯前端不依赖图表库
function buildStats(records) {
  if (!records || !records.length) return null;
  const total = records.length;
  let retrySum = 0, firstTry = 0;
  const stuckMap = {};
  const topicMap = {};
  records.forEach((r) => {
    const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
    retrySum += retry;
    if (retry === 0) firstTry++;
    // 诊断答对的记录不算卡点，避免「高频卡点」被答对的题刷成「未标注」
    if (!(r.source === 'diagnose' && r.correct)) {
      const key = (r.stuck || '').trim() || '未标注卡点';
      stuckMap[key] = (stuckMap[key] || 0) + 1;
    }
    // 按知识点聚合重试次数：找出最费劲的章节
    const card = r.topicId && topicCards[r.topicId];
    const tname = card ? card.title : (r.topic || '').trim();
    if (tname) {
      if (!topicMap[tname]) topicMap[tname] = { retry: 0, times: 0 };
      topicMap[tname].retry += retry;
      topicMap[tname].times += 1;
    }
  });
  const avgRetry = (retrySum / total).toFixed(1);
  const firstTryRate = Math.round(firstTry / total * 100);

  // 高频卡点 Top5 条形图
  const stuckBars = Object.keys(stuckMap)
    .map((k) => ({ label: k, count: stuckMap[k] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const maxStuck = Math.max(1, ...stuckBars.map((b) => b.count));
  stuckBars.forEach((b) => { b.pct = Math.round(b.count / maxStuck * 100); });

  // 最近 8 次练习的重试次数条形图
  const retryBars = records.slice(0, 8).map((r) => {
    const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
    const q = (r.question || '').replace(/\s/g, '');
    return {
      label: q.length > 10 ? q.slice(0, 10) + '…' : (q || '无题'),
      count: retry
    };
  });
  const maxRetry = Math.max(1, ...retryBars.map((b) => b.count));
  retryBars.forEach((b) => { b.pct = Math.round(b.count / maxRetry * 100); });

  // 最费劲的知识点 Top5（按累计重试次数）
  const topicBars = Object.keys(topicMap)
    .map((k) => ({ label: k, count: topicMap[k].retry, times: topicMap[k].times }))
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const maxTopic = Math.max(1, ...topicBars.map((b) => b.count));
  topicBars.forEach((b) => { b.pct = Math.round(b.count / maxTopic * 100); });

  return { total, avgRetry, firstTryRate, stuckBars, retryBars, topicBars };
}

// 构建按知识点分组的记录统计（用于「按知识点清空」列表）
function buildTopicGroups(records) {
  const map = {};
  (records || []).forEach((r) => {
    const tid = r.topicId || '';
    if (!tid) return;
    const name = (topicCards[tid] && topicCards[tid].title) || r.topic || tid;
    const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
    if (!map[tid]) map[tid] = { tid, name, retry: 0, count: 0 };
    map[tid].retry += retry;
    map[tid].count += 1;
  });
  return Object.keys(map)
    .map((k) => map[k])
    .sort((a, b) => b.retry - a.retry);
}
