# gen2WX：Docusaurus Markdown 转微信公众号 & 知乎直粘 HTML

将本仓库中的 Docusaurus 博客文章（`.md` / `.mdx`）一键转换为：
- **微信公众号 HTML**（保留与样本 [`codex-browser-use-wx.html`](./codex-browser-use-wx.html) 一致的排版风格，外链转脚注）
- **知乎直粘富文本 HTML**（严格对齐知乎 `html2draft` 协议：裸 `<figure>` 规避图片前后空行、标题自动重映射并加粗、保留 `<br />` 呼吸空行、原生代码块语言与数学公式、共享同一套截图与图床缓存）

## 快速开始

依赖统一由仓库根目录 `package.json`（pnpm）管理，直接指定任意 `.md` / `.mdx` 文章即可生成：

```bash
# 1. 生成微信公众号预览 HTML（默认输出到 gen2WX/output/<slug>-wx.html）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md

# 2. 生成公众号 HTML 并直接写入 macOS 富文本剪贴板（切到公众号后台 Cmd+V 即可）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --copy

# 3. 生成知乎直粘富文本 HTML（默认输出到 gen2WX/output/<slug>-zhihu.html，加 --copy 直接写剪贴板免弹窗直粘）
pnpm gen2zhihu blog/2026-09-20-codex-browser-use-harness.md --copy

# 4. 一次同时生成公众号 HTML + 知乎直粘 HTML（共享截图与 COS 图床缓存）
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --target all

# 5. 仅输出纯 HTML 片段，不带预览壳
pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --fragment -o gen2WX/output/my-post.html
```

也可以直接运行 `node gen2WX/cli.js <input.md>`。样式全部定义在 [`theme.css`](./theme.css) 中，构建时由 `juice` 自动内联到每个 HTML 元素，如需调整配色、字号或间距直接改 CSS 即可。

## 底层开源组件

- `gray-matter`：YAML Frontmatter 解析
- `markdown-it` + `markdown-it-container`：CommonMark/GFM 与 Docusaurus `:::` 提示块解析
- `highlight.js`：Atom One Dark 代码语法高亮
- `juice`：将 `theme.css` 自动内联为微信公众号兼容的 `style="..."` 属性
- `playwright-core`：复用本机 Chrome 对交互式 React 组件与 `.svg` 图片做 2x 高清无头截图
- `cos-nodejs-sdk-v5` + `dotenv`：上传压缩后的截图到腾讯云 COS 图床
- TinyPNG：优先复用本机 `tinypng-compress` 脚本（支持免费额度统计与并发控制），亦支持 `TINYPNG_API_KEY` 环境变量回退

## 自动截图 + TinyPNG 压缩 + 腾讯云 COS 图床配置

文章中包含交互式 React 组件（如 `<CodexChromeInfobarDemo />`）或 `.svg` 图片时，默认自动执行以下流水线：

1. 启动临时本地 HTTP 服务托管 `build/`，用本机无头 Chrome 以 `2x` 高清截取组件与 SVG（PNG）。
2. 按截图内容 SHA-256 查本地缓存（`gen2WX/.cache/media-cache.json`），命中缓存直接复用已压缩/已上传结果，不重复消耗 TinyPNG 额度。
3. 未命中缓存的新截图调用 TinyPNG 批量压缩。
4. 若已配置腾讯云 COS，则自动上传并替换为公网图床 URL；未配置时暂存到本地 `gen2WX/output/assets/` 并给出提示。

配置腾讯云 COS：复制模板并填入密钥（`.env` 已被 `.gitignore` 忽略，不会提交到 git）：

```bash
cp gen2WX/.env.example gen2WX/.env
```

```env
COS_SECRET_ID=your_secret_id
COS_SECRET_KEY=your_secret_key
COS_BUCKET=image-1255652541
COS_REGION=ap-shanghai
COS_DOMAIN=https://image-1255652541.file.myqcloud.com
COS_PREFIX=uPic/wx/
```

打开生成的预览 HTML 后，点击顶部绿色的 **「一键复制到公众号」** 按钮，再到微信公众号编辑器中 `Cmd+V` 即可。

## 常用参数

| 参数 | 说明 |
| --- | --- |
| `-o, --output <path>` | 自定义输出文件路径（默认：`gen2WX/output/<slug>-wx.html`） |
| `--fragment` | 仅输出纯 `<section id="nice">...</section>` HTML 片段，不包裹预览页面 |
| `--copy` | （macOS）转换完成后直接将富文本写入系统剪贴板 |
| `--no-hero` | 跳过文章顶部的 `<HeroImage />`（知乎模式默认已跳过） |
| `--with-hero` | （知乎模式）显式保留文章顶部的 `<HeroImage />` |
| `--all-footnotes` | 将 `mp.weixin.qq.com` 微信内链也一并转为文末脚注（默认保留为可点击链接） |
| `--no-capture` | 关闭交互组件与 SVG 图片的自动截图 |
| `--no-svg-capture` | 仅对交互组件截图，不对 `.svg` 图片转 PNG |
| `--no-compress` | 跳过 TinyPNG 压缩 |
| `--no-upload` | 仅保存压缩后的截图到本地 `gen2WX/output/assets/`，不上传腾讯云 COS |
| `--embed-base64` | 未上传图床时，将压缩后的 PNG 直接内联为 `data:image/png;base64,...` |
| `--refresh-cache` | 忽略本地媒体缓存，重新压缩并上传 |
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
