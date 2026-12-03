// cloudfunctions/record/index.js
// 学习记录：写入、查询、清空（按 openid 隔离）
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();

  if (event.type === 'record.add') return add(OPENID, event.record);
  if (event.type === 'record.list') return list(OPENID);
  if (event.type === 'record.clear') return clear(OPENID);
  if (event.type === 'record.saveAll') return saveAll(OPENID, event.records);
  return { error: 'unknown type: ' + event.type };
};

async function add(openid, record) {
  if (!record) return { error: 'record required' };
  const doc = Object.assign({}, record, {
    _openid: openid,
    time: record.time || Date.now()
  });
  const res = await db.collection('records').add({ data: doc });
  return { ok: true, id: res._id };
}

async function list(openid) {
  const res = await db.collection('records')
    .where({ _openid: openid })
    .orderBy('time', 'desc')
    .limit(50)
    .get();
  return { records: res.data };
}

// 整表替换：按知识点清空后，前端会把筛选后的记录整体同步上来
async function saveAll(openid, records) {
  if (!Array.isArray(records)) return { error: 'records required' };
  await clear(openid);
  const list = records.slice(0, 50).map((r) => {
    const doc = Object.assign({}, r);
    // 云端记录自带 _id/_openid，重新写入时不能带 _id
    delete doc._id;
    delete doc._openid;
    doc._openid = openid;
    doc.time = doc.time || Date.now();
    return doc;
  });
  await Promise.all(list.map((doc) => db.collection('records').add({ data: doc })));
  return { ok: true, count: list.length };
}

async function clear(openid) {
  // 云数据库不支持按条件批量删除，这里分批删，最多处理 500 条
  let removed = 0;
  for (let i = 0; i < 5; i++) {
    const res = await db.collection('records')
      .where({ _openid: openid })
      .limit(100)
      .get();
    if (!res.data.length) break;
    await Promise.all(res.data.map((r) => db.collection('records').doc(r._id).remove()));
    removed += res.data.length;
  }
  return { ok: true, removed };
}
