const fs = require("fs");
const http = require("http");
const path = require("path");

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

function findChromeExecutable() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * 启动临时静态文件 HTTP 服务托管 Docusaurus build/ 目录（绑定随机本地端口）。
 */
function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (pathname.endsWith("/")) pathname += "index.html";

        let filePath = path.join(rootDir, pathname);
        if (!filePath.startsWith(rootDir)) {
          res.writeHead(403);
          res.end("Forbidden");
          return;
        }

        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          const withIndex = path.join(filePath, "index.html");
          if (fs.existsSync(withIndex)) {
            filePath = withIndex;
          } else {
            res.writeHead(404);
            res.end("Not Found");
            return;
          }
        }

        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        });
        fs.createReadStream(filePath).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(err.message);
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

/**
 * 在无头 Chrome 中加载文章页面并截取交互式 React 组件元素。
 */
async function captureReactComponents(browser, options) {
  const { buildDir, pagePath, components, scale = 2 } = options;
  if (!components || components.length === 0) return new Map();

  if (!fs.existsSync(buildDir)) {
    throw new Error(`未找到 Docusaurus 构建目录 ${buildDir}，请先运行 pnpm build`);
  }

  const server = await startStaticServer(buildDir);
  const results = new Map();

  try {
    const context = await browser.newContext({
      viewport: { width: 1080, height: 960 },
      deviceScaleFactor: scale,
    });
    const page = await context.newPage();

    // 拦截第三方统计/评论脚本，防止外网波动拖慢本地静态页面加载
    await page.route("**/*", (route) => {
      const reqUrl = route.request().url();
      if (
        reqUrl.startsWith(server.url) ||
        reqUrl.startsWith("data:") ||
        reqUrl.startsWith("blob:")
      ) {
        return route.continue();
      }
      return route.abort();
    });

    const targetUrl = `${server.url}${pagePath.startsWith("/") ? pagePath : "/" + pagePath}`;
    const response = await page.goto(targetUrl, {
      waitUntil: "load",
      timeout: 30000,
    });
    if (!response || response.status() >= 400) {
      throw new Error(
        `无法在 build/ 中加载文章页面 ${pagePath}（HTTP ${response ? response.status() : "N/A"}），请先运行 pnpm build`
      );
    }

    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(400);

    // 在页面 DOM 中为每个待截图组件标记唯一 data-wx-target-id
    const matchedIds = await page.evaluate((compList) => {
      const normalize = (s) =>
        String(s || "")
          .replace(/\s+/g, " ")
          .trim();

      const container =
        document.querySelector("article .markdown") ||
        document.querySelector("article") ||
        document.body;
      const children = Array.from(container.children);

      const isStandardMarkdownBlock = (el) => {
        if (!el) return true;
        const tag = el.tagName;
        if (["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "PRE", "BLOCKQUOTE", "HR", "BR", "TABLE", "DETAILS"].includes(tag)) {
          return true;
        }
        const cls = String(el.className || "");
        if (/admonition|codeBlock|theme-code-block|theme-admonition/i.test(cls)) {
          return true;
        }
        return false;
      };

      const usedElements = new Set();
      const found = {};

      for (const comp of compList) {
        let targetEl = null;

        // 策略 1：组件显式标注了 data-wx-capture="ComponentName"
        const explicit = container.querySelector(
          `[data-wx-capture="${comp.name}"]:not([data-wx-target-id])`
        );
        if (explicit) {
          targetEl = explicit;
        }

        // 策略 2：根据组件前文锚点定位相邻的自定义 React 容器节点
        if (!targetEl && comp.anchorBefore) {
          const anchorNorm = normalize(comp.anchorBefore);
          const snippet = anchorNorm.slice(-24);
          for (let i = 0; i < children.length; i++) {
            const textNorm = normalize(children[i].textContent);
            if (textNorm && snippet && textNorm.includes(snippet)) {
              for (let j = i + 1; j < Math.min(i + 5, children.length); j++) {
                const candidate = children[j];
                if (candidate.tagName === "BR") continue;
                if (!isStandardMarkdownBlock(candidate) && !usedElements.has(candidate)) {
                  targetEl = candidate;
                  break;
                }
                if (isStandardMarkdownBlock(candidate) && candidate.tagName !== "BR") {
                  break;
                }
              }
              if (targetEl) break;
            }
          }
        }

        // 策略 3：回退按顺序匹配页面中未使用的自定义非标准 Markdown 容器块
        if (!targetEl) {
          for (const el of children) {
            if (!isStandardMarkdownBlock(el) && !usedElements.has(el)) {
              const rect = el.getBoundingClientRect();
              if (rect.width > 40 && rect.height > 20) {
                targetEl = el;
                break;
              }
            }
          }
        }

        if (targetEl) {
          usedElements.add(targetEl);
          targetEl.setAttribute("data-wx-target-id", comp.id);
          found[comp.id] = true;
        }
      }

      return found;
    }, components);

    for (const comp of components) {
      if (!matchedIds[comp.id]) continue;
      const locator = page.locator(`[data-wx-target-id="${comp.id}"]`).first();
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const box = await locator.boundingBox();
      const buffer = await locator.screenshot({
        type: "png",
        animations: "disabled",
      });
      results.set(comp.id, {
        id: comp.id,
        name: comp.name,
        buffer,
        width: box ? Math.round(box.width) : null,
        height: box ? Math.round(box.height) : null,
      });
    }

    await context.close();
  } finally {
    await server.close();
  }

  return results;
}

/**
 * 将本地或远程 .svg 图片在无头 Chrome 中按高清 2x 渲染为 PNG。
 */
async function captureSvgImages(browser, options) {
  const { svgItems, scale = 2, referer = "https://supercodepower.com/" } = options;
  if (!svgItems || svgItems.length === 0) return new Map();

  const results = new Map();
  const context = await browser.newContext({
    viewport: { width: 1200, height: 900 },
    deviceScaleFactor: scale,
  });

  try {
    const page = await context.newPage();

    for (const item of svgItems) {
      let svgText = null;
      if (item.localPath && fs.existsSync(item.localPath)) {
        svgText = fs.readFileSync(item.localPath, "utf8");
      } else if (item.resolvedUrl && /^https?:\/\//i.test(item.resolvedUrl)) {
        try {
          const resp = await fetch(item.resolvedUrl, {
            headers: { Referer: referer },
          });
          if (resp.ok) {
            svgText = await resp.text();
          }
        } catch {
          // 忽略单个远程 SVG 抓取失败，由调用方告警并保留原链接
        }
      }

      if (!svgText || !svgText.includes("<svg")) {
        continue;
      }

      // 将 SVG 直接渲染在干净的白底页面中，加载系统中文字体保证文字清晰
      await page.setContent(
        `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  }
  #svg-stage {
    display: inline-block;
    background: #ffffff;
    padding: 12px;
  }
  #svg-stage svg {
    display: block;
    max-width: 1120px;
    height: auto;
  }
</style>
</head>
<body><div id="svg-stage">${svgText}</div></body>
</html>`,
        { waitUntil: "load" }
      );

      await page.evaluate(() => {
        const svg = document.querySelector("#svg-stage svg");
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        // 如果 SVG 缺少显式宽高，按 viewBox 补齐自然宽度
        if (rect.width < 10 || rect.height < 10) {
          const vb = svg.getAttribute("viewBox");
          if (vb) {
            const parts = vb.trim().split(/[\s,]+/).map(Number);
            if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
              const targetW = Math.min(Math.max(parts[2], 640), 1120);
              const targetH = Math.round((targetW * parts[3]) / parts[2]);
              svg.setAttribute("width", String(targetW));
              svg.setAttribute("height", String(targetH));
            }
          }
        }
      });

      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForTimeout(100);

      const stage = page.locator("#svg-stage");
      const box = await stage.boundingBox();
      if (!box || box.width < 4 || box.height < 4) continue;

      const buffer = await stage.screenshot({ type: "png" });
      results.set(item.key, {
        key: item.key,
        name: item.name,
        buffer,
        width: Math.round(box.width),
        height: Math.round(box.height),
      });
    }
  } finally {
    await context.close();
  }

  return results;
}

/**
 * 将知乎模式中包含图片的对比 <table> 在无头 Chrome 中渲染为高清并排合成图（JPEG）。
 */
async function captureImageTables(browser, options) {
  const {
    imageTables = [],
    staticDir,
    baseUrl = "https://supercodepower.com",
    scale = 2,
  } = options;
  if (!imageTables || imageTables.length === 0) return new Map();

  const normalizedBaseUrl = String(baseUrl || "").replace(/\/+$/, "");
  const server =
    staticDir && fs.existsSync(staticDir)
      ? await startStaticServer(staticDir)
      : null;

  const results = new Map();
  const context = await browser.newContext({
    viewport: { width: 1200, height: 900 },
    deviceScaleFactor: scale,
  });

  try {
    const page = await context.newPage();

    for (const item of imageTables) {
      let renderHtml = item.html;

      // 优先把站内图片映射到本地 staticDir 临时静态服务，避免依赖是否已部署上线
      if (server && normalizedBaseUrl) {
        renderHtml = renderHtml.replace(
          /(<img\b[^>]*?\bsrc\s*=\s*")([^"]+)(")/gi,
          (full, pre, src, post) => {
            if (!src.startsWith(`${normalizedBaseUrl}/`)) return full;
            try {
              const parsed = new URL(src);
              const decodedPathname = decodeURIComponent(parsed.pathname);
              const localFile = path.join(
                staticDir,
                decodedPathname.replace(/^\/+/, "")
              );
              if (fs.existsSync(localFile) && fs.statSync(localFile).isFile()) {
                return `${pre}${server.url}${parsed.pathname}${post}`;
              }
            } catch {
              // 忽略非法 URL，保留原地址
            }
            return full;
          }
        );
      }

      await page.setContent(
        `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #table-stage {
    width: 1080px;
    padding: 12px;
    background: #ffffff;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    overflow: hidden;
    background: #ffffff;
  }
  th, td {
    text-align: center;
    vertical-align: middle;
    border-right: 1px solid #e5e7eb;
    word-break: break-word;
  }
  th:last-child, td:last-child {
    border-right: none;
  }
  thead th {
    background: #f7f8fa;
    color: #1f2937;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.5;
    padding: 11px 14px;
    border-bottom: 1px solid #e5e7eb;
  }
  thead th a {
    color: #1f2937;
    text-decoration: none;
  }
  tbody td {
    padding: 10px 12px;
    color: #4b5563;
    font-size: 14px;
    line-height: 1.55;
    border-bottom: 1px solid #f0f1f3;
  }
  tbody tr:last-child td {
    border-bottom: none;
  }
  tbody td img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 6px;
    margin: 0 auto;
  }
</style>
</head>
<body><div id="table-stage">${renderHtml}</div></body>
</html>`,
        { waitUntil: "networkidle" }
      );

      await page.evaluate(async () => {
        if (document.fonts) await document.fonts.ready;
        const imgs = Array.from(document.querySelectorAll("#table-stage img"));
        await Promise.all(
          imgs.map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
            });
          })
        );
      });
      await page.waitForTimeout(80);

      const stage = page.locator("#table-stage");
      const box = await stage.boundingBox();
      if (!box || box.width < 10 || box.height < 10) continue;

      const buffer = await stage.screenshot({
        type: "jpeg",
        quality: 92,
      });
      results.set(item.key, {
        key: item.key,
        name: item.name,
        buffer,
        width: Math.round(box.width),
        height: Math.round(box.height),
      });
    }
  } finally {
    await context.close();
    if (server) await server.close();
  }

  return results;
}

/**
 * 抓取 YouTube 等嵌入视频的高清封面图与标题，在无头 Chrome 中渲染带播放按钮与标题的视频预览卡片（JPEG）。
 */
async function captureVideoCovers(browser, options) {
  const { videoItems = [], scale = 2 } = options;
  if (!videoItems || videoItems.length === 0) return new Map();

  const escapeCardText = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fetchWithTimeout = async (url, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const results = new Map();
  const context = await browser.newContext({
    viewport: { width: 960, height: 600 },
    deviceScaleFactor: scale,
  });

  try {
    const page = await context.newPage();

    for (const item of videoItems) {
      if (item.provider !== "youtube" || !item.videoId) continue;

      // 1. 拉取封面图（优先 1280x720 maxresdefault，回退 hqdefault）
      let coverBuf = null;
      const thumbCandidates = [
        `https://i.ytimg.com/vi/${item.videoId}/maxresdefault.jpg`,
        `https://i.ytimg.com/vi/${item.videoId}/sddefault.jpg`,
        `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
      ];
      for (const thumbUrl of thumbCandidates) {
        try {
          const resp = await fetchWithTimeout(thumbUrl, 8000);
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            if (arr.byteLength > 2000) {
              coverBuf = Buffer.from(arr);
              break;
            }
          }
        } catch {
          // 尝试下一个候选清晰度
        }
      }
      if (!coverBuf) continue;

      // 2. 可选拉取 oEmbed 标题与作者
      let title = "";
      let author = "";
      try {
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${item.videoId}`
        )}&format=json`;
        const resp = await fetchWithTimeout(oembedUrl, 5000);
        if (resp.ok) {
          const meta = await resp.json();
          title = String(meta.title || "").trim();
          author = String(meta.author_name || "").trim();
        }
      } catch {
        // 元数据拉取失败不影响封面生成
      }

      const dataUrl = `data:image/jpeg;base64,${coverBuf.toString("base64")}`;
      const captionBlock = title
        ? `<div class="overlay">
             <div class="meta">
               <div class="title">${escapeCardText(title)}</div>
               ${author ? `<div class="author">${escapeCardText(author)}</div>` : ""}
             </div>
             <div class="badge">YouTube</div>
           </div>`
        : `<div class="overlay overlay-minimal">
             <div class="badge">YouTube</div>
           </div>`;

      await page.setContent(
        `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #000000;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #video-card {
    position: relative;
    width: 800px;
    height: 450px;
    overflow: hidden;
    background: #111827;
  }
  #video-card img.cover {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .play-btn {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 76px;
    height: 54px;
    border-radius: 14px;
    background: rgba(255, 0, 0, 0.9);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .play-btn::after {
    content: "";
    display: block;
    margin-left: 5px;
    border-style: solid;
    border-width: 12px 0 12px 21px;
    border-color: transparent transparent transparent #ffffff;
  }
  .overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 36px 22px 16px;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.78) 0%, rgba(0, 0, 0, 0.35) 60%, rgba(0, 0, 0, 0) 100%);
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }
  .overlay-minimal {
    justify-content: flex-end;
  }
  .meta {
    min-width: 0;
    flex: 1;
  }
  .title {
    color: #ffffff;
    font-size: 18px;
    font-weight: 600;
    line-height: 1.35;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .author {
    margin-top: 3px;
    color: rgba(255, 255, 255, 0.82);
    font-size: 13px;
    line-height: 1.3;
  }
  .badge {
    flex-shrink: 0;
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.58);
    border: 1px solid rgba(255, 255, 255, 0.22);
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.3px;
  }
</style>
</head>
<body>
  <div id="video-card">
    <img class="cover" src="${dataUrl}" />
    <div class="play-btn"></div>
    ${captionBlock}
  </div>
</body>
</html>`,
        { waitUntil: "load" }
      );

      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForTimeout(60);

      const card = page.locator("#video-card");
      const box = await card.boundingBox();
      if (!box) continue;

      const buffer = await card.screenshot({ type: "jpeg", quality: 90 });
      results.set(item.id, {
        id: item.id,
        name: `youtube-${item.videoId}`,
        title,
        author,
        buffer,
        width: Math.round(box.width),
        height: Math.round(box.height),
      });
    }
  } finally {
    await context.close();
  }

  return results;
}

/**
 * 统一入口：启动一次本地 Chrome，同时完成所有交互组件、SVG 图片、知乎含图表格和视频封面的高清截图。
 */
async function captureAllMedia(options) {
  const {
    components = [],
    svgItems = [],
    imageTables = [],
    videoItems = [],
  } = options;
  if (
    components.length === 0 &&
    svgItems.length === 0 &&
    imageTables.length === 0 &&
    videoItems.length === 0
  ) {
    return {
      componentCaptures: new Map(),
      svgCaptures: new Map(),
      imageTableCaptures: new Map(),
      videoCaptures: new Map(),
    };
  }

  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      "未找到本机 Chrome 浏览器，请安装 Chrome 或通过 CHROME_PATH 环境变量指定可执行文件路径"
    );
  }

  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    const componentCaptures =
      components.length > 0
        ? await captureReactComponents(browser, options)
        : new Map();
    const svgCaptures =
      svgItems.length > 0 ? await captureSvgImages(browser, options) : new Map();
    const imageTableCaptures =
      imageTables.length > 0
        ? await captureImageTables(browser, options)
        : new Map();
    const videoCaptures =
      videoItems.length > 0
        ? await captureVideoCovers(browser, options)
        : new Map();

    return {
      componentCaptures,
      svgCaptures,
      imageTableCaptures,
      videoCaptures,
    };
  } finally {
    await browser.close();
  }
}

module.exports = {
  findChromeExecutable,
  captureAllMedia,
};
