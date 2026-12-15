const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { captureAllMedia } = require("./capture");
const { compressImagesWithTinyPng } = require("./tinypng");
const { getCosConfig, uploadFileToCos } = require("./cos");

const CACHE_FILE = path.resolve(__dirname, "..", ".cache", "media-cache.json");

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function loadMediaCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    }
  } catch {
    // 损坏缓存忽略重建
  }
  return {};
}

function saveMediaCache(cache) {
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
}

function sanitizeSlug(str) {
  return String(str || "asset")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * 从渲染后的 HTML 中提取需要光栅化的 .svg 图片地址。
 */
function extractSvgCandidates(content, ctx) {
  const seen = new Set();
  const items = [];
  const regex = /<img\b[^>]*?\bsrc\s*=\s*"([^"]+\.svg(?:[?#][^"]*)?)"/gi;

  for (const m of content.matchAll(regex)) {
    const resolvedUrl = m[1];
    if (seen.has(resolvedUrl)) continue;
    seen.add(resolvedUrl);

    // 尝试映射回本地 static/ 下的 SVG 源文件（避免走外网请求）
    let localPath = null;
    try {
      const parsed = new URL(resolvedUrl);
      const decodedPathname = decodeURIComponent(parsed.pathname);
      if (parsed.origin === ctx.baseUrl) {
        const candidate = path.join(ctx.staticDir, decodedPathname.replace(/^\/+/, ""));
        if (fs.existsSync(candidate)) {
          localPath = candidate;
        }
      }
    } catch {
      // 忽略非法 URL
    }

    const baseName = path
      .basename(resolvedUrl.split(/[?#]/)[0], ".svg")
      .replace(/[^a-zA-Z0-9_-]+/g, "-");

    items.push({
      key: resolvedUrl,
      name: `svg-${baseName || items.length + 1}`,
      resolvedUrl,
      localPath,
    });
  }
  return items;
}

/**
 * 从知乎 HTML 中提取包含图片的 <table>，用于自动渲染为高清左右并排合成图
 * （知乎编辑器的原生表格不支持放图片，且不支持 CSS 多栏并排）。
 */
function extractZhihuImageTables(content) {
  const items = [];
  const seen = new Set();
  const tableRegex = /<table\b[^>]*>[\s\S]*?<\/table>/gi;

  for (const m of content.matchAll(tableRegex)) {
    const tableHtml = m[0];
    if (!/<img\b/i.test(tableHtml)) continue;
    if (seen.has(tableHtml)) continue;
    seen.add(tableHtml);

    // 提取表格内的超链接，合成图下方补充可点击链接
    const links = [];
    const seenHref = new Set();
    for (const am of tableHtml.matchAll(
      /<a\b[^>]*\bhref\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
    )) {
      const href = am[1];
      const text = am[2].replace(/<[^>]+>/g, "").trim();
      if (!href || !text || seenHref.has(href)) continue;
      seenHref.add(href);
      links.push({ href, text });
    }

    items.push({
      key: tableHtml,
      name: `table-${items.length + 1}`,
      html: tableHtml,
      links,
      ext: "jpg",
    });
  }
  return items;
}

/**
 * 自动截图 -> TinyPNG 压缩 -> 腾讯云 COS 图床上传完整流水线。
 * 按截图原始图片的 SHA-256 做本地缓存，避免重复消耗 TinyPNG 额度与重复上传。
 */
async function processCapturedMedia(content, ctx, options = {}) {
  const format = options.format || "html";
  const captureComponents = options.captureComponents !== false;
  const captureSvg = options.captureSvg !== false;
  const captureImageTables =
    format === "zhihu-html" && options.captureImageTables !== false;
  const enableCompress = options.compress !== false;
  const enableUpload = options.upload !== false;
  const refreshCache = Boolean(options.refreshCache);

  const components = captureComponents ? ctx.pendingComponents || [] : [];
  const svgItems = captureSvg ? extractSvgCandidates(content, ctx) : [];
  const imageTables = captureImageTables
    ? extractZhihuImageTables(content)
    : [];
  const videoItems = options.captureVideos !== false ? ctx.pendingVideos || [] : [];

  if (
    components.length === 0 &&
    svgItems.length === 0 &&
    imageTables.length === 0 &&
    videoItems.length === 0
  ) {
    return {
      html: content,
      content,
      captured: [],
      tinyPngSummary: null,
    };
  }

  const assetsOutDir = path.resolve(__dirname, "..", "output", "assets");
  fs.mkdirSync(assetsOutDir, { recursive: true });

  const { componentCaptures, svgCaptures, imageTableCaptures, videoCaptures } =
    await captureAllMedia({
      buildDir: ctx.buildDir,
      staticDir: ctx.staticDir,
      baseUrl: ctx.baseUrl,
      pagePath: ctx.route.pagePath,
      components,
      svgItems,
      imageTables,
      videoItems,
      scale: options.scale || 2,
      referer: `${ctx.baseUrl}/`,
    });

  const slug = sanitizeSlug(
    (ctx.route.pagePath || "").replace(/^\/+/, "").replace(/\//g, "-")
  );

  const cache = loadMediaCache();
  const itemsToProcess = [];

  for (const comp of components) {
    const cap = componentCaptures.get(comp.id);
    if (!cap) {
      ctx.warnings.push(
        `未能自动定位交互组件 <${comp.name} /> 的渲染节点，已保留占位提示块`
      );
      continue;
    }
    itemsToProcess.push({
      kind: "component",
      id: comp.id,
      name: comp.name,
      buffer: cap.buffer,
      width: cap.width,
      height: cap.height,
    });
  }

  for (const svg of svgItems) {
    const cap = svgCaptures.get(svg.key);
    if (!cap) {
      ctx.warnings.push(`未能自动渲染 SVG 图片 ${svg.resolvedUrl}，保留原始地址`);
      continue;
    }
    itemsToProcess.push({
      kind: "svg",
      key: svg.key,
      name: svg.name,
      buffer: cap.buffer,
      width: cap.width,
      height: cap.height,
    });
  }

  for (const tbl of imageTables) {
    const cap = imageTableCaptures.get(tbl.key);
    if (!cap) {
      ctx.warnings.push(`未能自动合成知乎含图表格 ${tbl.name}，保留原表格`);
      continue;
    }
    itemsToProcess.push({
      kind: "image-table",
      key: tbl.key,
      name: tbl.name,
      links: tbl.links || [],
      ext: tbl.ext || "jpg",
      buffer: cap.buffer,
      width: cap.width,
      height: cap.height,
    });
  }

  for (const vid of videoItems) {
    const cap = videoCaptures.get(vid.id);
    if (!cap) {
      ctx.warnings.push(`未能抓取视频封面 ${vid.watchUrl}，保留原始提示`);
      continue;
    }
    itemsToProcess.push({
      kind: "video-cover",
      id: vid.id,
      name: cap.name,
      title: cap.title || "",
      author: cap.author || "",
      watchUrl: vid.watchUrl,
      fnIndex: vid.fnIndex,
      ext: "jpg",
      buffer: cap.buffer,
      width: cap.width,
      height: cap.height,
    });
  }

  if (itemsToProcess.length === 0) {
    return { html: content, content, captured: [], tinyPngSummary: null };
  }

  const cosConfig = getCosConfig();
  const canUploadCos = enableUpload && cosConfig.configured;
  if (enableUpload && !cosConfig.configured) {
    ctx.warnings.push(
      "未检测到完整腾讯云 COS 配置（COS_SECRET_ID / COS_SECRET_KEY / COS_BUCKET / COS_REGION），截图暂用本地路径展示；在 syndicate/.env 填入配置后重跑即可自动上传图床"
    );
  }

  // 1. 写入待压缩 PNG（命中缓存且已压缩/上传时跳过）
  const filesNeedingTinyPng = [];
  const itemRecords = [];

  for (const item of itemsToProcess) {
    const rawHash = sha256Buffer(item.buffer);
    const shortHash = rawHash.slice(0, 8);
    const ext = item.ext || "png";
    const fileName = `${slug}-${sanitizeSlug(item.name)}-${shortHash}.${ext}`;
    const localPath = path.join(assetsOutDir, fileName);
    const cached = !refreshCache ? cache[rawHash] : null;

    const targetKey = `${cosConfig.prefix}${fileName}`;
    const targetBase =
      cosConfig.domain ||
      `https://${cosConfig.bucket}.cos.${cosConfig.region}.myqcloud.com`;

    if (cached && cached.cosUrl && canUploadCos) {
      const cachedKey =
        cached.cosKey ||
        (() => {
          try {
            return new URL(cached.cosUrl).pathname.replace(/^\/+/, "");
          } catch {
            return "";
          }
        })();

      // 仅当桶内对象 Key 一致时才算完整命中缓存（若更换了 COS_DOMAIN 自动切换域名，若更换了 COS_PREFIX 则复用本地压缩文件重新上传到新路径）
      if (cachedKey === targetKey) {
        const effectiveCosUrl = `${targetBase}/${targetKey.replace(/^\/+/, "")}`;
        itemRecords.push({
          ...item,
          rawHash,
          fileName,
          localPath: cached.localPath || localPath,
          originalBytes: item.buffer.length,
          finalBytes: cached.finalBytes || item.buffer.length,
          cosKey: targetKey,
          cosUrl: effectiveCosUrl,
          cacheHit: true,
        });
        continue;
      }
    }

    if (cached && cached.compressed && cached.localPath && fs.existsSync(cached.localPath)) {
      itemRecords.push({
        ...item,
        rawHash,
        fileName,
        localPath: cached.localPath,
        originalBytes: cached.originalBytes || item.buffer.length,
        finalBytes: fs.statSync(cached.localPath).size,
        cosKey: null,
        cosUrl: null,
        cacheHit: false,
        alreadyCompressed: true,
      });
      continue;
    }

    fs.writeFileSync(localPath, item.buffer);
    const rec = {
      ...item,
      rawHash,
      fileName,
      localPath,
      originalBytes: item.buffer.length,
      finalBytes: item.buffer.length,
      cosUrl: null,
      cacheHit: false,
      alreadyCompressed: false,
    };
    itemRecords.push(rec);
    // 含图表格与视频封面已以高质量 JPEG 渲染，跳过 TinyPNG 避免无谓消耗免费额度
    if (
      enableCompress &&
      item.kind !== "image-table" &&
      item.kind !== "video-cover"
    ) {
      filesNeedingTinyPng.push(rec);
    }
  }

  // 2. 批量调用 TinyPNG 压缩
  let tinyPngSummary = null;
  if (filesNeedingTinyPng.length > 0) {
    try {
      const tinyRes = await compressImagesWithTinyPng(
        filesNeedingTinyPng.map((r) => r.localPath),
        { ignoreCache: refreshCache }
      );
      tinyPngSummary = tinyRes.summary;
      for (const rec of filesNeedingTinyPng) {
        if (fs.existsSync(rec.localPath)) {
          rec.finalBytes = fs.statSync(rec.localPath).size;
          rec.alreadyCompressed = true;
        }
      }
    } catch (err) {
      ctx.warnings.push(`TinyPNG 压缩失败，已使用未压缩截图继续: ${err.message}`);
    }
  }

  // 3. 上传到腾讯云 COS（若已配置）
  for (const rec of itemRecords) {
    if (canUploadCos && !rec.cosUrl) {
      try {
        const uploaded = await uploadFileToCos(rec.localPath, rec.fileName);
        rec.cosUrl = uploaded.url;
        rec.cosKey = uploaded.key;
      } catch (err) {
        ctx.warnings.push(`上传 ${rec.fileName} 到腾讯云 COS 失败: ${err.message}`);
      }
    }

    // 更新本地缓存
    cache[rec.rawHash] = {
      name: rec.name,
      kind: rec.kind,
      fileName: rec.fileName,
      localPath: rec.localPath,
      originalBytes: rec.originalBytes,
      finalBytes: rec.finalBytes,
      compressed: rec.alreadyCompressed || rec.cacheHit,
      cosKey: rec.cosKey || (cache[rec.rawHash] && cache[rec.rawHash].cosKey) || null,
      cosUrl: rec.cosUrl || (cache[rec.rawHash] && cache[rec.rawHash].cosUrl) || null,
      updatedAt: new Date().toISOString(),
    };
  }
  saveMediaCache(cache);

  // 4. 将 HTML 或 Markdown 中的组件占位块与 SVG 地址替换为最终图片 URL
  let outContent = content;
  const imgStyle =
    "display: block; margin: 0 auto; max-width: 100%; height: auto; border-radius: 4px;";
  const figureStyle =
    "margin: 12px 0; padding: 0; display: flex; flex-direction: column; justify-content: center; align-items: center;";

  for (const rec of itemRecords) {
    const finalSrc =
      rec.cosUrl ||
      (options.embedBase64 && format === "html"
        ? `data:image/png;base64,${fs.readFileSync(rec.localPath).toString("base64")}`
        : `./assets/${rec.fileName}`);

    rec.finalSrc = finalSrc;

    if (format === "zhihu-html") {
      if (rec.kind === "component") {
        const placeholderRe = new RegExp(
          `<section\\b[^>]*\\bdata-wx-component-id="${escapeRegex(rec.id)}"[^>]*>[\\s\\S]*?<\\/section>`,
          "i"
        );
        // 知乎原生 <figure><img /></figure>（无 <p> 包裹、无多余 alt），由知乎 eF 直接转为裸 <img>
        outContent = outContent.replace(
          placeholderRe,
          `<figure><img src="${finalSrc}" /></figure>`
        );
      } else if (rec.kind === "svg") {
        outContent = outContent.split(`src="${rec.key}"`).join(`src="${finalSrc}"`);
      } else if (rec.kind === "image-table") {
        let replacement = `<figure><img src="${finalSrc}" /></figure>`;
        if (rec.links && rec.links.length > 0) {
          const linkHtml = rec.links
            .map((l) => `<a href="${l.href}">${l.text}</a>`)
            .join(" · ");
          replacement += `\n<p>🔗 ${linkHtml}</p>`;
        }
        outContent = outContent.split(rec.key).join(replacement);
      } else if (rec.kind === "video-cover") {
        const videoPlaceholderRe = new RegExp(
          `<blockquote\\b[^>]*\\bdata-wx-video-id="${escapeRegex(rec.id)}"[^>]*>[\\s\\S]*?<\\/blockquote>`,
          "i"
        );
        const label = rec.title ? rec.title : "点击观看";
        const replacement = `<figure><img src="${finalSrc}" /></figure>\n<p>🎬 YouTube 视频：<a href="${rec.watchUrl}">${label}</a></p>`;
        outContent = outContent.replace(videoPlaceholderRe, replacement);
      }
    } else {
      if (rec.kind === "component") {
        const placeholderRe = new RegExp(
          `<section\\b[^>]*\\bdata-wx-component-id="${escapeRegex(rec.id)}"[^>]*>[\\s\\S]*?<\\/section>`,
          "i"
        );
        const replacement = `<figure style="${figureStyle}"><img src="${finalSrc}" alt="${rec.name}" style="${imgStyle}" /></figure>`;
        outContent = outContent.replace(placeholderRe, replacement);
      } else if (rec.kind === "svg") {
        outContent = outContent.split(`src="${rec.key}"`).join(`src="${finalSrc}"`);
      } else if (rec.kind === "video-cover") {
        const videoPlaceholderRe = new RegExp(
          `<section\\b[^>]*\\bdata-wx-video-id="${escapeRegex(rec.id)}"[^>]*>[\\s\\S]*?<\\/section>`,
          "i"
        );
        const captionText = rec.title
          ? `🎬 ${rec.title}${rec.fnIndex ? `（YouTube 视频，见文末 [${rec.fnIndex}]）` : ""}`
          : `🎬 YouTube 视频${rec.fnIndex ? `（见文末 [${rec.fnIndex}]）` : ""}`;
        const captionStyle =
          "margin-top: 6px; font-size: 13px; color: #888888; text-align: center; line-height: 1.5;";
        const replacement = `<figure style="${figureStyle}"><img src="${finalSrc}" alt="${rec.title || rec.name}" style="${imgStyle}" /><figcaption style="${captionStyle}">${captionText}</figcaption></figure>`;
        outContent = outContent.replace(videoPlaceholderRe, replacement);
      }
    }
  }

  return {
    html: outContent,
    content: outContent,
    captured: itemRecords,
    tinyPngSummary,
  };
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = {
  processCapturedMedia,
};
