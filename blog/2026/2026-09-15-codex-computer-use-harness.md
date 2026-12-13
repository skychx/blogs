---
slug: codex-computer-use-harness
title: 🦾 [Computer-Use] Codex Computer-Use Harness 架构分析
authors: skychx
description: Codex Computer-Use Harness 架构分析
tags: [AI Agent, Computer-Use]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/codex-use-harness/computer-use-hero.jpg" alt="图卢兹-劳特累克《尼斯的驿站马车》" w={1600} h={640} />

:::info 阅前提示
本文 80% 内容为人工撰写，AI 辅助出图和 Research
:::

最近 GPT-6 Astra 发布，其中的 Computer-Use 和 Browser-Use 的能力惊艳了许多人，X 等海外社交媒体上秀出了非常多的 Case。

因为 2025 年我主要做 [UI-TARS-Desktop](https://github.com/bytedance/UI-TARS-desktop) 这个 Computer/Browser-Use 相关的开源项目，所以带着一丝审视的意味体验了一下 Codex 的相关能力，整体上让我非常的惊艳，Codex 的 Computer-Use 能力，终于跨过了「**好用**」这个门槛，可以真正作为生产力的一部分融入工作流了。

{/* truncate */}

Codex 的 Computer/Browser-Use 能力在准确度和执行效率上的提升，90% 归功于 GPT-6 这代模型做了大量的数据训练，但用户体验这些产品功能，Codex Harness 确实发挥了非常大的作用。

出于好奇心，我研究了 Codex 的 Computer/Browser-Use Harness 架构，发现他们确实做了不少工作，我这里分为 [Computer-Use Harness](./codex-computer-use-harness) 和 [Browser-Use Harness](./codex-browser-use-harness) 两篇 Blog。为了内容的连贯性，我会先从 Computer-Use 讲起。

<br />

## 基本原理

为了文章的完整性，先简单的说一下 Computer-Use 的基本运行原理。其实说白了非常简单，就是 **ReAct** 那一套，Codex 跑一个 Computer-Use 任务时：

- 先收集用户需求和当前 App 的状态，这个状态基本上是当前 App 的**无障碍访问树 `AccessibilityTree Snapshot`** 或者**截图 `Screenshot`**
- 把状态发给大模型，大模型会给出一系列的 **`Actions`**（比如说点击某个 Button，滚动页面啥的），然后 Harness 执行相关操作
- 再把新的状态再发给大模型，继续下一轮循环，直到 Task 完成

对于 GPT-6 模型本身来说，主要是提升 Snapshot/Screenshot 的识别准确率，给出合理优秀的 Actions，并跟踪 Task 的整体进度，但是在交互体验，状态执行与管理，就基本上是 Codex Harness 的能力了。

<br />

## 痛点

除去可以通过模型能力解决的问题，其实在 Codex Computer-Use Harness 出现前，下面列的几个问题个人认为都是比较突出的：

### AX or Screenshot？

Computer-Use 自诞生以来就有两个路线之争：

- **Accessibility Snapshot**: 通过网页原生提供的无障碍访问树获取页面状态，然后模型对关键**节点**执行 Action
- **Screenshot**: 直接对页面截图，然后模型在关键**坐标**上执行 Action

两个方案各有优劣，大家基本上都是互相搭配使用。问题是哪个方案为主呢？

### 控制权之争

之前做 Computer-Use 的时候，我们当时最大的卡点就是在同一个电脑设备下，Agent 总是和人抢鼠标，这种互斥的结果就是导致 Computer-Use 无法真正的落地。所以这个问题是否得到妥善解决，决定着 Computer-Use 这个项目的成败。

<br />

## Harness 架构设计

:::info 时效性提醒
Codex 现在基本每天都会发一个小的版本，Harness 的各种小细节一定在飞速迭代。所以下文内容主要从整体架构出发，领会精神为主。

另本文都是对 macOS 系统的分析，Window 和 Linux 精力有限就不展开了。
:::

说到 Codex 的 Computer-Use，Software Applications Incorporated 这家公司是绕不过的。2025 年 10 月，OpenAI [发文](https://openai.com/index/openai-acquires-software-applications-incorporated/)说他们收购了这家公司和他们最近构建的产品 Sky，把他们深度集成 macOS 的能力和产品工艺带入 ChatGPT。时隔一年后，他们确实做到了。

<iframe
  loading="lazy"
  class="youtube-player"
  title="YouTube video player"
  width="640"
  height="360"
  src="https://www.youtube.com/embed/5eZa66g8uwY?version=3&amp;rel=1&amp;showsearch=0&amp;showinfo=1&amp;iv_load_policy=1&amp;fs=1&amp;hl=en-US&amp;autohide=2&amp;wmode=transparent"
  allowfullscreen="true"
  style={{
    margin: "0 auto",
    display: "block",
    width: "100%",
    maxWidth: "640px",
    height: "auto",
    aspectRatio: "16 / 9",
  }}
  sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-popups-to-escape-sandbox"
></iframe>

<br />

SAI 这家公司其实来头不小，三个创始人早期创办了 **Workflow** 这个产品，在 Apple 社区有非常强的影响力，2017 年后被 Apple 收购，团队并入苹果后，在 2018 年的 WWDC 上把 Workflow 升级成了系统级的 **Shortcuts（快捷指令）**，随后一路扩展到了 iPadOS、macOS 和 watchOS。

2023 年后，创始人们又合伙离职创业，构建了 Sky，这个产品的目的就是「**利用 LLM 做决策，调用 macOS 底层能力，驱动 App 自动执行任务**」，这不就是 Computer-Use 嘛。而且从另一个角度看，Sam Altman 还是 SAI 的种子轮投资人，所以 OpenAI 收购它是一件顺理成章的事情。

我在分析 Codex 的 Computer-Use 功能时，发现它们的代码里有大量的 `SKY` 关键字，再结合一些场外消息，可以看出是 SAI 的原班人马在操刀 Codex 的 Computer-Use 功能。

<br />

### 整体链路

先看一下整体的链路，看一条 Codex 的 Action 命令（`app.click(12)`）是如何发送到目标 App 上的：

![](/img/codex-use-harness/computer_use_pipeline.jpeg)

<br />

首先是模型会根据之前的用户需求和 App 给的上下文，再结合 Computer-Use 的 Skill Prompt，会直接给一段 JS 代码。这个代码跑在 `node_repl` 上，这个 Node 进程和界面操作有关的只有 cua 对象，它靠 `nodeRepl.rpc()` 把请求交出去，每个方法最后都变成一次 `nodeRepl.rpc("sky", { type: "execute", method: "click", args: [...] })` 调用，转发给一个 `服务进程` 上。

<details>
<summary>Codex Computer-Use Skill Prompt 摘录</summary>
```markdown
## Computer Use

Control native apps and browsers on the user’s computer by reading or operating UI. Prefer purpose-built connectors, APIs, or CLIs when available.

- Use `cua_repl` (JavaScript) for all UI actions.
- Do not use other technologies besides `cua_repl` for computer interactions, unless specifically requested by the user (e.g. AppleScript, `osascript`, JXA, System Events, CGEvent synthesis).

......
```
</details>

<br />

`服务进程` 是另一个 Node 进程，它其实是一个**很薄的网关层**，主要负责做 RPC 的转发，然后负责做一些入参出参校验，权限审批等工作。经过一系列的数据处理后，会把消息发给 `SkyComputerUseService` 这个后台 Swift 程序。

从名字就可以看出，`SkyComputerUseService` 和 Sky 这个产品有很大的关系。这个 Swift 程序有**很重的逻辑处理**。从最开始的 RFC 接收，再到 AXTree/Screenshot 处理，坐标 or 元素定位，Action 指令的转发什么的，都在这个程序内进行。最后这些指令都会附着到对应的 App 上做 Action 的响应。

<br />

最后再顺一下整体的链路。假设 LLM 发出一个 `app.click(12)` 的指令：

1. 模型写一段 JS 脚本，在 `node_repl` 里运行
2. `node_repl` 发出 RFC 给 Computer-Use `服务进程`
3. `服务进程` 做了权限检查，数据转换等操作，发送指令给 `SkyComputerUseService` 这个后台的 Swift 进程
4. `SkyComputerUseService` 做了一系列复杂操作，把 Action 响应发给目标  `App`
5. `App` 响应执行相关的指令

<br />

上面是一个 `LLM -> App` 的单向案例，其实 `App -> LLM` 也差不了多少：App 把自己的 AXTree/Screenshot 一路转发给 LLM，再等待 LLM 给 Action 进行下一轮 Loop。

<br />

### AX Snapshot

对于大部分的基模，其实 Accessibility Snapshot 和 Screenshot 在预训练时其实都见过不少，两种类型的优劣其实有些像「文本」和「图像」的对比：

- AX Snapshot 是文本，经过格式化处理后，消耗的 Token 基本都要比 Screenshot 少的多
- 文本的 Diff 成本要远低于图像，对于 UI 布局，一些 Action 带来的布局变动很小，Diff 文本也会很小，长程任务下可能会带来比较可观的 token 节省
- 部分页面内容无法被 Accessibility 记录（比如说基于 Canvas 的应用），这个时候 Screenshot 是唯一解

所以 Codex 这里第一选择的就是 Accessibility Snapshot，只有在特殊场景或卡壳后，才会使用 Screenshot 方案。

下面是一个 macOS Native App UI 和它相关的 Accessibility Tree 的对比，Codex 会对其中的 Tree 做一些编号和格式化，方便模型阅读和定位相关的节点：

![](/img/codex-use-harness/macos_ax.svg)

<br />

### 后台静默执行

从上面的 pipeline 可以看出，`SkyComputerUseService` 的戏份是最重的，它做了非常多的工作。我个人最好奇的问题就是，它是如何做到 **不和人类抢电脑控制权** 的？

说到电脑的控制权，其实主要体现在 4 个方面：鼠标，键盘，剪贴板和焦点。Codex 在这 4 个方向上都做了很多的工作，所以才能达到一种静默后台执行的效果，我们一一分析一下它是如何设计的。

<br />

#### 焦点控制

焦点其实是一个非常容易被人忽视的内容。对于很多 App，如果它不是一个 Active 的状态（也就是焦点在它身上），发送给他的各种事件它是无法响应的。

如果你在电脑上看这篇 Blog，你可以尝试把焦点从浏览器上移开再用键盘打字，字符肯定是不会出现在浏览器上的。这套焦点方案的设计横跨了所有平台并统治了 GUI 几十年，导致很多人会忽略这个。

Sky 想让后台的 App 响应各种输入事件，那就一定得解决这个焦点问题。它们做的事情都很聪明，如果不是在 Mac 生态深耕多年，可能都想不出来这些方案。

<br />

首先在 Mac 平台上有个 WindowServer，这个是个系统常驻进程，它的作用是「**GUI 图形合成**」+「**输入事件总管**」。每个 App 自己画完窗口后，并不是直接输出到显示器的，而是全部交给 WindowServer，由它把所有窗口、阴影、毛玻璃、菜单栏、鼠标光标合成一帧画面送给显卡显示；而鼠标键盘这些硬件输入、哪个窗口在前台、录屏/截图权限分发等交互事件，也是都由它统一调度。

具体到一个处在后台的 TargetApp，Sky 做了以下的设计：

- 首先调用 `WindowServerSPI.disableUpdate()` 暂停屏幕刷新
- 然后发送一个 `NSEventSubtypeApplicationActivated` 的合成事件给 TargetApp，相当于告诉应用"你已经被激活了"，而它其实并没有被切到前台
- 最后调用 `WindowServerSPI.reenableUpdate()` 恢复屏幕刷新
- 之后可以执行一些具体的 Action 操作，比如说 Click 啊什么的

上面流程里的 WindowServerSPI 调用非常的灵魂，我不分析 Sky 代码我都不知道有这种骚操作。

<br />

正常情况下，App 窗口有任何变化，WindowServer 下一帧就会立刻合成并显示到屏幕上；但是调用 `disableUpdate` 后，等于跟 WindowServer 说：“接下来这几毫秒的窗口变化你先在后台攒着，屏幕先保持上一帧，别急着渲染下一帧”。

这时候 Sky 再发 `NSEventSubtypeApplicationActivated` 的合成事件给 TargetApp 后，它可能会在一瞬间从灰色的非激活态变成彩色（比如说 🚥 按钮亮了，窗口阴影变化），这个在视觉上就是这个 App 会突然的闪一下。但是我们已经提前 `disableUpdate` 了，这个几毫秒的变化就不会更新在屏幕上。

等合成事件发送完毕后，再马上调用 `reenableUpdate` 恢复屏幕刷新，整个流程就几毫秒，以人类的交互频率基本上发现不了。说实话这个操作确实太漂亮了，以我的脑容量是绝对想不到这招的。

<br />

后面还有一些巡检的操作，个人认为这个算一些缝缝补补就不展开说明了，整体的流程可以参考这个图：

<p><img src="/img/codex-use-harness/computer_use_focus_flow.svg" width="80%" /></p>

<br />

#### 鼠标事件

首先对于鼠标点击事件，经过这次分析我才知道，之所以会存在人和 Agent 抢鼠标的事情，是因为 Agent 直接通过全局的 `CGEventPost(kCGHIDEventTap, ...)` 发送鼠标事件，WindowServer 才会更新屏幕上唯一的系统硬件指针和人抢鼠标。那解决思路就是如何绕过全局事件。

Sky 对于鼠标事件，主要的处理方式有两条：

- 优先选择的方案是通过 AX 现有的接口，看需要相应点击事件的控件是否有 `AXPick` or `AXPress` 的 Action，有的话就直接相应，这个直接在 TargetApp 内响应处理，绕过了全局事件
- 如果不能直接通过 AX 做点击，那就计算目标点相对 TargetApp 的坐标，然后合成一个鼠标事件，直接走 `CGEventPostToPid(pid, event)` 的方案，直接作用目标进程，不影响全局事件

最后再在屏幕上画个假鼠标，看上去就有模有样了。

鼠标事件整体的流程可以参考这个图：

<p><img src="/img/codex-use-harness/computer_use_click_decision.svg" width="80%" /></p>

<br />

#### 键盘事件

<p><img src="/img/codex-use-harness/computer_use_text_input.svg" width="80%" /></p>

键盘事件一般都是向 TargetApp 输入文字的，那如果 Agent 和人同用一台电脑，不互相干扰的表现就是 Agent 输入文字时，不会影响输入法的工作。

从方案看，键盘的控制其实和鼠标差不多，不过这里是有 3 个方案输入文字：

- **走 AX API**：直接通过 `AXUIElementSetAttributeValue(元素, "AXValue", 值)` 这个 API 向控件写入值
- **发键盘事件**：用 `CGEventKeyboardSetUnicodeString` 在事件里附上要输入的文字，最后 `CGEventPostToPid` 发给目标进程。因为文字直接附在事件里，输入中文这类没有对应按键的字符时，不必一个个找键，这个不会影响到当前启用的输入法
- **借用系统剪切板**：相当于把文字写在系统剪切板里，然后使用 `⌘+V` 快捷键向目标进程写入文字

「键盘事件」的最后一个方案会借用系统剪切板，我们知道剪切板就是一块儿全局可读写的内存，所以这里就要设计一套方案，可以回退回 Agent 改写之前的内容。

<br />

#### 剪切板

<p><img src="/img/codex-use-harness/computer_use_paste.svg" width="80%" /></p>

剪切板这里的设计大致就是上图所示内容，我个人感觉这个是最简单的，因为现在有很多的剪切板工具，本质上就是对系统剪切板的 input/output 做了 hook，然后自己维护一个队列。具体到 Sky 这里的操作，主要是在数据被 TargetApp 消费后，恢复剪切板的原始数据，这样把对人类的影响降到最低。

<br />

到这里上面一套组合拳搞下来，基本上 Codex 对电脑控制权的影响就降到最低了，人基本可以和 Codex 在同一台计算机上互相合作了。

<br />

## 鸣谢/参考

- 每天都在变化更新的 Codex 源码
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4
- [From the Creators of Shortcuts, Sky Extends AI Integration and Automation to Your Entire Mac](https://www.macstories.net/stories/sky-for-mac-preview/)
- [OpenAI acquires Software Applications Incorporated, maker of Sky](https://openai.com/index/openai-acquires-software-applications-incorporated/)