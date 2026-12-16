const { execFileSync } = require("child_process");
const { escapeHtml } = require("./converter");

/**
 * 生成带公众号排版预览壳 + 「一键复制到公众号」按钮的完整 UTF-8 HTML 页面。
 * 工具栏启用了 user-select: none，且按钮仅复制内部 <section id="nice"> 富文本。
 */
function wrapPreviewHtml(fragmentHtml, meta = {}) {
  const title = meta.title || "微信公众号排版预览";
  const footnoteCount = meta.footnoteCount || 0;
  const imageCount = meta.imageCount || 0;
  const wxLinkCount = meta.wxLinkCount || 0;
  const warnings = meta.warnings || [];

  const warningsHtml =
    warnings.length > 0
      ? `<div class="wx-warnings">
          <strong>⚠️ 转换提示（${warnings.length}）</strong>
          <ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>微信：${escapeHtml(title)} - 公众号预览</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0 16px 64px;
      background: #f5f6f8;
      font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      color: #1f2328;
    }
    .wx-toolbar {
      position: sticky;
      top: 0;
      z-index: 100;
      max-width: 720px;
      margin: 0 auto 20px;
      padding: 12px 16px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #e5e7eb;
      border-radius: 0 0 10px 10px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      user-select: none;
      -webkit-user-select: none;
    }
    .wx-meta {
      font-size: 13px;
      color: #57606a;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .wx-badge {
      background: #eef4fc;
      color: #2f6db8;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
    }
    .wx-actions {
      display: flex;
      gap: 8px;
    }
    .wx-btn {
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s, transform 0.1s;
    }
    .wx-btn:active { transform: scale(0.98); }
    .wx-btn-primary {
      background: #07c160;
      color: #fff;
    }
    .wx-btn-primary:hover { opacity: 0.92; }
    .wx-btn-secondary {
      background: #eef1f4;
      color: #24292f;
    }
    .wx-btn-secondary:hover { background: #e2e6ea; }
    .wx-warnings {
      max-width: 720px;
      margin: 0 auto 16px;
      padding: 12px 16px;
      background: #fff8e6;
      border: 1px solid #f5d08a;
      border-radius: 8px;
      font-size: 13px;
      color: #7c4a03;
      user-select: none;
      -webkit-user-select: none;
    }
    .wx-warnings ul { margin: 6px 0 0; padding-left: 20px; }
    .wx-warnings li { margin: 3px 0; }
    .wx-canvas {
      max-width: 720px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 10px;
      padding: 28px 22px 36px;
      box-shadow: 0 2px 16px rgba(0, 0, 0, 0.06);
    }
  </style>
</head>
<body>
  <div class="wx-toolbar">
    <div class="wx-meta">
      <span class="wx-badge">脚注 ${footnoteCount}</span>
      <span class="wx-badge">图片 ${imageCount}</span>
      ${wxLinkCount > 0 ? `<span class="wx-badge">微信内链 ${wxLinkCount}</span>` : ""}
    </div>
    <div class="wx-actions">
      <button id="btn-copy-wx" class="wx-btn wx-btn-primary" type="button">一键复制到公众号</button>
      <button id="btn-copy-raw" class="wx-btn wx-btn-secondary" type="button">复制 HTML 源码</button>
    </div>
  </div>
  ${warningsHtml}
  <div class="wx-canvas">
    <div id="wx-content">
${fragmentHtml}
    </div>
  </div>
  <script>
    (function () {
      const contentEl = document.getElementById("wx-content");
      const copyWxBtn = document.getElementById("btn-copy-wx");
      const copyRawBtn = document.getElementById("btn-copy-raw");

      function flash(btn, text) {
        const origin = btn.textContent;
        btn.textContent = text;
        setTimeout(() => { btn.textContent = origin; }, 1800);
      }

      copyWxBtn.addEventListener("click", async () => {
        const html = contentEl.innerHTML.trim();
        const plain = contentEl.innerText;
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([
              new ClipboardItem({
                "text/html": new Blob([html], { type: "text/html" }),
                "text/plain": new Blob([plain], { type: "text/plain" }),
              }),
            ]);
            flash(copyWxBtn, "已复制！去公众号粘贴 ✓");
            return;
          }
        } catch (_) {
          // file:// 协议下若 Clipboard API 受限，降级到选区复制
        }

        const range = document.createRange();
        range.selectNodeContents(contentEl);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        const ok = document.execCommand("copy");
        selection.removeAllRanges();
        flash(copyWxBtn, ok ? "已复制！去公众号粘贴 ✓" : "复制失败，请手动选中正文复制");
      });

      copyRawBtn.addEventListener("click", async () => {
        const html = contentEl.innerHTML.trim();
        try {
          await navigator.clipboard.writeText(html);
          flash(copyRawBtn, "源码已复制 ✓");
        } catch (_) {
          const ta = document.createElement("textarea");
          ta.value = html;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          flash(copyRawBtn, "源码已复制 ✓");
        }
      });
    })();
  </script>
</body>
</html>
`;
}

/**
 * macOS 命令行一键写入富文本剪贴板（public.html），可直接 Cmd+V 粘贴到微信公众号编辑器。
 * 通过 stdin 传入 HTML，避免大文章触发命令行 ARG_MAX 限制。
 */
function copyHtmlToMacClipboard(htmlFragment) {
  if (process.platform !== "darwin") {
    throw new Error("--copy 仅支持 macOS 系统");
  }
  const jxa = `
    ObjC.import('AppKit');
    ObjC.import('Foundation');
    function run() {
      var data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
      var html = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding);
      var pb = $.NSPasteboard.generalPasteboard;
      pb.clearContents;
      pb.setStringForType(html, $.NSPasteboardTypeHTML);
    }
  `;
  execFileSync("osascript", ["-l", "JavaScript", "-e", jxa], {
    input: htmlFragment,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

/**
 * 生成知乎专用富文本预览页 + 「一键复制到知乎」按钮。
 * 预览样式仅挂在外部 <style> 上，点击复制按钮时只写入纯净的语义化 HTML（供知乎 html2draft 原生解析）。
 */
function wrapZhihuPreviewHtml(fragmentHtml, meta = {}) {
  const title = meta.title || "知乎专栏富文本预览";
  const imageCount = meta.imageCount || 0;
  const warnings = meta.warnings || [];

  const warningsHtml =
    warnings.length > 0
      ? `<div class="zh-warnings">
          <strong>⚠️ 转换提示（${warnings.length}）</strong>
          <ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>知乎：${escapeHtml(title)} - 知乎直粘预览</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0 16px 64px;
      background: #f6f6f6;
      font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif;
      color: #191b1f;
    }
    .zh-toolbar {
      position: sticky;
      top: 0;
      z-index: 100;
      max-width: 740px;
      margin: 0 auto 20px;
      padding: 12px 16px;
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #ebebeb;
      border-radius: 0 0 10px 10px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      user-select: none;
      -webkit-user-select: none;
    }
    .zh-meta {
      font-size: 13px;
      color: #646464;
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .zh-badge {
      background: #e8f3ff;
      color: #056de8;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
    }
    .zh-actions { display: flex; gap: 8px; }
    .zh-btn {
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .zh-btn-primary { background: #056de8; color: #fff; }
    .zh-btn-primary:hover { opacity: 0.92; }
    .zh-btn-secondary { background: #eef1f4; color: #24292f; }
    .zh-warnings {
      max-width: 740px;
      margin: 0 auto 16px;
      padding: 12px 16px;
      background: #fff8e6;
      border: 1px solid #f5d08a;
      border-radius: 8px;
      font-size: 13px;
      color: #7c4a03;
      user-select: none;
    }
    .zh-warnings ul { margin: 6px 0 0; padding-left: 20px; }
    .zh-canvas {
      max-width: 740px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 10px;
      padding: 32px 28px 44px;
      box-shadow: 0 2px 16px rgba(0, 0, 0, 0.05);
    }
    /* 以下样式仅用于本地预览，不会随富文本写入知乎剪贴板 */
    #zhihu-content { font-size: 16px; line-height: 1.75; color: #191b1f; }
    #zhihu-content h2 { font-size: 22px; font-weight: 700; margin: 28px 0 14px; }
    #zhihu-content h3 { font-size: 18px; font-weight: 700; margin: 22px 0 10px; }
    #zhihu-content p { margin: 12px 0; }
    #zhihu-content blockquote {
      margin: 16px 0;
      padding: 4px 0 4px 14px;
      border-left: 3px solid #d3d3d3;
      color: #646464;
    }
    #zhihu-content figure { margin: 16px 0; text-align: center; }
    #zhihu-content img { max-width: 100%; height: auto; border-radius: 4px; display: block; margin: 0 auto; }
    #zhihu-content figcaption { margin-top: 6px; font-size: 13px; color: #8590a6; }
    #zhihu-content pre {
      background: #f6f8fa;
      padding: 14px 16px;
      border-radius: 6px;
      overflow-x: auto;
      font-size: 13px;
      line-height: 1.6;
    }
    #zhihu-content code { font-family: Consolas, Monaco, Menlo, monospace; }
    #zhihu-content p code, #zhihu-content li code {
      background: #f2f4f7;
      padding: 2px 5px;
      border-radius: 3px;
      font-size: 14px;
    }
    #zhihu-content a { color: #056de8; text-decoration: none; border-bottom: 1px solid #b3d4fc; }
    #zhihu-content table { border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 14px; }
    #zhihu-content th, #zhihu-content td { border: 1px solid #e1e4e8; padding: 8px 10px; }
    #zhihu-content th { background: #f6f8fa; }
    #zhihu-content .ztext-math { font-family: Georgia, serif; font-style: italic; background: #f5f7fa; padding: 1px 4px; border-radius: 3px; }
  </style>
</head>
<body>
  <div class="zh-toolbar">
    <div class="zh-meta">
      <span class="zh-badge">知乎 html2draft 直粘模式</span>
      <span class="zh-badge">图片 ${imageCount}</span>
    </div>
    <div class="zh-actions">
      <button id="btn-copy-zh" class="zh-btn zh-btn-primary" type="button">一键复制到知乎</button>
      <button id="btn-copy-raw" class="zh-btn zh-btn-secondary" type="button">复制 HTML 源码</button>
    </div>
  </div>
  ${warningsHtml}
  <div class="zh-canvas">
    <div id="zhihu-content">
${fragmentHtml}
    </div>
  </div>
  <script>
    (function () {
      const contentEl = document.getElementById("zhihu-content");
      const copyBtn = document.getElementById("btn-copy-zh");
      const copyRawBtn = document.getElementById("btn-copy-raw");

      function flash(btn, text) {
        const origin = btn.textContent;
        btn.textContent = text;
        setTimeout(() => { btn.textContent = origin; }, 1800);
      }

      copyBtn.addEventListener("click", async () => {
        const html = contentEl.innerHTML.trim();
        const plain = contentEl.innerText;
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([
              new ClipboardItem({
                "text/html": new Blob([html], { type: "text/html" }),
                "text/plain": new Blob([plain], { type: "text/plain" }),
              }),
            ]);
            flash(copyBtn, "已复制！去知乎直接 Cmd+V ✓");
            return;
          }
        } catch (_) {}

        const range = document.createRange();
        range.selectNodeContents(contentEl);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        const ok = document.execCommand("copy");
        selection.removeAllRanges();
        flash(copyBtn, ok ? "已复制！去知乎直接 Cmd+V ✓" : "复制失败，请手动全选正文复制");
      });

      copyRawBtn.addEventListener("click", async () => {
        const html = contentEl.innerHTML.trim();
        try {
          await navigator.clipboard.writeText(html);
          flash(copyRawBtn, "源码已复制 ✓");
        } catch (_) {
          const ta = document.createElement("textarea");
          ta.value = html;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          flash(copyRawBtn, "源码已复制 ✓");
        }
      });
    })();
  </script>
</body>
</html>
`;
}

module.exports = {
  wrapPreviewHtml,
  wrapZhihuPreviewHtml,
  copyHtmlToMacClipboard,
};
