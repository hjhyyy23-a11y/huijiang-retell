// utils/store.js
// 学习记录：本地始终存一份（断网可用）；aiMode='real' 时同步到云端

const KEY = 'wentui_records';

function cloudOn() {
  const app = getApp();
  return !!(wx.cloud && app && app.globalData && app.globalData.aiMode === 'real');
}

function list() {
  return wx.getStorageSync(KEY) || [];
}

function add(record) {
  const records = list();
  records.unshift(record);
  // 只保留最近 50 条，避免本地存储无限增长
  wx.setStorageSync(KEY, records.slice(0, 50));
}

function save(records) {
  wx.setStorageSync(KEY, (records || []).slice(0, 50));
}

function clear() {
  wx.removeStorageSync(KEY);
}

/* ---------------- 云同步 ---------------- */

function addAsync(record) {
  add(record);
  if (!cloudOn()) return Promise.resolve(false);
  return wx.cloud
    .callFunction({ name: 'record', data: { type: 'record.add', record } })
    .then(() => true)
    .catch((e) => {
      console.warn('[回讲] 记录上传失败，仅保留本地：', e);
      return false;
    });
}

function listAsync() {
  if (!cloudOn()) return Promise.resolve(list());
  return wx.cloud
    .callFunction({ name: 'record', data: { type: 'record.list' } })
    .then((res) => {
      const arr = (res && res.result && res.result.records) || [];
      return arr.length ? arr : list();
    })
    .catch(() => list());
}

function clearAsync() {
  clear();
  if (!cloudOn()) return Promise.resolve(false);
  return wx.cloud
    .callFunction({ name: 'record', data: { type: 'record.clear' } })
    .then(() => true)
    .catch(() => false);
}

function saveAsync(records) {
  save(records);
  if (!cloudOn()) return Promise.resolve(false);
  return wx.cloud
    .callFunction({ name: 'record', data: { type: 'record.saveAll', records: records || [] } })
    .then(() => true)
    .catch(() => false);
}

module.exports = {
  list,
  add,
  clear,
  save,
  addAsync,
  listAsync,
  clearAsync,
  saveAsync
};
