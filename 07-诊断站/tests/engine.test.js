/* 引擎单元测试：node tests/engine.test.js */
const path = require('path');
const fs = require('fs');
const E = require(path.join(__dirname, '..', 'diagnose', 'engine.js'));

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass += 1; return; }
  fail += 1;
  console.error('× ' + name + (extra ? '  →  ' + extra : ''));
}
function eq(name, a, b) { ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

/* ---------------- 构造小数据集 ---------------- */
function topic(id, name, chapter, section, grade) {
  return {
    id, name, domain: '测试', grade, semester: '上', chapter, section,
    type: 'procedural', description: name,
    mastery_criteria: ['能算', '能说'],
    diagnostic_question: { question: name + ' 第1题', answer: '1' },
    external: false, standards: [], root_reason: ''
  };
}
const topics = [
  topic('t1', '基础 A', '高一 第一章 测试章 1.1', '1.1', 10),
  topic('t2', '进阶 A', '高一 第一章 测试章 1.1', '1.1', 10),
  topic('t3', '进阶 B', '高一 第一章 测试章 1.1', '1.1', 10),
  topic('t4', '同章补点', '高一 第一章 测试章 1.2', '1.2', 10),
  topic('t5', '跨章依赖', '高一 第一章 测试章 1.2', '1.2', 10),
  topic('t6', '初中基础', '九上 第一章 旧章 1.1', '1.1', 9)
];
const questions = [];
topics.forEach((t, i) => {
  for (let n = 1; n <= 4; n++) {
    const type = n === 4 ? 'choice' : 'numeric';
    const q = {
      id: t.id + '_q' + n, topicId: t.id,
      difficulty: n <= 2 ? 'basic' : (n === 3 ? 'standard' : 'advanced'),
      type, prompt: t.name + ' 第' + n + '题', answer: type === 'choice' ? 'B' : String(n),
      explanation: '解析 ' + n
    };
    if (type === 'choice') {
      q.choices = [{ key: 'A', text: '错 1' }, { key: 'B', text: '对 ' + n }, { key: 'C', text: '错 3' }];
    }
    questions.push(q);
  }
});
const dependencies = [
  { topicId: 't2', prerequisiteId: 't1', strength: 'hard', reason: 't2 需要 t1' },
  { topicId: 't3', prerequisiteId: 't2', strength: 'hard', reason: 't3 需要 t2' },
  { topicId: 't4', prerequisiteId: 't1', strength: 'soft', reason: 't4 软依赖 t1' },
  { topicId: 't5', prerequisiteId: 't6', strength: 'hard', reason: '跨章依赖' }
];
const data = { topics, questions, dependencies };
const index = E.buildIndex(data);

function fresh(targets, limit, seed) {
  return E.createSession(index, { targets, limit: limit || 30, seed: seed || 'seed-1' });
}
function right(s) {
  const item = E.currentItem(index, s);
  return E.submit(index, s, item.question.answer).session;
}
function wrong(s) {
  const item = E.currentItem(index, s);
  const bad = item.question.type === 'choice' ? 'A' : '999';
  return E.submit(index, s, bad);
}

/* ---------------- 基础 ---------------- */
eq('sha256("abc")', E.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
eq('sha256("")', E.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
ok('evaluate 四则', E.evaluate('1+2*3') === 7, String(E.evaluate('1+2*3')));
ok('evaluate 整除', E.evaluate('8//3') === 2);
ok('evaluate 幂', E.evaluate('2**3**2') === 512);
ok('evaluate 数组', JSON.stringify(E.evaluate('[1/2, -9/2]')) === '[0.5,-4.5]');
ok('evaluate Fraction', Math.abs(E.evaluate('Fraction(5,2)-2') - 0.5) < 1e-12);
let rejected = false;
try { E.evaluate('require("fs")'); } catch (e) { rejected = true; }
ok('evaluate 拒绝危险表达式', rejected);
rejected = false;
try { E.evaluate('Math.max(1,2)'); } catch (e) { rejected = true; }
ok('evaluate 拒绝属性访问', rejected);

ok('数值多答案', E.checkAnswer(questions[0], '1').correct === true);
ok('数值多答案错误', E.checkAnswer(questions[0], '2').correct === false);
const qMulti = { type: 'numeric', answer: '7，40' };
ok('逗号分隔多答案', E.checkAnswer(qMulti, '7,40').correct === true);
ok('全角逗号多答案', E.checkAnswer(qMulti, '7，40').correct === true);
ok('分数等价', E.checkAnswer({ type: 'numeric', answer: '1/2' }, '0.5').correct === true);
ok('选择题字母', E.checkAnswer(questions[3], 'B').correct === true);
ok('选择题文字', E.checkAnswer(questions[3], '对 4').correct === true);

ok('章键去掉节号', E.chapterKeyOf(topics[0]) === '高一 第一章 测试章', E.chapterKeyOf(topics[0]));
ok('学段', E.stageOfGrade(3) === 'p' && E.stageOfGrade(8) === 'j' && E.stageOfGrade(11) === 'h');

/* ---------------- 判定规则 ---------------- */
let s = fresh(['t2']);
s = right(s); s = right(s); s = right(s);
eq('3 题全对 → 已掌握', E.statusOf(s, 't2'), 'mastered');
eq('掌握向上推断 t1', E.statusOf(s, 't1'), 'mastered');
ok('t1 记为推断', s.inferred.t1 === true);

s = fresh(['t1']);
s = wrong(s).session; s = right(s); s = right(s);
eq('错一次后全对 → 不稳', E.statusOf(s, 't1'), 'shaky');

s = fresh(['t1']);
s = wrong(s).session; s = right(s); s = wrong(s).session;
eq('非连续两次错、最后一题错 → 薄弱', E.statusOf(s, 't1'), 'weak');

s = fresh(['t1']);
let r = wrong(s); s = r.session;
r = wrong(s); s = r.session;
eq('连错 2 题当场判不会', E.statusOf(s, 't1'), 'weak');
eq('连错 2 题后不再问第 3 题', (s.attempts.t1 || []).length, 2);

/* 题量上限 */
s = fresh(topics.map(t => t.id), 8, 'limit-seed');
for (let i = 0; i < 20; i++) {
  if (!E.currentItem(index, s)) break;
  s = right(s);
}
eq('题量上限硬停', s.asked.length, 8);
ok('到上限后无题', E.currentItem(index, s) === null);

/* 回溯：同章 */
s = fresh(['t2']);
s = wrong(s).session; s = wrong(s).session;
ok('薄弱后回溯同章先修', s.queue.indexOf('t1') >= 0, JSON.stringify(s.queue));
ok('回溯记录存在', s.backtracks.length === 1);

/* 回溯：跨章不入栈 */
s = fresh(['t5']);
s = wrong(s).session; s = wrong(s).session;
ok('跨章先修不入栈', s.queue.indexOf('t6') < 0, JSON.stringify(s.queue));
ok('没有跨章回溯记录', !s.backtracks.some(b => b.added.indexOf('t6') >= 0));

/* 学习路径按年级升序 */
s = fresh(['t5']);
s = wrong(s).session; s = wrong(s).session;
s = right(s);
s = right(s); s = right(s);
const summary = E.summary(index, s);
ok('学习路径至少一项', summary.learningPath.length > 0);
let sorted = true;
for (let i = 1; i < summary.learningPath.length; i++) {
  if (summary.learningPath[i].grade < summary.learningPath[i - 1].grade) sorted = false;
}
ok('学习路径年级升序', sorted);

/* 选题可重放 */
const a1 = E.currentItem(index, fresh(['t1', 't2'], 16, 'abc'));
const a2 = E.currentItem(index, fresh(['t1', 't2'], 16, 'abc'));
eq('同 seed 同题', a1.question.id, a2.question.id);
const b1 = E.currentItem(index, fresh(['t1', 't2'], 16, 'xyz'));
ok('不同 seed 的抽样值不同', E.hash01('abc|t1|1') !== E.hash01('xyz|t1|1'), b1.question.id);

/* 重放 */
let src = fresh(['t2'], 16, 'replay-seed');
src = wrong(src).session;
src = right(src);
src = right(src);
src = right(src);
const snap = E.snapshot(src);
const rp = E.replay(index, snap);
ok('重放无错', !rp.error, rp.error);
eq('重放题目序列一致', rp.session.asked, src.asked);
eq('重放状态一致', rp.session.status, src.status);

/* 汇总计数 */
const sum2 = E.summary(index, src);
eq('汇总四类都有字段', Object.keys(sum2.counts).sort(), ['mastered', 'shaky', 'untested', 'weak']);

/* ---------------- 排版 ---------------- */
ok('指数上标', E.formatMath('x^2 与 a^(n-1)').indexOf('<sup>2</sup>') > 0);
ok('对数下标', E.formatMath('log_2 32').indexOf('log<sub>2</sub> 32') === 0);
ok('分数竖排', E.formatMath('等于 1/2').indexOf('class="frac"') > 0);
ok('乘号', E.formatMath('2*3').indexOf('×') > 0);
eq('网址原样保留', E.formatMath('http://127.0.0.1:8000/a/b'), 'http://127.0.0.1:8000/a/b');
ok('HTML 转义', E.formatMath('<b>x</b>').indexOf('&lt;b&gt;') >= 0);

/* ---------------- 真实数据校验 ---------------- */
const dir = path.join(__dirname, '..', 'data');
const real = {
  topics: JSON.parse(fs.readFileSync(path.join(dir, 'topics.json'), 'utf8')),
  dependencies: JSON.parse(fs.readFileSync(path.join(dir, 'dependencies.json'), 'utf8')),
  questions: JSON.parse(fs.readFileSync(path.join(dir, 'questions.json'), 'utf8'))
};
const vr = E.validateData(real);
eq('真实数据校验 0 错误', vr.errors.length, 0);
eq('真实数据题量', vr.stats.questions, 1502);

/* ---------------- 结果 ---------------- */
console.log('\n通过 ' + pass + '，失败 ' + fail);
process.exit(fail ? 1 : 0);
