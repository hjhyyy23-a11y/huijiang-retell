// app.js
App({
  globalData: {
    // 当前这一轮学习的数据，页面之间传递用
    session: null,
    // 知识点选择页选中的题目，回首页时读取
    pickedQuestion: null,
    // 复述没过跳回讲解时暂存复述现场：回到复述页时恢复题号与上次写的文字
    recallResume: null,
    // AI 模式：'mock' 用本地假数据跑通流程；'real' 走云函数
    aiMode: 'real',
    // 开通云开发后，把这里换成自己的环境 ID（云开发控制台首页可复制）
    envId: 'YOUR_ENV_ID',
    // 仅表示 wx.cloud.init 已调用且未同步报错；
    // 环境是否真的可用，以第一次云调用的结果为准
    cloudInited: false
  },

  // 给页面顶部的模式标签用：让评委一眼看出当前是演示还是真 AI
  getModeLabel() {
    return this.globalData.aiMode === 'real' ? 'AI 模式（联网）' : '演示模式（离线可用）';
  },
  getModeClass() {
    return this.globalData.aiMode === 'real' ? 'real' : 'mock';
  },

  onLaunch() {
    console.log('[回讲] 启动');

    if (!wx.cloud) {
      console.warn('[回讲] 当前基础库不支持云开发，继续使用 mock');
      return;
    }

    if (this.globalData.envId === 'YOUR_ENV_ID') {
      console.warn('[回讲] 未配置云环境 ID，继续使用 mock');
      return;
    }

    try {
      wx.cloud.init({
        env: this.globalData.envId,
        traceUser: true
      });
      this.globalData.cloudInited = true;
    } catch (e) {
      console.warn('[回讲] 云开发初始化失败，继续使用 mock：', e);
    }
  }
});
