// cloudfunctions/ocrQuestion/index.js
// 拍照识题：接收云存储 fileID，调微信 OCR 识别印刷体文字
// 状态：代码已完成，尚未部署验证（当前账号未实名认证，云环境不可用）
// 依赖：config.json 已声明 ocr.printedText 云调用权限；小程序需已认证
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 把 OCR 的零散 item 合并成题目文本（按行拼接，去掉空行）
function mergeText(items) {
  return (items || [])
    .map((it) => String(it.text || '').trim())
    .filter((t) => t)
    .join('\n');
}

exports.main = async (event) => {
  const fileID = event && event.fileID;
  if (!fileID) {
    return { ok: false, err: '缺少 fileID' };
  }

  try {
    // fileID 不是 HTTP 地址，OCR 只接受可下载的图片 URL，先换临时链接
    const urlRes = await cloud.getTempFileURL({ fileList: [fileID] });
    const file = urlRes && urlRes.fileList && urlRes.fileList[0];
    if (file && file.status !== undefined && file.status !== 0) {
      return { ok: false, err: file.errMsg || '图片读取失败，请重新上传' };
    }
    const imgUrl = file && file.tempFileURL;
    if (!imgUrl) {
      return { ok: false, err: '图片地址获取失败，请重新上传' };
    }

    // 微信云调用 OCR（印刷体）
    const res = await cloud.openapi.ocr.printedText({ imgUrl: imgUrl });
    if (res && res.errCode && res.errCode !== 0) {
      return { ok: false, err: res.errMsg || ('识别失败（' + res.errCode + '）') };
    }
    const text = mergeText(res && res.items);
    if (!text) {
      return { ok: false, err: '未识别到文字，请拍清楚一点' };
    }
    return { ok: true, text: text };
  } catch (e) {
    return { ok: false, err: (e && (e.errMsg || e.message)) || '识别失败' };
  }
};
