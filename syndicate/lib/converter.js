const fs = require("fs");
const path = require("path");
const MarkdownIt = require("markdown-it");
const mdContainer = require("markdown-it-container");
const hljs = require("highlight.js");
const juiceModule = require("juice");
const juice = juiceModule.default || juiceModule;
const {
  resolveImageUrl,
  resolveLinkUrl,
  isWeChatUrl,
  parseYouTubeUrl,
} = require("./paths");

const THEME_CSS_PATH = path.join(__dirname, "..", "theme.css");
let cachedThemeCss = null;

function loadThemeCss() {
  if (!cachedThemeCss) {
    cachedThemeCss = fs.readFileSync(THEME_CSS_PATH, "utf8");
  }
  return cachedThemeCss;
}

const ADMONITION_META = {
  info: { icon: "📌", defaultTitle: "提示" },
  tip: { icon: "💡", defaultTitle: "小贴士" },
  note: { icon: "📝", defaultTitle: "备注" },
  warning: { icon: "⚠️", defaultTitle: "注意" },
  caution: { icon: "⚠️", defaultTitle: "注意" },
  danger: { icon: "🚨", defaultTitle: "警告" },
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 解析 Docusaurus 代码块元信息，如：javascript title="app.js" {1,3-4}
 */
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
 * 将 highlight.js 输出的 HTML 转为微信公众号安全格式：
 * - 文本中的空格转 &nbsp;、制表符转两个 &nbsp;（防公众号合并连续空格）
 * - 换行转为 <br>，并在跨行 span 边界自动闭合/重开，避免微信破坏标签结构
 */
function toWeChatCodeHtml(highlightedHtml) {
  const tagStack = [];
  const parts = highlightedHtml.split(/(<[^>]+>)/g);
  let out = "";

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("<") && part.endsWith(">")) {
      if (part.startsWith("</")) {
        tagStack.pop();
      } else if (!part.endsWith("/>")) {
        tagStack.push(part);
      }
      out += part;
      continue;
    }

    const lines = part.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        // 跨行时先闭合当前所有未闭合的 hljs span，插入 <br> 后再重新打开
        for (let k = tagStack.length - 1; k >= 0; k--) {
          out += "</span>";
        }
        out += "<br>";
        for (let k = 0; k < tagStack.length; k++) {
          out += tagStack[k];
        }
      }
      out += lines[i].replace(/\t/g, "  ").replace(/ /g, "&nbsp;");
    }
  }

  return out;
}

/**
 * 将常见 LaTeX 数学公式转换为无需外部 CSS 即可在微信清晰展示的 HTML。
 */
function renderLatexToWeChatHtml(formula) {
  let out = escapeHtml(String(formula || "").trim());

  out = out.replace(/\\(?:text|mathrm|operatorname)\{([^}]*)\}/g, "$1");
  out = out.replace(/\\mathbf\{([^}]*)\}/g, "<strong>$1</strong>");
  // 先处理内层 \sqrt，再循环处理可能嵌套的 \frac
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
  for (let pass = 0; pass < 4; pass++) {
    const next = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)");
    if (next === out) break;
    out = next;
  }

  const symbols = [
    [/\\times\b/g, "×"],
    [/\\cdot\b/g, "·"],
    [/\\div\b/g, "÷"],
    [/\\pm\b/g, "±"],
    [/\\approx\b/g, "≈"],
    [/\\neq\b|\\ne\b/g, "≠"],
    [/\\leq\b|\\le\b/g, "≤"],
    [/\\geq\b|\\ge\b/g, "≥"],
    [/\\infty\b/g, "∞"],
    [/\\sum\b/g, "∑"],
    [/\\prod\b/g, "∏"],
    [/\\int\b/g, "∫"],
    [/\\partial\b/g, "∂"],
    [/\\nabla\b/g, "∇"],
    [/\\rightarrow\b|\\to\b/g, "→"],
    [/\\leftarrow\b/g, "←"],
    [/\\Rightarrow\b/g, "⇒"],
    [/\\Leftrightarrow\b/g, "⇔"],
    [/\\in\b/g, "∈"],
    [/\\notin\b/g, "∉"],
    [/\\subset\b/g, "⊂"],
    [/\\cup\b/g, "∪"],
    [/\\cap\b/g, "∩"],
    [/\\dots\b|\\ldots\b|\\cdots\b/g, "…"],
    [/\\alpha\b/g, "α"],
    [/\\beta\b/g, "β"],
    [/\\gamma\b/g, "γ"],
    [/\\delta\b/g, "δ"],
    [/\\epsilon\b|\\varepsilon\b/g, "ε"],
    [/\\theta\b/g, "θ"],
    [/\\lambda\b/g, "λ"],
    [/\\mu\b/g, "μ"],
    [/\\pi\b/g, "π"],
    [/\\sigma\b/g, "σ"],
    [/\\tau\b/g, "τ"],
    [/\\phi\b|\\varphi\b/g, "φ"],
    [/\\omega\b/g, "ω"],
    [/\\Delta\b/g, "Δ"],
    [/\\Sigma\b/g, "Σ"],
    [/\\Omega\b/g, "Ω"],
    [/\\left\b|\\right\b/g, ""],
    [/\\[,;:! ]/g, " "],
    [/\\\\/g, "<br>"],
  ];

  for (const [re, rep] of symbols) {
    out = out.replace(re, rep);
  }

  out = out.replace(/_\{([^}]+)\}/g, '<sub style="font-size:75%;line-height:0;">$1</sub>');
  out = out.replace(/\^\{([^}]+)\}/g, '<sup style="font-size:75%;line-height:0;">$1</sup>');
  out = out.replace(/_([a-zA-Z0-9])/g, '<sub style="font-size:75%;line-height:0;">$1</sub>');
  out = out.replace(/\^([a-zA-Z0-9])/g, '<sup style="font-size:75%;line-height:0;">$1</sup>');
  out = out.replace(/[{}]/g, "");
  return out;
}

/**
 * 轻量 markdown-it 数学公式插件（支持行内 $...$ 与块级 $$...$$）。
 */
function wxMathPlugin(md) {
  md.inline.ruler.before("escape", "wx_math_inline", (state, silent) => {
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
      const token = state.push("wx_math_inline", "span", 0);
      token.content = formula;
    }
    state.pos = end + 1;
    return true;
  });

  md.block.ruler.before("fence", "wx_math_block", (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const startMax = state.eMarks[startLine];
    const firstLine = state.src.slice(startPos, startMax).trim();
    if (!firstLine.startsWith("$$")) return false;
    if (silent) return true;

    // 单行 $$ ... $$
    if (firstLine.length > 4 && firstLine.endsWith("$$")) {
      const token = state.push("wx_math_block", "section", 0);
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

    const token = state.push("wx_math_block", "section", 0);
    token.content = lines.join("\n").trim();
    token.map = [startLine, nextLine];
    state.line = nextLine;
    return true;
  });

  md.renderer.rules.wx_math_inline = (tokens, idx) =>
    `<span class="wx-math-inline">${renderLatexToWeChatHtml(tokens[idx].content)}</span>`;

  md.renderer.rules.wx_math_block = (tokens, idx) =>
    `<section class="wx-math-block">${renderLatexToWeChatHtml(tokens[idx].content)}</section>\n`;
}

function registerFootnote(url, label, ctx) {
  const existing = ctx.footnotesByUrl.get(url);
  if (existing) return existing.index;

  const index = ctx.footnotes.length + 1;
  const entry = { index, label: label || url, url };
  ctx.footnotes.push(entry);
  ctx.footnotesByUrl.set(url, entry);
  return index;
}

/**
 * 提取 link_open ~ link_close 之间的纯文本作为脚注说明文字。
 */
function extractLinkLabel(tokens, openIdx) {
  let depth = 0;
  let text = "";
  for (let i = openIdx; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "link_open") {
      depth++;
    } else if (t.type === "link_close") {
      depth--;
      if (depth === 0) break;
    } else if (t.type === "text" || t.type === "code_inline") {
      text += t.content;
    } else if (t.type === "wx_math_inline") {
      text += t.content;
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

/**
 * 构建配置好的 markdown-it 实例，挂载 Docusaurus 容器、外链脚注、图片路径转换与代码高亮。
 */
function createMarkdownRenderer(ctx) {
  const md = new MarkdownIt({
    html: true,
    linkify: false,
    typographer: false,
  });

  md.use(wxMathPlugin);

  // 1. 注册全部 Docusaurus Admonitions（:::info / :::tip / :::note / :::warning / :::caution / :::danger）
  for (const [kind, meta] of Object.entries(ADMONITION_META)) {
    const pattern = new RegExp(`^${kind}(?:\\[([^\\]]*)\\]|[ \\t]+(.*))?$`, "i");
    md.use(mdContainer, kind, {
      validate(params) {
        return pattern.test(params.trim());
      },
      render(tokens, idx) {
        if (tokens[idx].nesting === 1) {
          const m = tokens[idx].info.trim().match(pattern);
          const customTitle = (m && (m[1] || m[2]) ? (m[1] || m[2]).trim() : "");
          const title = customTitle || meta.defaultTitle;
          return `<blockquote class="admonition admonition-${kind}" data-admonition="${kind}"><p class="admonition-title">${meta.icon} ${escapeHtml(title)}</p>\n`;
        }
        return "</blockquote>\n";
      },
    });
  }

  // 2. 注册 <details> 转换后的展开卡片容器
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
        return `<section class="wx-details" data-details="true"><p class="wx-details-summary">▸ ${escapeHtml(title)}</p>\n`;
      }
      return "</section>\n";
    },
  });

  // 3. 标题包一层 <span class="content"> 以匹配样本 H2/H3 样式结构
  md.renderer.rules.heading_open = (tokens, idx) => `<${tokens[idx].tag}><span class="content">`;
  md.renderer.rules.heading_close = (tokens, idx) => `</span></${tokens[idx].tag}>\n`;

  // 4. 普通引用块加上样本 class
  md.renderer.rules.blockquote_open = () =>
    '<blockquote class="custom-blockquote multiquote-1">\n';

  // 5. 列表项内部包 <section class="li-section">，防止微信公众号剥离 li 字体样式
  md.renderer.rules.list_item_open = () => '<li><section class="li-section">';
  md.renderer.rules.list_item_close = () => "</section></li>\n";

  // 6. 表格外包横向滚动容器 + 斑马纹 class
  let tbodyRowIdx = 0;
  md.renderer.rules.table_open = () => '<section class="table-wrap"><table>\n';
  md.renderer.rules.table_close = () => "</table></section>\n";
  md.renderer.rules.tbody_open = () => {
    tbodyRowIdx = 0;
    return "<tbody>\n";
  };
  md.renderer.rules.tr_open = (tokens, idx, options, env, self) => {
    // 仅给 tbody 中的偶数行加斑马纹
    if (tbodyRowIdx > 0 || tokens[idx - 1]?.type === "tbody_open") {
      const cls = tbodyRowIdx % 2 === 1 ? ' class="even"' : "";
      tbodyRowIdx++;
      return `<tr${cls}>`;
    }
    return self.renderToken(tokens, idx, options);
  };

  // 7. 代码块：highlight.js 语法高亮 + macOS 圆点顶栏 + 微信空格/换行安全编码
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const { lang, title } = parseFenceInfo(token.info);
    const rawCode = token.content.replace(/\r\n/g, "\n").replace(/\n$/, "");

    let highlighted;
    if (lang && hljs.getLanguage(lang)) {
      highlighted = hljs.highlight(rawCode, {
        language: lang,
        ignoreIllegals: true,
      }).value;
    } else {
      highlighted = escapeHtml(rawCode);
    }

    const wechatCode = toWeChatCodeHtml(highlighted);
    const titleSpan = title
      ? `<span class="code-title">${escapeHtml(title)}</span>`
      : "";

    return (
      '<pre class="custom">' +
      '<span class="code-header">' +
      '<span class="code-dot code-dot-red"></span>' +
      '<span class="code-dot code-dot-yellow"></span>' +
      '<span class="code-dot code-dot-green"></span>' +
      titleSpan +
      "</span>" +
      `<code class="hljs">${wechatCode}</code>` +
      "</pre>\n"
    );
  };

  // 缩进代码块也走同样样式
  md.renderer.rules.code_block = (tokens, idx) => {
    const rawCode = tokens[idx].content.replace(/\r\n/g, "\n").replace(/\n$/, "");
    const wechatCode = toWeChatCodeHtml(escapeHtml(rawCode));
    return (
      '<pre class="custom">' +
      '<span class="code-header">' +
      '<span class="code-dot code-dot-red"></span>' +
      '<span class="code-dot code-dot-yellow"></span>' +
      '<span class="code-dot code-dot-green"></span>' +
      "</span>" +
      `<code class="hljs">${wechatCode}</code>` +
      "</pre>\n"
    );
  };

  // 8. 独立图片段落替换为 <figure><img ... />[<figcaption>]</figure>
  md.renderer.rules.paragraph_open = (tokens, idx, options, env, self) => {
    const next = tokens[idx + 1];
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
    return self.renderToken(tokens, idx, options);
  };
  md.renderer.rules.paragraph_close = (tokens, idx, options, env, self) => {
    const prev = tokens[idx - 1];
    if (
      prev &&
      prev.type === "inline" &&
      prev.children &&
      prev.children.length === 1 &&
      prev.children[0].type === "image"
    ) {
      return "</figure>\n";
    }
    return self.renderToken(tokens, idx, options);
  };

  md.renderer.rules.image = (tokens, idx) => {
    const token = tokens[idx];
    const rawSrc = token.attrGet("src") || "";
    const resolvedSrc = resolveImageUrl(rawSrc, ctx);
    const alt = token.content || "";
    const title = token.attrGet("title") || "";
    const isStandalone = Boolean(token.meta && token.meta.standalone);

    const imgHtml = `<img src="${escapeHtml(resolvedSrc)}" alt="${escapeHtml(alt)}" />`;
    if (isStandalone && title) {
      return `${imgHtml}<figcaption>${escapeHtml(title)}</figcaption>`;
    }
    return imgHtml;
  };

  // 9. 外链转脚注，微信公众号内链（mp.weixin.qq.com）默认保留可点击 <a>
  const linkStack = [];
  md.renderer.rules.link_open = (tokens, idx) => {
    const rawHref = tokens[idx].attrGet("href") || "";
    const resolvedUrl = resolveLinkUrl(rawHref, ctx);
    const label = extractLinkLabel(tokens, idx) || resolvedUrl;

    if (!ctx.allFootnotes && isWeChatUrl(resolvedUrl)) {
      ctx.stats.wxLinksKept++;
      linkStack.push({ isWeChat: true });
      return `<a href="${escapeHtml(resolvedUrl)}">`;
    }

    const fnIndex = registerFootnote(resolvedUrl, label, ctx);
    linkStack.push({ isWeChat: false, fnIndex });
    return '<span class="footnote-word">';
  };

  md.renderer.rules.link_close = () => {
    const state = linkStack.pop();
    if (!state || state.isWeChat) {
      return "</a>";
    }
    return `</span><sup class="footnote-ref">[${state.fnIndex}]</sup>`;
  };

  return md;
}

/**
 * 后处理残留的原生 HTML 标签（如内嵌的 <img src="/img/...">、<a href="...">、<iframe>/<video>），
 * 确保微信公众号里无漏网的相对路径或外部超链接。
 */
function postProcessRawHtml(html, ctx) {
  // 1. 解析原生 HTML 中的 <img> 相对路径与自定义 wx-width
  let out = html.replace(/<img\b([^>]*?)\/?>/gi, (full, attrs) => {
    let nextAttrs = attrs.replace(
      /\bsrc\s*=\s*(["'])([^"']+)\1/i,
      (_, quote, rawSrc) => {
        const resolved = resolveImageUrl(rawSrc, ctx);
        return `src=${quote}${escapeHtml(resolved)}${quote}`;
      }
    );
    const widthMatch = nextAttrs.match(/\bwx-width\s*=\s*"([^"]+)"/i);
    if (widthMatch) {
      const w = /^\d+$/.test(widthMatch[1]) ? `${widthMatch[1]}px` : widthMatch[1];
      nextAttrs = nextAttrs
        .replace(/\s*\bwx-width\s*=\s*"[^"]+"/i, "")
        .concat(` style="width: ${w};"`);
    }
    return `<img${nextAttrs} />`;
  });

  // 2. 处理原生 HTML 中的非微信 <a href="..."> 外链（转为脚注）
  out = out.replace(
    /<a\b([^>]*?)\bhref\s*=\s*(["'])([^"']+)\2([^>]*)>([\s\S]*?)<\/a>/gi,
    (full, pre, quote, rawHref, post, inner) => {
      const resolvedUrl = resolveLinkUrl(rawHref, ctx);
      if (!ctx.allFootnotes && isWeChatUrl(resolvedUrl)) {
        return `<a href="${escapeHtml(resolvedUrl)}">${inner}</a>`;
      }
      const plainLabel = inner.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const fnIndex = registerFootnote(resolvedUrl, plainLabel || resolvedUrl, ctx);
      return `<span class="footnote-word">${inner}</span><sup class="footnote-ref">[${fnIndex}]</sup>`;
    }
  );

  // 3. 处理微信不支持的 <iframe> / <video>
  out = out.replace(
    /<(iframe|video)\b([^>]*)>[\s\S]*?<\/\1>|<(iframe|video)\b([^>]*)\/>/gi,
    (full, tag1, attrs1, tag2, attrs2) => {
      const tag = (tag1 || tag2 || "media").toLowerCase();
      const attrs = attrs1 || attrs2 || "";
      const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const label = tag === "video" ? "视频内容" : "嵌入内容";
      if (srcMatch) {
        const rawSrc = srcMatch[1] || srcMatch[2];
        const yt = parseYouTubeUrl(rawSrc);
        if (yt) {
          const fnIndex = registerFootnote(yt.watchUrl, "YouTube 视频", ctx);
          const videoKey = `yt-${yt.videoId}-${(ctx.pendingVideos || []).length + 1}`;
          if (ctx.pendingVideos) {
            ctx.pendingVideos.push({
              id: videoKey,
              provider: "youtube",
              videoId: yt.videoId,
              watchUrl: yt.watchUrl,
              fnIndex,
            });
          }
          return `<section class="wx-placeholder" data-wx-video-id="${videoKey}">🎬 YouTube 视频：<span class="footnote-word">YouTube 视频</span><sup class="footnote-ref">[${fnIndex}]</sup>（请查看文末参考资料或替换为微信视频）</section>`;
        }
        const resolved = resolveLinkUrl(rawSrc, ctx);
        const fnIndex = registerFootnote(resolved, label, ctx);
        return `<section class="wx-placeholder">🎬 ${label}：<span class="footnote-word">${label}</span><sup class="footnote-ref">[${fnIndex}]</sup>（请查看文末参考资料或替换为微信视频）</section>`;
      }
      return `<section class="wx-placeholder">🎬 ${label}（微信公众号不支持直接嵌入 &lt;${tag}&gt;）</section>`;
    }
  );

  return out;
}

function renderFootnotesHtml(ctx) {
  if (!ctx.footnotes || ctx.footnotes.length === 0) {
    return "";
  }

  const items = ctx.footnotes
    .map((fn) => {
      const sameAsUrl = fn.label.trim() === fn.url.trim();
      const labelPrefix = sameAsUrl ? "" : `${escapeHtml(fn.label)}: `;
      return (
        `<section id="fn${fn.index}" class="footnote-item">` +
        `<span class="footnote-num">[${fn.index}]</span>` +
        `<p>${labelPrefix}<em>${escapeHtml(fn.url)}</em></p>` +
        `</section>`
      );
    })
    .join("\n");

  return (
    `<section class="footnotes-sep"><span class="footnotes-title">参考资料</span></section>\n` +
    `<section class="footnotes">\n${items}\n</section>`
  );
}

/**
 * 将预处理后的 Markdown 渲染为内联样式的微信公众号 HTML 片段。
 */
function renderMarkdownToWeChatHtml(markdown, ctx) {
  const md = createMarkdownRenderer(ctx);
  let bodyHtml = md.render(markdown);
  bodyHtml = postProcessRawHtml(bodyHtml, ctx);

  const footnotesHtml = renderFootnotesHtml(ctx);
  const rawDocument = `<section id="nice" data-tool="syndicate">\n${bodyHtml}${footnotesHtml ? "\n" + footnotesHtml : ""}\n</section>`;

  // 使用 juice 将 theme.css 自动内联到每个 HTML 元素上
  const css = ctx.themeCss || loadThemeCss();
  const inlined = juice.inlineContent(rawDocument, css, {
    removeStyleTags: true,
    preserveMediaQueries: false,
    preserveFontFaces: false,
    preserveKeyFrames: false,
    preservePseudos: false,
  });

  return inlined;
}

module.exports = {
  renderMarkdownToWeChatHtml,
  loadThemeCss,
  escapeHtml,
};
