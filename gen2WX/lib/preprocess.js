const matter = require("gray-matter");
const { HERO_CDN_PREFIX } = require("./paths");

function parseFrontmatter(raw) {
  const cleaned = String(raw || "").replace(/^\uFEFF/, "");
  const parsed = matter(cleaned);
  return {
    frontmatter: parsed.data || {},
    body: parsed.content || "",
  };
}

function parseTagAttrs(attrStr) {
  const props = {};
  if (!attrStr) return props;
  for (const m of attrStr.matchAll(
    /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/g
  )) {
    props[m[1]] =
      m[2] !== undefined
        ? m[2]
        : m[3] !== undefined
          ? m[3]
          : (m[4] || "").trim().replace(/^['"]|['"]$/g, "");
  }
  return props;
}

/**
 * 按围栏代码块切分文本，防止 MDX 预处理误修改代码块内部内容。
 */
function splitByCodeFences(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const segments = [];
  let buffer = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  const flush = (isCode) => {
    if (buffer.length > 0) {
      segments.push({ isCode, text: buffer.join("\n") });
      buffer = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        flush(false);
        inFence = true;
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        buffer.push(line);
        continue;
      }
      buffer.push(line);
    } else {
      buffer.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        flush(true);
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  flush(inFence);
  return segments;
}

function escapeHtmlAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * 将 <details><summary>...</summary>...</details> 转为自定义容器，
 * 以便 markdown-it-container 正常解析内部嵌套的代码块与 Markdown 语法。
 * （需要跨代码块匹配，因此在整篇正文层面先处理 details 边界标签）
 */
function rewriteDetailsBlocks(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let inDetails = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inFence) {
      const openFence = trimmed.match(/^(`{3,}|~{3,})/);
      if (openFence) {
        inFence = true;
        fenceChar = openFence[1][0];
        fenceLen = openFence[1].length;
        out.push(line);
        continue;
      }
    } else {
      out.push(line);
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }

    if (!inDetails && /^<details\b[^>]*>/i.test(trimmed)) {
      inDetails = true;
      let rest = trimmed.replace(/^<details\b[^>]*>/i, "").trim();
      let summary = "";

      if (/<summary\b[^>]*>([\s\S]*?)<\/summary>/i.test(rest)) {
        const sm = rest.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        summary = sm[1].trim();
        rest = rest.replace(sm[0], "").trim();
      } else if (
        i + 1 < lines.length &&
        /<summary\b[^>]*>([\s\S]*?)<\/summary>/i.test(lines[i + 1])
      ) {
        const sm = lines[i + 1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        summary = sm[1].trim();
        i++;
      }

      out.push("");
      out.push(`::::::wx-details ${summary}`);
      out.push("");
      if (rest) {
        if (/<\/details>/i.test(rest)) {
          const before = rest.replace(/<\/details>\s*$/i, "").trim();
          if (before) out.push(before);
          out.push("");
          out.push("::::::");
          out.push("");
          inDetails = false;
        } else {
          out.push(rest);
        }
      }
      continue;
    }

    if (inDetails && /^<\/details>\s*$/i.test(trimmed)) {
      out.push("");
      out.push("::::::");
      out.push("");
      inDetails = false;
      continue;
    }

    out.push(line);
  }

  return out.join("\n");
}

function preprocessNonCodeSegment(segment, ctx) {
  // 保护单行反引号行内代码 `...`，防止提及 `<Columns>`、`{/* truncate */}` 时被误删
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

  // 2. 移除 truncate 标记与 MDX 注释
  text = text.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  text = text.replace(/<!--\s*truncate\s*-->/gi, "");

  // 3. <HeroImage ... /> -> 标准 Markdown 图片（支持 --no-hero 跳过）
  text = text.replace(/<HeroImage\b([^>]*?)\/>/gi, (_, attrs) => {
    const props = parseTagAttrs(attrs);
    const src = props.src || (props.name ? `${HERO_CDN_PREFIX}${props.name}` : "");
    const alt = props.alt || "";
    if (!src || ctx.includeHero === false) return "";
    return `\n![${alt}](${src})\n`;
  });

  // 4. Notion 导出分栏标签在微信单栏中垂直平铺
  text = text.replace(/^[ \t]*<\/?Columns\b[^>]*>[ \t]*$/gim, "\n");
  text = text.replace(/^[ \t]*<\/?Column\b[^>]*>[ \t]*$/gim, "\n");

  // 5. <Figure caption="..."><img></Figure> -> Markdown 图片 + title 作为图注
  text = text.replace(
    /<Figure\b([^>]*)>([\s\S]*?)<\/Figure>/gi,
    (_, attrs, inner) => {
      const props = parseTagAttrs(attrs);
      const caption = props.caption || "";
      const imgMatch = inner.match(/<img\b([^>]*?)\/?>/i);
      if (imgMatch) {
        const imgProps = parseTagAttrs(imgMatch[1]);
        const src = imgProps.src || "";
        const alt = caption || imgProps.alt || "";
        const titlePart = caption ? ` "${caption.replace(/"/g, '\\"')}"` : "";
        return `\n![${alt}](${src}${titlePart})\n`;
      }
      return inner;
    }
  );

  // 6. <Red>...</Red> -> 带 class 的 span（由 theme.css 内联红色）
  text = text.replace(/<Red>([\s\S]*?)<\/Red>/g, '<span class="wx-red">$1</span>');

  // 7. 独立 HTML <p><img .../></p> 或 <img .../> 统一转为标准 Markdown 图片，以便统一解析路径和 figure 样式
  text = text.replace(
    /^[ \t]*<p>\s*<img\b([^>]*?)\/?>\s*<\/p>[ \t]*$/gim,
    (_, attrs) => htmlImgToMd(attrs)
  );
  text = text.replace(/^[ \t]*<img\b([^>]*?)\/?>[ \t]*$/gim, (_, attrs) =>
    htmlImgToMd(attrs)
  );

  // 8. 独立自定义交互 JSX 组件（如 <CodexChromeInfobarDemo />）记录锚点信息供自动截图，并生成占位块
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
          `检测到自定义交互组件 <${tagName} />，已生成占位提示块（建议在公众号中替换为截图，或移除 --no-capture 开启自动截图）`
        );
      }
      return `\n<section class="wx-placeholder" data-wx-component-id="${compId}">🖼️ 交互演示组件 <strong>&lt;${escapeHtmlAttr(tagName)} /&gt;</strong>（微信公众号不支持交互组件，请在此处替换为截图）</section>\n`;
    }
  );

  // 还原行内代码片段
  text = text.replace(
    /\u0000INLINECODE_(\d+)\u0000/g,
    (_, idx) => inlineCodeStash[Number(idx)] || ""
  );

  return text;
}

function htmlImgToMd(attrs) {
  const props = parseTagAttrs(attrs);
  if (!props.src) return "";
  const alt = props.alt || "";
  const widthMeta = props.width ? ` wx-width="${escapeHtmlAttr(props.width)}"` : "";
  if (widthMeta) {
    return `\n<figure><img src="${escapeHtmlAttr(props.src)}" alt="${escapeHtmlAttr(alt)}"${widthMeta} /></figure>\n`;
  }
  return `\n![${alt}](${props.src})\n`;
}

function preprocessMarkdown(rawContent, ctx) {
  const { frontmatter, body } = parseFrontmatter(rawContent);
  const withDetails = rewriteDetailsBlocks(body);
  const segments = splitByCodeFences(withDetails);
  const markdown = segments
    .map((seg) => (seg.isCode ? seg.text : preprocessNonCodeSegment(seg.text, ctx)))
    .join("\n");

  return { frontmatter, markdown };
}

module.exports = {
  parseFrontmatter,
  parseTagAttrs,
  preprocessMarkdown,
};
