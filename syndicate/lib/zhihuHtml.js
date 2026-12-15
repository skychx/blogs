const MarkdownIt = require("markdown-it");
const mdContainer = require("markdown-it-container");
const { resolveImageUrl, resolveLinkUrl, parseYouTubeUrl } = require("./paths");
const { escapeHtml } = require("./converter");

const ADMONITION_META = {
  info: { icon: "📌", defaultTitle: "提示" },
  tip: { icon: "💡", defaultTitle: "小贴士" },
  note: { icon: "📝", defaultTitle: "备注" },
  warning: { icon: "⚠️", defaultTitle: "注意" },
  caution: { icon: "⚠️", defaultTitle: "注意" },
  danger: { icon: "🚨", defaultTitle: "警告" },
};

function parseFenceInfo(info) {
  const trimmed = String(info || "").trim();
  if (!trimmed) return { lang: "", title: "" };
  const langMatch = trimmed.match(/^([^\s{]+)/);
  const lang = langMatch ? langMatch[1].toLowerCase() : "";
  const titleMatch = trimmed.match(/\btitle\s*=\s*(?:"([^"]+)"|'([^']+)')/);
  const title = titleMatch ? titleMatch[1] || titleMatch[2] || "" : "";
  return { lang, title };
}

/**
 * 知乎原生数学公式插件：
 * 按知乎 module 33016 (html2draft) 协议输出 <span class="ztext-math" data-tex="..." data-eeimg="1|2">，
 * 粘贴进知乎编辑器后会被前端 eF 自动转成知乎内置公式节点。
 */
function zhihuMathPlugin(md) {
  md.inline.ruler.before("escape", "zhihu_math_inline", (state, silent) => {
    if (state.src[state.pos] !== "$" || state.src[state.pos + 1] === "$") {
      return false;
    }
    const start = state.pos + 1;
    const nextCh = state.src[start];
    if (!nextCh || nextCh === " " || nextCh === "\n") return false;

    let end = -1;
    for (let i = start; i < state.posMax; i++) {
      if (state.src[i] === "\n") break;
      if (state.src[i] === "\\" && i + 1 < state.posMax) {
        i++;
        continue;
      }
      if (state.src[i] === "$" && state.src[i - 1] !== " ") {
        end = i;
        break;
      }
    }
    if (end === -1) return false;

    const formula = state.src.slice(start, end);
    if (!formula || /^\d+(?:[.,]\d+)?\s/.test(formula)) return false;

    if (!silent) {
      const token = state.push("zhihu_math_inline", "span", 0);
      token.content = formula;
    }
    state.pos = end + 1;
    return true;
  });

  md.block.ruler.before("fence", "zhihu_math_block", (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const startMax = state.eMarks[startLine];
    const firstLine = state.src.slice(startPos, startMax).trim();
    if (!firstLine.startsWith("$$")) return false;
    if (silent) return true;

    if (firstLine.length > 4 && firstLine.endsWith("$$")) {
      const token = state.push("zhihu_math_block", "p", 0);
      token.content = firstLine.slice(2, -2).trim();
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }

    let nextLine = startLine + 1;
    const lines = [];
    const afterOpen = firstLine.slice(2).trim();
    if (afterOpen) lines.push(afterOpen);

    while (nextLine < endLine) {
      const pos = state.bMarks[nextLine] + state.tShift[nextLine];
      const max = state.eMarks[nextLine];
      const lineText = state.src.slice(pos, max);
      const trimmed = lineText.trim();
      if (trimmed.endsWith("$$")) {
        const beforeClose = trimmed.slice(0, -2).trim();
        if (beforeClose) lines.push(beforeClose);
        nextLine++;
        break;
      }
      lines.push(lineText);
      nextLine++;
    }

    const token = state.push("zhihu_math_block", "p", 0);
    token.content = lines.join("\n").trim();
    token.map = [startLine, nextLine];
    state.line = nextLine;
    return true;
  });

  md.renderer.rules.zhihu_math_inline = (tokens, idx) => {
    const tex = tokens[idx].content.trim();
    return `<span class="ztext-math" data-tex="${escapeHtml(tex)}" data-eeimg="1">${escapeHtml(tex)}</span>`;
  };

  md.renderer.rules.zhihu_math_block = (tokens, idx) => {
    const tex = tokens[idx].content.trim();
    return `<p><span class="ztext-math" data-tex="${escapeHtml(tex)}" data-eeimg="2">${escapeHtml(tex)}</span></p>\n`;
  };
}

/**
 * 扫描 token 流中的最小标题级别，用于映射到知乎剪贴板 HTML 粘贴协议：
 * - 剪贴板粘贴（fromClipboard: true, !fileType, !fromMarkdownPaste）下：
 *   <h2> -> header-two（知乎一级标题）
 *   <h3> -> header-three（知乎二级标题）
 *   更深层级 -> <p><strong>...</strong></p>
 */
function detectMinHeadingLevelFromTokens(tokens) {
  let minLevel = Infinity;
  for (const t of tokens) {
    if (t.type === "heading_open") {
      const lvl = parseInt(t.tag.slice(1), 10);
      if (lvl < minLevel) minLevel = lvl;
    }
  }
  return Number.isFinite(minLevel) ? minLevel : 2;
}

/**
 * 将 <blockquote> 内部的多个 <p> 扁平化为 <br> 分隔，
 * 避免知乎 draft-convert 的 htmlToBlock 遇到 <p> 时把内容拆成 unstyled 逃出引用块。
 */
function flattenBlockquotesForZhihu(html) {
  return html.replace(/<blockquote\b([^>]*)>([\s\S]*?)<\/blockquote>/gi, (_, attrs, inner) => {
    let body = inner.trim();
    // 先将所有完整 <p>...</p> 拆为内容 + <br>，避免残余未闭合 <p>
    body = body.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, "$1<br>");
    body = body.replace(/<\/?p[^>]*>/gi, "");
    body = body.replace(/\s*<br\s*\/?>\s*/gi, "<br>");
    body = body.replace(/(?:<br>){3,}/gi, "<br><br>");
    body = body.replace(/^(?:<br>)+|(?:<br>)+$/gi, "");
    const vidMatch = String(attrs || "").match(/\bdata-wx-video-id="[^"]+"/i);
    const openTag = vidMatch ? `<blockquote ${vidMatch[0]}>` : "<blockquote>";
    return `${openTag}${body}</blockquote>`;
  });
}

/**
 * 后处理残留 HTML：
 * - 将独立 <br> 转为 <p>&nbsp;</p> 绕过知乎 eF 对空 <p> 的清理
 * - 解析原生 <img> / <a> / <iframe> / <video>
 * - 将 <span class="wx-red"> 转为 <strong>
 * - 扁平化 <blockquote> 内 <p>
 */
function postProcessZhihuHtml(html, ctx) {
  let out = html;

  // 1. 预处理中保留的独立 <br> / <br /> -> <p>&nbsp;</p>（知乎保留呼吸空行）
  out = out.replace(/^[ \t]*<br\s*\/?>[ \t]*$/gim, "<p>&nbsp;</p>");
  out = out.replace(/<p>\s*<br\s*\/?>\s*<\/p>/gi, "<p>&nbsp;</p>");

  // 2. <span class="wx-red"> -> <strong>
  out = out.replace(/<span class="wx-red">([\s\S]*?)<\/span>/gi, (_, inner) => {
    if (/^\s*<strong\b/i.test(inner)) return inner;
    return `<strong>${inner}</strong>`;
  });

  // 3. 解析原生 <img> 相对路径并移除 wx-width 私有属性
  out = out.replace(/<img\b([^>]*?)\/?>/gi, (_, attrs) => {
    const nextAttrs = attrs
      .replace(/\s*\bwx-width\s*=\s*"[^"]*"/gi, "")
      .replace(/\bsrc\s*=\s*(["'])([^"']+)\1/i, (__, q, rawSrc) => {
        const resolved = resolveImageUrl(rawSrc, ctx);
        return `src=${q}${escapeHtml(resolved)}${q}`;
      });
    return `<img${nextAttrs} />`;
  });

  // 3b. 将 <p> 内包含的 <img> 拆出为独立裸 <figure><img /></figure>，避免知乎 draft-convert 在图片前后裂出空 <p><br/></p>
  out = out.replace(/<p>([\s\S]*?)<\/p>/gi, (full, inner) => {
    if (!/<img\b/i.test(inner)) return full;
    const chunks = inner.split(/(<img\b[^>]*?\/?>)/gi);
    const rebuilt = [];
    for (const chunk of chunks) {
      if (/^<img\b/i.test(chunk)) {
        rebuilt.push(`<figure>${chunk}</figure>`);
      } else {
        const cleaned = chunk.replace(/^\s*(?:<br\s*\/?>\s*)+|(?:<br\s*\/?>\s*)+\s*$/gi, "").trim();
        if (cleaned) rebuilt.push(`<p>${cleaned}</p>`);
      }
    }
    return rebuilt.join("\n");
  });

  // 4. 解析原生 <a href="..."> 相对路径
  out = out.replace(
    /<a\b([^>]*?)\bhref\s*=\s*(["'])([^"']+)\2([^>]*)>/gi,
    (_, pre, q, rawHref, post) => {
      const resolved = resolveLinkUrl(rawHref, ctx);
      return `<a${pre}href=${q}${escapeHtml(resolved)}${q}${post}>`;
    }
  );

  // 5. <iframe> / <video> -> 引用链接提示（YouTube 嵌入记录到 pendingVideos 以便自动抓封面）
  out = out.replace(
    /<(iframe|video)\b([^>]*)>[\s\S]*?<\/\1>|<(iframe|video)\b([^>]*)\/>/gi,
    (_, tag1, attrs1, tag2, attrs2) => {
      const tag = (tag1 || tag2 || "media").toLowerCase();
      const attrs = attrs1 || attrs2 || "";
      const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const label = tag === "video" ? "视频内容" : "嵌入内容";
      if (srcMatch) {
        const rawSrc = srcMatch[1] || srcMatch[2];
        const yt = parseYouTubeUrl(rawSrc);
        if (yt) {
          const videoKey = `yt-${yt.videoId}-${(ctx.pendingVideos || []).length + 1}`;
          if (ctx.pendingVideos) {
            ctx.pendingVideos.push({
              id: videoKey,
              provider: "youtube",
              videoId: yt.videoId,
              watchUrl: yt.watchUrl,
            });
          }
          return `<blockquote data-wx-video-id="${videoKey}">🎬 YouTube 视频：<a href="${escapeHtml(yt.watchUrl)}">点击观看</a></blockquote>`;
        }
        const resolved = resolveLinkUrl(rawSrc, ctx);
        return `<blockquote>🎬 ${label}：<a href="${escapeHtml(resolved)}">点击查看</a></blockquote>`;
      }
      return `<blockquote>🎬 ${label}（知乎不支持直接嵌入 ${tag}）</blockquote>`;
    }
  );

  // 6. 扁平化 blockquote 内部的 <p>
  out = flattenBlockquotesForZhihu(out);

  // 7. 清理首尾孤立的 <p>&nbsp;</p> 及紧邻图片前的多余空段落
  out = out.replace(/^(?:\s*<p>&nbsp;<\/p>\s*)+/i, "");
  out = out.replace(/(?:\s*<p>&nbsp;<\/p>\s*)+$/i, "");

  return out.trim();
}

/**
 * 将预处理后的 Markdown 渲染为直通知乎 html2draft (module 33016) 的纯净富文本 HTML。
 */
function renderMarkdownToZhihuHtml(markdown, ctx) {
  const md = new MarkdownIt({
    html: true,
    linkify: false,
    typographer: false,
  });

  md.use(zhihuMathPlugin);

  // 1. Docusaurus Admonitions -> 知乎原生 <blockquote>（首行图标加粗标题 + <br>）
  for (const [kind, meta] of Object.entries(ADMONITION_META)) {
    const pattern = new RegExp(`^${kind}(?:\\[([^\\]]*)\\]|[ \\t]+(.*))?$`, "i");
    md.use(mdContainer, kind, {
      validate(params) {
        return pattern.test(params.trim());
      },
      render(tokens, idx) {
        if (tokens[idx].nesting === 1) {
          const m = tokens[idx].info.trim().match(pattern);
          const customTitle = m && (m[1] || m[2]) ? (m[1] || m[2]).trim() : "";
          const title = customTitle || meta.defaultTitle;
          return `<blockquote>${meta.icon} <strong>${escapeHtml(title)}</strong><br>`;
        }
        return "</blockquote>\n";
      },
    });
  }

  // 2. <details> 展开为加粗小标题 + 内部块级内容
  md.use(mdContainer, "wx-details", {
    marker: ":",
    validate(params) {
      return /^wx-details(?:\s+|$)/.test(params.trim());
    },
    render(tokens, idx) {
      if (tokens[idx].nesting === 1) {
        const title =
          tokens[idx].info.trim().replace(/^wx-details\s*/, "").trim() ||
          "展开详情";
        return `<p><strong>▸ ${escapeHtml(title)}</strong></p>\n`;
      }
      return "\n";
    },
  });

  // 3. 标题重映射：知乎剪贴板 HTML 粘贴中 <h2>=一级标题，<h3>=二级标题，更深=加粗段落
  const env = {};
  const tokens = md.parse(markdown, env);
  const minHeadingLevel = detectMinHeadingLevelFromTokens(tokens);

  const headingTagStack = [];
  md.renderer.rules.heading_open = (toks, idx) => {
    const rawLevel = parseInt(toks[idx].tag.slice(1), 10);
    const mapped = rawLevel - minHeadingLevel + 1;
    // 跳过空标题
    const nextInline = toks[idx + 1];
    if (!nextInline || !nextInline.content || !nextInline.content.trim()) {
      headingTagStack.push("skip");
      return "";
    }
    if (mapped <= 1) {
      headingTagStack.push("h2");
      return "<h2><strong>";
    }
    if (mapped === 2) {
      headingTagStack.push("h3");
      return "<h3><strong>";
    }
    headingTagStack.push("strong-p");
    return "<p><strong>";
  };
  md.renderer.rules.heading_close = () => {
    const mode = headingTagStack.pop();
    if (mode === "skip") return "";
    if (mode === "strong-p") return "</strong></p>\n";
    return `</strong></${mode}>\n`;
  };

  // 4. 代码块：输出 <pre><code class="language-xxx">，由知乎 eF 自动提取 lang 并高亮
  md.renderer.rules.fence = (toks, idx) => {
    const token = toks[idx];
    const { lang, title } = parseFenceInfo(token.info);
    const rawCode = token.content.replace(/\r\n/g, "\n").replace(/\n$/, "");
    const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : "";
    const titlePrefix = title
      ? `<p><strong>${escapeHtml(title)}</strong></p>\n`
      : "";
    return `${titlePrefix}<pre><code${langClass}>${escapeHtml(rawCode)}</code></pre>\n`;
  };

  md.renderer.rules.code_block = (toks, idx) => {
    const rawCode = toks[idx].content.replace(/\r\n/g, "\n").replace(/\n$/, "");
    return `<pre><code>${escapeHtml(rawCode)}</code></pre>\n`;
  };

  // 5. 独立图片直接输出裸 <figure><img />[<figcaption>]</figure>（无 <p> 包裹！）
  //    命中知乎 eF 的 FIGURE 分支替换成裸 <img>，彻底避免 <p><img/></p> 在图片前后裂出多余空行！
  md.renderer.rules.paragraph_open = (toks, idx, options, _env, self) => {
    const next = toks[idx + 1];
    if (
      next &&
      next.type === "inline" &&
      next.children &&
      next.children.length === 1 &&
      next.children[0].type === "image"
    ) {
      next.children[0].meta = { standalone: true };
      return "<figure>";
    }
    return self.renderToken(toks, idx, options);
  };
  md.renderer.rules.paragraph_close = (toks, idx, options, _env, self) => {
    const prev = toks[idx - 1];
    if (
      prev &&
      prev.type === "inline" &&
      prev.children &&
      prev.children.length === 1 &&
      prev.children[0].type === "image"
    ) {
      return "</figure>\n";
    }
    return self.renderToken(toks, idx, options);
  };

  md.renderer.rules.image = (toks, idx) => {
    const token = toks[idx];
    const rawSrc = token.attrGet("src") || "";
    const resolvedSrc = resolveImageUrl(rawSrc, ctx);
    const title = token.attrGet("title") || "";
    const isStandalone = Boolean(token.meta && token.meta.standalone);

    // 仅在显式提供图注（如 <Figure caption="..."> 或 markdown title）时输出 <figcaption>
    const imgHtml = `<img src="${escapeHtml(resolvedSrc)}" />`;
    if (isStandalone && title) {
      return `${imgHtml}<figcaption>${escapeHtml(title)}</figcaption>`;
    }
    return imgHtml;
  };

  // 6. 链接全部保留为标准 <a>，相对路径转为绝对 URL
  md.renderer.rules.link_open = (toks, idx) => {
    const rawHref = toks[idx].attrGet("href") || "";
    const resolvedUrl = resolveLinkUrl(rawHref, ctx);
    return `<a href="${escapeHtml(resolvedUrl)}">`;
  };

  const rendered = md.renderer.render(tokens, md.options, env);
  return postProcessZhihuHtml(rendered, ctx);
}

/**
 * 将残留的组件占位块转为知乎引用块（未开启自动截图或截图失败时）。
 */
function finalizeZhihuHtmlPlaceholders(html) {
  return html
    .replace(
      /<section\b[^>]*\bdata-wx-component-id="[^"]+"[^>]*>([\s\S]*?)<\/section>/gi,
      (_, inner) => `<blockquote>${inner.trim()}</blockquote>`
    )
    .replace(
      /<blockquote\b[^>]*\bdata-wx-video-id="[^"]+"[^>]*>([\s\S]*?)<\/blockquote>/gi,
      (_, inner) => `<blockquote>${inner.trim()}</blockquote>`
    );
}

module.exports = {
  renderMarkdownToZhihuHtml,
  finalizeZhihuHtmlPlaceholders,
};
