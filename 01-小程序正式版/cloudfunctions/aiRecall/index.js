// cloudfunctions/aiRecall/index.js
// AI 复述：生成追问 + 判定学生是否真的讲清楚了（不给答案）
const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const FALLBACK_SYSTEM =
  '你是数学老师，正在检查学生是否真的懂了。你不给答案，只判断他讲清楚没有。';
const FALLBACK_RULES = [
  '一次只问一个问题',
  '问题必须指向「为什么」，不能只问结果',
  '学生只给结论、没说依据，判不过',
  '反馈要具体指出缺哪一句，不能只说「不对」',
  '输出合法 JSON，不要 Markdown 代码块'
];

exports.main = async (event) => {
  if (event.type === 'recall.ask') return ask(event);
  if (event.type === 'recall.judge') return judge(event);
  return { error: 'unknown type: ' + event.type };
};

async function ask(event) {
  const session = event.session || {};
  const userMsg = [
    '题目：' + (session.question || ''),
    '学生卡点：' + (session.stuck || ''),
    '请出 1–3 道复述追问，输出 JSON：',
    '{"questions":[{"q":"问题","hint":"提示，不给答案"}]}'
  ].join('\n');

  let content;
  try {
    content = await chat(FALLBACK_SYSTEM, FALLBACK_RULES, userMsg);
  } catch (e) {
    return { error: e.message || 'AI 调用失败' };
  }

  const questions = parseJSON(content, 'questions');
  if (!questions.length) return { error: 'AI 返回格式不正确' };
  return { questions: questions.slice(0, 3) };
}

async function judge(event) {
  if (!event.question || !event.answer) {
    return { error: 'question 与 answer 必填' };
  }
  const userMsg = [
    '复述问题：' + event.question,
    '学生回答：' + event.answer,
    '',
    '判断他是否讲清了「为什么」，输出 JSON：',
    '{"pass":true或false,"feedback":"一句话反馈","hint":"若不过，给一个方向性提示，不给答案"}'
  ].join('\n');

  let content;
  try {
    content = await chat(FALLBACK_SYSTEM, FALLBACK_RULES, userMsg);
  } catch (e) {
    return { error: e.message || 'AI 调用失败' };
  }

  try {
    const t = stripFence(content);
    const obj = JSON.parse(t);
    return {
      pass: !!obj.pass,
      feedback: obj.feedback || '',
      hint: obj.hint || ''
    };
  } catch (e) {
    return { error: 'AI 返回格式不正确' };
  }
}

function chat(system, rules, userMsg) {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) return Promise.reject(new Error('AI_NOT_CONFIGURED'));

  const body = JSON.stringify({
    model: process.env.MODEL || 'deepseek-chat',
    temperature: 0.2,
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

function stripFence(s) {
  return String(s || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
}

function parseJSON(content, field) {
  try {
    const obj = JSON.parse(stripFence(content));
    return Array.isArray(obj[field]) ? obj[field] : [];
  } catch (e) {
    return [];
  }
}
