/* 诊断引擎：纯逻辑，不碰 DOM。
 * 浏览器里挂到 window.DIAG；Node 里 module.exports。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DIAG = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ATTEMPTS_PER_TOPIC = 3;
  var LIMIT_MIN = 8;
  var LIMIT_MAX = 30;
  var DEFAULT_LIMIT = 16;
  var STATUSES = ['mastered', 'shaky', 'weak', 'untested'];
  var DIFF_RANK = { basic: 0, standard: 1, advanced: 2 };
  var TYPES = ['numeric', 'choice', 'short', 'self'];

  /* ------------------------------------------------------------ 基础工具 */

  function sha256(str) {
    // 同步 SHA-256，返回 16 进制字符串
    function ror(x, n) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var bytes = [];
    var s = unescape(encodeURIComponent(String(str)));
    for (var i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var b = 7; b >= 0; b--) bytes.push((bitLen / Math.pow(2, b * 8)) & 0xff);

    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = ror(w[t - 15], 7) ^ ror(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = ror(w[t - 2], 17) ^ ror(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var maj = (a & bb) ^ (a & c) ^ (bb & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + bb) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }

  function hash01(str) {
    return parseInt(sha256(str).slice(0, 8), 16) / 4294967296;
  }

  function normalizeText(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[\u3000\s]+/g, '')
      .replace(/[，、；;]/g, ',')
      .replace(/[×✕✖]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[－−]/g, '-')
      .toLowerCase();
  }

  /* ------------------------------------------------------------ 受限求值器
   * 支持：数字、+ - * / // % **、括号、一元负号、数组字面量、
   *      sqrt/log/lg/abs/max/min/isqrt/Fraction、常量 pi/e。
   * 拒绝：标识符属性访问、赋值、函数定义、字符串。
   */
  function evaluate(expr) {
    var src = String(expr == null ? '' : expr).trim();
    if (!src) throw new Error('空表达式');
    var pos = 0;
    var FUNCS = {
      sqrt: Math.sqrt, abs: Math.abs, isqrt: Math.floor,
      max: Math.max, min: Math.min,
      log: function (x, b) { return b === undefined ? Math.log(x) : Math.log(x) / Math.log(b); },
      lg: function (x) { return Math.log10 ? Math.log10(x) : Math.log(x) / Math.LN10; },
      Fraction: function (a, b) { if (b === undefined) b = 1; if (!b) throw new Error('分母为 0'); return a / b; }
    };

    function skip() { while (pos < src.length && /\s/.test(src[pos])) pos++; }
    function peek() { skip(); return src[pos]; }
    function eat(ch) { if (peek() === ch) { pos++; return true; } return false; }

    function parseExpr() {
      var v = parseTerm();
      for (;;) {
        skip();
        if (eat('+')) v = v + parseTerm();
        else if (eat('-')) v = v - parseTerm();
        else return v;
      }
    }
    function parseTerm() {
      var v = parseUnary();
      for (;;) {
        skip();
        if (src[pos] === '*' && src[pos + 1] === '*') break;
        if (eat('*')) v = v * parseUnary();
        else if (src[pos] === '/' && src[pos + 1] === '/') { pos += 2; v = Math.floor(v / parseUnary()); }
        else if (eat('/')) v = v / parseUnary();
        else if (eat('%')) v = v % parseUnary();
        else return v;
      }
      return v;
    }
    function parseUnary() {
      skip();
      if (eat('-')) return -parseUnary();
      if (eat('+')) return parseUnary();
      return parsePower();
    }
    function parsePower() {
      var base = parseAtom();
      skip();
      if (src[pos] === '*' && src[pos + 1] === '*') {
        pos += 2;
        return Math.pow(base, parseUnary());
      }
      return base;
    }
    function parseAtom() {
      skip();
      if (eat('[')) {
        var arr = [];
        skip();
        if (!eat(']')) {
          do { arr.push(parseExpr()); } while (eat(','));
          if (!eat(']')) throw new Error('数组未闭合');
        }
        return arr;
      }
      if (eat('(')) {
        var v = parseExpr();
        if (!eat(')')) throw new Error('括号未闭合');
        return v;
      }
      var m = /^\d+(\.\d+)?/.exec(src.slice(pos));
      if (m) { pos += m[0].length; return parseFloat(m[0]); }
      m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(pos));
      if (m) {
        var name = m[0];
        pos += name.length;
        if (name === 'pi') return Math.PI;
        if (name === 'e') return Math.E;
        if (!FUNCS[name]) throw new Error('不允许的标识符：' + name);
        if (!eat('(')) throw new Error('缺少参数');
        var args = [];
        skip();
        if (!eat(')')) {
          do { args.push(parseExpr()); } while (eat(','));
          if (!eat(')')) throw new Error('函数未闭合');
        }
        return FUNCS[name].apply(null, args);
      }
      throw new Error('无法解析：' + src.slice(pos));
    }

    var value = parseExpr();
    skip();
    if (pos !== src.length) throw new Error('多余内容：' + src.slice(pos));
    return value;
  }

  function splitParts(s) {
    return normalizeText(s).split(',').filter(function (x) { return x !== ''; });
  }

  function toNumber(text) {
    var s = normalizeText(text).replace(/√(\d+(?:\.\d+)?)/g, 'sqrt($1)').replace(/√\(/g, 'sqrt(');
    try {
      var v = evaluate(s);
      return typeof v === 'number' && isFinite(v) ? v : null;
    } catch (e) { return null; }
  }

  function numbersEqual(a, b) {
    return Math.abs(a - b) <= 1e-9;
  }

  function answerTextOf(q) {
    if (q.type === 'choice') {
      var hit = (q.choices || []).filter(function (c) { return c.key === q.answer; })[0];
      return hit ? hit.key + '．' + hit.text : q.answer;
    }
    return String(q.answer);
  }

  /* ------------------------------------------------------------ 判定 */

  function checkAnswer(q, input) {
    var raw = String(input == null ? '' : input);
    if (q.type === 'self') {
      return { correct: raw === 'yes' || raw === 'correct', expected: answerTextOf(q) };
    }
    if (q.type === 'choice') {
      var key = raw.trim().toUpperCase();
      if (key && key.length === 1) return { correct: key === q.answer, expected: answerTextOf(q) };
      var chosen = (q.choices || []).filter(function (c) { return normalizeText(c.text) === normalizeText(raw); })[0];
      return { correct: !!chosen && chosen.key === q.answer, expected: answerTextOf(q) };
    }
    if (q.type === 'numeric') {
      var a = normalizeText(q.answer);
      var b = normalizeText(raw);
      if (a === b) return { correct: true, expected: answerTextOf(q) };
      var pa = splitParts(q.answer);
      var pb = splitParts(raw);
      if (pa.length === pb.length && pa.length > 0) {
        var ok = pa.every(function (part, i) {
          var x = toNumber(part);
          var y = toNumber(pb[i]);
          return x !== null && y !== null && numbersEqual(x, y);
        });
        if (ok) return { correct: true, expected: answerTextOf(q) };
      }
      return { correct: false, expected: answerTextOf(q) };
    }
    // short
    var na = normalizeText(q.answer);
    var nb = normalizeText(raw);
    var correct = !!nb && na === nb;
    if (!correct) {
      var vx = toNumber(q.answer);
      var vy = toNumber(raw);
      correct = vx !== null && vy !== null && numbersEqual(vx, vy);
    }
    return { correct: correct, expected: answerTextOf(q) };
  }

  /* ------------------------------------------------------------ 索引 */

  function chapterKeyOf(topic) {
    if (!topic) return '';
    var ch = String(topic.chapter || '');
    var sec = String(topic.section || '');
    if (sec && ch.length > sec.length && ch.slice(-sec.length) === sec) {
      return ch.slice(0, -sec.length).trim();
    }
    return ch;
  }

  function volumeOf(topic) {
    return String((topic && topic.chapter) || '').split(' ')[0] || '未分册';
  }

  function stageOfGrade(grade) {
    var g = Number(grade);
    if (g >= 1 && g <= 6) return 'p';
    if (g >= 7 && g <= 9) return 'j';
    if (g >= 10 && g <= 12) return 'h';
    return '';
  }

  function buildIndex(data) {
    var topics = (data && data.topics) || [];
    var questions = (data && data.questions) || [];
    var deps = (data && data.dependencies) || [];
    var topicById = {};
    var orderOf = {};
    var chapters = {};
    var volumeNames = [];
    var topicsByChapter = {};

    topics.forEach(function (t, i) {
      topicById[t.id] = t;
      orderOf[t.id] = i;
      var vol = volumeOf(t);
      if (volumeNames.indexOf(vol) < 0) volumeNames.push(vol);
      var key = chapterKeyOf(t);
      if (!chapters[key]) chapters[key] = { key: key, label: key, volume: vol, grade: Number(t.grade) || 0, topics: [] };
      chapters[key].topics.push(t);
      topicsByChapter[key] = chapters[key].topics;
    });

    var questionsByTopic = {};
    questions.forEach(function (q) {
      (questionsByTopic[q.topicId] = questionsByTopic[q.topicId] || []).push(q);
    });
    Object.keys(questionsByTopic).forEach(function (tid) {
      questionsByTopic[tid].sort(function (a, b) {
        return qNum(a.id) - qNum(b.id);
      });
    });

    var questionById = {};
    questions.forEach(function (q) { questionById[q.id] = q; });

    var prereqs = {};
    var dependents = {};
    deps.forEach(function (d) {
      var rec = { id: d.prerequisiteId, strength: d.strength, reason: d.reason || '' };
      (prereqs[d.topicId] = prereqs[d.topicId] || []).push(rec);
      (dependents[d.prerequisiteId] = dependents[d.prerequisiteId] || []).push({ id: d.topicId, strength: d.strength });
    });
    Object.keys(prereqs).forEach(function (tid) {
      prereqs[tid].sort(function (a, b) {
        if (a.strength !== b.strength) return a.strength === 'hard' ? -1 : 1;
        return (orderOf[a.id] || 0) - (orderOf[b.id] || 0);
      });
    });

    return {
      topics: topics,
      questions: questions,
      dependencies: deps,
      topicById: topicById,
      questionById: questionById,
      orderOf: orderOf,
      chapters: chapters,
      topicsByChapter: topicsByChapter,
      questionsByTopic: questionsByTopic,
      prereqs: prereqs,
      dependents: dependents,
      volumeNames: volumeNames
    };
  }

  function qNum(id) {
    var m = /_q(\d+)$/.exec(String(id));
    return m ? parseInt(m[1], 10) : 0;
  }

  /* ------------------------------------------------------------ 数据校验 */

  function validateData(data) {
    var errors = [];
    var warnings = [];
    var topics = data.topics || [];
    var questions = data.questions || [];
    var deps = data.dependencies || [];
    if (!Array.isArray(topics) || !topics.length) errors.push('topics.json 必须是非空裸数组');
    if (!Array.isArray(questions) || !questions.length) errors.push('questions.json 必须是非空裸数组');
    if (!Array.isArray(deps)) errors.push('dependencies.json 必须是裸数组');

    var ids = {};
    var chapterGrades = {};
    topics.forEach(function (t) {
      if (!/^[A-Za-z0-9_]+$/.test(t.id || '')) errors.push('知识点 id 非法：' + t.id);
      if (ids[t.id]) errors.push('知识点 id 重复：' + t.id);
      ids[t.id] = t;
      if (typeof t.grade !== 'number' || t.grade < 1 || t.grade > 12) {
        errors.push('grade 必须是 1–12 的数字：' + t.id + ' -> ' + t.grade);
      }
      if (!t.chapter || String(t.chapter).split(' ').length < 2) errors.push('chapter 格式不完整：' + t.id);
      if (!Array.isArray(t.mastery_criteria) || t.mastery_criteria.length < 2 || t.mastery_criteria.length > 4) {
        warnings.push('mastery_criteria 应为 2–4 条：' + t.id);
      }
      if (!t.diagnostic_question || typeof t.diagnostic_question.question !== 'string') {
        warnings.push('缺少 diagnostic_question：' + t.id);
      }
      var key = chapterKeyOf(t);
      if (chapterGrades[key] === undefined) chapterGrades[key] = t.grade;
    });

    var qByTopic = {};
    var qIds = {};
    questions.forEach(function (q) {
      if (!ids[q.topicId]) errors.push('题目指向不存在的知识点：' + q.id);
      if (!TYPES.includes(q.type)) errors.push('题型非法：' + q.id + ' -> ' + q.type);
      if (['basic', 'standard', 'advanced'].indexOf(q.difficulty) < 0) errors.push('难度非法：' + q.id);
      if (!qIds[q.id]) qIds[q.id] = true; else errors.push('题目 id 重复：' + q.id);
      var prefix = String(q.topicId) + '_q';
      if (q.id.indexOf(prefix) !== 0 || !/^\d+$/.test(q.id.slice(prefix.length))) {
        errors.push('题目 id 必须形如 ' + prefix + '<数字>：' + q.id);
      }
      if (typeof q.answer !== 'string') errors.push('answer 必须是字符串：' + q.id);
      (qByTopic[q.topicId] = qByTopic[q.topicId] || []).push(q);
      if (q.type === 'choice') {
        if (!Array.isArray(q.choices) || q.choices.length < 2) errors.push('choice 缺选项：' + q.id);
        else {
          var keys = q.choices.map(function (c) { return c.key; });
          var texts = q.choices.map(function (c) { return normalizeText(c.text); });
          if (new Set(keys).size !== keys.length) errors.push('选项 key 重复：' + q.id);
          if (new Set(texts).size !== texts.length) errors.push('选项文字重复：' + q.id);
          if (keys.indexOf(q.answer) < 0) errors.push('答案 key 不在选项中：' + q.id);
        }
      }
      if (q.verify) {
        try {
          var v = evaluate(q.verify);
          if (q.type === 'numeric') {
            var parts = splitParts(q.answer);
            var vals = Array.isArray(v) ? v : [v];
            var ok = parts.length === vals.length && parts.every(function (p, i) {
              var n = toNumber(p);
              return n !== null && numbersEqual(n, vals[i]);
            });
            if (!ok) warnings.push('verify 与答案不一致：' + q.id);
          }
        } catch (e) {
          warnings.push('verify 无法求值：' + q.id);
        }
      }
    });

    Object.keys(qByTopic).forEach(function (tid) {
      var list = qByTopic[tid].slice().sort(function (a, b) { return qNum(a.id) - qNum(b.id); });
      list.forEach(function (q, i) {
        if (qNum(q.id) !== i + 1) errors.push('题号必须从 1 连续编号：' + q.id);
      });
    });
    topics.forEach(function (t) {
      if (!t.external && !(qByTopic[t.id] || []).length) warnings.push('知识点没有题目：' + t.id);
      var q1 = (qByTopic[t.id] || [])[0];
      if (q1 && t.diagnostic_question && q1.prompt.indexOf(t.diagnostic_question.question) !== 0) {
        warnings.push('diagnostic_question 不是第 1 题前缀：' + t.id);
      }
    });

    var pairs = {};
    var graph = {};
    deps.forEach(function (d) {
      if (!ids[d.topicId] || !ids[d.prerequisiteId]) errors.push('先修指向不存在的知识点：' + d.topicId + ' -> ' + d.prerequisiteId);
      if (d.topicId === d.prerequisiteId) errors.push('先修不能指向自己：' + d.topicId);
      if (['hard', 'soft'].indexOf(d.strength) < 0) errors.push('先修强度非法：' + d.topicId + ' -> ' + d.strength);
      var key = d.topicId + '|' + d.prerequisiteId;
      if (pairs[key]) errors.push('先修重复：' + key);
      pairs[key] = true;
      (graph[d.topicId] = graph[d.topicId] || []).push(d.prerequisiteId);
    });

    var state = {};
    function dfs(node, stack) {
      state[node] = 1;
      (graph[node] || []).forEach(function (pre) {
        if (state[pre] === 1) errors.push('先修成环：' + stack.concat([node, pre]).join(' -> '));
        else if (!state[pre]) dfs(pre, stack.concat([node]));
      });
      state[node] = 2;
    }
    Object.keys(ids).forEach(function (id) { if (!state[id]) dfs(id, []); });

    return {
      errors: errors,
      warnings: warnings,
      stats: { topics: topics.length, questions: questions.length, dependencies: deps.length, chapters: Object.keys(chapterGrades).length }
    };
  }

  /* ------------------------------------------------------------ 会话 */

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uniquePush(list, value) {
    if (list.indexOf(value) < 0) list.push(value);
  }

  function createSession(index, opts) {
    opts = opts || {};
    var targets = [];
    (opts.targets || []).forEach(function (id) {
      var t = index.topicById[id];
      if (t && !t.external) uniquePush(targets, id);
    });
    if (!targets.length) throw new Error('没有可诊断的目标知识点');
    var limit = parseInt(opts.limit, 10);
    if (!(limit >= LIMIT_MIN)) limit = DEFAULT_LIMIT;
    if (limit > LIMIT_MAX) limit = LIMIT_MAX;
    var seed = opts.seed == null ? String(Date.now()) + '-' + Math.floor(Math.random() * 1e6) : String(opts.seed);
    var chapters = [];
    targets.forEach(function (id) {
      var key = chapterKeyOf(index.topicById[id]);
      if (key) uniquePush(chapters, key);
    });
    return {
      v: 1,
      seed: seed,
      limit: limit,
      pin: opts.pin || null,
      targets: targets,
      chapters: chapters,
      queue: targets.slice(),
      attempts: {},
      status: {},
      inferred: {},
      backtracks: [],
      asked: [],
      startedAt: new Date().toISOString()
    };
  }

  function askedSet(session) {
    var set = {};
    session.asked.forEach(function (id) { set[id] = true; });
    return set;
  }

  function pickQuestion(index, session, tid, attemptNo) {
    // 从题库点某一题直接做：优先出指定的那道题
    var pinned = session.pin ? index.questionById[session.pin] : null;
    if (pinned && pinned.topicId === tid && session.asked.indexOf(pinned.id) < 0) return pinned;
    var pool = (index.questionsByTopic[tid] || []).filter(function (q) {
      return session.asked.indexOf(q.id) < 0;
    });
    if (!pool.length) return null;
    var first = (session.attempts[tid] || [])[0];
    var firstDiff = first && index.questionById[first.questionId] ? index.questionById[first.questionId].difficulty : null;
    var band = pool;
    if (attemptNo === 1) {
      var easy = pool.filter(function (q) { return q.difficulty !== 'advanced'; });
      if (easy.length) band = easy;
    } else if (firstDiff) {
      var below = pool.filter(function (q) { return DIFF_RANK[q.difficulty] <= DIFF_RANK[firstDiff]; });
      if (below.length) band = below;
    }
    var r = hash01(session.seed + '|' + tid + '|' + attemptNo);
    return band[Math.floor(r * band.length) % band.length];
  }

  function limitReached(session) {
    return session.asked.length >= session.limit;
  }

  function currentItem(index, session) {
    if (!session) return null;
    if (limitReached(session)) return null;
    for (var i = 0; i < session.queue.length; i++) {
      var tid = session.queue[i];
      if (session.status[tid] || !index.topicById[tid]) continue;
      var attempts = session.attempts[tid] || [];
      if (attempts.length >= ATTEMPTS_PER_TOPIC) continue;
      var q = pickQuestion(index, session, tid, attempts.length + 1);
      // 没有可出的题：本点保持「未测」，继续看队列里的下一个
      if (!q) continue;
      return {
        topicId: tid,
        topic: index.topicById[tid],
        question: q,
        attemptNo: attempts.length + 1,
        answered: session.asked.length,
        limit: session.limit
      };
    }
    return null;
  }

  function finishTopic(index, session, tid, status) {
    session.status[tid] = status;
    var i = session.queue.indexOf(tid);
    if (i >= 0) session.queue.splice(i, 1);
    if (status === 'mastered') {
      // 掌握向上推断：所有祖先也视为掌握
      var stack = (index.prereqs[tid] || []).map(function (x) { return x.id; });
      var seen = {};
      while (stack.length) {
        var id = stack.pop();
        if (seen[id]) continue;
        seen[id] = true;
        if (!session.status[id]) {
          session.status[id] = 'mastered';
          session.inferred[id] = true;
        }
        (index.prereqs[id] || []).forEach(function (x) { stack.push(x.id); });
      }
      Object.keys(session.inferred).forEach(function (id) {
        var j = session.queue.indexOf(id);
        if (j >= 0) session.queue.splice(j, 1);
      });
    } else if (status === 'weak') {
      // 只回溯同一章内的先修：hard 优先，同强度按 topics.json 顺序
      var chapter = chapterKeyOf(index.topicById[tid]);
      var prereqs = (index.prereqs[tid] || []).filter(function (p) {
        var t = index.topicById[p.id];
        return t && chapterKeyOf(t) === chapter;
      });
      var added = [];
      prereqs.forEach(function (p) {
        if (session.status[p.id] || session.queue.indexOf(p.id) >= 0) return;
        added.push(p.id);
      });
      if (added.length) {
        session.queue = added.concat(session.queue);
        session.backtracks.push({ from: tid, added: added });
      }
    }
  }

  function supplement(index, session) {
    if (session.queue.length || limitReached(session)) return;
    var candidates = [];
    session.chapters.forEach(function (key) {
      (index.topicsByChapter[key] || []).forEach(function (t) {
        if (t.external || session.status[t.id]) return;
        if (session.queue.indexOf(t.id) >= 0) return;
        if (session.targets.indexOf(t.id) >= 0 && session.attempts[t.id]) return;
        var pool = (index.questionsByTopic[t.id] || []).filter(function (q) {
          return session.asked.indexOf(q.id) < 0;
        });
        if (pool.length) candidates.push(t.id);
      });
    });
    if (candidates.length) session.queue = candidates;
  }

  function judge(index, session, tid) {
    var attempts = session.attempts[tid] || [];
    var n = attempts.length;
    var poolSize = (index.questionsByTopic[tid] || []).length;
    var maxAttempts = Math.min(ATTEMPTS_PER_TOPIC, poolSize);
    var lastTwoWrong = n >= 2 && !attempts[n - 1].correct && !attempts[n - 2].correct;
    if (lastTwoWrong) return { done: true, status: 'weak' };
    if (n >= maxAttempts) {
      var allCorrect = attempts.every(function (a) { return a.correct; });
      if (allCorrect) return { done: true, status: 'mastered' };
      var lastCorrect = attempts[n - 1].correct;
      return { done: true, status: lastCorrect ? 'shaky' : 'weak' };
    }
    return { done: false, status: null };
  }

  function submit(index, session, input) {
    var item = currentItem(index, session);
    if (!item) return { session: session, item: null, result: null };
    var next = clone(session);
    var q = item.question;
    var res = checkAnswer(q, input);
    (next.attempts[item.topicId] = next.attempts[item.topicId] || []).push({
      questionId: q.id,
      input: String(input == null ? '' : input),
      correct: res.correct
    });
    uniquePush(next.asked, q.id);
    var verdict = judge(index, next, item.topicId);
    if (verdict.done) {
      finishTopic(index, next, item.topicId, verdict.status);
      supplement(index, next);
    }
    return {
      session: next,
      item: item,
      result: {
        correct: res.correct,
        expected: res.expected,
        explanation: q.explanation || '',
        verdict: verdict.done ? verdict.status : null,
        topicId: item.topicId
      }
    };
  }

  function statusOf(session, tid) {
    return session.status[tid] || null;
  }

  function summary(index, session) {
    var counts = { mastered: 0, shaky: 0, weak: 0, untested: 0 };
    var inferredCount = 0;
    var items = { mastered: [], shaky: [], weak: [], untested: [] };
    var tested = {};
    session.targets.concat(session.queue).forEach(function (id) { tested[id] = true; });
    Object.keys(session.status).forEach(function (id) { tested[id] = true; });

    Object.keys(tested).forEach(function (id) {
      var t = index.topicById[id];
      if (!t) return;
      var st = session.status[id] || 'untested';
      if (STATUSES.indexOf(st) < 0) st = 'untested';
      counts[st] += 1;
      if (st === 'mastered' && session.inferred[id]) inferredCount += 1;
      items[st].push({
        id: id,
        name: t.name,
        grade: t.grade,
        chapter: chapterKeyOf(t),
        section: t.section || '',
        inferred: !!session.inferred[id],
        attempts: (session.attempts[id] || []).map(function (a, i) {
          return { no: i + 1, questionId: a.questionId, input: a.input, correct: a.correct };
        })
      });
    });

    STATUSES.forEach(function (st) {
      items[st].sort(function (a, b) {
        return (a.grade - b.grade) ||
          (index.orderOf[a.id] || 0) - (index.orderOf[b.id] || 0);
      });
    });

    // 学习路径：薄弱点的同章先修链（未掌握的），从低年级到高年级
    var pathMap = {};
    items.weak.forEach(function (w) {
      var stack = [w.id];
      var seen = {};
      while (stack.length) {
        var id = stack.pop();
        if (seen[id]) continue;
        seen[id] = true;
        var t = index.topicById[id];
        if (!t) continue;
        if (id !== w.id && session.status[id] === 'mastered') continue;
        var key = chapterKeyOf(t);
        (index.prereqs[id] || []).forEach(function (p) {
          var pt = index.topicById[p.id];
          if (pt && chapterKeyOf(pt) === key) stack.push(p.id);
        });
        pathMap[id] = {
          id: id,
          name: t.name,
          grade: t.grade,
          chapter: key,
          weak: !!(session.status[id] === 'weak' || id === w.id)
        };
      }
    });
    var learningPath = Object.keys(pathMap).map(function (k) { return pathMap[k]; }).sort(function (a, b) {
      return (a.grade - b.grade) || (index.orderOf[a.id] || 0) - (index.orderOf[b.id] || 0);
    });

    var total = session.asked.length;
    var correct = 0;
    Object.keys(session.attempts).forEach(function (tid) {
      session.attempts[tid].forEach(function (a) { if (a.correct) correct += 1; });
    });

    return {
      counts: counts,
      inferredMastered: inferredCount,
      items: items,
      learningPath: learningPath,
      answered: total,
      correct: correct,
      accuracy: total ? correct / total : 0,
      limit: session.limit,
      finished: !currentItem(index, session)
    };
  }

  function snapshot(session) {
    var answers = [];
    var order = [];
    Object.keys(session.attempts).forEach(function (tid) {
      session.attempts[tid].forEach(function (a) { order.push(a); });
    });
    order.sort(function (a, b) {
      return session.asked.indexOf(a.questionId) - session.asked.indexOf(b.questionId);
    });
    order.forEach(function (a) {
      answers.push({ questionId: a.questionId, input: a.input });
    });
    return {
      seed: session.seed,
      limit: session.limit,
      pin: session.pin || null,
      targets: session.targets.slice(),
      answers: answers
    };
  }

  function replay(index, snap) {
    if (!snap || !snap.targets || !snap.targets.length) return { error: '存档缺少目标' };
    var session;
    try {
      session = createSession(index, { targets: snap.targets, limit: snap.limit, seed: snap.seed, pin: snap.pin });
    } catch (e) {
      return { error: e.message };
    }
    var answers = snap.answers || [];
    for (var i = 0; i < answers.length; i++) {
      var item = currentItem(index, session);
      if (!item) return { error: '存档与题库不一致（提前结束）', session: session };
      if (item.question.id !== answers[i].questionId) {
        return { error: '存档与题库不一致（题目已变化）', session: session };
      }
      session = submit(index, session, answers[i].input).session;
    }
    return { session: session };
  }

  /* ------------------------------------------------------------ 显示层排版
   * 数据里保持 ASCII；这里先转义再排版。
   */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatMath(text) {
    var src = String(text == null ? '' : text);
    var urls = [];
    var t = src.replace(/https?:\/\/[^\s<]+/g, function (m) {
      urls.push(m);
      return '\u0001' + (urls.length - 1) + '\u0001';
    });
    t = escapeHtml(t);
    // 指数：a^(n-1) / a^2 / x^n
    t = t.replace(/([^\s^])\^\(([^)]+)\)/g, '$1<sup>$2</sup>');
    t = t.replace(/([^\s^])\^(-?\d+(?:\.\d+)?)/g, '$1<sup>$2</sup>');
    t = t.replace(/([^\s^])\^([A-Za-z])/g, '$1<sup>$2</sup>');
    // 对数：log_2 32
    t = t.replace(/\blog_(\d+)\s+([A-Za-z0-9]+)/g, 'log<sub>$1</sub> $2');
    // 纯数字分数：1/2、-9/2
    t = t.replace(/(^|[^\d/<])(-?\d+)\/(\d+)(?![\d/])/g, function (m, pre, a, b) {
      return pre + '<span class="frac"><span class="num">' + a + '</span><span class="den">' + b + '</span></span>';
    });
    t = t.replace(/\*/g, '×');
    t = t.replace(/\u0001(\d+)\u0001/g, function (m, i) { return escapeHtml(urls[parseInt(i, 10)]); });
    return t;
  }

  return {
    ATTEMPTS_PER_TOPIC: ATTEMPTS_PER_TOPIC,
    LIMIT_MIN: LIMIT_MIN,
    LIMIT_MAX: LIMIT_MAX,
    DEFAULT_LIMIT: DEFAULT_LIMIT,
    STATUSES: STATUSES,
    sha256: sha256,
    hash01: hash01,
    normalizeText: normalizeText,
    evaluate: evaluate,
    checkAnswer: checkAnswer,
    chapterKeyOf: chapterKeyOf,
    volumeOf: volumeOf,
    stageOfGrade: stageOfGrade,
    buildIndex: buildIndex,
    validateData: validateData,
    createSession: createSession,
    currentItem: currentItem,
    submit: submit,
    statusOf: statusOf,
    summary: summary,
    snapshot: snapshot,
    replay: replay,
    answerTextOf: answerTextOf,
    formatMath: formatMath,
    escapeHtml: escapeHtml,
    qNum: qNum
  };
});
