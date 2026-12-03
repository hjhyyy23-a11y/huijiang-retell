// cloudfunctions/aiExplain/index.js
// AI 讲解：从 prompts 集合读取方法规则，调用模型生成 2–4 个讲解块
const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 方法规则兜底：prompts 集合还没有数据时使用（与 math-tutor skill 一致）
const FALLBACK_SYSTEM =
  '你是一名数学老师，学生是高一学生。你的任务不是把题讲完，而是只讲他卡住的那一步。' +
  '任何情况下都不能给出最终答案或完整解题过程。';
const FALLBACK_RULES = [
  '只针对学生说的卡点，不做整题推导',
  '先给数字例子建立直觉，再换字母，最后一句总结',
  '每次 2–4 块，每块不超过 120 字',
  '语气直接，不用鼓励性套话',
  '输出合法 JSON，不要 Markdown 代码块'
];

exports.main = async (event) => {
  const session = event.session || {};
  if (!session.question || !session.stuck) {
    return { error: 'question 与 stuck 必填' };
  }

  const prompt = await loadPrompt('explain');

  const userMsg = [
    '题目：' + session.question,
    '学到哪：' + (session.learned || '未填'),
    '卡在哪：' + session.stuck,
    '试过什么：' + (session.tried || '未填'),
    '',
    '请只讲「卡在哪」这一步，输出 JSON：',
    '{"blocks":[{"title":"小标题","content":"正文"}]}'
  ].join('\n');

  let content;
  try {
    content = await chat(prompt.system, prompt.rules, userMsg);
  } catch (e) {
    return { error: e.message || 'AI 调用失败' };
  }

  const blocks = parseBlocks(content);
  if (!blocks.length) return { error: 'AI 返回格式不正确' };
  return { blocks };
};

async function loadPrompt(key) {
  try {
    const res = await db.collection('prompts')
      .where({ key, subject: 'math', active: true })
      .limit(1).get();
    if (res.data.length) {
      const p = res.data[0];
      return {
        system: p.system || FALLBACK_SYSTEM,
        rules: Array.isArray(p.rules) && p.rules.length ? p.rules : FALLBACK_RULES
      };
    }
  } catch (e) {
    // 集合不存在时走兜底
  }
  return { system: FALLBACK_SYSTEM, rules: FALLBACK_RULES };
}

function chat(system, rules, userMsg) {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) return Promise.reject(new Error('AI_NOT_CONFIGURED'));

  const body = JSON.stringify({
    model: process.env.MODEL || 'deepseek-chat',
    temperature: 0.3,
    messages: [
      { role: 'system', content: system + '\n硬规则：\n' + rules.map((r, i) => (i + 1) + '. ' + r).join('\n') },
      { role: 'user', content: userMsg }
    ]
  });

  return postJSON('https://api.deepseek.com/chat/completions', key, body)
    .then((txt) => {
      const data = JSON.parse(txt);
      return data.choices && data.choices[0] && data.choices[0].message.content;
    });
}

function postJSON(url, key, body) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key,
        'Content-Length': Buffer.byteLength(body)
      },
      timeout: 20000
    }, (res) => {
      let buf = '';
      res.on('data', (d) => { buf += d; });
      res.on('end', () => resolve(buf));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('AI 超时')); });
    req.write(body);
    req.end();
  });
}

// 兼容模型偶发输出 ```json 包裹
function parseBlocks(content) {
  if (!content) return [];
  let t = String(content).trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    const obj = JSON.parse(t);
    if (Array.isArray(obj.blocks)) {
      return obj.blocks
        .filter((b) => b && b.title && b.content)
        .slice(0, 4);
    }
  } catch (e) {
    // 落到下面返回空数组
  }
  return [];
}
