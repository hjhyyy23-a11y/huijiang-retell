// utils/recall-judge.js
// 「讲回来」判定：按要点说法组匹配，组内任一说法命中即得该要点。
// 纯本地规则，不调用任何模型；题目对象用 points + accept 两个平行数组描述。
// 规范见 04-文档/回讲-判定规范.md。

// 归一化：去空白、统一负号与全角括号、去掉句读和冒号、转小写。
// 注意保留小数点和逗号，避免把 1.7 变成 17。
function normalizeText(s) {
  return String(s || '')
    .replace(/\s+/g, '')
    .replace(/[−－–—]/g, '-')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[［【]/g, '[')
    .replace(/[］】]/g, ']')
    .replace(/，/g, ',')
    .replace(/、/g, ',')
    .replace(/[；;：:！!？?]/g, '')
    .replace(/。/g, '')
    .toLowerCase();
}

// 把一句话拆成可选说法：原句 + 按「的 / 与 / 和 / 及 / 标点」拆出的短语。
// 只用于知识点卡这类自动生成的题目，让「图形的旋转」也能被「旋转」命中。
function phraseVariants(s) {
  const t = String(s || '').trim();
  if (!t) return [];
  const out = [t];
  t.split(/[的与和及、，,；;。:：\s]+/).forEach((x) => {
    if (x.length >= 2 && out.indexOf(x) < 0) out.push(x);
  });
  return out;
}

// 一个要点是否命中：说法组里任意一条出现在回答里（归一化后做子串匹配）
function matchGroup(normalizedText, group) {
  if (!Array.isArray(group)) return false;
  return group.some((phrase) => {
    const p = normalizeText(phrase);
    return p && normalizedText.indexOf(p) >= 0;
  });
}

// 取题目的说法组：优先 accept；老数据退化为「一个关键词一组」
function getGroups(item) {
  if (item && Array.isArray(item.accept) && item.accept.length) return item.accept;
  const kws = (item && (item.k || item.keywords)) || [];
  return kws.filter(Boolean).map((k) => [k]);
}

// 只有连接词、没有实际内容的回答，按空话处理
const FILLER_RE = /因为|所以|由于|因此|如果|当|说明|表示|就是|指|这样|那样|这个|那个|东西|一下|然后|其实|应该|可以|知道|不会|不知道|嗯|呃/g;

function isFillerOnly(compact) {
  return compact.replace(FILLER_RE, '').length < 2;
}

// 判定是否过关。阈值与原有关键词判分保持一致：
// ① 覆盖 ≥60% 要点且去空白后 ≥10 字；
// ② 或覆盖 ≥40% 要点、有因果表述且去空白后 ≥16 字。
function judge(answer, item) {
  const raw = String(answer || '');
  const compact = raw.replace(/\s+/g, '');
  const hint = (item && item.hint) || '';
  if (compact.length < 6) {
    return {
      pass: false,
      msg: '已提交，但只有结论，没有理由。这一问要讲「为什么」，至少写一句话。',
      hint
    };
  }

  const groups = getGroups(item);
  const total = groups.length;
  const text = normalizeText(raw);
  // 产品允许「先照着示范说，再改成自己的话」：原样包含示范句也算过
  const demo = normalizeText(item && item.demo);
  if (demo.length >= 6 && text.indexOf(demo) >= 0) {
    return { pass: true, msg: '讲清楚了，这一关过了。', hint };
  }
  const hitCount = groups.filter((g) => matchGroup(text, g)).length;
  const ratio = total ? hitCount / total : 1;
  const hasReason = /因为|所以|由于|因此|如果|当|说明|表示|就是|指/.test(raw);
  const pass = !isFillerOnly(compact) &&
    ((ratio >= 0.6 && compact.length >= 10) ||
     (ratio >= 0.4 && hasReason && compact.length >= 16));

  if (pass) return { pass: true, msg: '讲清楚了，这一关过了。', hint };

  const lack = Math.max(0, Math.ceil(total * 0.6) - hitCount);
  return {
    pass: false,
    msg: lack > 0
      ? '已提交，但还差 ' + lack + ' 个关键点没说到。'
      : '已提交，但还没有讲出「为什么」。',
    hint
  };
}

// 生成「讲到 x/n 个要点」的展示数据，文案与原来保持一致。
function scorePoints(answer, item, pass) {
  const pts = (item && Array.isArray(item.points)) ? item.points : [];
  const groups = getGroups(item);
  if (!pts.length || pts.length !== groups.length) return null;
  const text = answer || '';
  const compact = text.replace(/\s+/g, '');
  const normalized = normalizeText(text);
  const rows = groups.map((group, i) => ({
    label: pts[i] || ('要点 ' + (i + 1)),
    hit: compact.length >= 6 && matchGroup(normalized, group)
  }));
  const total = rows.length;
  const need = Math.max(1, Math.ceil(total * 0.6));
  const hitCount = rows.filter((r) => r.hit).length;
  const hitText = rows.filter((r) => r.hit).map((r) => r.label).join('；');
  const missText = rows.filter((r) => !r.hit).map((r) => r.label).join('；');
  let note;
  if (pass) {
    note = hitText ? '已讲到：' + hitText : '';
  } else if (missText) {
    note = '还缺：' + missText;
    if (hitCount >= need) note += '（要点已够，但理由还没讲完整）';
  } else {
    note = '要点都提到了，但理由还没讲完整，再说清「为什么」。';
  }
  return {
    pass: !!pass,
    total,
    hitCount,
    need,
    hitText,
    missText,
    note
  };
}

module.exports = {
  normalizeText,
  phraseVariants,
  matchGroup,
  judge,
  scorePoints
};
