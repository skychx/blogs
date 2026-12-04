---
slug: codex-computer-use-harness
title: 🦾 [Computer-Use] Codex Computer-Use Harness 架构分析
authors: skychx
description: Codex Computer-Use Harness 架构分析
draft: true
tags: [AI Agent, Computer-Use]
---

import { HeroImage } from '../src/components/heroImage';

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

### 控制权之争

### AX or Screenshot？

Computer-Use 自诞生以来就有两个路线之争：

- **Accessibility Snapshot**: 通过网页原生提供的无障碍访问树获取页面状态，然后模型对关键**节点**执行 Action
- **Screenshot**: 直接对页面截图，然后模型在关键**坐标**上执行 Action

两个方案各有优劣，大家基本上都是互相搭配使用。问题是哪个方案为主呢？

<br />

## Harness 架构设计

:::info 时效性提醒
Codex 现在基本每天都会发一个小的版本，Harness 的各种小细节一定在飞速迭代。所以下文内容主要从整体架构出发，领会精神为主。
:::




<br />

### 整体链路


<br />

### AX Snapshot

对于大部分的基模，其实 Accessibility Snapshot 和 Screenshot 在预训练时其实都见过不少，两种类型的优劣其实有些像「文本」和「图像」的对比：

- AX Snapshot 是文本，经过格式化处理后，消耗的 Token 基本都要比 Screenshot 少的多
- 文本的 Diff 成本要远低于图像，对于 UI 布局，一些 Action 带来的布局变动很小，Diff 文本也会很小，长程任务下可能会带来比较可观的 token 节省
- 部分页面内容无法被 Accessibility 记录（比如说基于 Canvas 的应用），这个时候 Screenshot 是唯一解

所以 Codex 这里第一选择的就是 Accessibility Snapshot，只有在特殊场景或卡壳后，才会使用 Screenshot 方案。

<br />

## 鸣谢

- 每天都在变化更新的 Codex 源码
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4