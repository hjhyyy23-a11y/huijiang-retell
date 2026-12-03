// 知识点小卡片：讲解页展示的基础回顾，纯前端。
// 每张卡片含 keywords（用于匹配题目/卡点文本），命中则在讲解页顶部展示。
// 覆盖演示题库与教师看板演示数据涉及的高一知识点。

const CARDS = [
  {
    title: '函数的定义域',
    keywords: ['定义域', '函数的定义域'],
    body: '定义域就是「x 能取哪些值」。常见限制：分母 ≠ 0；偶次根号下 ≥ 0；对数真数 > 0。最后写成集合或区间。'
  },
  {
    title: '抽象函数定义域',
    keywords: ['抽象函数', '抽象'],
    body: 'f(g(x)) 的定义域是 x 的范围；同一个 f，括号里整体的范围相同。已知 f(x) 定义域求 f(g(x))：令 g(x) 落在原范围内解 x。'
  },
  {
    title: '分数指数幂',
    keywords: ['分数指数幂', '指数幂'],
    body: 'a^(m/n) = ⁿ√(aᵐ)；a^(−n) = 1/aⁿ。注意底数的符号限制，负数开偶次方无意义。'
  },
  {
    title: '指数幂的运算',
    keywords: ['指数幂的运算', '同底数幂', '指数运算'],
    body: '同底数幂相乘 → 指数相加；相除 → 指数相减；(aᵐ)ⁿ = a^(mn)。先把底数化成相同，再合并指数。'
  },
  {
    title: '对数的概念',
    keywords: ['对数的概念', '对数', 'log', 'lg', 'ln'],
    body: 'logₐ N = b 等价于 aᵇ = N。底数 a > 0 且 a ≠ 1，真数 N > 0。常用对数 lg = log₁₀，自然对数 ln = logₑ。'
  },
  {
    title: '对数的运算性质',
    keywords: ['对数的运算', '对数运算', '换底'],
    body: '前提：a>0 且 a≠1，M>0，N>0。logₐ(MN) = logₐM + logₐN；logₐ(M/N) = logₐM − logₐN；logₐMⁿ = n·logₐM；logₐ1 = 0；logₐa = 1；a^(logₐN) = N；换底 logₐb = log_c b / log_c a（c>0 且 c≠1）。注意：logₐ(M+N) 没有拆分公式。'
  },
  {
    title: '求极值（导数）',
    keywords: ['求极值', '极值', '导数'],
    body: '步骤：求导 f′(x) → 令 f′(x)=0 找驻点 → 判断驻点左右导数符号（左正右负→极大，左负右正→极小），或用二阶导数判断。'
  },
  {
    title: '三角恒等变换',
    keywords: ['三角恒等', '恒等变换', '三角函数'],
    body: '根基：sin²θ + cos²θ = 1；再用两角和差、二倍角公式。目标是化成「同名同角」，能约分、能代入特殊值。'
  },
  {
    title: '建系找点坐标（立体几何）',
    keywords: ['建系', '找点坐标', '立体几何', '空间直角'],
    body: '建系原则：让尽量多的点落在坐标轴上。已知点坐标后，求未知点用：中点公式、向量相等、投影、线面垂直关系。先写清每个点的坐标再算。'
  },
  {
    title: '数列求和',
    keywords: ['数列求和', '数列'],
    body: '等差：Sₙ = n(a₁+aₙ)/2；等比：Sₙ = a₁(1−qⁿ)/(1−q)（q≠1）。其它常见：裂项相消、错位相减、分组求和。'
  },
  {
    title: '直线与圆',
    keywords: ['直线与圆', '圆', '解析几何'],
    body: '圆标准方程 (x−a)²+(y−b)²=r²。直线与圆位置关系：算圆心到直线距离 d，d<r 相交、d=r 相切、d>r 相离。'
  },
  {
    title: '均值不等式',
    keywords: ['均值不等式', '基本不等式', '均值'],
    body: 'a + b ≥ 2√(ab)（a,b>0），等号当且仅当 a=b。求最值要验证「一正、二定、三相等」，缺一则不能用。'
  },
  {
    title: '根式化简',
    keywords: ['根式', '根号', '开方'],
    body: '√(a²) = |a|，不是 a。因为平方会把负号抹掉，开出来一定非负。遇到 √(x²) 先判断 x 正负，再去绝对值。'
  },
  {
    title: '做题卡住怎么办',
    keywords: [],
    body: '把题目拆成三步：①已知什么；②要求什么；③从已知到所求，哪一步过不去。卡在概念就回去翻定义，卡在计算就重算上一步。'
  }
];

// 匹配：按命中关键词的总长度加权（更精确/更长的关键词权重更高）；都没命中返回兜底卡片
function matchCard(text) {
  if (!text) return CARDS[CARDS.length - 1];
  const t = String(text);
  let best = null, bestScore = 0;
  for (let i = 0; i < CARDS.length - 1; i++) {
    const c = CARDS[i];
    let score = 0;
    c.keywords.forEach((k) => { if (t.indexOf(k) >= 0) score += k.length; });
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best || CARDS[CARDS.length - 1];
}

module.exports = { CARDS, matchCard };
