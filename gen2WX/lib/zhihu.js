const {
  HERO_CDN_PREFIX,
  resolveImageUrl,
  resolveLinkUrl,
} = require("./paths");
const { parseFrontmatter, parseTagAttrs } = require("./preprocess");

const ADMONITION_META = {
  info: { icon: "📌", defaultTitle: "提示" },
  tip: { icon: "💡", defaultTitle: "小贴士" },
  note: { icon: "📝", defaultTitle: "备注" },
  warning: { icon: "⚠️", defaultTitle: "注意" },
  caution: { icon: "⚠️", defaultTitle: "注意" },
  danger: { icon: "🚨", defaultTitle: "警告" },
};

/**
 * 清理代码块围栏上的 Docusaurus 元信息（如 title="..."、{1,3-4}），
 * 知乎仅支持基础的 ```lang 写法。
 */
function parseFenceHeader(trimmedLine) {
  const m = trimmedLine.match(/^(`{3,}|~{3,})(.*)$/);
  if (!m) return null;
  const marker = m[1];
  const info = m[2].trim();
  if (!info) return { marker, lang: "", title: "" };

  const langMatch = info.match(/^([^\s{]+)/);
  const lang = langMatch ? langMatch[1] : "";
  const titleMatch = info.match(/\btitle\s*=\s*(?:"([^"]+)"|'([^']+)')/);
  const title = titleMatch ? titleMatch[1] || titleMatch[2] || "" : "";
  return { marker, lang, title };
}

/**
 * 在不破坏行内反引号代码 `...` 的前提下，对单行普通文本执行转换函数。
 */
function transformOutsideInlineCode(line, fn) {
  const parts = [];
  let i = 0;
  let plainStart = 0;

  while (i < line.length) {
    if (line[i] === "`") {
      let ticks = 1;
      while (line[i + ticks] === "`") ticks++;
      const delim = "`".repeat(ticks);
      const closeIdx = line.indexOf(delim, i + ticks);
      if (closeIdx !== -1) {
        if (i > plainStart) {
          parts.push(fn(line.slice(plainStart, i)));
        }
        parts.push(line.slice(i, closeIdx + ticks));
        i = closeIdx + ticks;
        plainStart = i;
        continue;
      }
      i += ticks;
      continue;
    }
    i++;
  }

  if (plainStart < line.length) {
    parts.push(fn(line.slice(plainStart)));
  }

  return parts.join("");
}

/**
 * 解析单行中的所有 Markdown 图片和链接，统一将相对路径转为绝对路径。
 */
function rewriteLinksAndImagesInText(text, ctx) {
  let out = text;

  // 1. HTML <a> -> Markdown 链接
  out = out.replace(
    /<a\b([^>]*?)\bhref\s*=\s*(["'])([^"']+)\2([^>]*)>([\s\S]*?)<\/a>/gi,
    (_, _pre, _q, rawHref, _post, inner) => {
      const label = inner.replace(/<[^>]+>/g, "").trim() || rawHref;
      const url = resolveLinkUrl(rawHref, ctx);
      return `[${label}](${url})`;
    }
  );

  // 2. HTML <img> -> Markdown 图片
  out = out.replace(/<img\b([^>]*?)\/?>/gi, (_, attrs) => {
    const props = parseTagAttrs(attrs);
    if (!props.src) return "";
    const url = resolveImageUrl(props.src, ctx);
    const alt = props.alt || "";
    return `![${alt}](${url})`;
  });

  // 3. 尖括号自动链接 <https://...> -> 标准 Markdown 链接
  out = out.replace(/<(https?:\/\/[^>\s]+)>/gi, (_, url) => `[${url}](${url})`);

  // 4. <Red>...</Red> -> 知乎不支持自定义彩色标签，转为加粗保留强调效果
  out = out.replace(/<Red>([\s\S]*?)<\/Red>/g, (_, inner) => {
    const trimmed = inner.trim();
    if (/^\*\*[\s\S]+\*\*$/.test(trimmed)) return trimmed;
    return `**${trimmed}**`;
  });

  // 5. 常见行内 HTML 样式标签转为标准 Markdown
  out = out.replace(/<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**");
  out = out.replace(/<(?:em|i)>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*");
  out = out.replace(/<(?:del|s)>([\s\S]*?)<\/(?:del|s)>/gi, "~~$1~~");
  out = out.replace(/<code>([\s\S]*?)<\/code>/gi, "`$1`");

  // 6. 替换 Markdown 图片 ![alt](url "title") 和链接 [text](url "title")
  out = rewriteMarkdownLinks(out, ctx);

  return out;
}

/**
 * 扫描并替换 Markdown 链接与图片 URL（支持尖括号 <url> 和 URL 内平衡括号）。
 */
function rewriteMarkdownLinks(str, ctx) {
  let result = "";
  let i = 0;

  while (i < str.length) {
    const isImage = str[i] === "!" && str[i + 1] === "[";
    const isLink = !isImage && str[i] === "[";

    if (isImage || isLink) {
      const openBracket = isImage ? i + 1 : i;
      let depth = 0;
      let closeBracket = -1;
      for (let j = openBracket; j < str.length; j++) {
        if (str[j] === "\\") {
          j++;
          continue;
        }
        if (str[j] === "[") depth++;
        else if (str[j] === "]") {
          depth--;
          if (depth === 0) {
            closeBracket = j;
            break;
          }
        }
      }

      if (closeBracket !== -1 && str[closeBracket + 1] === "(") {
        const label = str.slice(openBracket + 1, closeBracket);
        let cursor = closeBracket + 2;
        while (cursor < str.length && /\s/.test(str[cursor])) cursor++;

        let rawUrl = "";
        let titlePart = "";
        let valid = false;

        if (str[cursor] === "<") {
          const angleEnd = str.indexOf(">", cursor + 1);
          if (angleEnd !== -1) {
            rawUrl = str.slice(cursor + 1, angleEnd).trim();
            cursor = angleEnd + 1;
            valid = true;
          }
        } else {
          let pDepth = 0;
          const urlStart = cursor;
          while (cursor < str.length) {
            const ch = str[cursor];
            if (ch === "\\" && cursor + 1 < str.length) {
              cursor += 2;
              continue;
            }
            if (ch === "(") pDepth++;
            else if (ch === ")") {
              if (pDepth === 0) break;
              pDepth--;
            } else if (/\s/.test(ch) && pDepth === 0) {
              break;
            }
            cursor++;
          }
          rawUrl = str.slice(urlStart, cursor);
          valid = rawUrl.length > 0;
        }

        if (valid) {
          const afterUrlStart = cursor;
          while (cursor < str.length && /\s/.test(str[cursor])) cursor++;
          if (str[cursor] === '"' || str[cursor] === "'") {
            const q = str[cursor];
            cursor++;
            while (cursor < str.length && str[cursor] !== q) {
              if (str[cursor] === "\\") cursor++;
              cursor++;
            }
            if (cursor < str.length) {
              cursor++;
              titlePart = str.slice(afterUrlStart, cursor);
              while (cursor < str.length && /\s/.test(str[cursor])) cursor++;
            }
          }

          if (str[cursor] === ")") {
            // 过滤 C++ 签名误匹配，如 [binding](jsi::Runtime& rt, ...)
            const looksInvalidLink =
              !isImage && /[\s,]/.test(rawUrl) && !/^https?:\/\//i.test(rawUrl);

            if (!looksInvalidLink) {
              const resolved = isImage
                ? resolveImageUrl(rawUrl, ctx)
                : resolveLinkUrl(rawUrl, ctx);
              result += isImage
                ? `![${label}](${resolved}${titlePart})`
                : `[${label}](${resolved}${titlePart})`;
              i = cursor + 1;
              continue;
            }
          }
        }
      }
    }

    result += str[i];
    i++;
  }

  return result;
}

/**
 * 在非代码围栏片段中做块级 MDX 清理与转换。
 */
function preprocessZhihuNonCode(segment, ctx) {
  // 先保护单行反引号行内代码 `...`，防止正文提及 `<Columns>`、`{/* truncate */}` 时被误删
  const inlineCodeStash = [];
  let text = segment.replace(/(`+)([^`\n]+?)\1/g, (m) => {
    const idx = inlineCodeStash.length;
    inlineCodeStash.push(m);
    return `\u0000INLINECODE_${idx}\u0000`;
  });

  // 1. 移除 MDX import / export 语句（含多行 import）
  text = text.replace(
    /^import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"]\s*;?[ \t]*$/gm,
    ""
  );
  text = text.replace(/^export\s+(?:default|const|let|var|function)\s+.*$/gm, "");

  // 2. 移除 truncate 与 MDX 注释
  text = text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  text = text.replace(/<!--\s*truncate\s*-->/gi, "");

  // 3. <HeroImage ... /> -> 标准 Markdown 图片
  text = text.replace(/<HeroImage\b([^>]*?)\/>/gi, (_, attrs) => {
    const props = parseTagAttrs(attrs);
    const rawSrc =
      props.src || (props.name ? `${HERO_CDN_PREFIX}${props.name}` : "");
    const alt = props.alt || "";
    if (!rawSrc || ctx.includeHero === false) return "";
    const resolved = resolveImageUrl(rawSrc, ctx);
    return `\n![${alt}](${resolved})\n`;
  });

  // 4. Notion 分栏标签垂直平铺（仅匹配独立行或真实块级标签）
  text = text.replace(/^[ \t]*<\/?Columns\b[^>]*>[ \t]*$/gim, "\n");
  text = text.replace(/^[ \t]*<\/?Column\b[^>]*>[ \t]*$/gim, "\n");

  // 5. <Figure caption="..."><img></Figure> -> 标准 Markdown 图片（caption 写入 alt，知乎会自动显示为图注）
  text = text.replace(
    /<Figure\b([^>]*)>([\s\S]*?)<\/Figure>/gi,
    (_, attrs, inner) => {
      const props = parseTagAttrs(attrs);
      const caption = props.caption || "";
      const imgMatch = inner.match(/<img\b([^>]*?)\/?>/i);
      if (imgMatch) {
        const imgProps = parseTagAttrs(imgMatch[1]);
        const url = resolveImageUrl(imgProps.src || "", ctx);
        const alt = caption || imgProps.alt || "";
        return `\n![${alt}](${url})\n`;
      }
      return inner;
    }
  );

  // 6. <p>\n<img .../>\n</p> 或 <p><img .../></p> -> 标准 Markdown 图片
  text = text.replace(
    /<p>\s*<img\b([^>]*?)\/?>\s*<\/p>/gi,
    (_, attrs) => {
      const props = parseTagAttrs(attrs);
      if (!props.src) return "";
      const url = resolveImageUrl(props.src, ctx);
      return `\n![${props.alt || ""}](${url})\n`;
    }
  );

  // 7. <iframe> / <video> -> 标准引用链接提示
  text = text.replace(
    /<(iframe|video)\b([^>]*)>[\s\S]*?<\/\1>|<(iframe|video)\b([^>]*)\/>/gi,
    (_, tag1, attrs1, tag2, attrs2) => {
      const tag = (tag1 || tag2 || "media").toLowerCase();
      const attrs = attrs1 || attrs2 || "";
      const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      const label = tag === "video" ? "视频内容" : "嵌入内容";
      if (srcMatch) {
        const resolved = resolveLinkUrl(srcMatch[1] || srcMatch[2], ctx);
        return `\n> 🎬 ${label}：[点击查看](${resolved})\n`;
      }
      return `\n> 🎬 ${label}（知乎 Markdown 不支持直接嵌入 ${tag}）\n`;
    }
  );

  // 8. 独立自定义交互 JSX 组件（如 <CodexChromeInfobarDemo />）记录锚点供自动截图，写入占位标记
  text = text.replace(
    /^[ \t]*<([A-Z][A-Za-z0-9]*)\b[^>]*?\/>[ \t]*$/gm,
    (fullMatch, tagName, offset, fullStr) => {
      if (["HeroImage", "Red", "Figure", "Columns", "Column"].includes(tagName)) {
        return fullMatch;
      }
      const beforeChunk = fullStr.slice(Math.max(0, offset - 500), offset);
      const beforeLines = beforeChunk
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !/^<br\s*\/?>$/i.test(l) && !/^<!--/.test(l));
      const rawAnchor = beforeLines[beforeLines.length - 1] || "";
      const anchorBefore = rawAnchor
        .replace(/\u0000INLINECODE_(\d+)\u0000/g, (_, idx) => inlineCodeStash[Number(idx)] || "")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/[`*_~#]/g, "")
        .replace(/<[^>]+>/g, "")
        .trim();

      const compId = `comp-${ctx.pendingComponents.length + 1}`;
      ctx.pendingComponents.push({
        id: compId,
        name: tagName,
        anchorBefore,
      });
      ctx.stats.customComponents.push(tagName);

      if (!ctx.captureEnabled) {
        ctx.warnings.push(
          `检测到自定义交互组件 <${tagName} />，已转为占位提示（移除 --no-capture 可自动截图上传）`
        );
      }
      return `\n<!-- WX_COMPONENT:${compId}:${tagName} -->\n`;
    }
  );

  // 9. 移除独立的 <br> / <br /> 换行标签（知乎导入 Markdown 不需要手写 <br />）
  text = text.replace(/^[ \t]*<br\s*\/?>[ \t]*$/gim, "");

  // 还原行内代码片段
  text = text.replace(
    /\u0000INLINECODE_(\d+)\u0000/g,
    (_, idx) => inlineCodeStash[Number(idx)] || ""
  );

  return text;
}

/**
 * 将块级 Docusaurus Admonitions（:::info / :::tip ... :::）和 <details> 转为知乎兼容的标准 Markdown，
 * 并清理代码围栏 meta 与转换全部行内相对链接/图片。
 */
function convertMarkdownToZhihu(rawContent, ctx) {
  const { frontmatter, body } = parseFrontmatter(rawContent);
  const lines = body.replace(/\r\n/g, "\n").split("\n");

  // 第一阶段：按围栏代码块切分，安全执行非代码区域的 MDX 预处理
  const segments = [];
  let buf = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  const flushSeg = (isCode) => {
    if (buf.length > 0) {
      segments.push({ isCode, text: buf.join("\n") });
      buf = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const fh = parseFenceHeader(trimmed);
      if (fh) {
        flushSeg(false);
        inFence = true;
        fenceChar = fh.marker[0];
        fenceLen = fh.marker.length;
        buf.push(line);
        continue;
      }
      buf.push(line);
    } else {
      buf.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        flushSeg(true);
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  flushSeg(inFence);

  const preprocessed = segments
    .map((seg) => (seg.isCode ? seg.text : preprocessZhihuNonCode(seg.text, ctx)))
    .join("\n");

  // 第二阶段：先扫描正文（代码块之外）的最小标题级别，用于映射到知乎仅支持的 H1 / H2
  const pLines = preprocessed.split("\n");
  const minHeadingLevel = detectMinHeadingLevel(pLines);

  // 第三阶段：逐行处理 Admonitions、details、标题重映射、代码围栏 meta、行内链接/图片与空行整理
  const out = [];
  let i = 0;
  inFence = false;
  fenceChar = "";
  fenceLen = 0;

  while (i < pLines.length) {
    const line = pLines[i];
    const trimmed = line.trim();

    // 代码块围栏处理
    if (!inFence) {
      const fh = parseFenceHeader(trimmed);
      if (fh) {
        inFence = true;
        fenceChar = fh.marker[0];
        fenceLen = fh.marker.length;
        if (fh.title) {
          out.push(`**${fh.title}**`);
          out.push("");
        }
        out.push(`${fh.marker}${fh.lang}`);
        i++;
        continue;
      }
    } else {
      out.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
      i++;
      continue;
    }

    // Docusaurus Admonition: :::info / :::tip / :::note / :::warning / :::caution / :::danger
    const admMatch = trimmed.match(
      /^(:{3,})(info|tip|note|warning|caution|danger)(?:\[([^\]]*)\]|[ \t]+(.*))?$/i
    );
    if (admMatch) {
      const colons = admMatch[1].length;
      const kind = admMatch[2].toLowerCase();
      const meta = ADMONITION_META[kind] || ADMONITION_META.info;
      const customTitle = (admMatch[3] || admMatch[4] || "").trim();
      const title = customTitle || meta.defaultTitle;

      const innerLines = [];
      let depth = 1;
      i++;
      while (i < pLines.length) {
        const cur = pLines[i].trim();
        const nestedOpen = cur.match(
          /^(:{3,})(?:info|tip|note|warning|caution|danger)\b/i
        );
        const closeMatch = cur.match(/^(:{3,})$/);
        if (nestedOpen && nestedOpen[1].length >= colons) {
          depth++;
          innerLines.push(pLines[i]);
        } else if (closeMatch && closeMatch[1].length >= colons) {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
          innerLines.push(pLines[i]);
        } else {
          innerLines.push(pLines[i]);
        }
        i++;
      }

      // 递归转换内部链接、图片及可能嵌套的语法
      const renderedInner = convertInnerLinesForZhihu(innerLines, ctx);
      out.push("");
      out.push(`> ${meta.icon} **${title}**`);
      if (renderedInner.length > 0) {
        out.push(">");
        for (const innerLine of renderedInner) {
          out.push(innerLine.trim() ? `> ${innerLine}` : ">");
        }
      }
      out.push("");
      continue;
    }

    // <details><summary>...</summary>...</details> -> 展开为带加粗标题的标准 Markdown
    if (/^<details\b[^>]*>/i.test(trimmed)) {
      let rest = trimmed.replace(/^<details\b[^>]*>/i, "").trim();
      let summary = "";
      const detailInner = [];

      if (/<summary\b[^>]*>([\s\S]*?)<\/summary>/i.test(rest)) {
        const sm = rest.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        summary = sm[1].trim();
        rest = rest.replace(sm[0], "").trim();
      } else if (
        i + 1 < pLines.length &&
        /<summary\b[^>]*>([\s\S]*?)<\/summary>/i.test(pLines[i + 1])
      ) {
        const sm = pLines[i + 1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        summary = sm[1].trim();
        i++;
      }

      if (rest) {
        if (/<\/details>/i.test(rest)) {
          const before = rest.replace(/<\/details>\s*$/i, "").trim();
          if (before) detailInner.push(before);
          i++;
        } else {
          detailInner.push(rest);
          i++;
          while (i < pLines.length) {
            if (/^<\/details>\s*$/i.test(pLines[i].trim())) {
              i++;
              break;
            }
            detailInner.push(pLines[i]);
            i++;
          }
        }
      } else {
        i++;
        while (i < pLines.length) {
          if (/^<\/details>\s*$/i.test(pLines[i].trim())) {
            i++;
            break;
          }
          detailInner.push(pLines[i]);
          i++;
        }
      }

      const renderedDetail = convertInnerLinesForZhihu(detailInner, ctx);
      out.push("");
      if (summary) {
        out.push(`**▸ ${summary}**`);
        out.push("");
      }
      out.push(...renderedDetail);
      out.push("");
      continue;
    }

    // 清理空标题行（如 "#### "）
    if (/^#{1,6}[ \t]*$/.test(trimmed)) {
      i++;
      continue;
    }

    // 标题重映射：知乎仅支持 H1 (#) 和 H2 (##)，更深层级统一转为加粗文本
    const headingMatch = trimmed.match(/^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1].length;
      const rawTitle = transformOutsideInlineCode(
        headingMatch[2].trim(),
        (chunk) => rewriteLinksAndImagesInText(chunk, ctx)
      );
      const mappedLevel = rawLevel - minHeadingLevel + 1;
      if (mappedLevel <= 1) {
        out.push(`# ${rawTitle}`);
      } else if (mappedLevel === 2) {
        out.push(`## ${rawTitle}`);
      } else {
        // 已是加粗则不重复套 **
        const cleanTitle = rawTitle.replace(/^\*\*([\s\S]+)\*\*$/, "$1");
        out.push(`**${cleanTitle}**`);
      }
      i++;
      continue;
    }

    // 普通行：转换行内相对链接/图片/HTML标签
    out.push(
      transformOutsideInlineCode(line, (chunk) =>
        rewriteLinksAndImagesInText(chunk, ctx)
      )
    );
    i++;
  }

  // 合并围栏代码块之外的连续多空行为单个空行
  const cleaned = collapseBlankLinesOutsideFences(out).join("\n").trim() + "\n";

  return {
    frontmatter,
    markdown: cleaned,
  };
}

function detectMinHeadingLevel(lines) {
  let minLevel = Infinity;
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inFence) {
      const fh = parseFenceHeader(trimmed);
      if (fh) {
        inFence = true;
        fenceChar = fh.marker[0];
        fenceLen = fh.marker.length;
        continue;
      }
      const hm = trimmed.match(/^(#{1,6})[ \t]+/);
      if (hm) {
        const lvl = hm[1].length;
        if (lvl < minLevel) minLevel = lvl;
      }
    } else if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
      inFence = false;
      fenceChar = "";
      fenceLen = 0;
    }
  }

  return Number.isFinite(minLevel) ? minLevel : 1;
}

function convertInnerLinesForZhihu(innerLines, ctx) {
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (const line of innerLines) {
    const trimmed = line.trim();
    if (!inFence) {
      const fh = parseFenceHeader(trimmed);
      if (fh) {
        inFence = true;
        fenceChar = fh.marker[0];
        fenceLen = fh.marker.length;
        if (fh.title) {
          out.push(`**${fh.title}**`);
          out.push("");
        }
        out.push(`${fh.marker}${fh.lang}`);
        continue;
      }
      out.push(
        transformOutsideInlineCode(line, (chunk) =>
          rewriteLinksAndImagesInText(chunk, ctx)
        )
      );
    } else {
      out.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }

  // 去除首尾空行
  while (out.length > 0 && !out[0].trim()) out.shift();
  while (out.length > 0 && !out[out.length - 1].trim()) out.pop();
  return out;
}

function collapseBlankLinesOutsideFences(lines) {
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let blankRun = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inFence) {
      const fh = parseFenceHeader(trimmed);
      if (fh) {
        inFence = true;
        fenceChar = fh.marker[0];
        fenceLen = fh.marker.length;
        blankRun = 0;
        out.push(line);
        continue;
      }
      if (!trimmed) {
        blankRun++;
        if (blankRun <= 1) out.push("");
      } else {
        blankRun = 0;
        out.push(line);
      }
    } else {
      out.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  return out;
}

/**
 * 将未被自动截图替换的组件占位标记替换为知乎可读的引用提示。
 */
function finalizeZhihuComponentPlaceholders(markdown) {
  return markdown.replace(
    /<!--\s*WX_COMPONENT:[^:]+:([^\s]+)\s*-->/g,
    (_, name) => `> 🖼️ 交互演示组件 **${name}**（知乎不支持交互组件，请在此处替换为截图）`
  );
}

module.exports = {
  convertMarkdownToZhihu,
  finalizeZhihuComponentPlaceholders,
};
