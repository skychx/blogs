# syndicate：Docusaurus 多平台内容分发转换工具（微信公众号 & 知乎）

将本仓库中的 Docusaurus 博客文章（`.md` / `.mdx`）一键转换为：
- **微信公众号 HTML**：内联样式排版、外链自动转文末滚动脚注、相对路径转线上绝对路径、Atom One Dark 代码高亮。
- **知乎直粘富文本 HTML**：严格对齐知乎 `html2draft` 协议——标题自动重映射为 `<h2>`/`<h3>` 并全量加粗、裸 `<figure>` 规避图片前后多余空行、`<p>&nbsp;</p>` 保留呼吸空行、原生代码块语言与数学公式识别。
- **统一自动化媒体流水线**：交互式 React 组件 & `.svg` 图片自动无头 Chrome 2x 截图 → TinyPNG 压缩 → 腾讯云 COS 图床上传，双端共享本地 SHA-256 缓存。

## 快速开始

依赖统一由仓库根目录 `package.json`（pnpm）管理，直接指定任意 `.md` / `.mdx` 文章即可生成：

```bash
# 1. 生成微信公众号预览 HTML（默认输出到 syndicate/output/<slug>-wx.html）
pnpm syndicate:wx blog/2026/2026-09-20-codex-browser-use-harness.md

# 2. 生成公众号 HTML 并直接写入 macOS 富文本剪贴板（切到公众号后台 Cmd+V 即可）
pnpm syndicate:wx blog/2026/2026-09-20-codex-browser-use-harness.md --copy

# 3. 生成知乎直粘富文本 HTML（默认输出到 syndicate/output/<slug>-zhihu.html，免弹窗直粘）
pnpm syndicate:zhihu blog/2026/2026-09-20-codex-browser-use-harness.md --copy

# 4. 一次同时生成公众号 HTML + 知乎直粘 HTML（共享截图与 COS 图床缓存）
pnpm syndicate:all blog/2026/2026-09-20-codex-browser-use-harness.md

# 5. 仅输出纯 HTML 片段，不带预览壳
pnpm syndicate:wx blog/2026/2026-09-20-codex-browser-use-harness.md --fragment -o syndicate/output/my-post.html
```

也可以直接运行 `node syndicate/cli.js <input.md>`。微信公众号样式定义在 [`theme.css`](./theme.css)（历史 `mdnice.css` 归档于 [`archive/mdnice.css`](./archive/mdnice.css)），构建时由 `juice` 自动内联到每个 HTML 元素。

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
2. 按截图内容 SHA-256 查本地缓存（`syndicate/.cache/media-cache.json`），命中缓存直接复用已压缩/已上传结果，不重复消耗 TinyPNG 额度。
3. 未命中缓存的新截图调用 TinyPNG 批量压缩。
4. 若已配置腾讯云 COS，则自动上传并替换为公网图床 URL；未配置时暂存到本地 `syndicate/output/assets/` 并给出提示。

配置腾讯云 COS：复制模板并填入密钥（`.env` 已被 `.gitignore` 忽略，不会提交到 git）：

```bash
cp syndicate/.env.example syndicate/.env
```

```env
COS_SECRET_ID=your_secret_id
COS_SECRET_KEY=your_secret_key
COS_BUCKET=image-1255652541
COS_REGION=ap-shanghai
COS_DOMAIN=https://image-1255652541.cos.ap-shanghai.myqcloud.com
COS_PREFIX=auto_agent/wx/
```

## 常用参数

| 参数 | 说明 |
| --- | --- |
| `-t, --target <wx\|zhihu\|all>` | 输出目标（默认 `wx`） |
| `-o, --output <path>` | 自定义输出文件路径（默认：`syndicate/output/<slug>-wx.html` 或 `<slug>-zhihu.html`） |
| `--fragment` | 仅输出纯 HTML 片段，不包裹预览页面 |
| `--copy` | （macOS）转换完成后直接将富文本写入系统剪贴板 |
| `--no-hero` | 跳过文章顶部的 `<HeroImage />`（知乎模式默认已跳过） |
| `--with-hero` | （知乎模式）显式保留文章顶部的 `<HeroImage />` |
| `--all-footnotes` | （微信模式）将 `mp.weixin.qq.com` 微信内链也一并转为文末脚注 |
| `--no-capture` | 关闭交互组件与 SVG 图片的自动截图 |
| `--no-svg-capture` | 仅对交互组件截图，不对 `.svg` 图片转 PNG |
| `--no-compress` | 跳过 TinyPNG 压缩 |
| `--no-upload` | 仅保存压缩后的截图到本地 `syndicate/output/assets/`，不上传腾讯云 COS |
| `--embed-base64` | （微信模式）未上传图床时，将压缩后的 PNG 直接内联为 `data:image/png;base64,...` |
| `--refresh-cache` | 忽略本地媒体缓存，重新压缩并上传 |
| `--base-url <url>` | 自定义站点域名（默认：`https://supercodepower.com`） |
| `--no-assets-hash` | 不映射 `build/assets/images/` 下的带 hash 文件名，直接拼接域名 |

## 语法演示与批量校验

- 全语法演示案例：[`demo/syntax-showcase.md`](./demo/syntax-showcase.md)

```bash
# 生成全语法演示预览页
pnpm syndicate:wx syndicate/demo/syntax-showcase.md

# 校验样本文章及 blog/ 全部文章（微信 + 知乎双端）
pnpm test:syndicate
```
