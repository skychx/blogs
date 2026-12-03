---
slug: codex-browser-use-harness
title: 🦾 [Browser-Use] Codex Browser-Use Harness 架构分析
authors: skychx
description: Codex Browser-Use Harness 架构分析，本文 80% 内容为人工撰写，AI 辅助出图和 Research
draft: true
tags: [CDP, AI Agent, Browser-Use]
---

import { HeroImage } from '../src/components/heroImage';
import {
  CodexChromeInfobarDemo,
  CodexTabGroupFaviconDemo,
  CodexVirtualCursorDemo,
} from '../src/components/codexBrowserUxDemo';

<HeroImage src="/img/codex-use-harness/browser-use-hero.jpg" alt="德加《隆尚赛马场》" w={1600} h={640} />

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

### AX or Screenshot？

Browser-Use 自诞生以来就有两个路线之争：

- **Accessibility Snapshot**: 通过网页原生提供的无障碍访问树获取页面状态，然后模型对关键**节点**执行 Action
- **Screenshot**: 直接对页面截图，然后模型在关键**坐标**上执行 Action

两个方案各有优劣，大家基本上都是互相搭配使用。问题是哪个方案为主呢？

### 状态同步

早期的 Browser-Use 基本上都是基于 Playwright/Puppeteer 构建的，也就是 `Agent <-> Playwright/Puppeteer <-> Browser` 的三层设计。

这套方案在一些简单任务上还好解决，但是一旦任务变长，就会有一个非常痛苦的状态同步问题，这些问题如何解决呢？


<br />

## Harness 架构设计

:::info 时效性提醒
Codex 现在基本每天都会发一个小的版本，Harness 的各种小细节一定在飞速迭代。所以下文内容主要从整体架构出发，领会精神为主。
:::

Codex 的 Browser-Use Harness 整体架构，我个人认为有 3 个比较重要的定调：

- **浏览器扩展**：使用浏览器扩展迂回控制浏览器，不直连 Chrome 开放的 CDP 端口
- **AX Snapshot First**：默认走 AX Tree 方案，遇到问题再使用截图做辅助
- **All in CDP**：所有的 Action 操作直接走 CDP，废弃 Playwright 等中间层

<br />

### 整体链路

Codex 的 Browser-Use Harness 整体架构上，就是要保证「**如何在限制 LLM 破坏力的基础上，最大化 LLM 的操作效果**」。这句话其实看着很拧巴，但是做过 Harness 的人一定有所体会：LLM 就是一批野马，一旦脱缰，后果不堪设想。

<br />

### AX Snapshot

Codex Browser-Use 在处理网页信息上，和 Computer-Use 一样，选择了 **AX Snapshot First** 这条道路。

对于大部分的基模，其实 Accessibility Snapshot 和 Screenshot 在预训练时其实都见过不少，两种类型的优劣其实有些像「文本」和「图像」的对比：

- AX Snapshot 是文本，经过格式化处理后，消耗的 Token 基本都要比 Screenshot 少的多
- 文本的 Diff 成本要远低于图像，对于 UI 布局，一些 Action 带来的布局变动很小，Diff 文本也会很小，长程任务下可能会带来比较可观的 token 节省
- 部分页面内容无法被 Accessibility 记录（比如说基于 Canvas 的应用），这个时候 Screenshot 是唯一解

所以 Codex 这里第一选择的就是 Accessibility Snapshot，只有在特殊场景或卡壳后，才会使用 Screenshot 方案。

<br />

具体到**架构设计**上，Codex 做了个比较有意思的选型：

- 没有直接使用 W3C ARIA 格式，而是转为 macOS Accessibility API 风格
- 处理 Snapshot 的模块是一个 Swift 编译成的 WebAssembly 

单看这些现象可能觉得有些奇怪，但是和 Computer-Use Harness 结合，再结合一些代码中出现的 `SKY-*` 常量就很好理解了：

- **跨平台复用**：转换 AX Tree 的逻辑除了在 Codex 上跑，一些场景还需要在浏览器扩展上跑，如果要复用，那就只有 JS or WASM 两条路了
- **代码资产复用**：去年收购的 Sky 公司应该就做了很多 macOS AX Tree 压缩的工作，这部分代码是 Swift 写的，所以直接转为 WASM 最方便
- **模型适配**：Browser-Use 是 Computer-Use 的一个子集，当初模型训练时应该就是按照 macOS Accessibility API 风格训练的，把 ARIA 格式转一下，更方便模型理解，提高准确率

<br />

至于 WASM 内部的处理逻辑，其实就很好理解了，主要是做一些格式转换和减枝处理，最后输出为统一的 macOS 风味，细节比较琐碎就不展开说了，直接看图就行：

![](/img/codex-use-harness/browser_use_wasm_pipeline.jpeg)

<br />

下边是 HTML，ARIA，macOS Accessibility API 三种格式的对比，感兴趣可以展开看一下：

<details>
<summary>HTML</summary>
```html
<!doctype html>
<html>
<head><title>Demo</title></head>
<body>
  <nav aria-label="Main Nav">
    <a href="https://example.com/">Home</a>
  </nav>
  <h2>Settings</h2>
  <input type="search" aria-label="Search" value="codex" />
  <textarea aria-label="Bio">hi</textarea>
  <label><input type="checkbox" checked /> Agree</label>
  <button role="switch" aria-checked="false">Dark Mode</button>
  <input role="combobox" aria-label="Country" aria-expanded="false" value="US" />
  <div role="tablist" aria-label="Views">
    <button role="tab" aria-selected="true">Code</button>
    <button role="tab" aria-selected="false">Issues</button>
  </div>
  <div role="alertdialog" aria-label="Confirm Delete" aria-modal="true">
    <button type="button">Delete</button>
  </div>
</body>
</html>
```
</details>

<details>
<summary>W3C ARIA</summary>
```json
[
  { "role": "RootWebArea", "name": "Demo" },
  { "role": "navigation",  "name": "Main Nav" },
  { "role": "link",        "name": "Home", "properties": { "url": "https://example.com/" } },
  { "role": "heading",     "name": "Settings", "properties": { "level": 2 } },
  { "role": "searchbox",   "name": "Search", "value": "codex", "properties": { "settable": true } },
  { "role": "textbox",     "name": "Bio", "value": "hi", "properties": { "multiline": true, "settable": true } },
  { "role": "checkbox",    "name": "Agree", "properties": { "checked": "true" } },
  { "role": "switch",      "name": "Dark Mode", "properties": { "checked": "false" } },
  { "role": "combobox",    "name": "Country", "value": "US", "properties": { "expanded": false } },
  { "role": "tablist",     "name": "Views" },
  { "role": "tab",         "name": "Code", "properties": { "selected": true } },
  { "role": "tab",         "name": "Issues", "properties": { "selected": false } },
  { "role": "alertdialog", "name": "Confirm Delete", "properties": { "modal": true } },
  { "role": "button",      "name": "Delete" }
]
```
</details>

<details>
<summary>macOS Accessibility API</summary>
```bash
0 AXWebArea Demo, URL: example.com
	1 container Main Nav
		2 link Description: Home, Value: example.com/
	3 heading Settings, Value: 2
	4 search text field (settable) Search, Value: codex
	5 text entry area (settable) Bio, Value: hi
	6 checkbox Agree, Value: 1
	7 switch Dark Mode, Value: 0
	8 combo box (collapsed) Country, Value: US, Secondary Actions: Expand
	9 tab group Views
		10 tab (selected, settable, boolean) Code, Value: 1
		11 tab (selectable, settable, boolean) Issues, Value: 0
	12 container Confirm Delete
		13 button Delete
```
</details>

<br />

### All in CDP

从上面的整体架构可以看出，Codex 的 Browser-Use 路线直接 All in CDP，基本上舍弃了 Playwright 和 Puppeteer 这些成熟的 UI 自动化测试软件。

我个人感觉这个决策应该从 2025 年开始 OpenAI 就官方定调了。

首先 **CDP 就是控制浏览器最底层的协议层**，Playwright 本质上也是对各种 CDP 指令的封装，对外暴露的 API 确实更简洁漂亮了，但是内部有大量的不透明状态，一旦任务变长，这些状态累积可能会带来更高的失败率。如果放弃这层中间封装直接沟通会更高效。CDP 作为互联网上开源的协议，在预训练阶段就被喂过不少数据，所以对于模型来说也是老熟人。

另一个原因是，OpenAI 作为目前掌握最强的 AI 的公司之一，旗下的 GPT 模型在上下文，**Coding 能力上都有着非常长的进步**，直接把一个 Browser-Use 问题转为一个处理起来驾轻就熟的 Coding 问题是非常合理的。虽然 API 复杂度上是上升了，但是走在模型的 happy path 上，整体成功率其实是更好的。

另一个角度上，playwright 也并没有退出 Codex Browser-Use 舞台，它只是作为一个**备选方案**放到了幕后。根据 Codex Browser-Use 相关的 Skill Prompt 推测，如果遇到那种经常测试的页面，Codex 已经**非常熟悉**相关网页的结构，那就没必要一直循环「AXTree -> Action」的 Loop，直接输出一段 playwright API 的调用代码，直接一步 batch 调用到位。

<br />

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

<br />

### 用户体验

前面说了这么多干的，再说点儿轻松的。Codex 在控制主浏览器时，会有一些轻量的交互提示，提醒用户当前浏览器/当前页面被托管。

首先是**浏览器级的横幅提示**。经过前面的讲解我们知道 Codex 的浏览器扩展会通过 `chrome.debugger` API 转发 CDP 指令去控制页面的。浏览器检测到 CDP 调用时，就会自动弹出下方的横幅，提示用户当前浏览器在被第三方软件控制：

<CodexChromeInfobarDemo />

<br />

然后就是在 **Tab UI** 上做了一些提示。每个被控制的页面会被放在一个独立的标签组里，然后在不同的状态下，还会改网页的 Favicon 样式：

<CodexTabGroupFaviconDemo />

<br />

最后的受控页面里，主要是模拟了一个**小鼠标**，会根据 CDP 指令的 xy 位置做相应的轨迹动效和绘制：

<CodexVirtualCursorDemo />

<br />

整体上看 Codex 在受控页面上的交互做的还是比较克制的，所以能说的也比较少。

<br />

## 既生瑜何生亮？

经过两篇的 Blog 分析，我想大部分人会有一个疑问，那就是**既然有 Computer-Use 了，为什么还要有 Browser-Use**？

其实从能力和主流程看，其实两者差距也不大，都是读取 AX Snapshot 信息，然后执行相关的 Action，但是在执行效率和数据丰富度上，Browser-Use 还是有不少优势的：

- CDP 可以获取到很多非 AX/Screenshot 信息的，例如说 Network 数据，这个 CDP 一个简单的监听就可以拿到网络交互信息，但是如果走操作系统层，就得搞 MITM 一套，涉及到一堆权限，非常的麻烦
- Computer-Use 获取 AX Tree，只能拿到 ActiveTab，但是 Browser-Use 可以跑在非 ActiveTab 上，一定程度上更加的后台任务，对人的打扰更少一些
- 两者也不是完全的对立关系，比如说 CDP 只能用在 Chromium 系浏览器上，根据市占比可以覆盖八成桌面端用户，剩下的 20% 的用户（Firefox 和 Safari）就只能 Computer-Use 覆盖了

而且，从现在 AI 的迅速发展下，我个人认为 Browser-Use 和 Computer-Use 的重要性会逐渐的降低，未来一定是 Agent 多于 Computer 的，Agent 间沟通不需要 UI 界面，现如今的设计其实是人和 AI 磨合的过渡方案，随着 AI 的发展，说不定会进化出更有意思的人机交互。

<br />

## 鸣谢

- 每天都在变换的 Codex 源码
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4