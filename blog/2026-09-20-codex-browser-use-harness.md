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

早期的 Browser-Use 基本上都是基于 Playwright 或 puppeteer 构建的，在一些简单任务上还好解决，但是一旦任务变长，就会有一个非常痛苦的状态同步问题。

之前会有 Agent \<-\> Playwright\/Puppeteer \<-\> Browser 的三层设计，三层链路，再加上一次调用会比较长，导致长时间调用后，状态会逐渐错位。


### AX or Screenshot？

选择 AX 路线还是纯视觉路线？



## Harness 架构设计

:::info 时效性提醒
Codex 现在基本每天都会发一个小的版本，Harness 的各种小细节一定在飞速迭代。所以下文内容主要从整体架构出发，领会精神为主。
:::

Codex 的 Browser-Use Harness 整体架构，我个人认为有 3 个比较重要的定调：

- **使用浏览器插件降低使用门槛**：使用 Chrome 浏览器插件体系，不走
- **AX Snapshot 为主，Screenshot 为辅**：默认走 AX Tree 方案，遇到问题再使用截图做辅助
- **All in CDP**：所有的 Action 操作全部走 CDP，不使用 Playwright 等第三方封装框架，降低中间层带来的性能损耗和状态同步问题

### 整体链路

Codex 的 Browser-Use Harness 整体架构上，就是要保证「**如何在限制 LLM 破坏力的基础上，最大化 LLM 的操作效果**」。这句话其实看着很拧巴，但是做过 Harness 的人一定有所体会：LLM 就是一批野马，一旦脱缰，后果不堪设想。

### AX Snapshot

Codex 的 AXTree 处理，不是写的脚本，而是搞了个 WASM 处理。分析了一下，其实是用的 Swift 编译过去的。所以大概率，这个只是因为 Sky 这个软件之前已经做好了，这里为了方便做同构，直接编译为 WASM 可以搞多平台分发。

为什么这样做？大概率是 ChatGPT 收购 Sky 后，基于 Sky 的 AXTree Snapshot 格式，做了大量的 Computer-Use 数据采集，然后也基于这个数据做了大量的训练。所以 Chrome 的 AX Tree 转为这套格式，可以带来非常大的准确率提升。

和截图比，Snapshot 的信噪比更低，token 消耗更少，所以是主流方案。截图的话，一般都是兜底。


### All in CDP

所有的操作都是走 CDP 的，所有的 Action 操作也只走 CDP。

上一节也能看出，浏览器插件 + Rust 应用，只是一个简单的壳子，用来把 CDP 指令从 Codex 转发到浏览器上。

playwright 已经退出了舞台，只作为一种兜底 or 自动化方案。

如果是非常熟的 web 页面（页面结构非常稳定，比如说是自己做自己网站的测试），可以使用编程的方式 playwright api，这样可以省去 AX Tree 的反复阅读带来的耗时。

### 用户体验

- Chrome 原生调试提示横幅（扩展挂载 `chrome.debugger` 时由浏览器强制弹出）

<CodexChromeInfobarDemo />

- 浏览器页面群组与动态 Favicon 状态角标（支持按任务语义自动命名与折叠；控制中变暗叠指针、`deliverable` 绿点、`handoff` 黄点）

<CodexTabGroupFaviconDemo />

- 页面内带蓝光与物理弹簧轨迹的小鼠标（挂载在 `closed` Shadow DOM 中，`pointer-events: none` 不挡点击、打印自动隐藏）

<CodexVirtualCursorDemo />


## 既生瑜何生亮？

既然有 Computer-Use 了，为什么还要有 Browser-Use？

- Browser 场景非常的独立，CDP 经多数十年的打磨，可以方便的获取到 Computer 无法获取的信息，比如说 pageList，Storage 等数据
- CDP 的权限可以获取到很多 Runtime 数据，比如说 Network 数据，只需要 CDP 做个监听就可以拿到各种 AJAX 数据，但是让 Computer 获取，就得走 MITM 那一套，涉及到各种权限，麻烦太多了
- Computer Use 可以作为 Browser-Use 的补充，比如说现如今的 Browser-Use 方案是基于 CDP 的，根据 Chromium 系浏览器市占比，可以覆盖 8 成用户；剩下的 20% 的用户（Firefox 和 Safari）可以用 Computer-Use 覆盖

其实有个更大的问题：

- 长时间看，Browser-Use 和 Computer-Use 更多是作为兜底方案和长尾任务覆盖，而不应该是主流的 Agent 的交互方式