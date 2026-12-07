---
slug: syndicate-syntax-showcase
title: syndicate 全语法转换演示案例
authors: skychx
description: 集中展示 Docusaurus / MDX 特殊语法转换为微信公众号与知乎 HTML 的效果
tags: [Docusaurus, WeChat, Zhihu, Demo]
---

import { HeroImage } from '../../src/components/heroImage';
import { Columns, Column, Figure, Red } from '../../src/components/notion';
import { CodexChromeInfobarDemo } from '../../src/components/codexBrowserUxDemo';

<HeroImage src="/img/codex-use-harness/browser-use-hero.jpg" alt="德加《隆尚赛马场》" w={1600} h={640} />

这是一篇用于集中预览 **syndicate** 转换效果的演示文档。上面的 Frontmatter、`import` 语句和下方的 `{/* truncate */}` 都会被自动清理。

{/* truncate */}

## 1. Docusaurus Admonitions（提示块）

:::info 阅前提示
`:::info` 延续了样本中的暖米色背景与 📌 图标，适合放阅前说明、背景补充。内部支持 **加粗**、`行内代码` 以及 [外链自动转脚注](https://docusaurus.io/docs/markdown-features/admonitions)。
:::

:::tip 小技巧（支持自定义标题）
`:::tip` 使用清新的绿色卡片与 💡 图标，也支持嵌套列表：

- 支持多段落与列表
- 支持站内相对链接，如 [Codex Browser-Use](./codex-browser-use-harness)
- 支持带锚点的相对链接，如 [AX Snapshot](./codex-computer-use-harness#ax-snapshot)
:::

:::note
不写自定义标题时，会自动使用默认中文标题（「备注」），蓝色调风格。
:::

:::warning 兼容性提醒
微信公众号编辑器不支持外链跳转和交互折叠，转换时会自动做降级适配。
:::

:::caution[方括号标题写法]
同时支持 Docusaurus v3 的 `:::caution[标题]` 语法，与 `:::warning` 保持一致的醒目琥珀色提醒风格。
:::

:::danger 高危操作警告
`:::danger` 使用红色警戒条与 🚨 图标，用于强调不可逆操作或严重坑点。
:::

---

## 2. 折叠块 `<details>` 自动展开

微信公众号不支持交互式折叠，`<details>` 会自动展开为带标题栏的卡片，保留内部代码块与多段落排版：

<details>
<summary>点击查看完整配置示例（含代码块与说明）</summary>

下面是 `docusaurus.config.js` 的部分片段：

```javascript title="docusaurus.config.js"
const config = {
  title: "卤代烃实验室",
  url: "https://supercodepower.com",
  baseUrl: "/",
};
```

> 内部同样支持普通引用块和 [外部文档](https://developer.chrome.com/docs/extensions/reference/api/debugger?hl=zh-cn)（也会自动收录到文末参考资料）。

</details>

---

## 3. 外链、相对链接与微信内链

- 站外链接转脚注：[Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/)
- 重复链接自动复用同一脚注编号：[再引用一次 CDP 文档](https://chromedevtools.github.io/devtools-protocol/)
- 站内相对链接转绝对路径：[上回文章](./codex-computer-use-harness)、[RN 升级指南](../docs/react-native-upgrade/index)
- 微信公众号平台内链保留可点击超链接：[字节跳动 Web Infra 招聘](https://mp.weixin.qq.com/s/Zn6QDRI40vg1_mafAFE7mw)

---

## 4. Notion / MDX 自定义组件适配

### 红色高亮 `<Red>`

模型参数占比中，Embedding 约占 <Red>**5%**</Red>，Transformer 主体约占 <Red>**95%**</Red>。

### 分栏 `<Columns>` 与图注 `<Figure>`

在手机端微信单栏中，`<Columns>` 会自动转为垂直流式排版，`<Figure>` 的 `caption` 会渲染为居中图注，且图片相对路径会自动映射为 `build/assets/images/` 带 hash 的线上绝对地址：

<Columns>
<Column width="50%">

<Figure caption="图 1：Codex Browser-Use 整体链路示意图（自动映射带 hash 的线上 URL）">
<img src="/img/codex-use-harness/browser_use_pipeline.jpeg" />
</Figure>

</Column>
<Column width="50%">

右侧分栏中的文字内容会自动顺排在图片下方，避免在手机屏幕上被压扁成极窄的两列。

</Column>
</Columns>

### 自定义交互 React 组件

无法在公众号运行的交互式 Demo 组件会自动生成醒目的占位提示块，并在终端告警提醒替换截图：

<CodexChromeInfobarDemo />

---

## 5. GFM 表格与 LaTeX 数学公式

### 表格

| 语法类型 | 原始写法 | 公众号转换结果 |
| --- | :---: | --- |
| 提示块 | `:::tip ... :::` | 带图标与左侧色条的卡片 |
| 折叠块 | `<details><summary>` | 自动展开的带标题卡片 |
| 站外链接 | `[text](https://...)` | 蓝色上标 `[N]` + 文末参考资料 |
| 微信内链 | `[text](https://mp.weixin.qq.com/...)` | 保留可点击蓝色下划线链接 |

### 数学公式

行内公式示例：单层隐藏维度 $d_{model} = 1600$，QKV 权重参数量为 $3 \times (1600 \times 1600) = 7.68 \text{ Million}$。

块级公式示例：

$$
\text{Attention}(Q, K, V) = \text{softmax}\left(\frac{Q K^T}{\sqrt{d_k}}\right) V
$$
