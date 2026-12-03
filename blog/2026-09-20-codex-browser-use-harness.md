---
slug: codex-browser-use-harness
title: 🦾 [Browser-Use] Codex Browser-Use Harness 架构分析
authors: skychx
description: Codex Browser-Use Harness 架构分析，本文 80% 内容为人工撰写，AI 辅助出图和 Research
draft: true
tags: [CDP, AI Agent, Browser-Use]
---

import {
  CodexChromeInfobarDemo,
  CodexTabGroupFaviconDemo,
  CodexVirtualCursorDemo,
} from '../src/components/codexBrowserUxDemo';

:::info 阅前提示
本文 80% 内容为人工撰写，AI 辅助出图和 Research
:::

最近 GPT-6 Astra 发布，其中的 Computer-Use 和 Browser-Use 的能力惊艳了许多人，X 等海外社交媒体上秀出了非常多的 Case。

因为 2025 年我主要做 [UI-TARS-Desktop](https://github.com/bytedance/UI-TARS-desktop) 这个 Computer/Browser-Use 相关的开源项目，所以带着一丝审视的意味体验了一下 Codex 的相关能力，整体上让我非常的惊艳，Codex 的 Computer-Use 能力，终于跨过了「**好用**」这个门槛，可以真正作为生产力的一部分融入工作流了。

{/* truncate */}

Codex 的 Computer/Browser-Use 能力在准确度和执行效率上的提升，90% 归功于 GPT-6 这代模型做了大量的数据训练，但用户体验这些产品功能，Codex Harness 确实发挥了非常大的作用。

出于好奇心，我研究了 Codex 的 Computer/Browser-Use Harness 架构，发现他们确实做了不少工作，我这里分为 [Browser-Use Harness](./codex-browser-use-harness) 和 [Computer-Use Harness](./codex-computer-use-harness) 两篇 Blog。本篇我会先讲我较为熟悉的 Browser-Use。

## 基本原理

为了文章的完整性，先简单的说一下 Browser-Use 的基本运行原理。其实说白了非常简单，就是 **ReAct** 那一套，Codex 跑一个 Browser-Use 任务时：

- 先收集用户需求和当前 Browser 的状态，这个状态基本上是当前网页的**无障碍访问树 `AccessibilityTree Snapshot`** 或者**截图 `Screenshot`**，
- 把状态发给大模型，大模型会给出一系列的 **`Actions`**（比如说点击某个 Button，滚动页面啥的），然后 Harness 执行相关操作
- 再把新的状态再发给大模型，继续下一轮循环，直到 Task 完成

对于 GPT-6 模型本身来说，主要是提升 Snapshot/Screenshot 的识别准确率，给出合理优秀的 Actions，并跟踪 Task 的整体进度，但是在交互体验，状态执行与管理，就基本上是 Codex Harness 的能力了。

## 痛点

除去可以通过模型能力解决的问题，其实在 Codex Browser-Use Harness 出现前，下面列的几个问题个人认为都是比较突出的：

### 权限控制

权限控制我认为是在产品层面最影响 Browser-Use 使用体验一个点。

浏览器是世界上最复杂的软件产品（没有之一），Chrome 团队为了构造一个**开放又安全**的浏览器环境做了大量的工作，为了保护个人信息不被外界软件轻易获取，加入了非常多的条条框框。作为 Browser-Use 的开发者，如何突破这条防线的同时并且提供安全防护就非常重要了。

早期的时候，Playwright 和 Puppeteer 这些浏览器自动化软件自动 launch 一个网页时，默认都是开一个全新的浏览器环境，里面是没有各种用户的登录态。这时候如果想用 Browser-Use 等能力去自动化执行一些操作，会有很复杂的授权问题。而且这项能力在 [Chrome 136（2025 年 3 月）时进一步收紧](https://developer.chrome.com/blog/remote-debugging-port?hl=zh-cn)，导致控制难度进一步提升。

后续在 2025 年 12 月，Chrome 144 升级了远程控制的功能，可以通过用户授权的方式让 Agent 显式控制有登录态的 Chrome，算是开了个非常大的口子：

[](https://developer.chrome.com/static/blog/chrome-devtools-mcp-debug-your-browser-session/image/devtools-mcp-auto-connection-diagram_1920.png?hl=zh-cn)

使用 CDP 直连的方案对于开发者来说可能是比较可控的，但是对于普通用户来说在安全和使用负担上都是比较大的，Codex 的解法还是比较优秀的。

### 状态同步

早期的 Browser-Use 基本上都是基于 Playwright/Puppeteer 构建的，也就是 `Agent <-> Playwright/Puppeteer <-> Browser` 的三层设计。

这套方案在一些简单任务上还好解决，但是一旦任务变长，就会有一个非常痛苦的状态同步问题，这些问题如何解决呢？


### AX or Screenshot？

选择 AX 路线还是纯视觉路线？



## Harness 架构设计

:::info 时效性提醒
Codex 现在基本每天都会发一个小的版本，Harness 的各种小细节一定在飞速迭代。所以下文内容主要从整体架构出发，领会精神为主。
:::

Codex 的 Browser-Use Harness 整体架构，我个人认为有 3 个比较重要的定调：

- **浏览器扩展**：使用浏览器扩展迂回控制浏览器，不直连 Chrome 开放的 CDP 端口
- **AX Snapshot First**：默认走 AX Tree 方案，遇到问题再使用截图做辅助
- **All in CDP**：所有的 Action 操作直接走 CDP，废弃 Playwright 等中间层

### 整体链路

Codex 的 Browser-Use Harness 整体架构上，就是要保证「**如何在限制 LLM 破坏力的基础上，最大化 LLM 的操作效果**」。这句话其实看着很拧巴，但是做过 Harness 的人一定有所体会：LLM 就是一批野马，一旦脱缰，后果不堪设想。

### AX Snapshot

Codex 的 AXTree 处理，不是写的脚本，而是搞了个 WASM 处理。分析了一下，其实是用的 Swift 编译过去的。所以大概率，这个只是因为 Sky 这个软件之前已经做好了，这里为了方便做同构，直接编译为 WASM 可以搞多平台分发。

为什么这样做？大概率是 ChatGPT 收购 Sky 后，基于 Sky 的 AXTree Snapshot 格式，做了大量的 Computer-Use 数据采集，然后也基于这个数据做了大量的训练。所以 Chrome 的 AX Tree 转为这套格式，可以带来非常大的准确率提升。

和截图比，Snapshot 的信噪比更低，token 消耗更少，所以是主流方案。截图的话，一般都是兜底。


### All in CDP

从上面的整体架构可以看出，Codex 的 Browser-Use 路线直接 All in CDP，基本上舍弃了 Playwright 和 Puppeteer 这些成熟的 UI 自动化测试软件。

我个人感觉这个决策应该从 2025 年开始 OpenAI 就官方定调了。

首先 **CDP 就是控制浏览器最底层的协议层**，Playwright 本质上也是对各种 CDP 指令的封装，对外暴露的 API 确实更简洁漂亮了，但是内部有大量的不透明状态，一旦任务变长，这些状态累积可能会带来更高的失败率。如果放弃这层中间封装直接沟通会更高效。CDP 作为互联网上开源的协议，在预训练阶段就被喂过不少数据，所以对于模型来说也是老熟人。

另一个原因是，OpenAI 作为目前掌握最强的 AI 的公司之一，旗下的 GPT 模型在上下文，**Coding 能力上都有着非常长的进步**，直接把一个 Browser-Use 问题转为一个处理起来驾轻就熟的 Coding 问题是非常合理的。虽然 API 复杂度上是上升了，但是走在模型的 happy path 上，整体成功率其实是更好的。

另一个角度上，playwright 也并没有退出 Codex Browser-Use 舞台，它只是作为一个**备选方案**放到了幕后。根据 Codex Browser-Use 相关的 Skill Prompt 推测，如果遇到那种经常测试的页面，Codex 已经**非常熟悉**相关网页的结构，那就没必要一直循环「AXTree -> Action」的 Loop，直接输出一段 playwright API 的调用代码，直接一步 batch 调用到位。

具体到架构上，首先我们要知道 Playwright 大体的工作流程：

- 一头连浏览器的 CDP 端口，然后 Playwright 进程就可以和浏览器通过 CDP 做双全工通信了
- 一头往页面里放一段叫 InjectedScript 的代码，负责在页面里找元素、查状态

Codex 只用了后一半，它把 Playwright 的 InjectedScript 源码打包进来，通过 CDP 的 Runtime.evaluate 放进页面：

```javascript
window.__codexPlaywrightInjected = new PlaywrightInjected.InjectedScript(window, {
  isUnderTest: false,
  sdkLanguage: "javascript",
  testIdAttributeName: "data-testid",
  stableRafCount: 1,
  browserName: "chromium",
  customEngines: [],
});
```

具体的流程如下：

![](/img/codex-use-harness/playwright-click.svg)


:::info 为什么是 playwright API？
这个其实还是老生常谈的问题，不要和模型数据做斗争。

根据之前的 GPT/Claude 使用经验，在涉及到自动化测试的场景，模型更喜欢直接选择 Playwright 做测试，那么直接挂用它的 API 肯定是更方便的。
:::

### 用户体验

前面说了这么多干的，再说点儿轻松的。Codex 在控制主浏览器时，会有一些轻量的交互提示，提醒用户当前浏览器/当前页面被托管。

首先是**浏览器级的横幅提示**。经过前面的讲解我们知道 Codex 的浏览器扩展会通过 `chrome.debugger` API 转发 CDP 指令去控制页面的。浏览器检测到 CDP 调用时，就会自动弹出下方的横幅，提示用户当前浏览器在被第三方软件控制：

<CodexChromeInfobarDemo />

<br />

然后就是在 **Tab UI** 上做了一些提示。每个被控制的页面会被放在一个独立的标签组里，然后在不同的状态下，还会改网页的 Favicon 样式：

<CodexTabGroupFaviconDemo />

<br />

最后的受控页面里，主要是模拟了一个**小鼠标**，会根据 CDP 指令给出的 xy 位置做相应的轨迹动效和绘制：

<CodexVirtualCursorDemo />

<br />

整体上看 Codex 在受控页面上的交互做的还是比较克制的，所以能说的也比较少。


## 既生瑜何生亮？

既然有 Computer-Use 了，为什么还要有 Browser-Use？

- Browser 场景非常的独立，CDP 经多数十年的打磨，可以方便的获取到 Computer 无法获取的信息，比如说 pageList，Storage 等数据
- CDP 的权限可以获取到很多 Runtime 数据，比如说 Network 数据，只需要 CDP 做个监听就可以拿到各种 AJAX 数据，但是让 Computer 获取，就得走 MITM 那一套，涉及到各种权限，麻烦太多了
- Computer Use 可以作为 Browser-Use 的补充，比如说现如今的 Browser-Use 方案是基于 CDP 的，根据 Chromium 系浏览器市占比，可以覆盖 8 成用户；剩下的 20% 的用户（Firefox 和 Safari）可以用 Computer-Use 覆盖

其实有个更大的问题：

- 长时间看，Browser-Use 和 Computer-Use 更多是作为兜底方案和长尾任务覆盖，而不应该是主流的 Agent 的交互方式