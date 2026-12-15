const fs = require("fs");
const path = require("path");
const {
  DEFAULT_BASE_URL,
  buildAssetsIndex,
  computeSiteRoute,
} = require("./lib/paths");
const { parseFrontmatter, preprocessMarkdown } = require("./lib/preprocess");
const { renderMarkdownToWeChatHtml } = require("./lib/converter");
const { wrapPreviewHtml, wrapZhihuPreviewHtml } = require("./lib/preview");
const { processCapturedMedia } = require("./lib/mediaPipeline");
const {
  renderMarkdownToZhihuHtml,
  finalizeZhihuHtmlPlaceholders,
} = require("./lib/zhihuHtml");

function buildConvertContext(inputFilePath, options = {}) {
  const projectRoot = options.projectRoot
    ? path.resolve(options.projectRoot)
    : path.resolve(__dirname, "..");
  const inputPath = path.resolve(inputFilePath);
  const rawContent = fs.readFileSync(inputPath, "utf8");

  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const buildDir = options.buildDir
    ? path.resolve(options.buildDir)
    : path.join(projectRoot, "build");
  const staticDir = options.staticDir
    ? path.resolve(options.staticDir)
    : path.join(projectRoot, "static");
  const useAssetsHash = options.useAssetsHash !== false;

  const assetsIndex =
    options.assetsIndex ||
    (useAssetsHash
      ? buildAssetsIndex(buildDir)
      : { assetsDir: "", exists: false, bySize: new Map() });

  const { frontmatter } = parseFrontmatter(rawContent);
  const route = computeSiteRoute(inputPath, projectRoot, frontmatter, baseUrl);

  const ctx = {
    projectRoot,
    inputPath,
    inputDir: path.dirname(inputPath),
    baseUrl,
    buildDir,
    staticDir,
    useAssetsHash,
    assetsIndex,
    route,
    includeHero: options.includeHero !== false,
    allFootnotes: Boolean(options.allFootnotes),
    captureEnabled: Boolean(options.capture),
    themeCss: options.themeCss,
    pendingComponents: [],
    pendingVideos: [],
    footnotes: [],
    footnotesByUrl: new Map(),
    warnings: [],
    stats: {
      imagesResolved: [],
      linksResolved: [],
      wxLinksKept: 0,
      customComponents: [],
      capturedMedia: [],
      tinyPngSummary: null,
    },
  };

  if (useAssetsHash && !assetsIndex.exists) {
    ctx.warnings.push(
      `未找到 ${assetsIndex.assetsDir}，站内图片将直接拼接 ${baseUrl}（如需带 hash 的 /assets/images 路径，可先运行 pnpm build）`
    );
  }

  return { rawContent, frontmatter, route, ctx };
}

function finalizeResult(frontmatter, route, fragmentHtml, ctx, options) {
  const totalImages = (fragmentHtml.match(/<img\b/gi) || []).length;
  const fullHtml = options.fragment
    ? fragmentHtml
    : wrapPreviewHtml(fragmentHtml, {
        title: frontmatter.title || path.basename(ctx.inputPath),
        footnoteCount: ctx.footnotes.length,
        imageCount: totalImages,
        wxLinkCount: ctx.stats.wxLinksKept,
        warnings: ctx.warnings,
      });

  return {
    frontmatter,
    route,
    fragmentHtml,
    html: fullHtml,
    footnotes: ctx.footnotes,
    warnings: ctx.warnings,
    stats: {
      ...ctx.stats,
      totalImages,
      footnoteCount: ctx.footnotes.length,
    },
  };
}

/**
 * 同步转换（不做无头浏览器截图，适合批量快速校验）。
 */
function convertFile(inputFilePath, options = {}) {
  const { rawContent, frontmatter, route, ctx } = buildConvertContext(
    inputFilePath,
    { ...options, capture: false }
  );
  const { markdown } = preprocessMarkdown(rawContent, ctx);
  const fragmentHtml = renderMarkdownToWeChatHtml(markdown, ctx);
  return finalizeResult(frontmatter, route, fragmentHtml, ctx, options);
}

/**
 * 异步完整转换：支持自动对交互式 React 组件和 SVG 截图 -> TinyPNG 压缩 -> 腾讯云 COS 图床上传。
 */
async function convertFileAsync(inputFilePath, options = {}) {
  const enableCapture = options.capture !== false;
  const { rawContent, frontmatter, route, ctx } = buildConvertContext(
    inputFilePath,
    { ...options, capture: enableCapture }
  );

  const { markdown } = preprocessMarkdown(rawContent, ctx);
  let fragmentHtml = renderMarkdownToWeChatHtml(markdown, ctx);

  if (enableCapture) {
    try {
      const mediaResult = await processCapturedMedia(fragmentHtml, ctx, {
        captureComponents: options.captureComponents !== false,
        captureSvg: options.captureSvg !== false,
        compress: options.compress !== false,
        upload: options.upload !== false,
        embedBase64: Boolean(options.embedBase64),
        refreshCache: Boolean(options.refreshCache),
        scale: options.scale || 2,
      });
      fragmentHtml = mediaResult.html;
      ctx.stats.capturedMedia = mediaResult.captured;
      ctx.stats.tinyPngSummary = mediaResult.tinyPngSummary;
    } catch (err) {
      ctx.warnings.push(`自动截图流程失败，已回退保留占位块/原链接: ${err.message}`);
    }
  }

  return finalizeResult(frontmatter, route, fragmentHtml, ctx, options);
}

/**
 * 同步转为知乎直粘富文本 HTML（默认跳过 HeroImage）。
 */
function convertFileToZhihuHtml(inputFilePath, options = {}) {
  const { rawContent, frontmatter, route, ctx } = buildConvertContext(
    inputFilePath,
    {
      ...options,
      includeHero: options.includeHero === true,
      capture: false,
    }
  );
  const { markdown } = preprocessMarkdown(rawContent, ctx);
  const fragmentHtml = finalizeZhihuHtmlPlaceholders(
    renderMarkdownToZhihuHtml(markdown, ctx)
  );
  const totalImages = (fragmentHtml.match(/<img\b/gi) || []).length;
  const html = options.fragment
    ? fragmentHtml
    : wrapZhihuPreviewHtml(fragmentHtml, {
        title: frontmatter.title || path.basename(ctx.inputPath),
        imageCount: totalImages,
        warnings: ctx.warnings,
      });

  return {
    frontmatter,
    route,
    fragmentHtml,
    html,
    warnings: ctx.warnings,
    stats: {
      ...ctx.stats,
      totalImages,
    },
  };
}

/**
 * 异步转为知乎直粘富文本 HTML（方案 B）：自动复用截图/TinyPNG/COS 缓存，
 * 按知乎 module 33016 (html2draft) 协议输出，规避图片前后空行、精准保留 H1/H2、代码块语言、数学公式与呼吸空行。
 */
async function convertFileToZhihuHtmlAsync(inputFilePath, options = {}) {
  const enableCapture = options.capture !== false;
  const { rawContent, frontmatter, route, ctx } = buildConvertContext(
    inputFilePath,
    {
      ...options,
      includeHero: options.includeHero === true,
      capture: enableCapture,
    }
  );

  const { markdown } = preprocessMarkdown(rawContent, ctx);
  let fragmentHtml = renderMarkdownToZhihuHtml(markdown, ctx);

  if (enableCapture) {
    try {
      const mediaResult = await processCapturedMedia(fragmentHtml, ctx, {
        format: "zhihu-html",
        captureComponents: options.captureComponents !== false,
        captureSvg: options.captureSvg !== false,
        compress: options.compress !== false,
        upload: options.upload !== false,
        embedBase64: false,
        refreshCache: Boolean(options.refreshCache),
        scale: options.scale || 2,
      });
      fragmentHtml = mediaResult.content;
      ctx.stats.capturedMedia = mediaResult.captured;
      ctx.stats.tinyPngSummary = mediaResult.tinyPngSummary;
    } catch (err) {
      ctx.warnings.push(`自动截图流程失败，已回退保留占位提示/原链接: ${err.message}`);
    }
  }

  fragmentHtml = finalizeZhihuHtmlPlaceholders(fragmentHtml);
  const totalImages = (fragmentHtml.match(/<img\b/gi) || []).length;
  const html = options.fragment
    ? fragmentHtml
    : wrapZhihuPreviewHtml(fragmentHtml, {
        title: frontmatter.title || path.basename(ctx.inputPath),
        imageCount: totalImages,
        warnings: ctx.warnings,
      });

  return {
    frontmatter,
    route,
    fragmentHtml,
    html,
    warnings: ctx.warnings,
    stats: {
      ...ctx.stats,
      totalImages,
    },
  };
}

module.exports = {
  convertFile,
  convertFileAsync,
  convertFileToZhihuHtml,
  convertFileToZhihuHtmlAsync,
  DEFAULT_BASE_URL,
  buildAssetsIndex,
};
