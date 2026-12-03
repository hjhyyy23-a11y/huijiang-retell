/* 全库校验：node tools/validate.js
 * 输出 data/verification-report.json，列出无 verify、无法求值、答案不一致等问题。
 */
const path = require('path');
const fs = require('fs');
const E = require(path.join(__dirname, '..', 'diagnose', 'engine.js'));

const dir = path.join(__dirname, '..', 'data');
const data = {
  topics: JSON.parse(fs.readFileSync(path.join(dir, 'topics.json'), 'utf8')),
  dependencies: JSON.parse(fs.readFileSync(path.join(dir, 'dependencies.json'), 'utf8')),
  questions: JSON.parse(fs.readFileSync(path.join(dir, 'questions.json'), 'utf8'))
};

const vr = E.validateData(data);
const noVerify = [];
const unsupported = [];
const mismatched = [];
data.questions.forEach((q) => {
  if (q.type !== 'numeric') return;
  if (!q.verify) { noVerify.push(q.id); return; }
  try {
    const v = E.evaluate(q.verify);
    const parts = E.normalizeText(q.answer).split(',').filter(Boolean);
    const vals = Array.isArray(v) ? v : [v];
    const ok = parts.length === vals.length && parts.every((p, i) => {
      const n = (function () {
        try { return E.evaluate(E.normalizeText(p).replace(/√(\d+)/g, 'sqrt($1)')); } catch (e) { return null; }
      })();
      return n !== null && Math.abs(n - vals[i]) <= 1e-9;
    });
    if (!ok) mismatched.push({ id: q.id, answer: q.answer, verify: q.verify });
  } catch (e) {
    unsupported.push({ id: q.id, verify: q.verify, error: e.message });
  }
});

const report = {
  version: new Date().toISOString(),
  stats: vr.stats,
  errors: vr.errors,
  warnings: vr.warnings,
  verify: {
    numeric: data.questions.filter((q) => q.type === 'numeric').length,
    withVerify: data.questions.filter((q) => q.type === 'numeric' && q.verify).length,
    noVerify: noVerify,
    unsupported: unsupported,
    mismatched: mismatched
  },
  choices: {
    total: data.questions.filter((q) => q.type === 'choice').length,
    withoutChoices: data.questions.filter((q) => q.type === 'choice' && (!q.choices || q.choices.length < 2)).map((q) => q.id)
  }
};

fs.writeFileSync(path.join(dir, 'verification-report.json'), JSON.stringify(report, null, 1) + '\n', 'utf8');

console.log('知识点 ' + vr.stats.topics + '，章 ' + vr.stats.chapters + '，先修 ' + vr.stats.dependencies + '，题 ' + vr.stats.questions);
console.log('错误 ' + vr.errors.length + '，警告 ' + vr.warnings.length);
console.log('数值题 ' + report.verify.numeric + '，有 verify ' + report.verify.withVerify +
  '，无 verify ' + noVerify.length + '，无法求值 ' + unsupported.length + '，答案不一致 ' + mismatched.length);
console.log('选择题 ' + report.choices.total + '，缺选项 ' + report.choices.withoutChoices.length);
if (vr.errors.length) {
  console.error('\n错误明细：');
  vr.errors.slice(0, 20).forEach((e) => console.error('  - ' + e));
}
process.exit(vr.errors.length ? 1 : 0);
