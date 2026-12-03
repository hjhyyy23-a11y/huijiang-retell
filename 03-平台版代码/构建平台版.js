// 构建平台版（数据内联，单文件无 require），跑完保留产物、脚本删除
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '问对-网页试跑版');
const OUT = path.join(__dirname, '_平台版构建');

function read(p) { return fs.readFileSync(path.join(SRC, p), 'utf8'); }
function ensure(dir) { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); }

ensure(path.join(OUT, 'pages', 'index'));
ensure(path.join(OUT, 'pages', 'topics'));

// 1. 原样复制的文件
fs.writeFileSync(path.join(OUT, 'app.js'), read('app.js'));
fs.writeFileSync(path.join(OUT, 'app.wxss'), read('app.wxss'));
fs.writeFileSync(path.join(OUT, 'pages', 'index', 'index.wxml'), read('pages/index/index.wxml'));
fs.writeFileSync(path.join(OUT, 'pages', 'index', 'index.wxss'), read('pages/index/index.wxss'));
fs.writeFileSync(path.join(OUT, 'pages', 'index', 'index.json'), read('pages/index/index.json'));
fs.writeFileSync(path.join(OUT, 'pages', 'topics', 'topics.wxml'), read('pages/topics/topics.wxml'));
fs.writeFileSync(path.join(OUT, 'pages', 'topics', 'topics.wxss'), read('pages/topics/topics.wxss'));
fs.writeFileSync(path.join(OUT, 'pages', 'topics', 'topics.json'), read('pages/topics/topics.json'));

// 2. app.json：去掉 teacher 页面（平台项目里没有该页面）
const appJson = JSON.parse(read('app.json'));
appJson.pages = appJson.pages.filter(function (p) { return p !== 'pages/teacher/teacher'; });
fs.writeFileSync(path.join(OUT, 'app.json'), JSON.stringify(appJson, null, 2));

// 3. index.js：把三个数据模块用 IIFE 内联
const wrap = function (rel) {
  return '(function () {\n  var module = { exports: {} };\n' + read(rel) + '\n  return module.exports;\n})()';
};

let idx = read('pages/index/index.js');
const before = idx;

// 替换 require 行为内联常量
idx = idx.replace(
  "const { matchCard } = require('../../data/knowledge-cards.js');",
  'const __KB = ' + wrap('data/knowledge-cards.js') + ';\nconst { matchCard } = __KB;'
);
idx = idx.replace(
  "const topicCards = require('../../data/topic-cards.js');",
  'const topicCards = ' + wrap('data/topic-cards.js') + ';'
);
idx = idx.replace(
  "const bank = require('../../data/question-bank.js');",
  'const bank = ' + wrap('data/question-bank.js') + ';'
);
idx = idx.replace(
  "const recallJudge = require('../../utils/recall-judge.js');",
  'const recallJudge = ' + wrap('utils/recall-judge.js') + ';'
);
// 教师页跳转已在源文件里改为 showToast（平台没有该页面），构建时无需再替换

if (before === idx) throw new Error('require 替换未生效');
if (/require\(/.test(idx)) throw new Error('仍有未替换的 require');

fs.writeFileSync(path.join(OUT, 'pages', 'index', 'index.js'), idx);

// 3.1 topics.js：诊断页同样内联数据、引擎和本地记录模块
let topics = read('pages/topics/topics.js');
topics = topics.replace(
  "const bank = require('../../data/diagnose-bank.js');",
  'const bank = ' + wrap('data/diagnose-bank.js') + ';'
);
topics = topics.replace(
  "const E = require('../../utils/diagnose-engine.js');",
  'const E = ' + wrap('utils/diagnose-engine.js') + ';'
);
topics = topics.replace(
  "const store = require('../../utils/store.js');",
  'const store = ' + wrap('utils/store.js') + ';'
);
if (/require\(/.test(topics)) throw new Error('topics.js 仍有未替换的 require');
fs.writeFileSync(path.join(OUT, 'pages', 'topics', 'topics.js'), topics);

// 4. 同步到 03 根目录：平台上传读取根目录的 app.* 与 pages/
(function sync(src, dst) {
  if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true });
  fs.readdirSync(src).forEach(function (n) {
    const s = path.join(src, n);
    const d = path.join(dst, n);
    if (fs.statSync(s).isDirectory()) sync(s, d);
    else fs.copyFileSync(s, d);
  });
})(OUT, __dirname);

// 5. 体积报告
const files = [];
(function walk(d, base) {
  fs.readdirSync(d).forEach(function (n) {
    const fp = path.join(d, n);
    if (fs.statSync(fp).isDirectory()) return walk(fp, base);
    files.push({ name: path.relative(base, fp).replace(/\\/g, '/'), kb: +(fs.statSync(fp).size / 1024).toFixed(1) });
  });
})(OUT, OUT);

console.log('构建完成：');
files.forEach(function (f) { console.log('  ' + f.kb + ' KB\t' + f.name); });
console.log('合计 ' + files.reduce(function (s, f) { return s + f.kb; }, 0).toFixed(1) + ' KB');
