<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="看得见的大模型：可交互的大语言模型图解书。按工程、数学、模型三册，从输入读到办事。">
</p>

一本图解书。先把机器打通，再把符号捡回来，最后看字怎么变成事。

阅读顺序：**工程 → 数学 → 模型 → Agent 工程**。互动版和水墨本走同一条线。模型读完后，可继续第四册 **[Agent 工程](agent.html)**，使用可操作的执行实验理解模型如何真正完成任务。

<p align="center">
  <img src="./assets/ink/cover-basics.jpg" width="250" alt="工程一册封面：焦墨插头插入圆孔，电线写成一笔书法。">
  <img src="./assets/ink/cover-math.jpg" width="250" alt="数学一册封面：焦墨手拾起散落的石块与算筹。">
  <img src="./assets/ink/cover-model.jpg" width="250" alt="模型一册封面：焦墨信封，口沿化作一行淡墨脚印。">
</p>

<p align="center"><sub>工程 · 先接通  数学 · 符号是路标  模型 · 信封进来，事情出去</sub></p>

<p align="center">
  <img src="./assets/readme/editions.svg" width="100%" alt="同一条阅读顺序，两套本子：互动版可点滑块、看公式和 3D 架构；水墨本一篇一叶讲故事，宣纸静态。">
</p>

## 从输入到办事

<p align="center">
  <img src="./assets/readme/journey.svg" width="100%" alt="先读工程、再读数学、最后读模型。模型主线：输入、看见、生成、对齐、办事。">
</p>

互动版把模型主线拆成可动手的演示：训练一条直线、词向量、注意力、3D 架构、采样、预训练、微调与 LoRA、Agent。水墨本用七个故事讲同一件事，公式都留在互动版。

## 打开

线上从工程页起读：

**https://tsumon.github.io/basics.html**

GitHub Pages 根目录是模型页 [`index.html`](index.html)。顶栏已按工程 → 数学 → 模型排列。

本地把仓库打开即可，不需要服务器或 CDN。KaTeX 在 `vendor/katex`。

| 本子 | 工程（先读） | 数学 | 模型 |
| --- | --- | --- | --- |
| 互动版 | [basics.html](basics.html) | [math.html](math.html) | [index.html](index.html) |
| 水墨本 | [ink-basics.html](ink-basics.html) | [ink-math.html](ink-math.html) | [ink.html](ink.html) |

## Agent 工程 · 从基础到交付

[进入完整 Agent 工程第四册](https://tsumon.github.io/agent.html)，十三个递进章节：

- **基础认知**：Agent 是什么、工具契约、上下文与记忆、ReAct / Plan-and-Execute / Workflow。
- **工程能力**：Harness、安全与沙盒、持久执行与流式、MCP、Skills。
- **协作与交付**：多 Agent、模型路由与资源容量、评测与轨迹诊断、组合实战。

通过可操作实验观察实际状态：编辑调用参数、调整检索与上下文预算、拖动重试概率和并行调度成本、选择权限与故障时刻、从检查点恢复并重连事件流、用同一批合成任务对比路由和有限队列。真实评测门禁可以打开本次运行的跨引擎 Trace；组合实战要求证据、审批、实际写入和读回一致才算交付。[重复试跑对照实验](https://tsumon.github.io/agent.html#repeatability)用同一单次通过率的两份记录，展示「多次里有一次成功」和「每次都成功」为什么不同。[版本切换实验](https://tsumon.github.io/agent.html#rollout-lab)让两张不同版本的审批单跨过一次发布和回退：改回执路由与下线时机，观察哪些草稿能读回、哪些必须补救。

[记忆的两只钟](https://tsumon.github.io/agent.html#memory-clock)：同一张值班表，分别改变所问日期和收件截止日，分清重复投递、提前预告和事后更正。

[工具目录更新实验](https://tsumon.github.io/agent.html#mcp-catalog-lab)：模拟两条 MCP 连接，观察通知、刷新失败、旧计划拦截和重新校验后的实际执行。

[流量配比对照实验](https://tsumon.github.io/agent.html#case-mix)：两类任务各自进步，总通过率为什么反而下降？先改变流量，再按同一把尺重算。

所有实验均为本地确定性或固定种子模拟，不调用模型 API、不连接真实外部服务，不代表生产模型性能或真实厂商价格。完整代码、消息与事件记录按需展开；也可进入[深入工作台](agent-workbench.html#lab)查看 Harness 执行细节。

运行框架与 UI 分离，确定性测试无需依赖或 API Key：

```bash
node --test tests/agent-*.test.js
python3 tests/check_site.py
# 可选浏览器回归（先安装 Python playwright 与 Chromium）
python3 tests/browser_smoke.py
python3 tests/book_smoke.py
```

## 备忘

- [`start-here.html`](start-here.html) 是数学 v2 的快速入口，不是全书封面。
- 旧地址 `doodle.html` / `doodle-math.html` / `doodle-basics.html` 会跳到对应水墨本。
- 互动版用 localStorage 键 `theme` 记深浅色。水墨本是宣纸静态页，没有主题切换。
