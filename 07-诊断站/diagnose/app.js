/* 诊断页界面：所有 DOM 操作都在这里，判定逻辑全部走 engine.js */
(function () {
  'use strict';

  var E = window.DIAG;
  var VERSION = '20261203-1'; // 与 sw.js 的 VERSION 同步；改数据或脚本时两处都加一
  var KEY_SETTINGS = 'diag.settings.v1';
  var KEY_SESSION = 'diag.session.v1';
  var STATUS_META = {
    mastered: { label: '已掌握', cls: 'mastered' },
    shaky: { label: '不稳', cls: 'shaky' },
    weak: { label: '薄弱', cls: 'weak' },
    untested: { label: '未测', cls: 'untested' }
  };

  var root = document.getElementById('root');
  var foot = document.getElementById('foot-stat');
  var state = {
    index: null,
    tree: null,
    session: null,
    label: '',
    view: 'start',
    feedback: null,
    query: '',
    stage: '',
    settings: { limit: E.DEFAULT_LIMIT },
    saved: null,
    errors: []
  };

  /* ------------------------------------------------------------ 小工具 */

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    if (typeof child === 'string' || typeof child === 'number') {
      el.appendChild(document.createTextNode(String(child)));
      return;
    }
    el.appendChild(child);
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function lsGet(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 隐私模式忽略 */ }
  }
  function lsDel(key) {
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function nameOf(tid) {
    var t = state.index && state.index.topicById[tid];
    return t ? t.name : tid;
  }
  function chapterLabelOf(topic) {
    var key = E.chapterKeyOf(topic);
    var vol = E.volumeOf(topic);
    return key.indexOf(vol + ' ') === 0 ? key.slice(vol.length + 1) : key;
  }
  function gradeLabel(grade) {
    var g = Number(grade);
    if (g >= 1 && g <= 6) return g + ' 年级';
    if (g === 7 || g === 8 || g === 9) return ['七', '八', '九'][g - 7] + ' 年级';
    if (g === 10) return '高一';
    if (g === 11) return '高二';
    return '高三';
  }

  /* ------------------------------------------------------------ 目录树 */

  function buildTree() {
    var volumes = [];
    var volMap = {};
    state.index.topics.forEach(function (t) {
      var vol = E.volumeOf(t);
      var v = volMap[vol];
      if (!v) {
        v = { name: vol, grade: t.grade, chapters: [], chapterMap: {}, count: 0 };
        volMap[vol] = v;
        volumes.push(v);
      }
      var key = E.chapterKeyOf(t);
      var ch = v.chapterMap[key];
      if (!ch) {
        ch = { key: key, label: chapterLabelOf(t), grade: t.grade, topics: [] };
        v.chapterMap[key] = ch;
        v.chapters.push(ch);
      }
      ch.topics.push(t);
      v.count += 1;
    });
    state.tree = volumes;
  }

  function topicMatches(t, q) {
    if (!q) return true;
    var hay = (t.name + ' ' + (t.description || '') + ' ' + t.chapter).toLowerCase();
    return hay.indexOf(q) >= 0;
  }

  function chapterMatches(ch, q) {
    if (!q) return true;
    return ch.label.toLowerCase().indexOf(q) >= 0;
  }

  function renderCatalog(box) {
    clear(box);
    var q = (state.query || '').trim().toLowerCase();
    var shownTotal = 0;
    var openedOne = false;

    state.tree.forEach(function (v) {
      if (state.stage && E.stageOfGrade(v.grade) !== state.stage) return;
      var chapters = [];
      v.chapters.forEach(function (ch) {
        var chHit = chapterMatches(ch, q);
        var rows = ch.topics.filter(function (t) {
          if (state.stage && E.stageOfGrade(t.grade) !== state.stage) return false;
          return chHit || topicMatches(t, q);
        });
        if (rows.length) chapters.push({ ch: ch, rows: rows });
      });
      if (!chapters.length) return;
      var count = chapters.reduce(function (n, c) { return n + c.rows.length; }, 0);
      shownTotal += count;
      var open = !!q || !openedOne;
      openedOne = true;
      var det = h('details', { class: 'vol', open: open },
        h('summary', null,
          h('span', { class: 'vol-name', text: v.name }),
          h('span', { class: 'vol-count', text: '（' + count + ' 个知识点）' })));
      chapters.forEach(function (c) {
        det.appendChild(h('div', { class: 'chap' },
          h('div', { class: 'chap-head' },
            h('span', { class: 'chap-title', text: c.ch.label }),
            h('span', { class: 'muted small', text: c.ch.topics.length + ' 点' }),
            h('button', {
              type: 'button', class: 'primary small-btn', title: '把本章全部 ' + c.ch.topics.length + ' 个知识点一起作为目标',
              onclick: function () { startSession(c.ch.topics.map(function (t) { return t.id; }), v.name + ' ' + c.ch.label + '（整章）'); }
            }, '以整章为目标')),
          c.rows.map(function (t) {
            return h('div', { class: 'topic-row', title: t.description || t.name },
              h('span', { class: 'topic-name', text: t.name }),
              h('span', { class: 'topic-section', text: t.section || '' }),
              h('button', {
                type: 'button', class: 'small-btn',
                onclick: function () { startSession([t.id], t.name); }
              }, '选为目标'));
          })));
      });
      box.appendChild(det);
    });

    var mc = document.getElementById('match-count');
    if (mc) {
      mc.textContent = q ? '找到 ' + shownTotal + ' 个知识点' : '共 ' + shownTotal + ' 个知识点';
    }
    if (!shownTotal) {
      box.appendChild(h('p', { class: 'muted', text: '没有匹配的知识点。换个关键词试试，或切回「全部」。' }));
    }
  }

  /* ------------------------------------------------------------ 开始页 */

  function renderStart() {
    state.view = 'start';
    clear(root);
    var page = h('div', { class: 'page' });

    if (state.errors.length) {
      page.appendChild(h('div', { class: 'banner bad' },
        h('b', { text: '数据校验发现问题（仍可继续使用）：' }),
        h('span', { text: state.errors.slice(0, 3).join('；') + (state.errors.length > 3 ? ' 等 ' + state.errors.length + ' 条' : '') })));
    }

    if (state.saved) {
      var saved = state.saved;
      page.appendChild(h('div', { class: 'banner' },
        h('b', { text: '有一份未完成的诊断：' }),
        h('span', { text: (saved.label || '') + '（已答 ' + saved.answered + ' 题）' }),
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', {
            type: 'button', class: 'primary',
            onclick: function () {
              var r = E.replay(state.index, saved.snapshot);
              if (r.error) { lsDel(KEY_SESSION); state.saved = null; render(); return; }
              state.session = r.session;
              state.label = saved.label || '';
              state.feedback = null;
              state.view = 'practice';
              render();
            }
          }, '继续'),
          h('button', {
            type: 'button',
            onclick: function () { lsDel(KEY_SESSION); state.saved = null; render(); }
          }, '放弃存档'))));
    }

    var stageTabs = h('div', { class: 'stage-tabs', role: 'tablist', 'aria-label': '学段' },
      [['', '全部'], ['p', '小学'], ['j', '初中'], ['h', '高中']].map(function (pair) {
        return h('button', {
          type: 'button', class: 'stage-tab' + (state.stage === pair[0] ? ' on' : ''),
          role: 'tab', 'aria-selected': state.stage === pair[0] ? 'true' : 'false',
          onclick: function () { state.stage = pair[0]; renderStart(); }
        }, pair[1]);
      }));

    var searchInput = h('input', {
      type: 'search', class: 'search-input', id: 'search',
      placeholder: '搜索知识点，例如：对数、旋转、导数、概率',
      value: state.query, autocomplete: 'off', 'aria-label': '搜索知识点',
      oninput: function (e) {
        state.query = e.target.value;
        var box = document.getElementById('catalog-box');
        if (box) renderCatalog(box);
        if (state.query.trim()) {
          var browser = document.getElementById('chapter-browser');
          if (browser) browser.open = true;
        }
      }
    });

    var limitInput = h('input', {
      type: 'number', min: E.LIMIT_MIN, max: E.LIMIT_MAX, step: 1,
      value: String(state.settings.limit), class: 'limit-input', 'aria-label': '题量上限',
      onchange: function (e) {
        var v = parseInt(e.target.value, 10);
        if (!(v >= E.LIMIT_MIN)) v = E.LIMIT_MIN;
        if (v > E.LIMIT_MAX) v = E.LIMIT_MAX;
        e.target.value = String(v);
        state.settings.limit = v;
        lsSet(KEY_SETTINGS, state.settings);
      }
    });

    var catalogBox = h('div', { id: 'catalog-box' });
    var browser = h('details', { class: 'chapter-browser', id: 'chapter-browser', open: true },
      h('summary', null, '按册、章浏览'),
      catalogBox);

    var limitNote = h('span', { class: 'muted small', text: '每个知识点最多问 3 题；到上限后没测到的标为「未测」。' });
    var limitRow = h('div', { class: 'row limit-row' },
      h('label', null, '题量上限（' + E.LIMIT_MIN + '–' + E.LIMIT_MAX + '）', limitInput),
      limitNote);
    var introP = h('p', { class: 'intro' },
      '按「册 → 章 → 知识点」自由选择。每个知识点最多 3 题：全对算已掌握；中途答错、最后一题答对标为「不稳」；最后一题仍错才算薄弱，并自动回溯到同一章里的先修知识点。');

    page.appendChild(h('section', { class: 'card' },
      h('h1', { text: '选择诊断目标' }),
      introP,
      stageTabs,
      searchInput,
      h('p', { class: 'muted small', id: 'match-count', text: '共 ' + state.index.topics.length + ' 个知识点' }),
      limitRow));

    page.appendChild(h('section', { class: 'card catalog-card' }, browser));
    page.appendChild(h('p', { class: 'muted small' },
      '题库共 ' + state.index.topics.length + ' 个知识点、' + state.index.questions.length + ' 道题。出过的题、进度只保存在本机浏览器。'));

    root.appendChild(page);
    renderCatalog(catalogBox);
  }

  /* ------------------------------------------------------------ 会话 */

  function startSession(targets, label) {
    try {
      state.session = E.createSession(state.index, {
        targets: targets,
        limit: state.settings.limit
      });
    } catch (e) {
      window.alert(e.message);
      return;
    }
    state.label = label || '';
    state.feedback = null;
    state.view = 'practice';
    saveSession();
    render();
  }

  function saveSession() {
    if (!state.session) return;
    var item = E.currentItem(state.index, state.session);
    if (!item) { lsDel(KEY_SESSION); return; }
    lsSet(KEY_SESSION, {
      label: state.label,
      answered: state.session.asked.length,
      snapshot: E.snapshot(state.session)
    });
  }

  function reasonFor(item) {
    var s = state.session;
    var tid = item.topicId;
    var fromBacktrack = s.backtracks.some(function (b) { return b.added.indexOf(tid) >= 0; });
    if (s.targets.indexOf(tid) >= 0 && !fromBacktrack) {
      if (item.attemptNo > 1) return '这个知识点还有题没答完（最多 3 题），继续确认。';
      return '这是你选择的目标知识点，先从它开始测。';
    }
    for (var i = s.backtracks.length - 1; i >= 0; i--) {
      if (s.backtracks[i].added.indexOf(tid) >= 0) {
        return '「' + nameOf(s.backtracks[i].from) + '」没通过，先补它在同一章里的先修。';
      }
    }
    return '目标点已测完，在同一章内补测还没测到的知识点。';
  }

  function renderPractice() {
    var s = state.session;
    var item = state.feedback && state.feedback.item ? state.feedback.item : E.currentItem(state.index, s);
    if (!item) { state.view = 'result'; renderResult(); return; }
    state.view = 'practice';
    clear(root);
    var page = h('div', { class: 'page' });
    var topic = item.topic;
    var ratio = Math.min(1, s.asked.length / s.limit);

    page.appendChild(h('div', { class: 'practice-top' },
      h('button', {
        type: 'button', class: 'small-btn',
        onclick: function () { state.view = 'result'; renderResult(); }
      }, '结束并查看结果'),
      h('span', { class: 'muted small', text: '已答 ' + s.asked.length + ' / ' + s.limit + ' 题' })));

    page.appendChild(h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': s.asked.length, 'aria-valuemin': 0, 'aria-valuemax': s.limit },
      h('i', { style: 'width:' + (ratio * 100).toFixed(1) + '%' })));

    if (state.label) {
      page.appendChild(h('p', { class: 'muted small', text: '目标：' + state.label }));
    }

    page.appendChild(h('div', { class: 'topic-meta' },
      h('span', { class: 'topic-title', text: topic.name }),
      h('span', { class: 'muted small', text: E.volumeOf(topic) + ' · ' + chapterLabelOf(topic) + (topic.section ? ' · ' + topic.section : '') })));

    page.appendChild(h('p', { class: 'reason', text: reasonFor(item) + '（第 ' + item.attemptNo + ' / ' + E.ATTEMPTS_PER_TOPIC + ' 题）' }));

    var q = item.question;
    var answered = !!state.feedback && state.feedback.questionId === q.id;
    var card = h('section', { class: 'card question-card' });
    card.appendChild(h('div', { class: 'q-prompt', html: E.formatMath(q.prompt) }));

    if (q.type === 'choice') {
      var choices = h('div', { class: 'choices' });
      (q.choices || []).forEach(function (c) {
        var picked = answered && state.feedback.input === c.key;
        var btn = h('button', {
          type: 'button', class: 'choice' + (answered ? ' disabled' : '') + (picked ? ' picked' : ''),
          disabled: answered,
          onclick: function () { submitAnswer(c.key); }
        },
          h('span', { class: 'choice-key', text: c.key }),
          h('span', { class: 'choice-text', html: E.formatMath(c.text) }));
        choices.appendChild(btn);
      });
      card.appendChild(choices);
    } else if (q.type === 'self') {
      card.appendChild(h('p', { class: 'muted small', text: '这道题需要你自己判断：能独立完成就算对。' }));
      var selfRow = h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', disabled: answered, onclick: function () { submitAnswer('yes'); } }, '我会做'),
        h('button', { type: 'button', disabled: answered, onclick: function () { submitAnswer('no'); } }, '还不会'));
      card.appendChild(selfRow);
    } else {
      var placeholder = q.type === 'numeric' ? '输入答案；多个答案用逗号隔开，如 1，-5，6' : '输入简短答案';
      var input = h('input', {
        type: 'text', class: 'answer-input', id: 'answer-input',
        placeholder: placeholder, disabled: answered, autocomplete: 'off',
        onkeydown: function (e) {
          if (e.key === 'Enter' && !answered) { e.preventDefault(); submitAnswer(input.value); }
        }
      });
      card.appendChild(h('div', { class: 'answer-row' },
        input,
        h('button', { type: 'button', class: 'primary', disabled: answered, onclick: function () { submitAnswer(input.value); } }, '提交')));
    }

    page.appendChild(card);

    if (answered) {
      var fb = state.feedback.result;
      var hasNext = !!E.currentItem(state.index, s);
      page.appendChild(h('section', { class: 'card feedback' },
        h('div', { class: 'verdict ' + (fb.correct ? 'ok' : 'no'), text: fb.correct ? '答对了' : '答错了' }),
        h('div', { class: 'ref-answer' }, h('b', { text: '正确答案：' }), h('span', { html: E.formatMath(fb.expected) })),
        fb.explanation ? h('div', { class: 'explain' }, h('b', { text: '解析：' }), h('span', { html: E.formatMath(fb.explanation) })) : null,
        fb.verdict ? h('p', { class: 'topic-verdict' },
          '这个知识点判为：',
          h('span', { class: 'tag ' + STATUS_META[fb.verdict].cls, text: STATUS_META[fb.verdict].label })) : null,
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', {
            type: 'button', class: 'primary',
            onclick: function () {
              state.feedback = null;
              if (hasNext) render();
              else { state.view = 'result'; renderResult(); }
            }
          }, hasNext ? '下一题' : '查看汇总'))));
      var inp = document.getElementById('answer-input');
      if (inp) inp.blur();
    }

    root.appendChild(page);
    var live = document.getElementById('answer-input');
    if (live && !answered) live.focus();
  }

  function submitAnswer(input) {
    if (state.feedback) return;
    var res = E.submit(state.index, state.session, input);
    if (!res.item) return;
    state.session = res.session;
    state.feedback = {
      questionId: res.item.question.id,
      item: res.item,
      result: res.result,
      input: String(input == null ? '' : input)
    };
    saveSession();
    renderPractice();
  }

  /* ------------------------------------------------------------ 结果页 */

  function renderResult() {
    var s = state.session;
    if (!s) { renderStart(); return; }
    state.view = 'result';
    var sum = E.summary(state.index, s);
    clear(root);
    var page = h('div', { class: 'page' });

    page.appendChild(h('section', { class: 'card' },
      h('h1', { text: '诊断结果' }),
      h('p', { class: 'muted small' },
        '目标：' + (state.label || s.targets.map(nameOf).join('、')) +
        ' · 已答 ' + sum.answered + ' 题 · 正确 ' + sum.correct + ' 题 · 正确率 ' + Math.round(sum.accuracy * 100) + '%'),
      h('div', { class: 'stat-grid' },
        E.STATUSES.map(function (st) {
          return h('div', { class: 'stat ' + STATUS_META[st].cls },
            h('div', { class: 'stat-num', text: sum.counts[st] }),
            h('div', { class: 'stat-label', text: STATUS_META[st].label }));
        })),
      sum.inferredMastered ? h('p', { class: 'muted small', text: '其中 ' + sum.inferredMastered + ' 个是由「已掌握」向上推断出的先修点。' }) : null,
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', {
          type: 'button',
          onclick: function () { state.session = null; state.feedback = null; lsDel(KEY_SESSION); state.saved = null; renderStart(); }
        }, '返回目录'),
        h('button', {
          type: 'button', class: 'primary',
          onclick: function () { startSession(s.targets.slice(), state.label); }
        }, '再测一次'))));

    if (sum.learningPath.length) {
      var path = h('section', { class: 'card' },
        h('h2', { text: '学习路径（从低年级到高年级）' }),
        h('p', { class: 'muted small', text: '按先修补齐的顺序排列：先把前面的补上，再回到薄弱的点。' }),
        h('ol', { class: 'path-list' }, sum.learningPath.map(function (p) {
          return h('li', null,
            h('span', { class: 'path-grade', text: gradeLabel(p.grade) }),
            h('span', { class: 'path-name', text: p.name }),
            p.weak ? h('span', { class: 'tag weak', text: '薄弱' }) : h('span', { class: 'tag untested', text: '待补' }),
            h('span', { class: 'muted small', text: p.chapter }));
        })));
      page.appendChild(path);
    }

    var details = h('section', { class: 'card' },
      h('h2', { text: '逐点明细' }));
    E.STATUSES.forEach(function (st) {
      var list = sum.items[st];
      if (!list.length) return;
      details.appendChild(h('h3', { class: 'group-title' },
        h('span', { class: 'tag ' + STATUS_META[st].cls, text: STATUS_META[st].label }),
        h('span', { class: 'muted small', text: list.length + ' 个' })));
      details.appendChild(h('div', { class: 'detail-list' }, list.map(function (it) {
        return h('div', { class: 'detail-row' },
          h('span', { class: 'detail-name', text: it.name }),
          it.inferred ? h('span', { class: 'tag mastered', text: '推断' }) : null,
          h('span', { class: 'muted small detail-ch', text: it.chapter }),
          h('span', { class: 'dots' }, it.attempts.map(function (a) {
            return h('span', { class: 'dot ' + (a.correct ? 'ok' : 'no'), title: '第 ' + a.no + ' 题：' + (a.correct ? '对' : '错'), text: a.correct ? '✓' : '✗' });
          })),
          h('span', { class: 'muted small', text: it.attempts.length ? it.attempts.length + ' 题' : '未测' }));
      })));
    });
    if (!sum.answered) {
      details.appendChild(h('p', { class: 'muted', text: '还没有作答记录。' }));
    }
    page.appendChild(details);
    root.appendChild(page);
  }

  /* ------------------------------------------------------------ 渲染入口 */

  function render() {
    if (state.view === 'practice') renderPractice();
    else if (state.view === 'result') renderResult();
    else renderStart();
  }

  /* ------------------------------------------------------------ 启动 */

  function fetchJson(url) {
    return fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'v=' + VERSION, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('加载失败：' + url + '（' + r.status + '）');
        return r.json();
      });
  }

  function applyUrlParams() {
    var params = new URLSearchParams(window.location.search);
    var target = params.get('target');
    if (!target) return false;
    var targets = target.split(',').map(function (x) { return x.trim(); }).filter(function (x) {
      return state.index.topicById[x];
    });
    if (!targets.length) return false;
    var limit = parseInt(params.get('limit'), 10);
    if (limit >= E.LIMIT_MIN && limit <= E.LIMIT_MAX) state.settings.limit = limit;

    // 同一个目标刷新：直接续做存档，而不是重新开始
    if (state.saved && state.saved.snapshot) {
      var snap = state.saved.snapshot;
      var same = snap.limit === state.settings.limit &&
        snap.targets.slice().sort().join('|') === targets.slice().sort().join('|');
      if (same) {
        var resumed = E.replay(state.index, snap);
        if (!resumed.error && E.currentItem(state.index, resumed.session)) {
          state.session = resumed.session;
          state.label = state.saved.label || '';
          state.feedback = null;
          state.view = 'practice';
          render();
          return true;
        }
      }
    }

    startSession(targets, targets.length === 1 ? nameOf(targets[0]) : '自选 ' + targets.length + ' 个知识点');
    return true;
  }

  function boot() {
    var settings = lsGet(KEY_SETTINGS);
    if (settings && settings.limit >= E.LIMIT_MIN && settings.limit <= E.LIMIT_MAX) {
      state.settings.limit = settings.limit;
    }
    Promise.all([
      fetchJson('../data/topics.json'),
      fetchJson('../data/dependencies.json'),
      fetchJson('../data/questions.json')
    ]).then(function (arr) {
      var data = { topics: arr[0], dependencies: arr[1], questions: arr[2] };
      var vr = E.validateData(data);
      state.errors = vr.errors;
      state.index = E.buildIndex(data);
      buildTree();
      if (foot) foot.textContent = data.topics.length + ' 个知识点 · ' + data.questions.length + ' 道题';

      var savedRaw = lsGet(KEY_SESSION);
      if (savedRaw && savedRaw.snapshot) {
        var r = E.replay(state.index, savedRaw.snapshot);
        if (!r.error && E.currentItem(state.index, r.session)) {
          state.saved = { label: savedRaw.label, answered: (savedRaw.snapshot.answers || []).length, snapshot: savedRaw.snapshot };
        } else {
          lsDel(KEY_SESSION);
        }
      }
      if (!applyUrlParams()) renderStart();
    }).catch(function (err) {
      clear(root);
      root.appendChild(h('div', { class: 'banner bad' },
        h('b', { text: '题库加载失败：' }),
        h('p', { text: err.message }),
        h('p', { class: 'muted small', text: '请用本地服务器打开，例如：python -m http.server 8000，然后访问 http://127.0.0.1:8000/diagnose/' })));
    });

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('../sw.js').catch(function () { /* 离线能力不可用不影响使用 */ });
    }
  }

  boot();
})();
