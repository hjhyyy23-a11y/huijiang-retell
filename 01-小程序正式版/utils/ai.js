// utils/ai.js
// AI 适配层：页面只调这里的函数。
// aiMode = 'mock' 时用本地规则，跑通流程；换成 'real' 时走真实接口（见文件末尾）。

const topicCards = require('../data/topic-cards.js');
const recallJudge = require('./recall-judge.js');

function isMock() {
  const app = getApp();
  return !app || !app.globalData || app.globalData.aiMode !== 'real';
}

// 真实 AI 调用超时（毫秒）。超过就回退离线 mock，并弹提示，保证演示不翻车。
// 取 18 秒：短于云函数的 20 秒超时，又给 DeepSeek 留出足够生成时间。
const AI_TIMEOUT = 18000;

// 固定演示题：f(x)=x²−2x+3 在 [0,3] 上求值域（不解析任意公式）
function isFuncDemoQuestion(question) {
  const s = String(question || '')
    .replace(/\s+/g, '')
    .replace(/[−－–—]/g, '-')
    .replace(/²/g, '2')
    .replace(/\^/g, '')
    .toLowerCase();
  return s.indexOf('x2-2x+3') >= 0 && (s.indexOf('值域') >= 0 || s.indexOf('0,3]') >= 0 || s.indexOf('[0,3') >= 0);
}

function withTimeout(promise) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), AI_TIMEOUT))
  ]);
}

// 统一的回退提示：超时或接口失败都告诉用户发生了什么，然后退回离线模式
function notifyFallback(e) {
  const isTimeout = e && e.message === 'TIMEOUT';
  try {
    wx.showToast({
      title: isTimeout ? 'AI 响应超时，已切换离线演示模式' : 'AI 暂时不可用，已切换离线演示模式',
      icon: 'none',
      duration: 2500
    });
  } catch (err) {}
}

/* ---------------- 假 AI：本地规则 ---------------- */

// 根据 session 生成"分块讲解"
function mockExplain(session) {
  const stuck = (session.stuck || '').trim();
  const question = (session.question || '').trim();

  // 固定演示题：二次函数在闭区间上的值域（避免命中下面的 f(x) 定义域规则）
  if (isFuncDemoQuestion(question)) {
    return [
      {
        title: '值域到底在问什么',
        content:
          'x 只能在 [0, 3] 里取，这段范围叫定义域。\n' +
          '定义域就是 x 能取的范围。\n' +
          '值域是 x 把 [0, 3] 走完时，y 能取到的所有数。\n' +
          '一句话：定义域看 x，值域看 y。'
      },
      {
        title: '先配方，找到顶点',
        content:
          '先配方：x² − 2x + 3 = (x − 1)² + 2。\n' +
          '配方就是把式子凑成 (x − 1)² + 2，好直接看出顶点。\n' +
          '顶点是 (1, 2)，也就是 x = 1 时，y = 2。\n' +
          '也能直接套公式：x = −b/(2a) = −(−2)/2 = 1。\n' +
          '这里 x = −b/(2a) 求的是对称轴——图像左右对称的那条竖线，顶点就在线上。\n' +
          '公式只是不用每次配方的捷径。'
      },
      {
        title: '再和两个端点比',
        content:
          '顶点 x = 1 落在 [0, 3] 里面，才有资格当最值。\n' +
          '顶点要是在区间外，就只管两个端点。\n' +
          '现在算端点：f(0) = 3，f(3) = 6。\n' +
          '三个数摆一起：端点 3、顶点 2、端点 6。\n' +
          '最小是 2，最大是 6。\n' +
          '所以值域是 [2, 6]。\n' +
          '下面拖动区间，只是看区间怎么变；原题 [0, 3] 的答案还是 [2, 6]。'
      }
    ];
  }

  // 规则 1：根号开平方 / 绝对值
  if (/根号|开方|绝对值|√/.test(stuck + question)) {
    return [
      {
        title: '先看这一步在问什么',
        content:
          '√(a²) 问的是：a 的平方开根号，结果是多少。\n' +
          '注意：平方会把负号抹掉，所以开出来永远不是负数。'
      },
      {
        title: '用数字试一下',
        content:
          '√(3²) = √9 = 3\n' +
          '√((−3)²) = √9 = 3   ← 这里是 3，不是 −3\n\n' +
          '所以规律是：√(a²) = |a|'
      },
      {
        title: '套到你的题上',
        content:
          '把括号里的 (√3 − 2) 看成 a：\n' +
          '√((√3 − 2)²) = |√3 − 2|\n\n' +
          '因为 √3 ≈ 1.732 < 2，所以 √3 − 2 是负数。\n' +
          '负数去绝对值要变号：|√3 − 2| = 2 − √3'
      }
    ];
  }

  // 规则 2：抽象函数定义域
  if (/定义域|f\(x|抽象函数/.test(stuck + question)) {
    return [
      {
        title: '先分清"谁的范围"',
        content:
          '定义域题永远问的是 x 的范围。\n' +
          '但 f(  ) 括号里那一整块，才是 f "认"的范围。\n\n' +
          '这两件事不要混。'
      },
      {
        title: '四步走，一步不能跳',
        content:
          '① 抄出已知 x 的范围\n' +
          '② 算出括号整体的范围（f 认这个）\n' +
          '③ 把新的括号塞进这个范围\n' +
          '④ 解出新的 x'
      },
      {
        title: '用数字验方向',
        content:
          '若 f(x+1) 的定义域是 [1,4]：\n' +
          'x=1 时括号是 2；x=4 时括号是 5\n' +
          '→ f 认的范围是 [2,5]\n\n' +
          '不是反过来去求 x。'
      }
    ];
  }

  // 规则 3：命中了真实知识点 → 用知识点库的定义和掌握标准生成（不是通用模板）
  const card = session.topicId && topicCards[session.topicId];
  if (card) {
    const parts = String(card.body || '').split('掌握标准：');
    const def = (parts[0] || '').trim();
    const crit = (parts[1] || '').trim().replace(/。$/, '');
    const critLines = crit ? crit.split('；').filter(Boolean).map((x, i) => (i + 1) + '. ' + x).join('\n') : '';
    return [
      {
        title: '先定位这一步考什么',
        content:
          '这道题落在「' + card.title + '」这个知识点上。\n' +
          (question ? '题目：' + question + '\n\n' : '') +
          '先别急着算，先确认：这个概念到底在说什么。'
      },
      {
        title: '这个概念是什么',
        content: def || ('「' + card.title + '」：把定义用自己的话讲一遍，讲不出来就是这里没懂。')
      },
      {
        title: '能讲出这几条，才算真懂',
        content:
          (critLines || '1. 能用一句话说出它的定义\n2. 能举一个例子') +
          (stuck ? '\n\n你说卡在：' + stuck + '\n对照上面几条，先找出你已经能讲的那条，再补不能讲的那条。' : '')
      }
    ];
  }

  // 规则 4：默认兜底
  return [
    {
      title: '先确认你卡在哪',
      content:
        '你说卡在：' + (stuck || '还没说清楚') + '\n\n' +
        '我们先只解决这一步，其他先放着。'
    },
    {
      title: '回到定义',
      content:
        '把这一步涉及的概念，用一句话说清楚它"是什么"。\n' +
        '说不清楚，就是这里没懂。'
    },
    {
      title: '再套一次',
      content:
        '现在把刚才那句话，套回你的题目里。\n' +
        '能套上，这一步就通了。'
    }
  ];
}

// 根据 session 生成"复述题"（每次一道，逐层追问）
function mockRecallQuestions(session) {
  const stuck = (session.stuck || '').trim();
  const question = (session.question || '').trim();

  // 固定演示题：围绕顶点与端点追问
  if (isFuncDemoQuestion(question)) {
    return [
      {
        q: '为什么这道题不能只代两个端点？',
        keywords: ['顶点', '最小', '区间'],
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
        keywords: ['1', '2', '顶点'],
        points: ['配方后对称轴是 x = 1', '顶点纵坐标是 2，也就是最小值', '把结果写成顶点式'],
        accept: [
          ['对称轴是x=1', '对称轴x=1', '对称轴为x=1', 'x=1', '对称轴是1', '对称轴为1', '−b/(2a)=1', '-b/(2a)=1', 'x=-b/2a', '顶点的横坐标是1', '横坐标是1', '横坐标1', '顶点是(1,2)', '顶点(1,2)', '顶点x=1', '顶点是x=1', '顶点坐标是(1,2)', '顶点坐标为(1,2)', '顶点坐标(1,2)', '(x-1)2', '(x−1)²', 'x-1的平方', 'x减1的平方'],
          ['纵坐标是2', '纵坐标2', '最小值是2', '最小值为2', '最小值2', '最小值=2', 'y=2', '顶点纵坐标2', '顶点y=2', '顶点是2', '最低点2', '最小是2'],
          ['顶点式', '(x-1)2+2', '(x−1)²+2', '(x-1)^2+2', '(x−1)^2+2', '(x-1)平方+2', '(x−1)平方+2', 'x-1的平方+2', '配方得到(x-1)²+2', '配成(x-1)²+2', '顶点式(x-1)²+2', '配成(x-1)', '配方得到(x-1)', '写成(x-1)', 'f(x)=(x-1)2+2', 'y=(x-1)2+2', '完全平方', '配成完全平方']
        ],
        hint: 'f(x) = (x − 1)² + 2。',
        demo: '配方得到 f(x) = (x − 1)² + 2，顶点是 (1, 2)，最小值是 2。'
      },
      {
        q: '再比较端点，值域是多少？',
        keywords: ['6', '2', '值域'],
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

  if (/根号|开方|绝对值|√/.test(stuck + question)) {
    return [
      {
        q: '为什么 √(a²) 开出来不能直接写 a？',
        keywords: ['负', '正', '绝对值'],
        points: ['说明 a 可能是负数', '指出平方后一定非负', '得出要加绝对值'],
        accept: [
          ['a可能是负数', 'a可以是负数', 'a为负数', 'a是负数', 'a是负的', 'a小于0', 'a<0', '当a<0', 'a取负', 'a为负', '负数时', 'a也可能是负'],
          ['平方是正数', '平方一定非负', '平方后非负', '平方之后是正的', '平方结果≥0', '平方不小于0', '平方把负号消掉', '平方后负号没了', '(-3)的平方是9', '√9=3', '平方后是正数', '平方一定为正', '平方后为正', '平方后≥0', '平方非负'],
          ['加绝对值', '写成|a|', '取绝对值', '绝对值符号', '|a|', '要带绝对值', '外面加绝对值', '绝对值']
        ],
        hint: '想想 a 是负数的时候，平方之后负号还在不在。',
        demo: '因为 a 可能是负数，负数的平方是正数，所以开出来要加绝对值，写成 |a|。'
      },
      {
        q: '那你这道题里，(√3 − 2) 是正是负？为什么？',
        keywords: ['负', '1.7', '2'],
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
        keywords: ['2', '√3', '负'],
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

  if (/定义域|f\(x|抽象函数/.test(stuck + question)) {
    return [
      {
        q: '定义域题里，我们求的到底是谁的范围？',
        keywords: ['x'],
        points: ['最后落到 x 的范围'],
        accept: [
          ['求x的范围', 'x的取值范围', 'x的范围', '问的是x', '最后是x', '求的是x', '定义域是x', '落到x', '求x', 'x范围']
        ],
        hint: '题目最后问的是哪个字母？',
        demo: '我们求的是 x 的范围，不是括号整体的范围。'
      },
      {
        q: 'f 认的范围，和 x 的范围，是同一个东西吗？',
        keywords: ['不是', '括号'],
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
        keywords: ['抄', '已知', '范围'],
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

  // 命中真实知识点：用「讲定义 → 讲判断条件 → 讲给别人听」三层追问
  const card = session.topicId && topicCards[session.topicId];
  if (card) {
    const parts = String(card.body || '').split('掌握标准：');
    const def = (parts[0] || '').trim();
    const crits = (parts[1] || '').trim().replace(/。$/, '').split('；').filter(Boolean);
    const c0 = crits[0] || '';
    const c1 = crits[1] || c0;
    return [
      {
        q: '「' + card.title + '」用你自己的话说一遍，它到底是什么意思？',
        keywords: ['因为', '所以', '指', '表示', '就是'].concat(tokens(card.title)),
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
        keywords: tokens(c0).concat(['条件', '因为']),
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
        keywords: ['因为', '所以'].concat(tokens(c1)),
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
      keywords: ['因为', '所以'],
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

/* ---------------- 对外接口 ---------------- */

// 生成讲解（返回 Promise，保持和真实接口一致的调用方式）
function getExplain(session) {
  return new Promise((resolve) => {
    if (isMock()) {
      setTimeout(() => resolve(mockExplain(session)), 400);
    } else {
      callRealExplain(session).then(resolve);
    }
  });
}

// 生成复述题：一律用本地题库，保证题目自带要点说法组，判定可预测
function getRecallQuestions(session) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(mockRecallQuestions(session)), 200);
  });
}

// 判断学生的回答是否过关：按要点说法组匹配，组内任一说法命中即得该要点。
// 纯本地规则，不调用模型；阈值见 04-文档/回讲-判定规范.md。
function judgeAnswer(answer, item) {
  return recallJudge.judge(answer, item);
}

// 复述判定完全本地化，不调用云函数，保证同一回答判定稳定
function judgeAnswerAsync(answer, item) {
  return Promise.resolve(judgeAnswer(answer, item));
}

/* ---------------- 真实接口 ---------------- */

// 走云函数；任何异常都退回本地规则，保证演示不中断。
// 页面代码一行都不用动。

function callRealExplain(session) {
  return withTimeout(wx.cloud.callFunction({ name: 'aiExplain', data: { type: 'explain', session } }))
    .then((res) => {
      const r = (res && res.result) || {};
      if (Array.isArray(r.blocks) && r.blocks.length) return r.blocks;
      console.warn('[回讲] aiExplain 无有效返回，退回 mock：', r.error);
      notifyFallback(new Error('EMPTY'));
      return mockExplain(session);
    })
    .catch((e) => {
      console.warn('[回讲] aiExplain 调用失败，退回 mock：', e);
      notifyFallback(e);
      return mockExplain(session);
    });
}

// 拍照识题：上传图片 → 云函数 OCR → 返回题目文字
// 离线模式下返回一道示例题，演示完整流程（会明确告知是演示）
const OCR_DEMO = [
  '化简 √((√3 − 2)²)',
  '已知函数 f(x) = x² − 4x + 3，求它在区间 [0, 3] 上的最小值',
  '在 △ABC 中，a = 3，b = 4，∠C = 90°，求边 c'
];
let ocrIndex = 0;

function mockOcr() {
  const text = OCR_DEMO[ocrIndex % OCR_DEMO.length];
  ocrIndex++;
  return { text: text, demo: true };
}

async function ocrQuestion(filePath) {
  if (isMock()) {
    return mockOcr();
  }
  try {
    const up = await withTimeout(wx.cloud.uploadFile({
      cloudPath: 'ocr/' + Date.now() + '.jpg',
      filePath: filePath
    }));
    const res = await withTimeout(wx.cloud.callFunction({
      name: 'ocrQuestion',
      data: { fileID: up.fileID }
    }));
    const r = (res && res.result) || {};
    if (!r.ok || !r.text) throw new Error(r.err || '识别失败');
    return { text: r.text, demo: false };
  } catch (e) {
    notifyFallback(e);
    return mockOcr();
  }
}

module.exports = {
  getExplain,
  getRecallQuestions,
  judgeAnswer,
  judgeAnswerAsync,
  ocrQuestion,
  // 选图失败时的兜底：直接给一道演示识别题，保证演示流程不断
  demoOcr: mockOcr
};
