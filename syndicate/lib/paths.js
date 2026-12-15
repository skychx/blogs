const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_BASE_URL = "https://supercodepower.com";
const HERO_CDN_PREFIX = "https://image-1255652541.file.myqcloud.com/uPic/";

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * 扫描 build/assets/images 目录，按文件大小和 sha256 建立索引，
 * 用于将 static 下的原始图片精确映射到 webpack 构建后的带 hash 文件名。
 */
function buildAssetsIndex(buildDir) {
  const assetsDir = path.join(buildDir, "assets", "images");
  const bySize = new Map();

  if (!fs.existsSync(assetsDir)) {
    return { assetsDir, exists: false, bySize };
  }

  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(assetsDir, entry.name);
    const stat = fs.statSync(fullPath);
    if (!bySize.has(stat.size)) {
      bySize.set(stat.size, []);
    }
    bySize.get(stat.size).push({
      filename: entry.name,
      fullPath,
      sha256: null,
    });
  }

  return { assetsDir, exists: true, bySize };
}

function findHashedAsset(localFilePath, assetsIndex) {
  if (!assetsIndex || !assetsIndex.exists || !fs.existsSync(localFilePath)) {
    return null;
  }

  const stat = fs.statSync(localFilePath);
  const candidates = assetsIndex.bySize.get(stat.size);
  if (!candidates || candidates.length === 0) {
    return null;
  }

  const sourceHash = sha256File(localFilePath);
  for (const item of candidates) {
    if (!item.sha256) {
      item.sha256 = sha256File(item.fullPath);
    }
    if (item.sha256 === sourceHash) {
      return item.filename;
    }
  }

  return null;
}

function splitUrlSuffix(rawUrl) {
  const match = rawUrl.match(/^([^?#]+)([?#].*)?$/);
  return {
    pathname: match ? match[1] : rawUrl,
    suffix: match && match[2] ? match[2] : "",
  };
}

function stripAngleBrackets(url) {
  const trimmed = String(url || "").trim();
  if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isProtocolUrl(url) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
}

function isWeChatUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (parsed.hostname === "mp.weixin.qq.com" ||
        parsed.hostname.endsWith(".weixin.qq.com"))
    );
  } catch {
    return false;
  }
}

/**
 * 计算当前文档在 Docusaurus 站点上的路由目录和文章完整 URL。
 * - blog/* (routeBasePath: "/") -> 路由目录 "/"，文章 URL "/<slug>"
 * - docs/<subpath>/* (routeBasePath: "/docs") -> 路由目录 "/docs/<subpath>/"
 */
function computeSiteRoute(inputPath, projectRoot, frontmatter, baseUrl) {
  const rel = path
    .relative(projectRoot, inputPath)
    .split(path.sep)
    .join("/");

  const cleanBase = baseUrl.replace(/\/+$/, "");
  const slugFromFm =
    frontmatter && frontmatter.slug ? String(frontmatter.slug).trim() : "";

  // blog 目录（docusaurus.config.js 中 routeBasePath: "/"）
  if (rel.startsWith("blog/") || rel.startsWith("exported/")) {
    let pagePath = "";
    if (slugFromFm) {
      pagePath = slugFromFm.startsWith("/") ? slugFromFm : `/${slugFromFm}`;
    } else {
      const baseName = path.basename(inputPath).replace(/\.(mdx?|MDX?)$/, "");
      const dateMatch = baseName.match(/^(\d{4})-(\d{2})-(\d{2})-(.+)$/);
      if (dateMatch) {
        pagePath = `/${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]}/${dateMatch[4]}`;
      } else {
        pagePath = `/${baseName}`;
      }
    }
    return {
      routeDir: "/",
      pagePath,
      pageUrl: `${cleanBase}${pagePath}`,
    };
  }

  // docs 目录（默认 routeBasePath: "/docs"）
  if (rel.startsWith("docs/")) {
    const docRel = rel.replace(/\.(mdx?|MDX?)$/, "");
    const dirPart = path.posix.dirname(docRel);
    const routeDir = dirPart === "." ? "/docs/" : `/${dirPart}/`;
    const pagePath = slugFromFm
      ? slugFromFm.startsWith("/")
        ? slugFromFm
        : path.posix.join(routeDir, slugFromFm)
      : `/${docRel}`;
    return {
      routeDir,
      pagePath,
      pageUrl: `${cleanBase}${pagePath}`,
    };
  }

  // 其他位置兜底
  const pagePath = slugFromFm
    ? slugFromFm.startsWith("/")
      ? slugFromFm
      : `/${slugFromFm}`
    : "";
  return {
    routeDir: "/",
    pagePath,
    pageUrl: pagePath ? `${cleanBase}${pagePath}` : cleanBase,
  };
}

/**
 * 解析图片 URL：将站内相对路径转换为完整的线上绝对 URL。
 */
function resolveImageUrl(rawUrl, ctx) {
  const trimmed = stripAngleBrackets(rawUrl);
  if (!trimmed) return "";

  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }

  if (/^(?:https?:|data:)/i.test(trimmed)) {
    return trimmed;
  }

  const { pathname, suffix } = splitUrlSuffix(trimmed);
  let decodedPathname = pathname;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    // 保持原样
  }

  let localFilePath = null;
  if (decodedPathname.startsWith("/")) {
    localFilePath = path.join(ctx.staticDir, decodedPathname.slice(1));
  } else {
    localFilePath = path.resolve(ctx.inputDir, decodedPathname);
  }

  // 1. 优先匹配 build/assets/images/<name>-<hash>.<ext>
  if (ctx.useAssetsHash && localFilePath && ctx.assetsIndex) {
    const hashedFilename = findHashedAsset(localFilePath, ctx.assetsIndex);
    if (hashedFilename) {
      const encodedName = encodeURIComponent(hashedFilename);
      const url = `${ctx.baseUrl}/assets/images/${encodedName}${suffix}`;
      ctx.stats.imagesResolved.push({
        from: trimmed,
        to: url,
        source: "build/assets/images",
      });
      return url;
    }
  }

  // 2. /img/... 等 static 绝对路径直接拼接站点域名
  if (pathname.startsWith("/")) {
    if (localFilePath && !fs.existsSync(localFilePath)) {
      ctx.warnings.push(`未找到本地图片文件: ${trimmed} (${localFilePath})`);
    }
    const url = `${ctx.baseUrl}${pathname}${suffix}`;
    ctx.stats.imagesResolved.push({
      from: trimmed,
      to: url,
      source: "static-path",
    });
    return url;
  }

  // 3. 相对路径落在 static 目录下
  if (localFilePath && localFilePath.startsWith(ctx.staticDir + path.sep)) {
    const relFromStatic =
      "/" +
      path.relative(ctx.staticDir, localFilePath).split(path.sep).join("/");
    const url = `${ctx.baseUrl}${relFromStatic}${suffix}`;
    ctx.stats.imagesResolved.push({
      from: trimmed,
      to: url,
      source: "static-relative",
    });
    return url;
  }

  // 4. 兜底拼接站点路由
  const joined = path.posix.normalize(
    path.posix.join(ctx.route.routeDir || "/", pathname)
  );
  const url = `${ctx.baseUrl}${joined.startsWith("/") ? "" : "/"}${joined}${suffix}`;
  ctx.warnings.push(`未能从本地定位相对图片路径，已按站点路径拼接: ${trimmed} -> ${url}`);
  ctx.stats.imagesResolved.push({
    from: trimmed,
    to: url,
    source: "route-fallback",
  });
  return url;
}

/**
 * 解析链接 URL：将站内相对路径、#锚点等转换为完整绝对 URL。
 */
function resolveLinkUrl(rawUrl, ctx) {
  const trimmed = stripAngleBrackets(rawUrl);
  if (!trimmed) return "";

  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }

  if (isProtocolUrl(trimmed)) {
    return trimmed;
  }

  // 页内锚点 #xxx -> 转为原文完整链接 + 锚点（微信不支持页内锚点跳转）
  if (trimmed.startsWith("#")) {
    const url = `${ctx.route.pageUrl}${trimmed}`;
    ctx.stats.linksResolved.push({ from: trimmed, to: url, kind: "anchor" });
    return url;
  }

  const { pathname, suffix } = splitUrlSuffix(trimmed);

  // 站内绝对路径 /docs/... 或 /codex-...
  if (pathname.startsWith("/")) {
    const cleanPath = pathname.replace(/\.(mdx?|MDX?)$/, "");
    const url = `${ctx.baseUrl}${cleanPath}${suffix}`;
    ctx.stats.linksResolved.push({ from: trimmed, to: url, kind: "root-relative" });
    return url;
  }

  // 相对路径 ./xxx、../docs/xxx 等
  const normalized = path.posix.normalize(
    path.posix.join(ctx.route.routeDir || "/", pathname)
  );
  const cleanPath = normalized
    .replace(/^(?:\.\.\/)+/, "/")
    .replace(/\.(mdx?|MDX?)$/, "");
  const leadingSlash = cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`;
  const url = `${ctx.baseUrl}${leadingSlash}${suffix}`;
  ctx.stats.linksResolved.push({ from: trimmed, to: url, kind: "relative" });
  return url;
}

/**
 * 解析 YouTube 嵌入或观看链接，返回 { videoId, watchUrl }；非 YouTube 返回 null。
 */
function parseYouTubeUrl(rawUrl) {
  if (!rawUrl) return null;
  const cleaned = String(rawUrl).replace(/&amp;/g, "&").trim();
  let parsed;
  try {
    parsed = new URL(cleaned.startsWith("//") ? `https:${cleaned}` : cleaned);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  let videoId = null;
  if (host === "youtu.be") {
    videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0];
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    if (parsed.pathname.startsWith("/embed/")) {
      videoId = parsed.pathname.slice("/embed/".length).split("/")[0];
    } else if (parsed.pathname.startsWith("/shorts/")) {
      videoId = parsed.pathname.slice("/shorts/".length).split("/")[0];
    } else if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v");
    }
  }
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
  const start = parsed.searchParams.get("start") || parsed.searchParams.get("t");
  const startSec = start ? String(start).replace(/s$/i, "") : "";
  const watchUrl =
    startSec && /^\d+$/.test(startSec)
      ? `https://www.youtube.com/watch?v=${videoId}&t=${startSec}s`
      : `https://www.youtube.com/watch?v=${videoId}`;
  return { videoId, watchUrl };
}

module.exports = {
  DEFAULT_BASE_URL,
  HERO_CDN_PREFIX,
  buildAssetsIndex,
  computeSiteRoute,
  resolveImageUrl,
  resolveLinkUrl,
  isWeChatUrl,
  stripAngleBrackets,
  parseYouTubeUrl,
};
