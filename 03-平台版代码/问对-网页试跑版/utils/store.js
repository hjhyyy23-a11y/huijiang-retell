// utils/store.js
// 学习记录：仅本地存储（平台版不含云能力，真模型见 01 正式版）

const KEY = 'wentao_records';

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

module.exports = {
  list,
  add,
  clear,
  save
};
