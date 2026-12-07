const fs = require("fs");
const path = require("path");
const {
  DEFAULT_BASE_URL,
  buildAssetsIndex,
  computeSiteRoute,
} = require("./lib/paths");
const { parseFrontmatter, preprocessMarkdown } = require("./lib/preprocess");
const { renderMarkdownToWeChatHtml } = require("./lib/converter");
const { wrapPreviewHtml } = require("./lib/preview");

/**
 * 将单个 Markdown/MDX 文件转换为微信公众号可用的 HTML。
 */
function convertFile(inputFilePath, options = {}) {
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
    themeCss: options.themeCss,
    footnotes: [],
    footnotesByUrl: new Map(),
    warnings: [],
    stats: {
      imagesResolved: [],
      linksResolved: [],
      wxLinksKept: 0,
      customComponents: [],
    },
  };

  if (useAssetsHash && !assetsIndex.exists) {
    ctx.warnings.push(
      `未找到 ${assetsIndex.assetsDir}，站内图片将直接拼接 ${baseUrl}（如需带 hash 的 /assets/images 路径，可先运行 pnpm build）`
    );
  }

  const { markdown } = preprocessMarkdown(rawContent, ctx);
  const fragmentHtml = renderMarkdownToWeChatHtml(markdown, ctx);

  const totalImages = (fragmentHtml.match(/<img\b/gi) || []).length;
  const fullHtml = options.fragment
    ? fragmentHtml
    : wrapPreviewHtml(fragmentHtml, {
        title: frontmatter.title || path.basename(inputPath),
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

module.exports = {
  convertFile,
  DEFAULT_BASE_URL,
  buildAssetsIndex,
};
