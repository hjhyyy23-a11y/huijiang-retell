// cloudfunctions/question/index.js
// 题库服务：取单元、取单题、客观题判分
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 归一化：去空格、统一负号与全角数字
function norm(s) {
  return String(s == null ? '' : s)
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248));
}

exports.main = async (event) => {
  const type = event.type;

  if (type === 'unit.get') return unitGet(event);
  if (type === 'question.get') return questionGet(event);
  if (type === 'grade') return grade(event);
  return { error: 'unknown type: ' + type };
};

// 按知识点取一个单元（一个 topic = 一个单元）
async function unitGet(event) {
  const unitId = event.unitId;
  if (!unitId) return { error: 'unitId required' };

  const res = await db
    .collection('questions')
    .where({ topicId: unitId })
    .orderBy('_id', 'asc')
    .limit(Math.min(event.limit || 8, 20))
    .get();

  let name = unitId;
  let chapter = '';
  const t = await fetchTopicName(unitId);
  if (t) {
    name = t.name || name;
    chapter = t.chapter || '';
  }

  return {
    unitId,
    name,
    chapter,
    questions: res.data.map((q) => ({
      id: q._id,
      stem: q.prompt,
      type: q.type,
      difficulty: q.difficulty,
      options: q.choices || []
    }))
  };
}

// 取一条题目：优先按 _id；导入时若 _id 是系统生成值，再按业务 id 字段兜底
async function fetchQuestion(id) {
  try {
    const res = await db.collection('questions').doc(id).get();
    if (res && res.data) return res.data;
  } catch (e) {
    // 落到 id 字段查询
  }
  const res = await db.collection('questions').where({ id }).limit(1).get();
  return res.data[0] || null;
}

// 取知识点名称，同样兼容 _id 不等于 topicId 的情况
async function fetchTopicName(unitId) {
  try {
    const t = await db.collection('topics').doc(unitId).get();
    if (t && t.data) return t.data;
  } catch (e) {
    // 落到 id 字段查询
  }
  const res = await db.collection('topics').where({ id: unitId }).limit(1).get();
  return res.data[0] || null;
}

// 取单题（不含答案，答案只在服务端判分时使用）
async function questionGet(event) {
  if (!event.id) return { error: 'id required' };
  const q = await fetchQuestion(event.id);
  if (!q) return { error: 'question not found' };
  return {
    id: q._id,
    questionId: q.id,
    topicId: q.topicId,
    stem: q.prompt,
    type: q.type,
    difficulty: q.difficulty,
    options: q.choices || [],
    explanation: q.explanation || ''
  };
}

// 客观题判分：不返回标准答案，只返回对错
async function grade(event) {
  if (!event.id) return { error: 'id required' };
  const q = await fetchQuestion(event.id);
  if (!q) return { error: 'question not found' };

  if (q.type === 'self') {
    return { correct: null, hint: '自评题不自动判分' };
  }

  let correct = false;
  if (q.type === 'short' && Array.isArray(q.accept) && q.accept.length) {
    const a = norm(event.answer);
    correct = q.accept.some((x) => norm(x) === a);
  } else {
    correct = norm(event.answer) === norm(q.answer);
  }

  return { correct, type: q.type };
}
