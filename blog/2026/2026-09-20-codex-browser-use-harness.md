---
slug: codex-browser-use-harness
title: 🦾 [Browser-Use] Codex Browser-Use Harness 架构分析
authors: skychx
description: Codex Browser-Use Harness 架构分析，本文 80% 内容为人工撰写，AI 辅助出图和 Research
tags: [CDP, AI Agent, Browser-Use]
---

import { HeroImage } from '@site/src/components/heroImage';
import {
  CodexChromeInfobarDemo,
  CodexTabGroupFaviconDemo,
  CodexVirtualCursorDemo,
} from '@site/src/components/codexBrowserUxDemo';

<HeroImage src="/img/codex-use-harness/browser-use-hero.jpg" alt="德加《隆尚赛马场》" w={1600} h={640} />

:::info 阅前提示
本文 80% 内容为人工撰写，AI 辅助出图和 Research
:::

最近 GPT-6 Astra 发布，它的 Computer-Use 能力，终于跨过了「**好用**」这个门槛，可以真正作为生产力的一部分融入工作流了。

Codex 的 Computer/Browser-Use 能力在准确度和执行效率上的提升，90% 归功于 GPT-6 这代模型做了大量的数据训练，但用户体验这些产品功能，Codex Harness 确实发挥了非常大的作用。

今天我们书接[上回](./codex-computer-use-harness)， 说说 Codex 的 [Browser-Use Harness](./codex-browser-use-harness) 架构是如何设计的。

{/* truncate */}

<br />

## 基本原理

为了文章的完整性，先简单的说一下 Browser-Use 的基本运行原理。其实说白了非常简单，就是 **ReAct** 那一套，Codex 跑一个 Browser-Use 任务时：

- 先收集用户需求和当前 Browser 的状态，这个状态基本上是当前网页的**无障碍访问树 `AccessibilityTree Snapshot`** 或者**截图 `Screenshot`**
- 把状态发给大模型，大模型会给出一系列的 **`Actions`**（比如说点击某个 Button，滚动页面啥的），然后 Harness 执行相关操作
- 再把新的状态再发给大模型，继续下一轮循环，直到 Task 完成

对于 GPT-6 模型本身来说，主要是提升 Snapshot/Screenshot 的识别准确率，给出合理优秀的 Actions，并跟踪 Task 的整体进度，但是在交互体验，状态执行与管理，就基本上是 Codex Harness 的能力了。

<br />

## 痛点

除去可以通过模型能力解决的问题，其实在 Codex Browser-Use Harness 出现前，下面列的几个问题个人认为都是比较突出的：

### 权限控制

权限控制我认为是在产品层面最影响 Browser-Use 使用体验一个点。

浏览器是世界上最复杂的软件产品（没有之一），Chrome 团队为了构造一个**开放又安全**的浏览器环境做了大量的工作，为了保护个人信息不被外界软件轻易获取，加入了非常多的条条框框。作为 Browser-Use 的开发者，如何突破这条防线的同时并且提供安全防护就非常重要了。

### 状态同步

早期的 Browser-Use 基本上都是基于 Playwright/Puppeteer 构建的，也就是 `Agent <-> Playwright/Puppeteer <-> Browser` 的三层设计。

这套方案在一些简单任务上还好解决，但是一旦任务变长，就会有一个非常痛苦的状态同步问题，这些问题的解决程度非常影响交付质量。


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

我们可以先看一下整体的链路，看一条 Codex 的 Action 命令（`tab.click(12)`）是如何发送并作用在目标网页上的：

![](/img/codex-use-harness/browser_use_pipeline.jpeg)

pipeline 看起来比较长，其实和 Computer-Use 的流程差不多（因为架构本身就是同一套，存在很多复用），主要分为两部分：

- 1/2/3 这 3 步其实都算 Codex App 这里的逻辑，主要是把模型给的不可控代码变为可控的 RPC 指令
- 4/5/6 这 3 步其实算 Chrome 浏览器的适配逻辑，把外部程序的配套指令下发到相关的网页上

<br />

我们一步一步看。首先是 1 和 2 这两部分，其实非常好理解。因为所有的决策和代码调用都是 LLM 发出的，Codex 的选择是让模型阅读 Browser-Use 相关的 Skill Prompt，然后写 JavaScript 脚本去组织行为，那么这个 JS 脚本的执行就交给了 `node_repl`。比如说模型下发了一个 `cua.getTab(...)` 的 JS 代码，经过处理后，就会转为一个 `nodeRepl.rpc("browser", ...)` 的 RPC 调用，这个调用最终会转发到一个服务进程上（也就是第 3 部分）。

<details>
<summary>Codex Browser-Use Skill Prompt 摘录</summary>
```markdown
# Other Browser APIs

For browser tabs, the above API is the most efficient way to complete:

- Short tasks
- Tasks which lack repetition, regardless of length

......

# API Reference

Use this as the supported `agent.browsers.*` surface.

// Returned by setupBrowserRuntime().
// browser was selected during bootstrap.
interface Agent {
  browsers: Browsers; // API for finding and selecting browsers.
  documentation: Documentation; // API for reading packaged browser-use documentation by name.
}
```
</details>

<br />

不同于 Computer-Use，**服务进程**算是 Browser-Use **最**重要的模块，因为它上面挂了非常多的功能：权限检查，元素定位、无障碍树整理、坐标计算这些内容都在这个进程上工作（接替了 Computer-Use 的 `SkyComputerUseService`）。这里的内容和细节太多了，我后面只挑「无障碍树整理」这个环节重点展开说一下，其他的内容就不展开了。

只从输入输出的角度分析，服务进程先接受了 `node_repl` 发出的受限的 RPC 指令，经过一系列的逻辑处理，会直接产出相关的 CDP 指令，比如说在上面的例子里最后会转为 CDP 的 `Input.dispatchMouseEvent` 指令。

到这里为止，Codex App 这里的大部分工作基本就完成了，现在的问题变为如何把这个 CDP 指令让浏览器执行？

<br />

这时候就要进入第二个环节了，Chrome 如何接受外部第三方服务的控制指令？Codex 在这里的选择是**使用浏览器扩展曲线救国**。这里就需要了解一些浏览器扩展的知识点了。

我们日常中或多或少都使用过浏览器插件，它的权限要比网页大得多，一个网页去跨域接管另一个网页，在浏览器内部是不可能的事情，但是浏览器插件可以访问任意的网页。而且插件有一个非常强的功能，它可以利用 [chrome.debugger.sendCommand](https://developer.chrome.com/docs/extensions/reference/api/debugger?hl=zh-cn) 这个 API 直接发送 CDP 指令。

我们再回来看 [ChatGPT Chrome 扩展](https://chromewebstore.google.com/detail/chatgpt/hehggadaopoacecdllhhajmbjkdcmajg)的描述，第一行就写了：

> Control your browser with ChatGPT.

<br />

这样看两边其实都准备好了，一边的 Codex 服务进程可以发出 CDP 指令，另一边的浏览器扩展也可以发出 CDP 指令直接操作网页，那就想个办法连起来就行。Chrome 其实也提供了现成的方案——[Native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging?hl=zh-cn)，只要在注册文件中声明好两侧的 appId，就可以建立信道了。

基于上面现成的技术方案，Codex 开发了一个用 Rust 写的「ChatGPT for Chrome」Native 应用，然后让浏览器插件主动调用 `chrome.runtime.connectNative("com.openai.codexextension")`，这样 Chrome 就和「ChatGPT for Chrome」建立连接了，然后 Native 侧再连上服务进程，这样所有的链路就都打通了。

<br />

我们可以再顺一下整体的链路。假设 LLM 发出一个 `tab.click(12)` 的指令：

1. 模型写一段 JS 脚本，在 `node_repl` 里运行
2. `node_repl` 发出 RFC 给 Browser-Use `服务进程`
3. `服务进程` 做了一系列的复杂操作，最后转为干净的 CDP 指令，发送给 `ChatGPT for Chrome` Native App
4. `ChatGPT for Chrome` 把数据转发给 `ChatGPT Chrome 扩展`
5. `ChatGPT Chrome 扩展` 把 CDP 指令发给对应的 `网页`
6. `网页` 响应执行相关的指令

<br />

上面是一个 `LLM -> 网页` 的单向案例，其实 `网页 -> LLM` 也差不了多少：网页把自己的 AXTree/Screenshot 传给扩展，然后一路转发给服务进程，经过一系列的处理后再发给 LLM，再等待 LLM 给 Action 进行下一轮 Loop。

<br />

### AX Snapshot

Codex Browser-Use 在处理网页信息上，和 [Computer-Use](./codex-computer-use-harness#ax-snapshot) 一样，选择了 **AX Snapshot First** 这条道路。所以我们这里说点儿不一样的。具体到**架构设计**上，Codex 做了个比较有意思的选型：

- 没有直接使用 W3C ARIA 格式，而是转为 macOS Accessibility API 风格
- 处理 Snapshot 的模块是一个 Swift 编译成的 WebAssembly

<br />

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

<br />

下面是 Diff 输出：

```diff
The following is a diff from the previous accessibility tree with ~ and + representing changed and added elements, respectively. Removed elements are summarized by ID range.
Removed element IDs: 4-6
~	1 text field (settable) Search, Value: budget
+	25 button Clear search
The focused UI element is 1 text field (settable) Search, Value: budget
```
</details>

<br />

### All in CDP

从上面的整体架构可以看出，Codex 的 Browser-Use 路线直接 All in CDP，自己写控制程序，舍弃了 Playwright 和 Puppeteer 这些成熟的 UI 自动化测试工具作为底层基建。

我个人感觉这个决策应该从 2025 年开始 OpenAI 就官方定调了。

首先 **CDP 就是控制浏览器最底层的协议层**，Playwright 本质上也是对各种 CDP 指令的封装，对外暴露的 API 确实更简洁漂亮了，但是内部有大量的不透明状态，一旦任务变长，这些状态累积可能会带来更高的失败率。如果放弃这层中间封装直接沟通会更高效。而且 CDP 作为互联网上开源的协议，在预训练阶段就被喂过不少数据，所以对于模型来说也是老熟人。

另一个原因是，OpenAI 作为目前掌握最强的 AI 的公司之一，旗下的 GPT 模型在上下文，**Coding 能力上都有着非常长的进步**，直接把一个 Browser-Use 问题转为一个处理起来驾轻就熟的 Coding 问题是非常合理的，而且左脚踩右脚，用 Coding Agent 建设 Harness 也非常的容易。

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

### 权限控制

Codex 的 Browser-Use Harness 的权限控制上，就是要保证「**如何在限制 LLM 破坏力的基础上，最大化 LLM 的操作效果**」。这句话其实看着很拧巴，但是做过 Harness 的人一定有所体会：LLM 就是一批野马，一旦脱缰，后果不堪设想。

对于直接通过 CDP 控制用户浏览器，目前主要是 2 个主流方案：

- 浏览器扩展 + Native messaging，间接控制浏览器
- 直接通过 Chrome 144 后开启的「[remote-debugging](https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session?hl=zh-cn)」功能直连浏览器

![](/img/codex-use-harness/devtools-mcp-auto-connection-diagram.png)

经过上面的分析，可以看出 Codex 选择的是路线 1。这条线路我个人认为是更适合 Codex 这种大流量多用户的产品的，因为 remote-debugging 给的权限太高了，很多用户是把握不住的。

首先对于浏览器扩展本身可发送的 CDP 指令，Chrome 本身就[限制了一圈](https://developer.chrome.com/docs/extensions/reference/api/debugger?hl=zh-cn#restricted_domains)，从根源上就限制了危险的 CDP 指令，这个属于 Chrome 的官方守门员了。

另一个是 remote-debugging 的开启条件太复杂了，又得搞配置页，每次用还得点确认弹窗，对于普通用户来说，使用的心理压力要远大于安装一个浏览器插件。

当然回到权限控制上，除了 Chrome 官方，Codex 也做了很多的努力，细节比较多就不展开说了：

![](/img/codex-use-harness/browser_use_oermission.jpeg)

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

- **CDP 可以获取到很多非 AX/Screenshot 信息**：例如说 Network 数据，这个 CDP 一个简单的监听就可以拿到 API 数据，但是如果走操作系统层，就得搞 MITM 一套，涉及到一堆权限非常的麻烦
- Computer-Use 获取 AX Tree，只能拿到 ActiveTab，但是 Browser-Use 可以跑在非 ActiveTab 上，一定程度上更加的后台任务，**对人的打扰更少一些**
- **两者也不是完全的对立关系或包含关系**，比如说 CDP 只能用在 Chromium 系浏览器上，根据市占比可以覆盖八成桌面端用户，剩下的 20% 的用户（Firefox 和 Safari）就只能 Computer-Use 覆盖了

最后，从现在 AI 的发展速度看，我个人认为 Browser-Use 和 Computer-Use 的重要性会逐渐的降低，未来一定是 Agent 多于 Computer 的，Agent 间沟通不需要 UI 界面，现如今的设计其实是人和 AI 磨合的过渡方案，随着 AI 的发展，说不定会进化出更有意思的人机交互。

<br />

## 鸣谢/参考

- 每天都在变化更新的 Codex 源码
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4