// 教师看板：查看班级学情（卡点统计、重试分布、需关注学生）
// 班级区为演示数据；「本机真实记录」区来自这台设备上的真实学习记录
// 云开发上线后，班级区替换为云端 records 聚合

const store = require('../../utils/store.js');
const topicCards = require('../../data/topic-cards.js');

const MOCK_CLASS = [
  { student: 'S01', topic: '导数的应用', stuck: '求极值', retryCount: 1 },
  { student: 'S02', topic: '函数的定义域', stuck: '抽象函数定义域', retryCount: 3 },
  { student: 'S03', topic: '立体几何', stuck: '建系找点坐标', retryCount: 2 },
  { student: 'S04', topic: '导数的应用', stuck: '求极值', retryCount: 0 },
  { student: 'S05', topic: '三角函数', stuck: '三角恒等变换', retryCount: 1 },
  { student: 'S06', topic: '立体几何', stuck: '建系找点坐标', retryCount: 4 },
  { student: 'S07', topic: '数列', stuck: '数列求和', retryCount: 2 },
  { student: 'S08', topic: '导数的应用', stuck: '求极值', retryCount: 0 },
  { student: 'S09', topic: '函数的定义域', stuck: '抽象函数定义域', retryCount: 1 },
  { student: 'S10', topic: '对数运算', stuck: '对数运算性质', retryCount: 2 },
  { student: 'S11', topic: '立体几何', stuck: '建系找点坐标', retryCount: 3 },
  { student: 'S12', topic: '三角函数', stuck: '三角恒等变换', retryCount: 0 },
  { student: 'S13', topic: '导数的应用', stuck: '求极值', retryCount: 1 },
  { student: 'S14', topic: '解析几何', stuck: '直线与圆', retryCount: 2 },
  { student: 'S15', topic: '数列', stuck: '数列求和', retryCount: 1 },
  { student: 'S16', topic: '函数的定义域', stuck: '抽象函数定义域', retryCount: 0 },
  { student: 'S17', topic: '立体几何', stuck: '建系找点坐标', retryCount: 2 },
  { student: 'S18', topic: '不等式', stuck: '均值不等式', retryCount: 3 },
  { student: 'S19', topic: '导数的应用', stuck: '求极值', retryCount: 2 },
  { student: 'S20', topic: '三角函数', stuck: '三角恒等变换', retryCount: 1 },
  { student: 'S21', topic: '对数运算', stuck: '对数运算性质', retryCount: 0 },
  { student: 'S22', topic: '立体几何', stuck: '建系找点坐标', retryCount: 5 },
  { student: 'S23', topic: '解析几何', stuck: '直线与圆', retryCount: 1 },
  { student: 'S24', topic: '导数的应用', stuck: '求极值', retryCount: 0 },
  { student: 'S25', topic: '数列', stuck: '数列求和', retryCount: 2 },
  { student: 'S26', topic: '函数的定义域', stuck: '抽象函数定义域', retryCount: 2 },
  { student: 'S27', topic: '立体几何', stuck: '建系找点坐标', retryCount: 1 },
  { student: 'S28', topic: '三角函数', stuck: '三角恒等变换', retryCount: 2 },
  { student: 'S29', topic: '不等式', stuck: '均值不等式', retryCount: 1 },
  { student: 'S30', topic: '导数的应用', stuck: '求极值', retryCount: 3 }
];

Page({
  data: {
    modeLabel: '',
    modeClass: 'mock',
    code: '',
    loaded: false,
    stats: null,
    realStats: null
  },

  onLoad() {
    const app = getApp();
    this.setData({
      modeLabel: app.getModeLabel(),
      modeClass: app.getModeClass(),
      realStats: buildRealStats(store.list())
    });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value });
  },

  // 演示：输入任意非空分享码即可查看模拟班级学情
  onView() {
    if (!this.data.code.trim()) {
      wx.showToast({ title: '请输入班级分享码', icon: 'none' });
      return;
    }
    this.setData({ loaded: true, stats: buildClassStats(MOCK_CLASS) });
    wx.showToast({ title: '已加载班级学情（演示数据）', icon: 'none' });
  },

  onBack() {
    wx.navigateBack();
  }
});

// 本机真实记录聚合：题目知识点用 topicId 精确映射，不是模拟
function buildRealStats(records) {
  const list = (records || []).filter(Boolean);
  if (!list.length) return null;

  const stuckMap = {};
  const topicSet = new Set();
  let retrySum = 0;
  let firstTry = 0;

  list.forEach((r) => {
    const rc = r.retryCount != null ? r.retryCount : (r.retry || 0);
    retrySum += rc;
    if (rc === 0) firstTry++;
    const sk = r.stuck || '未标注卡点';
    stuckMap[sk] = (stuckMap[sk] || 0) + 1;
    const card = r.topicId && topicCards[r.topicId];
    topicSet.add(card ? card.title : (r.topic || '未标注知识点'));
  });

  const stuckBars = Object.keys(stuckMap)
    .map((k) => ({ label: k, count: stuckMap[k] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const max = Math.max(1, ...stuckBars.map((b) => b.count));
  stuckBars.forEach((b) => { b.pct = Math.round(b.count / max * 100); });

  return {
    total: list.length,
    avgRetry: (retrySum / list.length).toFixed(1),
    firstTryRate: Math.round(firstTry / list.length * 100),
    topicCount: topicSet.size,
    stuckBars
  };
}

// 班级学情聚合
function buildClassStats(list) {
  const students = new Set();
  let retrySum = 0, firstTry = 0;
  const stuckMap = {};
  const topicMap = {};
  const needAttention = [];

  list.forEach((r) => {
    students.add(r.student);
    retrySum += r.retryCount;
    if (r.retryCount === 0) firstTry++;
    const sk = r.stuck || '未标注卡点';
    stuckMap[sk] = (stuckMap[sk] || 0) + 1;
    if (!topicMap[r.topic]) topicMap[r.topic] = { topic: r.topic, count: 0, retry: 0 };
    topicMap[r.topic].count++;
    topicMap[r.topic].retry += r.retryCount;
    if (r.retryCount >= 3) needAttention.push({ student: r.student, topic: r.topic, retryCount: r.retryCount });
  });

  const total = list.length;
  const studentCount = students.size;
  const avgRetry = total ? (retrySum / total).toFixed(1) : '0.0';
  const firstTryRate = total ? Math.round(firstTry / total * 100) : 0;

  // 高频卡点 Top6
  const stuckBars = Object.keys(stuckMap)
    .map((k) => ({ label: k, count: stuckMap[k] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const maxStuck = Math.max(1, ...stuckBars.map((b) => b.count));
  stuckBars.forEach((b) => { b.pct = Math.round(b.count / maxStuck * 100); });

  // 知识点练习量分布
  const topicBars = Object.keys(topicMap).map((k) => {
    const t = topicMap[k];
    return { topic: t.topic, count: t.count, avgRetry: (t.retry / t.count).toFixed(1) };
  }).sort((a, b) => b.count - a.count);
  const maxTopic = Math.max(1, ...topicBars.map((b) => b.count));
  topicBars.forEach((b) => { b.pct = Math.round(b.count / maxTopic * 100); });

  // 需关注学生按重试降序
  needAttention.sort((a, b) => b.retryCount - a.retryCount);

  return { studentCount, total, avgRetry, firstTryRate, stuckBars, topicBars, needAttention };
}
