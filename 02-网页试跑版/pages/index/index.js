// 回讲 ReTell · 网页试跑版（单页，本地规则，不需要联网；平台版不含云能力，真模型见 01 正式版）
// 三步：问清楚 → 讲到点 → 讲回来

const store = require('../../utils/store.js');
const recallJudge = require('../../utils/recall-judge.js');
const { matchCard } = require('../../data/knowledge-cards.js');

// 首屏减负：题库（520KB）、知识点卡（82KB）、AI 适配层（会带上知识点卡）不在启动路径 require。
// 这三者只在提交题目、进题库、看记录、调用 AI 时才用到，改成真正用到时再加载。
let _bank = null;
let _topicCards = null;
let _ai = null;
const getBank = () => (_bank || (_bank = require('../../data/question-bank.js')));
const getTopicCards = () => (_topicCards || (_topicCards = require('../../data/topic-cards.js')));
const getAI = () => (_ai || (_ai = require('../../utils/ai.js')));
const TYPE_LABEL = { choice: '选择', numeric: '填空', short: '解答', self: '自评' };
const DIFF_LABEL = { basic: '基础', standard: '标准', advanced: '进阶' };
// 延伸学习：B 站讲解视频链接；留空则「讲到点」里的整张延伸卡隐藏
const VIDEO_URL = 'https://search.bilibili.com/all?keyword=%E4%BA%8C%E6%AC%A1%E5%87%BD%E6%95%B0%20%E5%80%BC%E5%9F%9F%203%E5%88%86%E9%92%9F';

// 把「九上 第二十八章 旋转 28.1」拆成 章 / 小节
const toChapter = (ch) => String(ch || '').trim().replace(/\s+\d+\.\d+\s*$/, '');
const toSection = (ch) => {
  const m = String(ch || '').match(/(\d+\.\d+)\s*$/);
  return m ? m[1] : '';
};

function fmtTime(ts) {
  const d = new Date(ts);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getMonth() + 1 + '月' + d.getDate() + '日 ' + p(d.getHours()) + ':' + p(d.getMinutes());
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
    const key = (r.stuck || '').trim() || '未标注卡点';
    stuckMap[key] = (stuckMap[key] || 0) + 1;
    const card = r.topicId && getTopicCards()[r.topicId];
    const tname = card ? card.title : (r.topic || '').trim();
    if (tname) {
      if (!topicMap[tname]) topicMap[tname] = { retry: 0, times: 0 };
      topicMap[tname].retry += retry;
      topicMap[tname].times += 1;
    }
  });
  const avgRetry = (retrySum / total).toFixed(1);
  const firstTryRate = Math.round(firstTry / total * 100);
  const stuckBars = Object.keys(stuckMap)
    .map((k) => ({ label: k, count: stuckMap[k] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const maxStuck = Math.max(1, ...stuckBars.map((b) => b.count));
  stuckBars.forEach((b) => { b.pct = Math.round(b.count / maxStuck * 100); });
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
  const topicBars = Object.keys(topicMap)
    .map((k) => ({ label: k, count: topicMap[k].retry }))
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const maxTopic = Math.max(1, ...topicBars.map((b) => b.count));
  topicBars.forEach((b) => { b.pct = Math.round(b.count / maxTopic * 100); });
  return { total, avgRetry, firstTryRate, stuckBars, retryBars, topicBars };
}

// 按知识点分组（用于「按知识点清空」列表）
function buildTopicGroups(records) {
  const map = {};
  (records || []).forEach((r) => {
    const tid = r.topicId || '';
    if (!tid) return;
    const tp = getBank().TOPICS.find((t) => t.id === tid);
    const tc = getTopicCards()[tid];
    const name = (tp && tp.name) || (tc && tc.title) || r.topic || tid;
    const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
    if (!map[tid]) map[tid] = { tid, name, retry: 0, count: 0 };
    map[tid].retry += retry;
    map[tid].count += 1;
  });
  return Object.keys(map)
    .map((k) => map[k])
    .sort((a, b) => b.retry - a.retry);
}

// 讲解块：按卡点给不同内容
function buildBlocks(question, stuck, tid) {
  const text = (question || '') + (stuck || '');

  // 固定演示题：二次函数在闭区间上的值域（避免命中下面的 f(x) 定义域规则）
  if (isFuncDemoQuestion(question)) {
    return [
      { title: '值域到底在问什么', content: 'x 只能在 [0, 3] 里取，这段范围叫定义域。\n定义域就是 x 能取的范围。\n值域是 x 把 [0, 3] 走完时，y 能取到的所有数。\n一句话：定义域看 x，值域看 y。' },
      { title: '先配方，找到顶点', content: '先配方：x² − 2x + 3 = (x − 1)² + 2。\n配方就是把式子凑成 (x − 1)² + 2，好直接看出顶点。\n顶点是 (1, 2)，也就是 x = 1 时，y = 2。\n也能直接套公式：x = −b/(2a) = −(−2)/2 = 1。\n这里 x = −b/(2a) 求的是对称轴——图像左右对称的那条竖线，顶点就在线上。\n公式只是不用每次配方的捷径。' },
      { title: '再和两个端点比', content: '顶点 x = 1 落在 [0, 3] 里面，才有资格当最值。\n顶点要是在区间外，就只管两个端点。\n现在算端点：f(0) = 3，f(3) = 6。\n三个数摆一起：端点 3、顶点 2、端点 6。\n最小是 2，最大是 6。\n所以值域是 [2, 6]。\n下面拖动区间，只是看区间怎么变；原题 [0, 3] 的答案还是 [2, 6]。' }
    ];
  }

  if (/根号|开方|绝对值|√/.test(text)) {
    return [
      { title: '这一步在问什么', content: '√(a²) 问的是：a 的平方再开根号，结果是多少。\n平方会把负号抹掉，所以开出来一定不是负数。' },
      { title: '用数字试一下', content: '√(3²) = √9 = 3\n√((−3)²) = √9 = 3  ← 这里是 3，不是 −3\n\n所以规律是：√(a²) = |a|' },
      { title: '回到你的题', content: '把 (√3 − 2) 看成 a：\n√((√3 − 2)²) = |√3 − 2|\n\n√3 ≈ 1.732 < 2，所以 √3 − 2 是负数。\n负数去绝对值要变号：|√3 − 2| = 2 − √3' }
    ];
  }

  if (/定义域|f\(x|抽象函数/.test(text)) {
    return [
      { title: '先分清"谁的范围"', content: '定义域题永远问 x 的范围。\n但 f(  ) 括号里那一整块，才是 f 认的范围。\n这两件事不要混。' },
      { title: '四步走，一步不能跳', content: '① 抄出已知 x 的范围\n② 算出括号整体的范围（f 认这个）\n③ 把新的括号塞进这个范围\n④ 解出新的 x' },
      { title: '用数字验方向', content: '若 f(x+1) 的定义域是 [1,4]：\nx=1 时括号是 2，x=4 时括号是 5\n→ f 认的范围是 [2,5]\n\n不是反过来去求 x。' }
    ];
  }

  if (/对数|log|lg/.test(text)) {
    return [
      { title: '先把概念说清', content: 'logₐN 问的是：a 的几次方才等于 N。\n例如 log₂8 问的是：2 的几次方等于 8。' },
      { title: '用数字试一下', content: '2 的 3 次方 = 8，所以 log₂8 = 3\n2 的 2 次方 = 4，所以 log₂4 = 2\n两个加起来就是 5。' },
      { title: '再抽象一步', content: '同底数对数相加，等于真数相乘：\nlog₂8 + log₂4 = log₂(8×4) = log₂32 = 5\n\n两种算法结果一样，说明这条路是对的。' }
    ];
  }

  // 命中真实知识点：用知识点库的定义和掌握标准生成
  const card = tid && getTopicCards()[tid];
  if (card) {
    const parts = String(card.body || '').split('掌握标准：');
    const def = (parts[0] || '').trim();
    const crit = (parts[1] || '').trim().replace(/。$/, '');
    const critLines = crit ? crit.split('；').filter(Boolean).map((x, i) => (i + 1) + '. ' + x).join('\n') : '';
    return [
      { title: '先定位这一步考什么', content: '这道题落在「' + card.title + '」这个知识点上。\n' + (question ? '题目：' + question + '\n\n' : '') + '先别急着算，先确认：这个概念到底在说什么。' },
      { title: '这个概念是什么', content: def || ('「' + card.title + '」：把定义用自己的话讲一遍，讲不出来就是这里没懂。') },
      { title: '能讲出这几条，才算真懂', content: (critLines || '1. 能用一句话说出它的定义\n2. 能举一个例子') + (stuck ? '\n\n你说卡在：' + stuck + '\n对照上面几条，先找出你已经能讲的那条，再补不能讲的那条。' : '') }
    ];
  }

  return [
    { title: '回到定义', content: '把这一步涉及的概念，用一句话说清它"是什么"。\n说不清楚，就是这里没懂。' },
    { title: '再套一次', content: '把刚才那句话，套回你的题目里。\n能套上，这一步就通了。' }
  ];
}

// 复述题：逐层追问
function buildQuestions(question, stuck, tid) {
  const text = (question || '') + (stuck || '');

  // 固定演示题：围绕顶点与端点追问
  if (isFuncDemoQuestion(question)) {
    return [
      {
        q: '为什么这道题不能只代两个端点？',
        k: ['顶点', '最小', '区间'],
        points: ['说清顶点才是关键位置', '说明最小值在顶点取到', '确认顶点落在 [0, 3] 区间内'],
        accept: [
          ['顶点', '对称轴', '关键位置', '关键看顶点', '关键是顶点', '顶点才关键', '顶点最重要', '先看顶点', '要看顶点', '得看顶点', '顶点决定'],
          ['最小值在顶点', '顶点处取最小', '顶点取最小', '顶点最小', '顶点是最低点', '最低点', '开口向上', 'x=1时最小', 'x=1时y=2', '最小值是2', '最小值为2', '最小值2', '最小是2'],
          ['顶点在区间内', '顶点落在区间', '顶点在[0,3]', '顶点x=1在[0,3]', '顶点x=1在区间', '1在[0,3]', 'x=1在[0,3]', 'x=1在区间', '0≤1≤3', '1属于[0,3]', '区间包含顶点', '顶点在范围内', '对称轴在区间内', '对称轴在区间里', '落在[0,3]里', '落在区间里', '落在区间内']
        ],
        hint: '先看顶点在不在 [0, 3] 里面。',
        demo: '因为顶点 x = 1 在 [0, 3] 内，最小值在顶点取到，只算端点会漏掉最小值。'
      },
      {
        q: '配方后，顶点和最小值分别是什么？',
        k: ['1', '2', '顶点'],
        points: ['配方后对称轴是 x = 1', '顶点纵坐标是 2，也就是最小值', '把结果写成顶点式'],
        accept: [
          ['对称轴是x=1', '对称轴x=1', '对称轴为x=1', 'x=1', '对称轴是1', '对称轴为1', '−b/(2a)=1', '-b/(2a)=1', 'x=-b/2a', '顶点的横坐标是1', '横坐标是1', '横坐标1', '(x-1)2', '(x−1)²', 'x-1的平方', 'x减1的平方'],
          ['纵坐标是2', '纵坐标2', '顶点是(1,2)', '顶点(1,2)', '最小值是2', '最小值为2', '最小值2', '最小值=2', 'y=2', '顶点纵坐标2', '顶点y=2', '顶点是2', '最低点2', '最小是2'],
          ['顶点式', '(x-1)2+2', '(x−1)²+2', '配成(x-1)', '配方得到(x-1)', '写成(x-1)', 'f(x)=(x-1)2+2', 'y=(x-1)2+2', '完全平方', '配成完全平方']
        ],
        hint: 'f(x) = (x − 1)² + 2。',
        demo: '配方得到 f(x) = (x − 1)² + 2，顶点是 (1, 2)，最小值是 2。'
      },
      {
        q: '再比较端点，值域是多少？',
        k: ['6', '2', '值域'],
        points: ['算出端点最大值 6', '写出最小值 2', '用区间写出值域 [2, 6]'],
        accept: [
          ['最大值是6', '最大值为6', '最大值6', '最大是6', '端点最大值6', 'f(3)=6', 'f(3)等于6', '端点最大6', 'max=6', '最大值=6'],
          ['最小值是2', '最小值为2', '最小值2', '最小是2', 'f(1)=2', '顶点最小值2', 'min=2', '最小值=2'],
          ['值域是[2,6]', '值域[2,6]', '[2,6]', '区间[2,6]', '值域为[2,6]', '结果是[2,6]', '答案[2,6]', '2到6']
        ],
        hint: 'f(0) = 3，f(3) = 6。',
        demo: '最小值是 2，最大值是 6，所以值域是 [2, 6]。'
      }
    ];
  }

  if (/根号|开方|绝对值|√/.test(text)) {
    return [
      {
        q: '为什么 √(a²) 开出来不能直接写 a？',
        k: ['负', '正', '绝对值'],
        points: ['说明 a 可能是负数', '指出平方后一定非负', '得出要加绝对值'],
        accept: [
          ['a可能是负数', 'a可以是负数', 'a为负数', 'a是负数', 'a是负的', 'a小于0', 'a<0', '当a<0', 'a取负', 'a为负', '负数时', 'a也可能是负'],
          ['平方是正数', '平方一定非负', '平方后非负', '平方之后是正的', '平方结果≥0', '平方不小于0', '平方把负号消掉', '平方后负号没了', '(-3)的平方是9', '√9=3', '平方后是正数', '平方一定为正', '平方后为正', '平方后≥0', '平方非负'],
          ['加绝对值', '写成|a|', '取绝对值', '绝对值符号', '|a|', '要带绝对值', '外面加绝对值', '绝对值']
        ],
        hint: '想想 a 是负数时，平方之后负号还在不在。',
        demo: '因为 a 可能是负数，负数的平方是正数，所以开出来要加绝对值，写成 |a|。'
      },
      {
        q: '你这道题里，(√3 − 2) 是正是负？为什么？',
        k: ['负', '1.7', '2'],
        points: ['判断 √3 − 2 是负数', '估算 √3 ≈ 1.7', '和 2 比较大小'],
        accept: [
          ['是负数', '为负数', '小于0', '<0', '负的', '比0小', '是负', '负数'],
          ['√3约等于1.7', '√3大约是1.7', '√3≈1.7', '根号3约等于1.7', '1.732', '1.7左右', '√3约为1.7', '√3大约1.7', '√3约等于1.73'],
          ['比2小', '小于2', '√3<2', '和2比', '跟2比较', '不到2', '比不上2', '1.7比2小', '√3比2小', '与2比较']
        ],
        hint: '√3 大约是多少？和 2 比谁大？',
        demo: '√3 大约是 1.7，比 2 小，所以 √3 − 2 是一个负数。'
      },
      {
        q: '所以最后结果是多少？为什么不是 √3 − 2？',
        k: ['2', '√3', '负'],
        points: ['结果里的整数部分是 2', '结果保留 √3', '说明为什么变号'],
        accept: [
          ['整数部分是2', '整数部分为2', '前面的2', '2-√3', '2减根号3', '2−√3', '结果是2-√3', '2-根号3', '2减去√3', '2减√3'],
          ['保留√3', '还有根号3', '带根号3', '含√3', '根号3保留', '√3在后面', '减去√3', '有√3', '保留根号3', '根号3还在', '2-√3', '2减根号3', '2减去√3'],
          ['变号', '负号', '负数去绝对值要变号', '去绝对值要变号', '去绝对值变号', '因为它是负数', '负数所以变号', '符号反过来', '绝对值要变号', '去掉绝对值变号']
        ],
        hint: '负数去掉绝对值要变号。',
        demo: '结果是 2 − √3。因为 √3 − 2 是负数，负数去绝对值要变号。'
      }
    ];
  }

  if (/定义域|f\(x|抽象函数/.test(text)) {
    return [
      {
        q: '定义域题里，我们求的到底是谁的范围？',
        k: ['x'],
        points: ['最后落到 x 的范围'],
        accept: [
          ['求x的范围', 'x的取值范围', 'x的范围', '问的是x', '最后是x', '求的是x', '定义域是x', '落到x', '求x', 'x范围']
        ],
        hint: '题目最后问的是哪个字母？',
        demo: '我们求的是 x 的范围，不是括号整体的范围。'
      },
      {
        q: 'f 认的范围，和 x 的范围，是同一个东西吗？',
        k: ['不是', '括号'],
        points: ['先明确回答：不是同一个', '说清 f 只认括号整体'],
        accept: [
          ['不是同一个', '不一样', '不是一样', '不同', '不是同一个东西', '不是一回事', '不等于', '并不是同一个'],
          ['f认括号', '认括号', '括号整体', '括号里那一整块', 'f只看括号', '认的是括号', '括号内部', '括号里面的整体', '括号那一块']
        ],
        hint: 'f 只看括号里那一整块。',
        demo: '不是同一个东西。f 只认括号里那一整块。'
      },
      {
        q: '那第一步该干什么？',
        k: ['抄', '已知', '范围'],
        points: ['第一步先把条件抄下来', '从题目里找出已知', '确定要求的是谁的范围'],
        accept: [
          ['先抄', '抄下来', '写下来', '抄出', '先把已知', '列出已知', '先写已知', '第一步抄', '先抄已知', '把条件抄', '抄题目'],
          ['找出已知', '已知条件', '题目给的', '已知x的范围', '题目里的条件', '看已知', '已知范围', '已知的x的范围', '题目中', '题目里'],
          ['求x的范围', '要求谁的范围', '确定x', '求的是x', '问的是x', '最后求x', '要求x的范围', '求哪个字母', '求谁的范围', 'x的范围', '求x']
        ],
        hint: '先别急着算，先把已知条件写下来。',
        demo: '第一步先把已知的 x 的范围抄下来，再去算括号整体的范围。'
      }
    ];
  }

  if (/对数|log|lg/.test(text)) {
    return [
      {
        q: 'log₂8 的意义是什么？用一句话说清。',
        k: ['几次方', '方', '2', '8'],
        points: ['说清它在问「几次方」', '用幂的视角解释', '点明底数 2', '点明真数 8'],
        accept: [
          ['几次方', '多少次方', '几次幂', '多少次幂', '问的是几次', '求几次', '几次方等于'],
          ['2的3次方', '2的三次方', '2^3', '2³', '2的几次方', '2的多少次方', '幂', '指数', '乘方'],
          ['底数是2', '底数2', '以2为底', '底为2', 'log以2为底', '底数是二', '底数=2', '2的几次方'],
          ['真数是8', '真数8', '8是真数', '以8为真数', '等于8', '结果是8']
        ],
        hint: '它在问 2 的几次方等于 8。',
        demo: '它在问 2 的几次方等于 8。'
      },
      {
        q: '同底数对数相加，等于什么？',
        k: ['相乘', '真数', '乘'],
        points: ['说清相加后真数怎么变', '提到真数', '得出相乘的结论'],
        accept: [
          ['真数相乘', '真数乘起来', '真数相加变相乘', '真数变成乘积', '真数合并', '真数相乘再取对数', '真数相乘后取对数', '真数相乘取对数'],
          ['真数'],
          ['相乘', '乘起来', '乘积', '8×4', '8乘4', '8*4']
        ],
        hint: '想想 log₂8 + log₂4 能不能合成一个 log。',
        demo: '同底数对数相加，等于真数相乘之后取一个对数。'
      },
      {
        q: '那你这道题的答案是怎么算出来的？',
        k: ['5', '32', '相加'],
        points: ['写出最终结果 5', '写出真数合并后的 32', '说明先相加再取对数的过程'],
        accept: [
          ['答案是5', '结果是5', '等于5', '就是5', '=5', 'log₂32=5', '最后是5', '结果为5', '得5', '为5'],
          ['32', '8乘4', '8×4', '8*4', '真数相乘得32', '8和4乘起来'],
          ['先相加', '再取对数', '合并', '先算log₂8', '分别算', '加起来', '相加后', '先合并', '合并真数', '8乘4', '8×4']
        ],
        hint: '先把两个对数各自算出来，或者先合并再算。',
        demo: '8 乘 4 等于 32，log₂32 就是 5，所以答案是 5。'
      }
    ];
  }

  // 命中真实知识点：用「讲定义 → 讲判断条件 → 讲给别人听」三层追问
  const card = tid && getTopicCards()[tid];
  if (card) {
    const parts = String(card.body || '').split('掌握标准：');
    const def = (parts[0] || '').trim();
    const crits = (parts[1] || '').trim().replace(/。$/, '').split('；').filter(Boolean);
    const c0 = crits[0] || '';
    const c1 = crits[1] || c0;
    return [
      {
        q: '「' + card.title + '」用你自己的话说一遍，它到底是什么意思？',
        k: ['因为', '所以', '指', '表示', '就是'].concat(tokens(card.title)),
        points: ['先讲理由', '再下结论', '说清它指的是什么', '说清它表示什么', '用自己的话给它下定义']
          .concat(tokens(card.title).map((t) => '落到「' + t + '」这个知识点')),
        accept: [
          ['因为', '由于', '理由是', '原因是', '根据'],
          ['所以', '因此', '结论', '可见', '于是', '画出', '作出', '求出', '写出'],
          ['指的是', '意思是', '就是', '说的是', '指', '叫', '称为', '叫做']
            .concat(recallJudge.phraseVariants(def).slice(1, 2)),
          ['表示', '代表', '意味着', '说明', '反映']
            .concat(recallJudge.phraseVariants(def).slice(2, 3)),
          ['定义', '什么叫', '是指', '称为', '叫做'].concat(recallJudge.phraseVariants(def).slice(1, 4))
        ].concat(tokens(card.title).map((t) => recallJudge.phraseVariants(t))),
        hint: '先说它是什么，再说它在什么情况下用。',
        demo: def || ('「' + card.title + '」的意思是……')
      },
      {
        q: '要判断这道题用不用得上「' + card.title + '」，你会看题目里的哪个条件？',
        k: tokens(c0).concat(['条件', '因为']),
        points: tokens(c0).map((t) => '说出判断条件：' + t)
          .concat(['点明看题目里的哪个条件', '讲出为什么看这个条件']),
        accept: tokens(c0).map((t) => recallJudge.phraseVariants(t)).concat([
          ['条件', '题目里', '看题目', '满足', '有没有', '是否符合', '题中', '已知'],
          ['因为', '所以', '为什么', '原因是', '由于', '才能', '才可']
        ]),
        hint: c0 ? '从掌握标准里找：' + c0 : '先找题目里给出的已知条件。',
        demo: c0 ? ('我会看题目里有没有满足：' + c0) : ''
      },
      {
        q: '如果讲给同学听，你会先讲哪一句？为什么？',
        k: ['因为', '所以'].concat(tokens(c1)),
        points: ['先讲原因', '再讲结论']
          .concat(tokens(c1).map((t) => '用上掌握标准：' + t)),
        accept: [
          ['因为', '原因', '由于', '理由是', '根据'],
          ['所以', '因此', '结论', '可见', '于是', '说明']
        ].concat(tokens(c1).map((t) => recallJudge.phraseVariants(t))),
        hint: '用「因为……所以……」组织，先说原因再说结论。',
        demo: c1 ? ('我会先讲：因为' + c1 + '，所以这道题可以这样处理。') : ''
      }
    ];
  }

  return [
    {
      q: '用你自己的话，说说这一步到底在做什么？',
      k: ['因为', '所以'],
      points: ['先讲清为什么要这么做', '再讲清这么做的结果'],
      accept: [
        ['因为', '原因', '为什么', '由于', '根据'],
        ['所以', '结果', '因此', '就能', '会得到', '于是']
      ],
      hint: '试着用"因为……所以……"讲一遍。',
      demo: '因为这一步要把未知的变成已知的，所以先这么算，再代回去。'
    }
  ];
}

// 把一句话切成可用于匹配的短语（按标点断开，取前 3 段）
function tokens(s) {
  return String(s || '')
    .split(/[，,、；;。：:\s]+/)
    .filter((x) => x.length >= 2)
    .slice(0, 3);
}

// 去掉空白、标点、符号后还剩多少有效字符——拦截"???"这类无意义输入
function meaningfulLen(s) {
  return (s || '').replace(/[\s\p{P}\p{S}]/gu, '').length;
}

// —— 演示题专用：函数图像互动 ——
// 只认固定演示题，不解析任意公式。
const FUNC_DEMO_QUESTION = '已知函数 f(x) = x² − 2x + 3，求它在区间 [0, 3] 上的值域';

function isFuncDemoQuestion(question) {
  const s = String(question || '')
    .replace(/\s+/g, '')
    .replace(/[−－–—]/g, '-')
    .replace(/²/g, '2')
    .replace(/\^/g, '')
    .toLowerCase();
  return s.indexOf('x2-2x+3') >= 0 && (s.indexOf('值域') >= 0 || s.indexOf('0,3]') >= 0 || s.indexOf('[0,3') >= 0);
}

function fmtNum(n) {
  return String(Math.round(n * 100) / 100);
}

function fmtText(n) {
  return fmtNum(n).replace('-', '−');
}

function signedNum(n) {
  const v = Math.round(n * 10) / 10;
  if (Math.abs(v) < 1e-9) return '0';
  return v > 0 ? fmtText(v) : '−' + fmtText(Math.abs(v));
}

// 图像所需信息：顶点、判别式与交点、区间内候选值
function calcFigMeta(a, b, L, R) {
  const f = (x) => a * x * x + b * x + 3;
  const linear = Math.abs(a) < 1e-9;
  const delta = b * b - 12 * a;
  const roots = [];
  let vertex = null;
  let line1;
  let line2 = '';
  if (linear) {
    line1 = 'a = 0：二次项消失，退化为一次函数';
    if (Math.abs(b) > 1e-9) roots.push(-3 / b);
  } else {
    const xv = -b / (2 * a);
    const yv = f(xv);
    vertex = { x: xv, y: yv };
    line1 = '顶点 x = ' + fmtText(xv) + ' ｜ ' + (a > 0 ? '最小值' : '最大值') + ' = ' + fmtText(yv);
    if (delta > 1e-9) {
      const sq = Math.sqrt(delta);
      const r1 = (-b - sq) / (2 * a);
      const r2 = (-b + sq) / (2 * a);
      roots.push(Math.min(r1, r2), Math.max(r1, r2));
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 两个交点';
    } else if (Math.abs(delta) <= 1e-9) {
      roots.push(-b / (2 * a));
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 一个交点（相切）';
    } else {
      line2 = 'Δ = b² − 12a = ' + fmtText(delta) + ' → 与 x 轴无交点';
    }
  }
  const st = calcFuncRange(a, b, L, R);
  const vertexInside = !!(vertex && vertex.x >= L && vertex.x <= R);
  const intervalText = '[' + fmtText(L) + ', ' + fmtText(R) + ']';
  const lVal = f(L);
  const rVal = f(R);
  const candidatesText = vertexInside
    ? '端点 L ' + fmtText(lVal) + '、端点 R ' + fmtText(rVal) + '、顶点 ' + fmtText(vertex.y)
    : '端点 L ' + fmtText(lVal) + '、端点 R ' + fmtText(rVal);
  const rangeLine = '比较' + candidatesText +
    ' → 最小值 ' + fmtText(st.min) + '、最大值 ' + fmtText(st.max) +
    ' → 值域 [' + fmtText(st.min) + ', ' + fmtText(st.max) + ']';
  let reasonLine = '';
  if (!linear) {
    if (vertexInside) {
      reasonLine = '开口' + (a > 0 ? '向上' : '向下') + '；顶点 x = ' + fmtText(vertex.x) +
        ' 在 ' + intervalText + ' 内，所以' + (a > 0 ? '最小值' : '最大值') + '落在顶点。';
    } else {
      reasonLine = '开口' + (a > 0 ? '向上' : '向下') + '；顶点 x = ' + fmtText(vertex.x) +
        ' 不在 ' + intervalText + ' 内，最值落在端点。';
    }
  }
  return {
    linear: linear,
    line1: line1,
    line2: line2,
    rangeLine: rangeLine,
    reasonLine: reasonLine,
    roots: roots,
    vertex: vertex,
    delta: delta
  };
}

// y = ax² + bx + 3 在 [L,R] 上的最小/最大值：端点 + 区间内顶点
function calcFuncRange(a, b, L, R) {
  const f = (x) => a * x * x + b * x + 3;
  const vals = [f(L), f(R)];
  if (a !== 0) {
    const xv = -b / (2 * a);
    if (xv >= L && xv <= R) vals.push(f(xv));
  }
  const min = Math.min.apply(null, vals);
  const max = Math.max.apply(null, vals);
  return { min, max, minText: fmtNum(min), maxText: fmtNum(max), rangeText: '[' + fmtNum(min) + ', ' + fmtNum(max) + ']' };
}

// 复述记录按题号更新：同一问重复作答只保留一条，避免历史里同一问出现多次
function upsertAnswer(list, qi, text, pass) {
  const next = (list || []).slice();
  const row = { q: qi, text, t: Date.now(), pass: !!pass };
  const idx = next.findIndex((a) => a.q === qi);
  if (idx >= 0) next[idx] = row;
  else next.push(row);
  return next;
}

// 已讲回的题数：按题号去重计数，回退重答不会把同一题重复累加
function countPassed(list) {
  return (list || []).filter((a) => a.pass).length;
}

// 复述要点：题目自带的 points 与说法组一一对应，只用于展示，不参与判分
function pointMeta(item) {
  const pts = (item && Array.isArray(item.points)) ? item.points : [];
  const n = pts.length;
  const need = n ? Math.max(1, Math.ceil(n * 0.6)) : 0;
  const needMin = n ? Math.max(1, Math.ceil(n * 0.4)) : 0;
  let curPassLine = '';
  if (n) {
    curPassLine = '通过线：这一问共 ' + n + ' 个要点，覆盖 ' + need + ' 个并把理由讲清楚算过';
    if (needMin < need) curPassLine += '；覆盖 ' + needMin + ' 个但说清因果、篇幅够，也算过';
    curPassLine += '。';
  }
  return { curPoints: pts, curNeed: need, curPassLine };
}

// 按要点说法组的命中情况，生成「讲到 x/n 个要点」的展示数据
function scoreRecallPoints(answer, item, pass) {
  return recallJudge.scorePoints(answer, item, pass);
}

// 复述没过被送回讲解时，顶部提示要写清「为什么回来、缺什么」
function buildExplainNotice(pr) {
  if (pr && pr.missText) {
    return '还没讲清：还缺『' + pr.missText + '』，看完这一块再讲一次。';
  }
  if (pr && pr.total) {
    return '还没讲清：要点都提到了，但理由还没讲完整，看完这一块再讲一次。';
  }
  return '还没讲清：刚才那一问没讲到关键处，看完这一块再讲一次。';
}

// 一轮结算：讲清几句、哪一句没过/最卡、下一步建议
function buildSettlement(answers, qs, errs) {
  const total = (qs || []).length;
  const passed = countPassed(answers);
  const fails = (answers || [])
    .filter((a) => a && a.pass === false && typeof a.q === 'number' && qs[a.q])
    .sort((a, b) => a.q - b.q);
  let missIdx = fails.length ? fails[0].q : -1;
  let missKind = missIdx >= 0 ? 'miss' : '';
  // 都通过时，用本轮每题的答错次数找出最卡的一句
  if (missIdx < 0 && errs) {
    let max = 0;
    Object.keys(errs).forEach((k) => {
      const i = Number(k);
      const n = errs[k] || 0;
      if (n > max && qs[i]) { max = n; missIdx = i; }
    });
    if (missIdx >= 0) missKind = 'hard';
  }
  const missQ = missIdx >= 0 ? (qs[missIdx].q || '') : '';
  const allPassed = total > 0 && passed >= total;
  return {
    total,
    passed,
    missNo: missIdx >= 0 ? missIdx + 1 : 0,
    missQ,
    missKind,
    advice: missIdx < 0
      ? '这一轮都讲清了，可以换一题继续练。'
      : (allPassed ? '这一轮都讲清了，这一句最卡，建议再讲一遍。' : '还有一句没讲清，建议再讲一遍这道题。'),
    action: missIdx >= 0 ? 'review' : 'next'
  };
}

// 连续练习天数：按记录里的本地日期去重；今天或昨天练过才算还在连续
function calcStreak(records) {
  const DAY = 86400000;
  const dayStart = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const daySet = {};
  (records || []).forEach((r) => {
    if (!r || !r.time) return;
    daySet[dayStart(r.time)] = true;
  });
  const days = Object.keys(daySet).map(Number).sort((a, b) => b - a);
  if (!days.length) return { count: 0, text: '' };
  const today = dayStart(Date.now());
  let cursor = days[0] === today ? today : (days[0] === today - DAY ? today - DAY : null);
  if (cursor == null) return { count: 0, text: '' };
  let count = 0;
  days.forEach((d) => {
    if (d === cursor) {
      count += 1;
      cursor -= DAY;
    }
  });
  const text = count > 1
    ? '已连续练习 ' + count + ' 天，保持这个节奏。'
    : '今天练了 1 天，明天再来就连续了。';
  return { count, text };
}

Page({
  data: {
    modeLabel: '演示模式（离线可用）',
    modeClass: 'mock',
    step: 'ask',
    question: '',
    learned: '',
    stuck: '',
    tried: '',
    tags: ['不知道从哪下手', '某一步推不下去', '概念本身就不懂', '会但是总做错'],
    canSubmit: false,
    blocks: [],
    bi: 0,
    // 复述没过被送回讲解时的一句话提示（正常进入讲解为空）
    explainNotice: '',
    qs: [],
    qi: 0,
    answer: '',
    feedback: '',
    hint: '',
    demo: '',
    showDemo: false,
    passed: false,
    retry: 0,
    errs: {},
    passedCount: 0,
    saved: false,
    answers: [],
    records: [],
    stats: null,
    knowledgeCard: null,
    // 延伸学习：B 站讲解链接（空字符串时整张卡隐藏）
    videoUrl: VIDEO_URL,
    // 演示题专用：函数图像互动
    isFuncDemo: false,
    figL: 0,
    figR: 3,
    figLVal: 'L = 0',
    figRVal: 'R = 3',
    figLine1: '顶点 x = 1 ｜ 最小值 = 2',
    figLine2: 'Δ = b² − 12a = −8 → 与 x 轴无交点',
    figRangeLine: '比较端点 L 3、端点 R 6、顶点 2 → 最小值 2、最大值 6 → 值域 [2, 6]',
    figReasonLine: '开口向上；顶点 x = 1 在 [0, 3] 内，所以最小值落在顶点。',
    photoPath: '',
    ocrTip: '',
    bankSuggestions: [],
    bankKeyword: '',
    bankGrade: 'all',
    bankType: 'all',
    bankDiff: 'all',
    bankTotal: 0,
    bankTopicCount: 0,
    bankGrades: [],
    bankTypes: [],
    bankDiffs: [],
    bankGroups: [],
    bankQHits: [],
    bankWeak: [],
    bankQuestions: 0,
    bankTopics: 0,
    topicGroups: [],
    showTopicPicker: false,
    expandedIdx: -1,
    // 复习钩子：上一轮没讲清的题
    review: null,
    // 一轮结算与连续练习天数
    settlement: null,
    streak: { count: 0, text: '' },
    // 「怎么讲」可折叠卡 + 要点判定结果
    howOpen: false,
    curPoints: [],
    curNeed: 0,
    curPassLine: '',
    pointResult: null
  },

  // 顶部横幅固定为离线演示（平台版不含云能力）
  onLoad() {
    // 本轮是否已写过学习记录，避免自动保存后点「保存」重复入账
    this._savedRun = false;
    this.setData({
      modeLabel: '演示模式（离线可用）',
      modeClass: 'mock'
    });
    // 首次进首页就展示今日复习建议（与 01 正式版 onShow 的行为对齐）
    this.refreshBankSuggestions(store.list());
  },

  // 从诊断页带着卡点回来：直接进入讲解，讲完强制复述（与正式版诊断入口一致）
  onShow() {
    const app = getApp();
    // 每次显示都按最新记录刷新复习钩子
    this.refreshReview();
    // 从题库目录选完题返回：回填题目与知识点
    const p = app.globalData.pickedQuestion;
    if (p) {
      app.globalData.pickedQuestion = null;
      this.setData({
        question: p.question,
        learned: p.learned,
        questionId: p.questionId || '',
        topicId: p.topicId || ''
      }, () => this.refreshCanSubmit());
      wx.showToast({ title: '已抽取：' + (p.topicName || '随机一题'), icon: 'none' });
      return;
    }
    const s = app.globalData.session;
    if (!s) return;
    app.globalData.session = null;
    const blocks = buildBlocks(s.question, s.stuck, s.topicId);
    const text = [s.question, s.learned, s.stuck, s.tried].filter(Boolean).join(' ');
    const card = (s.topicId && getTopicCards()[s.topicId]) || matchCard(text);
    this._savedRun = false;
    this.setData({
      step: 'explain',
      question: s.question,
      learned: s.learned || '',
      stuck: s.stuck || '',
      tried: s.tried || '',
      questionId: s.questionId || '',
      topicId: s.topicId || '',
      canSubmit: true,
      blocks,
      bi: 0,
      knowledgeCard: card,
      explainNotice: '',
      answers: [],
      saved: false
    }, () => this.syncFuncDemo(s.question));
    this.upgradeExplain(s);
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    const patch = {};
    patch[field] = e.detail.value;
    this.setData(patch, () => this.refreshCanSubmit());
  },

  // 延伸学习：复制 B 站讲解链接
  onCopyVideo() {
    const url = this.data.videoUrl;
    if (!url) return;
    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({ title: '链接已复制，去 B 站打开', icon: 'none' });
      }
    });
  },

  refreshCanSubmit() {
    const q = this.data.question.trim();
    const ok = q.length > 3 && meaningfulLen(q) >= 2 && !!this.data.stuck;
    if (ok !== this.data.canSubmit) this.setData({ canSubmit: ok });
  },

  onTag(e) {
    this.setData({ stuck: e.currentTarget.dataset.tag }, () => this.refreshCanSubmit());
  },

  // 新手不会填：一键填入一份示例
  onFillSample() {
    this.setData({
      question: '化简 √((√3 − 2)²)',
      learned: '平方根、绝对值的意义',
      stuck: '开出来以后要不要变号，我拿不准',
      tried: '直接写成 √3 − 2，老师说不对',
      photoPath: '',
      ocrTip: ''
    }, () => this.refreshCanSubmit());
    wx.showToast({ title: '已填入示例，可直接点下一步', icon: 'none' });
  },

  // 函数图像演示：填入固定演示题（仅用于演示，不影响其他题目）
  onFillFuncDemo() {
    this.setData({
      question: FUNC_DEMO_QUESTION,
      learned: '高一 · 二次函数在闭区间上的值域',
      stuck: '某一步推不下去',
      tried: '只算了两个端点，没看顶点',
      questionId: '',
      topicId: '',
      photoPath: '',
      ocrTip: ''
    }, () => this.refreshCanSubmit());
    wx.showToast({ title: '已填入函数演示题', icon: 'none' });
  },

  // 进入讲解时判断是否为固定演示题；是则初始化画布
  syncFuncDemo(question) {
    if (!isFuncDemoQuestion(question)) {
      if (this.data.isFuncDemo) this.setData({ isFuncDemo: false });
      return;
    }
    this._fig = null;
    this._figRaf = null;
    const L = Number(this.data.figL);
    const R = Number(this.data.figR);
    const meta = calcFigMeta(1, -2, L, R);
    this.setData({
      isFuncDemo: true,
      figLVal: 'L = ' + signedNum(L),
      figRVal: 'R = ' + signedNum(R),
      figLine1: meta.line1,
      figLine2: meta.line2,
      figRangeLine: meta.rangeLine,
      figReasonLine: meta.reasonLine
    }, () => {
      if (wx.nextTick) wx.nextTick(() => this.initFuncCanvas());
      else setTimeout(() => this.initFuncCanvas(), 30);
    });
  },

  initFuncCanvas() {
    if (!this.data.isFuncDemo || this.data.step !== 'explain') return;
    wx.createSelectorQuery().in(this).select('#funcCanvas').fields({ node: true, size: true }).exec((res) => {
      const info = res && res[0];
      if (!info || !info.node || !info.width || !info.height) return;
      const canvas = info.node;
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const dpr = (win && win.pixelRatio) || 1;
      if (this._fig && this._fig.canvas === canvas && this._fig.width === info.width) {
        this.drawFuncGraph();
        return;
      }
      canvas.width = info.width * dpr;
      canvas.height = info.height * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      this._fig = { canvas, ctx, width: info.width, height: info.height };
      this.drawFuncGraph();
    });
  },

  onFigChange(e) {
    const key = e.currentTarget.dataset.key;
    if (key !== 'figL' && key !== 'figR') return;
    const val = Math.round(Number(e.detail.value) * 2) / 2;
    let L = key === 'figL' ? val : Number(this.data.figL);
    let R = key === 'figR' ? val : Number(this.data.figR);
    if (L >= R) {
      if (key === 'figL') {
        R = L + 0.5;
        if (R > 4) { R = 4; L = 3.5; }
      } else {
        L = R - 0.5;
        if (L < -1) { L = -1; R = -0.5; }
      }
    }
    const meta = calcFigMeta(1, -2, L, R);
    const patch = {
      figL: L,
      figR: R,
      figLVal: 'L = ' + signedNum(L),
      figRVal: 'R = ' + signedNum(R),
      figLine1: meta.line1,
      figLine2: meta.line2,
      figRangeLine: meta.rangeLine,
      figReasonLine: meta.reasonLine
    };
    this.setData(patch, () => this.scheduleFuncDraw());
  },

  // 拖动时一帧只重绘一次，避免 bindchanging 高频触发堆积
  scheduleFuncDraw() {
    const fig = this._fig;
    if (!fig) { this.initFuncCanvas(); return; }
    if (this._figRaf) return;
    const raf = fig.canvas.requestAnimationFrame
      ? (cb) => fig.canvas.requestAnimationFrame(cb)
      : (cb) => setTimeout(cb, 16);
    this._figRaf = raf(() => {
      this._figRaf = null;
      this.drawFuncGraph();
    });
  },

  drawFuncGraph() {
    const fig = this._fig;
    if (!fig || this.data.step !== 'explain' || !this.data.isFuncDemo) return;
    const ctx = fig.ctx;
    const W = fig.width;
    const H = fig.height;
    const a = 1;
    const b = -2;
    const L = Number(this.data.figL);
    const R = Number(this.data.figR);
    const f = (x) => a * x * x + b * x + 3;
    const meta = calcFigMeta(a, b, L, R);
    const range = calcFuncRange(a, b, L, R);
    const vertexInside = !!(meta.vertex && meta.vertex.x >= L && meta.vertex.x <= R);
    const yCandidates = [f(L), f(R)];
    if (vertexInside) yCandidates.push(meta.vertex.y);
    const isCandidateY = (v) => yCandidates.some((c) => Math.abs(v - c) < 1e-9);

    ctx.clearRect(0, 0, W, H);

    // 视窗：必须同时包含区间 [L,R] 与顶点；顶点在区间外也要画进来
    const xv = a !== 0 ? -b / (2 * a) : null;
    let xMin = L;
    let xMax = R;
    if (xv != null && isFinite(xv)) {
      if (xv < xMin) xMin = xv;
      if (xv > xMax) xMax = xv;
    }
    // 与 x 轴有交点时也纳入视窗，保证交点能标出来
    meta.roots.forEach((r) => {
      if (!isFinite(r)) return;
      if (r < xMin) xMin = r;
      if (r > xMax) xMax = r;
    });
    const xSpan = Math.max(0.001, xMax - xMin);
    const xPad = Math.max(0.35, xSpan * 0.12);
    const x0 = xMin - xPad;
    const x1 = xMax + xPad;
    const N = 160;

    const pts = [];
    let dLo = Infinity;
    let dHi = -Infinity;
    for (let i = 0; i <= N; i++) {
      const x = x0 + (x1 - x0) * i / N;
      const y = f(x);
      pts.push({ x, y });
      if (y < dLo) dLo = y;
      if (y > dHi) dHi = y;
    }
    // 纵轴始终包含 0，x 轴与原点才看得到
    let lo = Math.min(0, dLo);
    let hi = Math.max(0, dHi);
    if (!isFinite(lo) || !isFinite(hi) || hi - lo < 0.001) { lo = -1; hi = 1; }
    const yPad = (hi - lo) * 0.12;
    hi += yPad;
    if (lo < 0) lo -= yPad;

    const padL = 34;
    const padR = 16;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const sx = (x) => padL + (x - x0) / (x1 - x0) * plotW;
    const sy = (y) => H - padB - (y - lo) / (hi - lo) * plotH;

    // 合适步长：默认 a=1,b=-2 时 x 得 0/1/2/3，y 得 2/4/6 左右
    const niceStep = (span, target) => {
      const raw = Math.max(1e-6, span / (target || 5));
      const pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
      const n = raw / pow;
      let m;
      if (n <= 1) m = 1;
      else if (n <= 2) m = 2;
      else if (n <= 5) m = 5;
      else m = 10;
      return m * pow;
    };
    const stepX = niceStep(x1 - x0, 6);
    const stepY = niceStep(hi - lo, 6);

    // [L,R] 淡色带 + 两端竖直虚线 + 区间文字
    const bandX0 = sx(L);
    const bandX1 = sx(R);
    ctx.fillStyle = 'rgba(91, 255, 168, 0.08)';
    ctx.fillRect(bandX0, padT, bandX1 - bandX0, plotH);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(91, 255, 168, 0.55)';
    ctx.lineWidth = 1;
    [L, R].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(sx(x), padT);
      ctx.lineTo(sx(x), padT + plotH);
      ctx.stroke();
    });
    ctx.restore();
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bandLabel = '区间 [' + fmtText(L) + ',' + fmtText(R) + ']';
    const bandLabelW = ctx.measureText(bandLabel).width;
    const bandLabelX = (bandX0 + bandX1) / 2;
    const bandLabelY = padT + plotH / 2;
    ctx.fillStyle = 'rgba(9, 20, 38, 0.72)';
    ctx.fillRect(bandLabelX - bandLabelW / 2 - 4, bandLabelY - 8, bandLabelW + 8, 16);
    ctx.fillStyle = 'rgba(230, 240, 255, 0.75)';
    ctx.fillText(bandLabel, bandLabelX, bandLabelY);

    // y 轴上的值域带（区别于区间色带）
    const rangeTop = sy(range.max);
    const rangeBottom = sy(range.min);
    ctx.fillStyle = 'rgba(143, 166, 201, 0.18)';
    ctx.fillRect(sx(0) - 4, rangeTop, 8, rangeBottom - rangeTop);
    ctx.strokeStyle = 'rgba(143, 166, 201, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx(0) - 4, rangeTop, 8, rangeBottom - rangeTop);

    // 候选值向 y 轴的水平虚线（端点蓝、顶点绿）
    const drawCandidateLine = (x, y, color) => {
      if (Math.abs(x) < 1e-9) return;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx(x), sy(y));
      ctx.lineTo(sx(0), sy(y));
      ctx.stroke();
      ctx.restore();
    };
    drawCandidateLine(L, f(L), 'rgba(143, 166, 201, 0.75)');
    drawCandidateLine(R, f(R), 'rgba(143, 166, 201, 0.75)');
    if (vertexInside) drawCandidateLine(meta.vertex.x, meta.vertex.y, 'rgba(91, 255, 168, 0.8)');

    // 坐标轴（带箭头），轴色 #8FA6C9
    const arrow = (ax, ay, bx, by) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      const ang = Math.atan2(by - ay, bx - ax);
      const size = 5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - size * Math.cos(ang - Math.PI / 7), by - size * Math.sin(ang - Math.PI / 7));
      ctx.lineTo(bx - size * Math.cos(ang + Math.PI / 7), by - size * Math.sin(ang + Math.PI / 7));
      ctx.closePath();
      ctx.fill();
    };
    ctx.strokeStyle = '#8FA6C9';
    ctx.fillStyle = '#8FA6C9';
    ctx.lineWidth = 1;
    arrow(padL, sy(0), W - padR, sy(0));
    arrow(sx(0), H - padB, sx(0), padT);

    // x 轴刻度数字
    ctx.fillStyle = '#8FA6C9';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let xCount = 0;
    for (let v = Math.ceil(x0 / stepX) * stepX; v <= x1 + 1e-9 && xCount < 4; v += stepX, xCount++) {
      if (Math.abs(v - L) < 1e-9 || Math.abs(v - R) < 1e-9) continue;
      const px = sx(v);
      ctx.beginPath();
      ctx.moveTo(px, sy(0) - 3);
      ctx.lineTo(px, sy(0) + 3);
      ctx.stroke();
      ctx.fillText(fmtText(v), px, Math.min(sy(0) + 6, H - 14));
    }
    // 区间端点 L、R 单独标出
    ctx.fillStyle = '#5BFFA8';
    ctx.strokeStyle = '#5BFFA8';
    [L, R].forEach((v) => {
      const px = sx(v);
      ctx.beginPath();
      ctx.moveTo(px, sy(0) - 3);
      ctx.lineTo(px, sy(0) + 3);
      ctx.stroke();
      ctx.fillText(fmtText(v), px, Math.min(sy(0) + 6, H - 14));
    });
    ctx.fillStyle = '#8FA6C9';
    ctx.strokeStyle = '#8FA6C9';

    // y 轴刻度数字（0 由原点 O 表示）
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    let yCount = 0;
    for (let v = Math.ceil(lo / stepY) * stepY; v <= hi + 1e-9 && yCount < 6; v += stepY, yCount++) {
      const py = sy(v);
      ctx.beginPath();
      ctx.moveTo(sx(0) - 3, py);
      ctx.lineTo(sx(0) + 3, py);
      ctx.stroke();
      if (Math.abs(v) < 1e-9 || isCandidateY(v)) continue;
      ctx.fillText(fmtText(v), sx(0) - 6, py);
    }

    // 原点
    ctx.beginPath();
    ctx.arc(sx(0), sy(0), 2, 0, Math.PI * 2);
    ctx.fill();

    // 曲线：一条线，不区分区间内外
    ctx.beginPath();
    pts.forEach((p, i) => { if (i) ctx.lineTo(sx(p.x), sy(p.y)); else ctx.moveTo(sx(p.x), sy(p.y)); });
    ctx.strokeStyle = '#5BFFA8';
    ctx.lineWidth = 2;
    ctx.stroke();

    const inView = (x) => x >= x0 && x <= x1;
    const dot = (x, y) => {
      ctx.beginPath();
      ctx.arc(sx(x), sy(y), 3.2, 0, Math.PI * 2);
      ctx.fill();
    };
    const label = (x, y, text, preferRight) => {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#E6F0FF';
      let lx = sx(x) + 7;
      let ly = sy(y) - 6;
      if (preferRight || sx(x) > W - 68) {
        ctx.textAlign = 'right';
        lx = sx(x) - 7;
      } else {
        ctx.textAlign = 'left';
      }
      if (ly < padT + 11) {
        ctx.textBaseline = 'top';
        ly = sy(y) + 15;
      } else {
        ctx.textBaseline = 'bottom';
      }
      ctx.fillText(text, lx, ly);
    };

    // 区间两端点 (L, f(L))、(R, f(R))
    ctx.fillStyle = '#E6F0FF';
    const closeBand = Math.abs(bandX1 - bandX0) < 70;
    dot(L, f(L));
    label(L, f(L), '(' + fmtText(L) + ', ' + fmtText(f(L)) + ')', closeBand);
    dot(R, f(R));
    label(R, f(R), '(' + fmtText(R) + ', ' + fmtText(f(R)) + ')', !closeBand);

    // 轴端候选值数字（端点蓝、顶点绿）
    const candidateLabel = (y, color) => {
      ctx.font = '10px sans-serif';
      ctx.fillStyle = color;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtText(y), sx(0) - 6, sy(y));
    };
    candidateLabel(f(L), '#8FA6C9');
    candidateLabel(f(R), '#8FA6C9');
    if (vertexInside) candidateLabel(meta.vertex.y, '#5BFFA8');

    // 顶点（标坐标 + 在区间内/外）
    if (meta.vertex && inView(meta.vertex.x)) {
      ctx.fillStyle = '#FFC97A';
      dot(meta.vertex.x, meta.vertex.y);
      const inside = meta.vertex.x >= L && meta.vertex.x <= R;
      label(meta.vertex.x, meta.vertex.y, '(' + fmtText(meta.vertex.x) + ', ' + fmtText(meta.vertex.y) + ') ' + (inside ? '在区间内' : '在区间外'), false);
    }

    // 与 x 轴交点：Δ≥0 时只画点
    ctx.fillStyle = '#8FA6C9';
    meta.roots.forEach((r) => {
      if (inView(r)) dot(r, 0);
    });

    // a = 0：额外标出与 x 轴交点坐标
    if (meta.linear && meta.roots.length) {
      ctx.fillStyle = '#8FA6C9';
      label(meta.roots[0], 0, '(' + fmtText(meta.roots[0]) + ', 0)', true);
    }
  },

  // 题库目录：章 → 小节 → 知识点，点知识点展开该知识点下的题目列表，由用户自己挑
  // 拍照识题（网页试跑版为演示识别：填入示例题，真实 OCR 见正式版云函数）
  onPickImage() {
    const that = this;
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success(res) {
        const p = (res.tempFilePaths && res.tempFilePaths[0]) || '';
        if (!p) return;
        const demos = [
          '化简 √((√3 − 2)²)',
          '已知函数 f(x) = x² − 4x + 3，求它在区间 [0, 3] 上的最小值'
        ];
        const text = demos[Math.floor(Math.random() * demos.length)];
        that.setData({
          photoPath: p,
          ocrTip: '已自动填入题目，可以直接修改文字',
          question: text,
          topicId: '',
          questionId: ''
        }, () => that.refreshCanSubmit());
        wx.showModal({
          title: '已填入一道示例题',
          content: '拍照识题还在完善中。先帮你填入一道示例题目，你可以直接修改文字，再继续下面的步骤。',
          showCancel: false
        });
      },
      fail() {}
    });
  },

  onRemovePhoto() {
    this.setData({ photoPath: '', ocrTip: '' });
  },

  // 打开新的「册 → 章 → 知识点」目录与自适应诊断页
  onPick() {
    wx.navigateTo({ url: '/pages/topics/topics' });
  },

  onBankBack() {
    this.setData({ step: 'ask' });
  },

  onBankInput(e) {
    this.setData({ bankKeyword: e.detail.value }, () => this.rebuildBank());
  },

  onBankGrade(e) {
    this.setData({ bankGrade: e.currentTarget.dataset.k }, () => this.rebuildBank());
  },

  onBankType(e) {
    this.setData({ bankType: e.currentTarget.dataset.k }, () => this.rebuildBank());
  },

  onBankDiff(e) {
    this.setData({ bankDiff: e.currentTarget.dataset.k }, () => this.rebuildBank());
  },

  onBankToggle(e) {
    const ch = e.currentTarget.dataset.ch;
    this._bankOpen[ch] = !this._bankOpen[ch];
    const bankGroups = this.data.bankGroups.map((g) => (g.chapter === ch ? Object.assign({}, g, { open: !!this._bankOpen[ch] }) : g));
    this.setData({ bankGroups });
  },

  onBankToggleSection(e) {
    const { ch, sec } = e.currentTarget.dataset;
    const key = ch + '|' + sec;
    this._bankSecOpen[key] = !this._bankSecOpen[key];
    const bankGroups = this.data.bankGroups.map((g) => {
      if (g.chapter !== ch) return g;
      return Object.assign({}, g, {
        sections: g.sections.map((s) => (s.section === sec ? Object.assign({}, s, { open: !!this._bankSecOpen[key] }) : s))
      });
    });
    this.setData({ bankGroups });
  },

  bankPool() {
    const g = this.data.bankGrade;
    const t = this.data.bankType;
    const d = this.data.bankDiff;
    return getBank().QUESTIONS.filter((q) => {
      const gradeOk = g === 'all' ? true : (g === '12-14' ? q.grade >= 12 : q.grade === Number(g));
      return gradeOk && (t === 'all' || q.type === t) && (d === 'all' || q.diff === d);
    });
  },

  rebuildBank() {
    const kw = (this.data.bankKeyword || '').trim();
    const pool = this.bankPool();
    const counts = {};
    const byTid = {};
    const bankQHits = [];
    pool.forEach((q) => {
      counts[q.tid] = (counts[q.tid] || 0) + 1;
      const stem = q.stem.replace(/\s+/g, ' ');
      if (!byTid[q.tid]) byTid[q.tid] = [];
      byTid[q.tid].push({
        id: q.id,
        text: stem.length > 40 ? stem.slice(0, 40) + '…' : stem,
        meta: TYPE_LABEL[q.type] + ' · ' + DIFF_LABEL[q.diff]
      });
      if (kw && q.stem.indexOf(kw) >= 0 && bankQHits.length < 30) {
        bankQHits.push({
          id: q.id,
          tid: q.tid,
          topic: q.topic,
          text: stem.length > 42 ? stem.slice(0, 42) + '…' : stem,
          meta: TYPE_LABEL[q.type] + ' · ' + DIFF_LABEL[q.diff]
        });
      }
    });

    // 按 章 → 小节 → 知识点 三级分组
    const chMap = {};
    getBank().TOPICS.forEach((tp) => {
      const c = counts[tp.id];
      if (!c) return;
      if (kw && tp.name.indexOf(kw) < 0 && tp.ch.indexOf(kw) < 0) return;
      const chapter = toChapter(tp.ch);
      const section = toSection(tp.ch);
      if (!chMap[chapter]) chMap[chapter] = {};
      if (!chMap[chapter][section]) chMap[chapter][section] = [];
      chMap[chapter][section].push({ id: tp.id, name: tp.name, count: c });
    });

    const bankGroups = Object.keys(chMap).map((chapter) => {
      const secKeys = Object.keys(chMap[chapter]);
      const single = secKeys.length <= 1;
      const force = !!kw || single;
      const sections = secKeys.map((s) => ({
        section: s,
        count: chMap[chapter][s].reduce((a, x) => a + x.count, 0),
        topics: chMap[chapter][s].map((t) => {
          if (!this._bankQOpen || !this._bankQOpen[t.id]) return t;
          return Object.assign({}, t, { qopen: true, qs: byTid[t.id] || [] });
        }),
        open: force || !!(this._bankSecOpen && this._bankSecOpen[chapter + '|' + s])
      }));
      return {
        chapter,
        count: sections.reduce((a, x) => a + x.count, 0),
        open: force || !!(this._bankOpen && this._bankOpen[chapter]),
        sections
      };
    });

    const bankTopics = bankGroups.reduce((s, g) => s + g.sections.reduce((a, x) => a + x.topics.length, 0), 0);

    this.setData({
      bankGroups,
      bankQHits,
      bankQuestions: pool.length,
      bankTopics
    });
  },

  // 我的薄弱：按记录里 topicId 的累计重试取前 3
  loadBankWeak() {
    const map = {};
    (this.data.records || []).forEach((r) => {
      if (!r.topicId) return;
      const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
      if (!map[r.topicId]) map[r.topicId] = 0;
      map[r.topicId] += retry;
    });
    const bankWeak = Object.keys(map)
      .filter((tid) => map[tid] > 0)
      .sort((a, b) => map[b] - map[a])
      .slice(0, 3)
      .map((tid) => {
        const tp = getBank().TOPICS.find((t) => t.id === tid);
        return tp ? { id: tid, name: tp.name, retry: map[tid] } : null;
      })
      .filter(Boolean);
    this.setData({ bankWeak });
  },

  onBankWeak(e) {
    const tid = e.currentTarget.dataset.tid;
    const pool = getBank().QUESTIONS.filter((q) => q.tid === tid);
    if (!pool.length) { wx.showToast({ title: '该知识点暂无题目', icon: 'none' }); return; }
    this.applyBankQuestion(pool[Math.floor(Math.random() * pool.length)]);
  },

  onBankPickQuestion(e) {
    const id = e.currentTarget.dataset.id;
    const q = getBank().QUESTIONS.find((x) => x.id === id);
    if (q) this.applyBankQuestion(q);
  },

  // 点知识点：展开 / 收起该知识点下的题目列表，由用户自己挑
  onBankPick(e) {
    const tid = e.currentTarget.dataset.tid;
    this._bankQOpen = this._bankQOpen || {};
    this._bankQOpen[tid] = !this._bankQOpen[tid];
    this.rebuildBank();
  },

  onBankRandom() {
    const pool = this.bankPool();
    if (!pool.length) { wx.showToast({ title: '当前条件下没有题目', icon: 'none' }); return; }
    this.applyBankQuestion(pool[Math.floor(Math.random() * pool.length)]);
  },

  applyBankQuestion(item) {
    this.setData({
      step: 'ask',
      question: item.stem,
      learned: (item.grade === 9 ? '初三 · ' : '高中 · ') + item.topic,
      questionId: item.id,
      topicId: item.tid
    }, () => this.refreshCanSubmit());
    wx.showToast({ title: '已抽取：' + item.topic, icon: 'none' });
  },

  onSubmit() {
    if (!this.data.canSubmit) {
      const q = this.data.question.trim();
      if (!q) { wx.showToast({ title: '先把题目抄进来', icon: 'none' }); return; }
      if (meaningfulLen(q) < 2) { wx.showToast({ title: '题目好像只有符号，写具体一点', icon: 'none' }); return; }
      if (q.length <= 3) { wx.showToast({ title: '题目太短，写完整一点', icon: 'none' }); return; }
      if (!this.data.stuck) { wx.showToast({ title: '选一下你卡在哪一步', icon: 'none' }); return; }
      return;
    }
    const session = {
      question: this.data.question,
      learned: this.data.learned,
      stuck: this.data.stuck,
      tried: this.data.tried,
      topicId: this.data.topicId
    };
    const blocks = buildBlocks(this.data.question, this.data.stuck, this.data.topicId);
    const text = [this.data.question, this.data.learned, this.data.stuck, this.data.tried].filter(Boolean).join(' ');
    const card = (this.data.topicId && getTopicCards()[this.data.topicId]) || matchCard(text);
    this._savedRun = false;
    this.setData({ step: 'explain', blocks, bi: 0, knowledgeCard: card, explainNotice: '', answers: [], saved: false }, () => this.syncFuncDemo(session.question));
    this.upgradeExplain(session);
  },

  // 用 ai.js 的本地规则细化讲解：先渲染本地内容保证不白屏，用户已翻到后面的块就不再替换。
  upgradeExplain(session) {
    const token = (this._aiSeq || 0) + 1;
    this._aiSeq = token;
    getAI().getExplain(session).then((blocks) => {
      if (this._aiSeq !== token) return;
      if (this.data.step !== 'explain' || this.data.bi !== 0) return;
      if (!Array.isArray(blocks) || !blocks.length) return;
      this.setData({ blocks });
    });
  },

  onNextBlock() {
    const next = this.data.bi + 1;
    if (next < this.data.blocks.length) {
      this.setData({ bi: next });
      return;
    }
    const session = {
      question: this.data.question,
      learned: this.data.learned,
      stuck: this.data.stuck,
      tried: this.data.tried,
      topicId: this.data.topicId
    };
    const localQs = buildQuestions(this.data.question, this.data.stuck, this.data.topicId);
    // 本地规则出题：ai.js 不含云能力，直接返回本地题
    getAI().getRecallQuestions(session).then((qs) => {
      this.enterRecall(Array.isArray(qs) && qs.length ? qs : localQs);
    }).catch(() => {
      this.enterRecall(localQs);
    });
  },

  enterRecall(qs) {
    // 过滤题面为空的项；不足本地题数时整组退回本地题，避免出现空白问题
    const list = (Array.isArray(qs) ? qs : []).filter((x) => x && typeof x.q === 'string' && x.q.trim());
    const localQs = buildQuestions(this.data.question, this.data.stuck, this.data.topicId);
    const useQs = list.length >= localQs.length ? list : localQs;
    // 复述没过被送回讲解后，回到原来的那一问，并保留上次写的复述文字
    const qi = this.data.explainNotice
      ? Math.min(Math.max(0, this.data.qi || 0), Math.max(0, useQs.length - 1))
      : 0;
    const saved = (this.data.answers || []).filter((a) => a && a.q === qi)[0];
    const item = useQs[qi] || {};
    this.setData(Object.assign({
      step: 'recall',
      qs: useQs,
      qi,
      answer: saved ? saved.text : '',
      feedback: '',
      hint: '',
      demo: item.demo || item.hint || '',
      showDemo: false,
      passed: false,
      errs: {},
      retry: 0,
      passedCount: countPassed(this.data.answers),
      isFuncDemo: false,
      howOpen: false,
      pointResult: null
    }, pointMeta(item)));
  },

  // 后退一块：已经在第一块就停住
  onPrevBlock() {
    if (this.data.bi > 0) this.setData({ bi: this.data.bi - 1 });
  },

  // 后退一题：已答过的题可以回看
  onPrevQ() {
    if (this.data.qi === 0) return;
    const prev = this.data.qi - 1;
    const item = this.data.qs[prev] || {};
    this.setData(Object.assign({
      qi: prev,
      answer: '',
      feedback: '',
      hint: '',
      demo: item.demo || item.hint || '',
      showDemo: false,
      passed: false,
      pointResult: null
    }, pointMeta(item)));
  },

  onAnswer(e) {
    this.setData({ answer: e.detail.value, pointResult: null });
  },

  // 展开 / 收起「怎么讲」提示卡
  onToggleHow() {
    this.setData({ howOpen: !this.data.howOpen });
  },

  // 不会说：展开一句示范
  onShowDemo() {
    this.setData({ showDemo: true });
  },

  // 用示范句填入，学生再改成自己的话；真实 AI 题没有 demo 时用 hint 兜底
  onUseDemo() {
    const item = this.data.qs[this.data.qi] || {};
    this.setData({ answer: item.demo || item.hint || '', feedback: '', showDemo: true, pointResult: null });
    wx.showToast({ title: '已填入，建议改成你自己的话', icon: 'none' });
  },

  // 手动标记通过：AI 判定只是辅助引导，学生确认自己讲清楚了就放行，避免判定过严卡死
  onManualPass() {
    if (this.data.passed) return;
    wx.showModal({
      title: '手动标记通过',
      content: 'AI 判定只做辅助引导，不是绝对评分。确认你已经能用自己的话讲清楚这一问了吗？',
      confirmText: '确认通过',
      cancelText: '再讲讲',
      success: (r) => {
        if (r.confirm) {
          const text = (this.data.answer || '').trim() || '（手动标记通过）';
          const upd = upsertAnswer(this.data.answers, this.data.qi, text, true);
          this.setData({
            passed: true,
            feedback: '你自己确认已讲清楚（手动通过）。',
            hint: '',
            showDemo: false,
            answers: upd,
            passedCount: countPassed(upd),
            pointResult: null
          });
        }
      }
    });
  },

  // 退出本题：不通过就不能算学会，但必须允许放弃
  onQuit() {
    wx.showModal({
      title: '退出这一题？',
      content: '退出后这题不算讲回，不会被记成已学会。',
      confirmText: '退出',
      cancelText: '继续',
      success: (r) => {
        if (r.confirm) this.onAgain();
      }
    });
  },

  // 回看讲解：从第一块重新看，不跳过
  onBackToExplain() {
    this.setData({
      step: 'explain',
      bi: 0,
      explainNotice: '',
      answer: '',
      feedback: '',
      hint: '',
      passed: false
    }, () => this.syncFuncDemo(this.data.question));
  },

  // 已经懂了：跳过讲解，直接回到复述输入（保留上次写的文字）
  onSkipExplain() {
    const item = this.data.qs[this.data.qi] || {};
    this.setData(Object.assign({
      step: 'recall',
      explainNotice: '',
      feedback: '',
      hint: '',
      showDemo: false,
      passed: false,
      errs: {},
      pointResult: null
    }, pointMeta(item)));
  },

  onJudge() {
    const text = (this.data.answer || '').trim();
    const item = this.data.qs[this.data.qi] || {};
    // 判定前再校验一次题面，防止空题进入判定
    if (typeof item.q !== 'string' || !item.q.trim()) {
      wx.showToast({ title: '这一问没加载出来，请返回重试', icon: 'none' });
      return;
    }

    // 存这轮复述原文（按题号更新，同一问只保留一条）
    const ansList = upsertAnswer(this.data.answers, this.data.qi, text, false);
    this.setData({ answers: ansList });

    const compact = text.replace(/\s+/g, '');
    // 没有本地说法组的题走 ai.js 的本地判定
    const groups = (item && Array.isArray(item.accept)) ? item.accept : [];
    if (!groups.length) {
      if (compact.length < 6) {
        this.applyJudge(false, '已提交，但只有结论，没有理由。这一问要讲「为什么」，至少写一句话。', item);
        return;
      }
      getAI().judgeAnswerAsync(text, item).then((r) => {
        this.applyJudge(r.pass, r.msg, item);
      }).catch(() => {
        const r2 = getAI().judgeAnswer(text, item);
        this.applyJudge(r2.pass, r2.msg, item);
      });
      return;
    }

    const short = compact.length < 6;
    // 按要点说法组判定：组内任一说法命中即得该要点，阈值与原来一致
    const ok = recallJudge.judge(text, item).pass;
    const pr = scoreRecallPoints(text, item, ok);

    // 判定后按题号更新这一条的 pass 状态，通过数按题目去重统计
    const upd = upsertAnswer(ansList, this.data.qi, text, ok);
    this.setData({ answers: upd, passedCount: countPassed(upd) });

    if (ok) {
      const errs = this.data.errs;
      errs[this.data.qi] = errs[this.data.qi] || 0;
      this.setData({
        passed: true,
        feedback: '讲清楚了，这一关过了。',
        hint: '',
        pointResult: pr
      });
      // 最后一问讲完就落记录，不依赖用户再去点「保存」
      if (this.data.qi + 1 >= this.data.qs.length) this.saveRecord();
      return;
    }

    const errs = this.data.errs;
    const cur = (errs[this.data.qi] || 0) + 1;
    errs[this.data.qi] = cur;
    const retry = this.data.retry + 1;

    if (cur >= 3) {
      const notice = buildExplainNotice(pr);
      wx.showModal({
        title: '回到讲解',
        content: '连续三次没讲到关键处。我不给你答案，我们再看一遍那一块。',
        showCancel: false,
        success: () => {
          this.setData({ step: 'explain', bi: 0, errs, retry, explainNotice: notice, feedback: '', hint: '', passed: false });
        }
      });
      return;
    }

    const msg = short
      ? '已提交，但只有结论，没有理由。这一问要讲「为什么」，至少写一句话。'
      : (cur === 1 ? '已提交，但关键点没说到。再想想，或者看看提示。' : '还差一点。这次试着说出「为什么」。');
    this.setData({ feedback: msg, hint: item.hint, errs, retry, showDemo: true, pointResult: pr });
  },

  // 云函数判定的落地逻辑：与本地判定保持一致（记录 pass、按题目去重计通过数、连错三次回讲解）
  applyJudge(ok, msg, item) {
    const text = (this.data.answer || '').trim();
    const pr = scoreRecallPoints(text, item, ok);
    const upd = upsertAnswer(this.data.answers, this.data.qi, text, ok);
    this.setData({ answers: upd, passedCount: countPassed(upd) });

    if (ok) {
      const errs = this.data.errs;
      errs[this.data.qi] = errs[this.data.qi] || 0;
      this.setData({
        passed: true,
        feedback: msg || '讲清楚了，这一关过了。',
        hint: '',
        pointResult: pr
      });
      // 最后一问讲完就落记录，不依赖用户再去点「保存」
      if (this.data.qi + 1 >= this.data.qs.length) this.saveRecord();
      return;
    }

    const errs = this.data.errs;
    const cur = (errs[this.data.qi] || 0) + 1;
    errs[this.data.qi] = cur;
    const retry = this.data.retry + 1;

    if (cur >= 3) {
      const notice = buildExplainNotice(pr);
      wx.showModal({
        title: '回到讲解',
        content: '连续三次没讲到关键处。我不给你答案，我们再看一遍那一块。',
        showCancel: false,
        success: () => {
          this.setData({ step: 'explain', bi: 0, errs, retry, explainNotice: notice, feedback: '', hint: '', passed: false });
        }
      });
      return;
    }

    this.setData({ feedback: msg, hint: (item && item.hint) || '', errs, retry, showDemo: true, pointResult: pr });
  },

  onNextQ() {
    const next = this.data.qi + 1;
    if (next < this.data.qs.length) {
      const item = this.data.qs[next] || {};
      this.setData(Object.assign({
        qi: next,
        answer: '',
        feedback: '',
        hint: '',
        demo: item.demo || item.hint || '',
        showDemo: false,
        passed: false,
        pointResult: null
      }, pointMeta(item)));
      return;
    }
    this.saveRecord();
    // 结算看这一轮讲清了哪几句、还差哪句，以及连续练习天数
    this.setData({
      step: 'done',
      settlement: buildSettlement(this.data.answers, this.data.qs, this.data.errs),
      streak: calcStreak(store.list())
    });
  },

  // 三问走完写一条记录：平台版仅存本地（记录页读本地）。
  saveRecord() {
    if (this._savedRun) return false;
    this._savedRun = true;
    const now = Date.now();
    store.add({
      subject: '数学',
      questionId: this.data.questionId || '',
      topicId: this.data.topicId || '',
      question: this.data.question,
      stuck: this.data.stuck,
      topic: this.data.learned || '',
      passedCount: this.data.passedCount,
      retry: this.data.retry,
      retryCount: this.data.retry,
      total: this.data.qs.length,
      time: now,
      timeText: fmtTime(now),
      answers: this.data.answers
    });
    this.setData({ saved: true });
    this.refreshBankSuggestions(store.list());
    return true;
  },

  onSave() {
    if (!this.saveRecord()) {
      wx.showToast({ title: '这一轮已保存', icon: 'none' });
      return;
    }
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  onAgain() {
    this._savedRun = false;
    this.setData({
      step: 'ask',
      question: '',
      learned: '',
      stuck: '',
      tried: '',
      questionId: '',
      topicId: '',
      knowledgeCard: null,
      photoPath: '',
      ocrTip: '',
      canSubmit: false,
      blocks: [],
      bi: 0,
      explainNotice: '',
      qs: [],
      qi: 0,
      answer: '',
      feedback: '',
      hint: '',
      passed: false,
      errs: {},
      retry: 0,
      passedCount: 0,
      answers: [],
      saved: false,
      isFuncDemo: false
    });
    this.refreshReview();
  },

  // 从结算页「再讲一遍」：同一道题重新走讲解与复述，算作新一轮
  onReviewAgain() {
    this._savedRun = false;
    this.setData({
      step: 'explain',
      bi: 0,
      explainNotice: '',
      answer: '',
      feedback: '',
      hint: '',
      passed: false,
      answers: [],
      saved: false
    }, () => this.syncFuncDemo(this.data.question));
  },

  onHistory() {
    // 记录页读本地（与 01 共用同一存储键，01 写的记录可能没有 timeText，这里补齐）
    const records = store.list().map((r) => (r.timeText ? r : Object.assign({}, r, { timeText: r.time ? fmtTime(r.time) : '' })));
    this.setData({
      step: 'history',
      records,
      stats: buildStats(records),
      topicGroups: buildTopicGroups(records),
      showTopicPicker: false,
      expandedIdx: -1
    });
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
                store.clear();
                this.setData({ records: [], stats: null, bankSuggestions: [], topicGroups: [], showTopicPicker: false });
                wx.showToast({ title: '已清空', icon: 'success' });
              }
            }
          });
        }
      }
    });
  },

  toggleTopicPicker() {
    this.setData({ showTopicPicker: !this.data.showTopicPicker });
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
          const records = store.list();
          const filtered = records.filter((r) => (r.topicId || '') !== tid);
          store.save(filtered);
          this.setData({
            records: filtered,
            stats: buildStats(filtered),
            topicGroups: buildTopicGroups(filtered),
            showTopicPicker: filtered.length > 0
          });
          this.refreshBankSuggestions(filtered);
          wx.showToast({ title: '已清空', icon: 'success' });
        }
      }
    });
  },

  toggleHistory(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    this.setData({ expandedIdx: this.data.expandedIdx === idx ? -1 : idx });
  },

  onBack() {
    this.setData({ step: 'ask' });
  },

  onTeacher() {
    // 平台版不注册 teacher 页面，改为提示，避免跳转失败
    wx.showToast({ title: '教师看板在正式版小程序中查看', icon: 'none' });
  },

  // 复习钩子：从最近一条记录里找没讲清的题（用已有 answers 字段推导，不新增存储）
  refreshReview() {
    let records = [];
    try { records = store.list() || []; } catch (e) { records = []; }
    const last = records[0];
    let review = null;
    if (last && Array.isArray(last.answers) && last.question) {
      const fails = last.answers.filter((a) => a && a.pass === false && typeof a.q === 'number');
      const retry = last.retryCount != null ? last.retryCount : (last.retry || 0);
      // 有没过/只说了结论的（体现为答错重试或 pass:false）才算待复习
      if (fails.length || retry > 0) {
        const f = fails.sort((a, b) => a.q - b.q)[0];
        review = {
          question: last.question,
          learned: last.topic || '',
          stuck: last.stuck || '',
          topicId: last.topicId || '',
          questionId: last.questionId || '',
          total: last.total || last.answers.length,
          passed: countPassed(last.answers),
          retry,
          missNo: f ? f.q + 1 : 0
        };
      }
    }
    this.setData({ review });
  },

  // 点复习钩子：带着原题直接回到讲解
  onReview() {
    const r = this.data.review;
    if (!r) return;
    const text = [r.question, r.learned, r.stuck].filter(Boolean).join(' ');
    const blocks = buildBlocks(r.question, r.stuck, r.topicId);
    const card = (r.topicId && getTopicCards()[r.topicId]) || matchCard(text);
    this._savedRun = false;
    this.setData({
      step: 'explain',
      question: r.question,
      learned: r.learned,
      stuck: r.stuck,
      tried: '',
      questionId: r.questionId,
      topicId: r.topicId,
      canSubmit: true,
      blocks,
      bi: 0,
      knowledgeCard: card,
      answers: [],
      saved: false
    }, () => this.syncFuncDemo(r.question));
  },

  // 首页显示今日复习建议（按记录里 topicId 的累计重试取前 3）
  // 首屏不加载 520KB 题库：知识点名直接取记录自带的 topic（题库抽题时是「高中 · 名称」，去掉前缀即可）
  refreshBankSuggestions(records) {
    const map = {};
    const names = {};
    (records || []).forEach((r) => {
      const tid = r.topicId;
      if (!tid) return;
      if (!names[tid]) {
        names[tid] = String(r.topic || '').replace(/^(初三|高中)\s*·\s*/, '').trim();
      }
      const retry = r.retryCount != null ? r.retryCount : (r.retry || 0);
      if (!map[tid]) map[tid] = 0;
      map[tid] += retry;
    });
    const bankSuggestions = Object.keys(map)
      .filter((tid) => map[tid] > 0 && names[tid])
      .sort((a, b) => map[b] - map[a])
      .slice(0, 3)
      .map((tid) => ({ topicId: tid, topicName: names[tid], retry: map[tid] }));
    this.setData({ bankSuggestions });
  },

  // 复习建议：点一下抽该知识点的一道题
  onSuggestPick(e) {
    const tid = e.currentTarget.dataset.tid;
    const pool = getBank().QUESTIONS.filter((q) => q.tid === tid);
    if (!pool.length) { wx.showToast({ title: '该知识点暂无题目', icon: 'none' }); return; }
    const q = pool[Math.floor(Math.random() * pool.length)];
    this.setData({
      question: q.stem,
      learned: q.topic,
      questionId: q.id,
      topicId: q.tid,
      stuck: '',
      canSubmit: true
    });
    wx.showToast({ title: '已抽题：' + q.topic, icon: 'none' });
  },
});
