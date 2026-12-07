# gen2WX：Docusaurus Markdown 转微信公众号 HTML

将本仓库中的 Docusaurus 博客文章（`.md` / `.mdx`）一键转换为可直接复制粘贴到微信公众号编辑器的内联样式 HTML，保留与样本 [`codex-browser-use-wx.html`](./codex-browser-use-wx.html) 一致的排版风格。

## 快速开始

依赖统一由仓库根目录 `package.json`（pnpm）管理，直接指定任意 `.md` / `.mdx` 文章即可生成公众号 HTML：

```bash
# 1. 生成带预览壳与「一键复制到公众号」按钮的 HTML（默认输出到 gen2WX/output/<slug>-wx.html）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md

# 2. 生成后直接写入 macOS 富文本剪贴板（切到公众号后台直接 Cmd+V 即可）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --copy

# 3. 仅输出纯 <section id="nice">...</section> 片段（与样本结构一致）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --fragment -o gen2WX/output/my-post.html
```

也可以直接运行 `node gen2WX/cli.js <input.md>`。样式全部定义在 [`theme.css`](./theme.css) 中，构建时由 `juice` 自动内联到每个 HTML 元素，如需调整配色、字号或间距直接改 CSS 即可。

## 底层开源组件

- `gray-matter`：YAML Frontmatter 解析
- `markdown-it` + `markdown-it-container`：CommonMark/GFM 与 Docusaurus `:::` 提示块解析
- `highlight.js`：Atom One Dark 代码语法高亮
- `juice`：将 `theme.css` 自动内联为微信公众号兼容的 `style="..."` 属性

打开生成的预览 HTML 后，点击顶部绿色的 **「一键复制到公众号」** 按钮，再到微信公众号编辑器中 `Cmd+V` 即可。

## 常用参数

| 参数 | 说明 |
| --- | --- |
| `-o, --output <path>` | 自定义输出文件路径（默认：`gen2WX/output/<slug>-wx.html`） |
| `--fragment` | 仅输出纯 `<section id="nice">...</section>` HTML 片段，不包裹预览页面 |
| `--copy` | （macOS）转换完成后直接将富文本写入系统剪贴板 |
| `--no-hero` | 跳过文章顶部的 `<HeroImage />`（适合已单独上传封面图的情况） |
| `--all-footnotes` | 将 `mp.weixin.qq.com` 微信内链也一并转为文末脚注（默认保留为可点击链接） |
| `--base-url <url>` | 自定义站点域名（默认：`https://supercodepower.com`） |
| `--no-assets-hash` | 不映射 `build/assets/images/` 下的带 hash 文件名，直接拼接域名 |

## 支持的转换能力

- **外链自动转文末脚注**：所有非微信平台链接（`http(s)://` 以及解析后的站内相对链接）自动转为蓝色加粗上标 `[N]`，并在文末生成蓝色边框的「参考资料」脚注列表（相同 URL 自动去重复用编号）；`mp.weixin.qq.com` 链接默认保留为可点击超链接。
- **相对路径自动转绝对路径**：
  - 站内图片（`/img/...`、相对路径、`<HeroImage src="..." />`、`<HeroImage name="..." />`）自动匹配 `build/assets/images/` 中的带 hash 线上路径，未命中时回退拼接 `https://supercodepower.com`。
  - 站内链接（`./codex-computer-use-harness`、`./xxx#anchor`、`../docs/...`、`#anchor`）自动按 Docusaurus 路由转为完整线上 URL。
- **Docusaurus / MDX 语法适配**：
  - Admonitions：`:::info`、`:::tip`、`:::note`、`:::warning`、`:::caution`、`:::danger`（支持自定义标题与嵌套 Markdown）转为带图标、色条和柔和背景的卡片块。
  - `<details><summary>...</summary>...</details>`：自动展开为带标题栏的卡片块（避免被公众号吞掉或无法点击）。
  - Frontmatter、`import/export`、`{/* truncate */}` / `<!-- truncate -->` 自动清理。
  - `<HeroImage />`、`<Columns>/<Column>`、`<Figure caption="..." />`、`<Red>...</Red>` 自动转换；遇到交互式 React Demo 组件（如 `<CodexChromeInfobarDemo />`）会输出醒目占位提示并在终端提醒替换截图。
- **微信公众号样式兼容**：
  - 延续样本视觉体系：黑色加粗带底线 `H2`、`H3`、暖米色引用块、红粉色行内代码、Atom One Dark 暗色代码块（纯 CSS macOS 窗口圆点 + `&nbsp;` 缩进 + `<br>` 换行防吞空格）、`<li><section>` 列表防样式丢失、GFM 表格、常见 LaTeX 公式转 Unicode/上下标 HTML。

## 语法演示与批量校验

- 全语法演示案例：[`demo/syntax-showcase.md`](./demo/syntax-showcase.md)

```bash
# 生成全语法演示预览页
pnpm gen2wx gen2WX/demo/syntax-showcase.md

# 校验样本文章及 blog/ 全部文章
pnpm test:gen2wx
```
