App({
  globalData: {
    note: '网页试跑版，仅用于演示',
    // 诊断页把卡点交回 index 时使用，index.onShow 读取后立即清空
    session: null,
    // 题库目录选中的题目，回首页时读取（与 01 正式版一致）
    pickedQuestion: null
  },

  // 平台版不含云能力，真模型见 01 正式版
  onLaunch() {
    console.log('[回讲] 网页试跑版启动');
  }
});
