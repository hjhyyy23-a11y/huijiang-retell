// 演示题库：从 cnm-math-taxonomy 抽取的高一数学题，均带答案与解析。
// 仅用于 v0.1 演示；正式版由云函数 question 按单元下发。
module.exports = [
  {
    "id": "cnm_h028_q1",
    "topicId": "cnm_h028",
    "topicName": "函数的定义域",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "f(x)=1/(x−2)。在 1，2，3 这三个数中，有几个在定义域内？",
    "options": []
  },
  {
    "id": "cnm_h028_q2",
    "topicId": "cnm_h028",
    "topicName": "函数的定义域",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "f(x)=√(x−1) 的定义域中，1 到 5 的整数有几个？",
    "options": []
  },
  {
    "id": "cnm_h039_q1",
    "topicId": "cnm_h039",
    "topicName": "分数指数幂",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 2 的 −3 次方。",
    "options": []
  },
  {
    "id": "cnm_h039_q2",
    "topicId": "cnm_h039",
    "topicName": "分数指数幂",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 8 的 2/3 次方。结果是整数。",
    "options": []
  },
  {
    "id": "cnm_h040_q1",
    "topicId": "cnm_h040",
    "topicName": "指数幂的运算",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 2^3×2^4。",
    "options": []
  },
  {
    "id": "cnm_h040_q2",
    "topicId": "cnm_h040",
    "topicName": "指数幂的运算",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 3^5÷3^2。",
    "options": []
  },
  {
    "id": "cnm_h043_q1",
    "topicId": "cnm_h043",
    "topicName": "对数的概念",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 log_2 32。",
    "options": []
  },
  {
    "id": "cnm_h043_q2",
    "topicId": "cnm_h043",
    "topicName": "对数的概念",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 lg1000，即常用对数 log_10 1000。",
    "options": []
  },
  {
    "id": "cnm_h044_q1",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 log_2 8+log_2 4。",
    "options": []
  },
  {
    "id": "cnm_h044_q2",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 log_2 16−log_2 2。",
    "options": []
  },
  {
    "id": "cnm_h043_q5",
    "topicId": "cnm_h043",
    "topicName": "对数的概念",
    "difficulty": "basic",
    "type": "choice",
    "stem": "对数 log_a N 中，底数 a 和真数 N 的取值范围分别是",
    "options": [
      {
        "key": "A",
        "text": "a>0, N>0"
      },
      {
        "key": "B",
        "text": "a≠1, N>0"
      },
      {
        "key": "C",
        "text": "a≠1, N≥0"
      },
      {
        "key": "D",
        "text": "a>0 且 a≠1, N>0"
      }
    ]
  },
  {
    "id": "cnm_h044_q5",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "numeric",
    "stem": "计算 log_3 18 - log_3 6。",
    "options": []
  },
  {
    "id": "cnm_h044_q8",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "choice",
    "stem": "log_5 1 等于？",
    "options": [
      {
        "key": "A",
        "text": "0"
      },
      {
        "key": "B",
        "text": "1"
      },
      {
        "key": "C",
        "text": "5"
      },
      {
        "key": "D",
        "text": "1/5"
      }
    ]
  },
  {
    "id": "cnm_h044_q9",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "choice",
    "stem": "log_3 3 等于？",
    "options": [
      {
        "key": "A",
        "text": "0"
      },
      {
        "key": "B",
        "text": "1"
      },
      {
        "key": "C",
        "text": "3"
      },
      {
        "key": "D",
        "text": "9"
      }
    ]
  },
  {
    "id": "cnm_h044_q10",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "choice",
    "stem": "2^log_2 7 等于？",
    "options": [
      {
        "key": "A",
        "text": "2"
      },
      {
        "key": "B",
        "text": "7"
      },
      {
        "key": "C",
        "text": "14"
      },
      {
        "key": "D",
        "text": "49"
      }
    ]
  },
  {
    "id": "cnm_h044_q11",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "choice",
    "stem": "log_10 1000 等于？",
    "options": [
      {
        "key": "A",
        "text": "1"
      },
      {
        "key": "B",
        "text": "2"
      },
      {
        "key": "C",
        "text": "3"
      },
      {
        "key": "D",
        "text": "10"
      }
    ]
  },
  {
    "id": "cnm_h044_q12",
    "topicId": "cnm_h044",
    "topicName": "对数的运算性质",
    "difficulty": "basic",
    "type": "choice",
    "stem": "log_2 6 等于 log_4 6 的多少倍？（提示：换底公式）",
    "options": [
      {
        "key": "A",
        "text": "1/2"
      },
      {
        "key": "B",
        "text": "1"
      },
      {
        "key": "C",
        "text": "2"
      },
      {
        "key": "D",
        "text": "4"
      }
    ]
  },
  {
    "id": "cnm_h028_q3",
    "topicId": "cnm_h028",
    "topicName": "函数的定义域",
    "difficulty": "standard",
    "type": "choice",
    "stem": "f(x)=1/x 的定义域是？",
    "options": [
      {
        "key": "A",
        "text": "全体实数"
      },
      {
        "key": "B",
        "text": "全体正数"
      },
      {
        "key": "C",
        "text": "只有 1"
      },
      {
        "key": "D",
        "text": "全体非零实数"
      }
    ]
  },
  {
    "id": "cnm_h039_q3",
    "topicId": "cnm_h039",
    "topicName": "分数指数幂",
    "difficulty": "standard",
    "type": "numeric",
    "stem": "计算 16 的 1/2 次方。",
    "options": []
  },
  {
    "id": "cnm_h040_q4",
    "topicId": "cnm_h040",
    "topicName": "指数幂的运算",
    "difficulty": "standard",
    "type": "choice",
    "stem": "同底数幂相乘，指数应该？",
    "options": [
      {
        "key": "A",
        "text": "相加"
      },
      {
        "key": "B",
        "text": "相乘"
      },
      {
        "key": "C",
        "text": "相减后再取倒数"
      },
      {
        "key": "D",
        "text": "不变"
      }
    ]
  }
];
