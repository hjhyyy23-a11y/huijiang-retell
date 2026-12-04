# 回讲 ReTell

> 讲不回来，就是没懂。

面向中学数学的微信小程序：用一个三步闭环解决「AI 讲完还是不会」的问题。

开源仓库：<https://github.com/hjhyyy23-a11y/huijiang-retell>

## 三步闭环

1. **问清楚**：补齐题目、学到哪、卡在哪、试过什么；
2. **讲到点**：只讲卡住的那一步，分块推进，不整题重讲；
3. **讲回来**：强制学生用自己的话复述，讲不出来就是没懂。

仓库同时包含一套可离线运行的题库诊断站（自适应诊断 + 概念卡），题库数据与
[cn-math-taxonomy](https://github.com/hjhyyy23-a11y/cn-math-taxonomy) 同源（原仓库为
[JudgePeach/math-question-bank](https://github.com/JudgePeach/math-question-bank)，我们 fork 后使用）。

## 目录结构

| 目录 | 说明 |
|---|---|
| `01-小程序正式版/` | 正式版小程序源码（6 个页面 + 5 个云函数：`question` / `aiExplain` / `aiRecall` / `record` / `ocrQuestion`） |
| `02-网页试跑版/` | 同功能预览版，无云函数，纯本地 mock，导入开发者工具即可演示 |
| `03-平台版代码/` | 平台上传用构建产物；`问对-网页试跑版/` 为源副本，改完源用 `构建平台版.js` 重新生成 `pages/` 与 `_平台版构建/` |
| `05-云部署数据/` | 云开发数据库导入源（JSON Lines）：questions / topics / dependencies |
| `07-诊断站/` | 独立题库诊断站（PWA），纯静态 HTML/CSS/JS，可离线使用 |
| `LICENSE` | MIT 许可证 |

## 快速开始

### 环境要求

- 微信开发者工具
- Node.js（运行构建/校验脚本时需要）
- Python 3（本地预览诊断站时需要）

### 1. 运行正式版小程序

1. 用微信开发者工具「导入项目」，目录选择 `01-小程序正式版/`；
2. 把自己的 AppID 填入 `01-小程序正式版/project.config.json` 的 `appid` 字段（当前为占位符 `<YOUR_APPID>`）；
3. 在 `01-小程序正式版/app.js` 中把 `envId` 改为自己的云开发环境 ID（当前为占位符 `YOUR_ENV_ID`）。未填写时程序会自动退化为本地 mock，流程仍可跑通；
4. 云开发环境下分别上传并部署 `01-小程序正式版/cloudfunctions/` 下的 5 个云函数；
5. 给 `aiExplain` / `aiRecall` 配置环境变量 `DEEPSEEK_API_KEY`（代码只从 `process.env` 读取，仓库内不含任何密钥）；
6. 将 `05-云部署数据/*.jsonl` 按 JSON Lines 格式导入云数据库对应集合。

### 2. 运行网页试跑版

用微信开发者工具导入 `02-网页试跑版/`，同样把 `project.config.json` 的 `appid` 换成自己的即可；不需要云函数与密钥。

### 3. 重建平台版产物

```bash
node 03-平台版代码/构建平台版.js
```

该脚本会覆盖 `03-平台版代码/pages/` 与 `03-平台版代码/_平台版构建/`，不要手改产物。

### 4. 本地预览诊断站

```bash
cd 07-诊断站
python -m http.server 8000 --bind 0.0.0.0
# 浏览器打开 http://127.0.0.1:8000/diagnose/
```

诊断引擎单元测试与数据校验：

```bash
node 07-诊断站/tests/engine.test.js
node 07-诊断站/tools/validate.js
```

## 题库数据

题目与知识点数据来自 [cn-math-taxonomy](https://github.com/hjhyyy23-a11y/cn-math-taxonomy)（原仓库 [JudgePeach/math-question-bank](https://github.com/JudgePeach/math-question-bank)，我们 fork 后使用）。
`01`/`02` 的 `data/` 与 `07-诊断站/data/` 为自动生成数据，请勿手改；需要更新时从源题库重新构建。

## 已知未完成项

- **拍照识题未启用**：`ocrQuestion` 云函数已保留，但小程序内入口与完整链路尚未开放；
- **自动总结笔记未做**：目前只记录学习过程与复述结果，不自动生成笔记；
- 部分页面仍依赖云端 AI；未配置云环境时只能使用本地 mock 演示。

## 许可证

[MIT](LICENSE) © 2026 何梓嘉 (hjhyyy23-a11y)
