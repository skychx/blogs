---
slug: openai-skydive
title: 🪂 OpenAI Skydive 技术架构分析
authors: skychx
description: Skydive 技术逆向分析
tags: [AI Agent, Computer-Use]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/skydive/hero.jpg" alt="OpenAI Skydive" w={1426} h={764} />

OpenAI 最近一直放大招，先放了 Astra 6.3，前天又发布了 Skydive，不少人问我我怎么看，我还能怎么看，一起瘫坐在地上看呗。

{/* truncate */}

要说 Skydive 和现如今 Computer-Use 架构上有什么的不同，我觉得它的架构在官方文档中写的挺清楚的：**双全工架构，在终端上录入视频流和音频流，然后交给大模型流式实时推理输出 Action 操作**。

<p>
<img src="/img/skydive/skydive-vs-cua.webp" width="60%" />
</p>

这套架构肯定要比当前主流的回合制 Computer-Use 处理的快，代价就是 token 消耗的也快，一周的额度也就能用几个小时。其实我觉得这套低时延的双全工方案用在这里还是太大材小用了，**具身**才是更广阔的空间。

<br />

除了眩晕瘫坐的自媒体，浮躁的 AI 社区马上也搞出来 `OpenSkydive` 之类的「平替」。但怎么说呢，我觉得这些都是属于无用功，不是说我赶紧 Vibe 几个桌面悬浮球和悬浮输入框，背后把 Jev、ASR、TTS 和 LLM 组在一起就是 OpenSkydive，这种工程上的组合技在「模型层的端到端处理」这辆大运面前，碰一下就没了，不如做点儿其他东西。

<br />

## 技术架构

吐槽归吐槽，架构还是得聊一下的。结合之前我对 Codex [Computer-Use](/codex-computer-use-harness) 和 [Browser-Use](/codex-browser-use-harness) 的分析，我个人认为 OpenAI 的跨团队整合做得很好，很可能从**数据收集**、**模型训练**到**产品构建**上就预先做了对齐，然后各种飞轮叠在一起，爆发出了非常强的产品力。

<br />

举一个小例子，Codex 的 Computer-Use 在使用时基本是基于 AXTree 的，但是 Codex 是一个跨平台应用，各个操作系统的 AXTree 都是不一样的，OpenAI 的处理方式是把 Windows/Linux 的 AX 格式都**归一化**为 macOS 的格式；而且对于 Browser 的 AXTree 这种很常见的格式，他们也是转为 macOS 格式的。而这个统一收口到 macOS 的动作，很有可能就是因为去年同期对 Sky 这家公司的收购。

Sky 当时就是专注于做 macOS 自动化的，收购后应该就参与到 Computer-Use 的合成数据训练中了。众所周知，使用 AI 时给的案例和训练数据越接近，Agent 运行的效果越好，所以把各端都统一到 macOS 也就说得通了。

<br />

再到最近 Skydive 的推出，从源码分析上看，它底层其实和 Codex 的 Computer-Use 复用了大量的代码（比如说权限控制、事件监听等逻辑），不同之处在于这次的 Astra 没有走 AXTree 路线，就是纯粹的采集视频流和音频流，然后通过 WebRTC 发给后端，最后再在前端实时响应模型给出的 Action。就这么简单，没什么多余的东西。

![Skydive 实时交互架构](/img/skydive/overview.svg)

<br />

### 输入端

![一帧桌面画面怎样进入 WebRTC 视频轨](/img/skydive/video-pipeline.svg)

输入端概念上很简单，就是对当前电脑做了实时录屏，然后对麦克风等音频数据做了采集。不过这些音视频数据不是直接发给后端的，还在本地做了一些**预处理**。

有个有意思的点，首先视频采集上，电脑可能是存在多个屏幕的。Skydive 没有一股脑把两个屏幕的录屏都发到后端，是本地做了一个视频合成，每一帧里大图表示 Active 的屏幕，然后右边放两个小的缩略图表示有两个屏幕，Active 屏幕的缩略图还要用红框框住显示提醒它才是正主，最后把这个合成视频以 H.264 格式通过 WebRTC 协议发给后端。

H.264 视频帧里除了画面数据，其实还可以附加很多 meta 信息，比如说当前画面的采集时间，当前显示器的编号，鼠标坐标啥的，这些信息都可以辅助模型做理解。

音频数据的话，其实做的本地工作不多，因为音频数据本身就偏小，做做压缩啥的通过 WebRTC 一并发给后端即可。

<br />

### 输出端

响应模型下发的 actions，其实核心关注的就两个点：**鼠标事件**和**键盘事件**。

![Skydive 虚拟光标模式与焦点切换](/img/skydive/virtual-cursor.svg)

不同于之前 [Computer-Use 的 AX 选型](/codex-computer-use-harness#ax-snapshot)，Skydive 这次都是走视频流的，**没带上 AXTree**，这就导致 Computer-Use 那套基于 AX 的后台响应方案是搞不了的，所以**抢鼠标的事情又重出江湖了**...

全是视频的话，模型基于关键帧下发的 actions，基本上都带一个 `(x, y)` 坐标，Skydive 会根据这个坐标执行相关的 Action。

它这边的做法其实有些掩耳盗铃的意味，就是对于一个鼠标事件，它不动系统鼠标，自己画个鼠标下发全局的鼠标事件，虽然 Skydive 时刻监听人类输入，只在人不做输入的时候响应，但是这些事情都是不可控的没办法预测，它蹭你不注意赶紧动一下，还是变相还是抢鼠标了。

举个具体的例子，在同一台电脑上，你在左边的编辑器里写代码，然后你让 Skydive 去浏览器里查一些内容，它蹭你停下来的空隙赶紧查一下数据，但是这个间隔你可以看到 Active 状态从编辑器切到浏览器，如果你手快或者 Skydive 卡了没判断好，你在编辑器里写的东西就跑到浏览器输入框里，这种事情高频了就会让你很不爽。我不知道 Skydive 后面会怎么迭代这个功能，确实还是个需要优化的痛点。

<br />

至于键盘事件，它和鼠标比起来容易一些，这里和 Computer-Use 一样，可以拿到相关软件的 PID，直接拿到相关进程把文字输入进去，不过焦点问题还是存在的，这个和鼠标是一样的。

<br />

### 模型后端

这个就是纯黑箱了，CloseAI 目前只发了一份简单的[测评报告](https://deploymentsafety.openai.com/gpt-6-1-terra/skydive)，然后在 [Blog](https://openai.com/zh-Hans-CN/index/meet-skydive/) 里提了一嘴是基于 GPT-6.1 Terra 改的，音频直接以 token 流方式进入模型，然后优化了推理技术栈，说的都比较含糊，所以我也不知道这么做的。

实时接收外界的输入，然后实时输出响应，这个业内也有一些探索和模型，我感觉应该是「模型创新 + 工程创新」，这个比较符合我对这条业务线的判断。

<br />

## 一些感悟

我个人认为，无论是 Computer-Use，还是 Skydive，本质上还是对旧软件世界的妥协。AI 和 Agent 飞速发展，在吞噬着旧的世界，但是这个总有一个过程，所以 CUA 这类技术就出现了，先是适配，然后是搬运，最后就是吞噬。

但是人还是**视觉动物和感性动物**，看着屏幕上飞跃的鼠标和言出即随的反馈，这个感觉实在是太科幻了。实际上即使没有 Skydive，现在很多开发者已经并行多个 agent 了。如果把这些 Agent 背后的调度逻辑也用可视化面板展示出来，满屏幕的飞线其实也是蛮酷炫的。

![](/img/skydive/cua_vs_agent.jpeg)

<br />


具体到我个人的工作，其实 CUA 这类工具一直用的很少，现在电脑上可能就是开几个 Agent App 再加一个浏览器。遇到一些需要自动化的工作，比如说前两天我想爬微博的数据，首先是看看有没有官方的 CLI 和 MCP，没有的话，我再借助 Browser-Use。

而且使用 Browser-Use 的时候，我也不是全程使用，我一般是让它先做个最小可行性测试，然后记录好操作和后台的 API 数据，交给 Agent 做接口的逆向，然后封装为一个小的本地爬虫服务就可以了。Browser-Use 只作为一个 **Bootstrap 工具**，写成爬虫工具后，稳定，快速，token 消耗的也少。

不过很多事情也不是单纯的技术问题，比如说前段时间抖音推 CLI，权限开了一大堆灰产圈子直接狂欢。然后 24h 内紧急下线相关接口；豆包手机也被一堆 App 拉了黑名单无奈下线。这些场景可能也有 CUA 的用处，但我感觉更是在现如今商业模式探索期和磨合期的**无奈之举**，至于未来的时代商业形态应该如何发展，只能说走一步算一步，大家一起见证了。

<br />

## 参考/鸣谢

- [Meet Skydive](https://openai.com/zh-Hans-CN/index/meet-skydive/)
- GPT Astra
- Gemini Neon