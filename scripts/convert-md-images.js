#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_BASE_URL = "https://supercodepower.com";

function printHelp() {
  console.log(`用法:
  node scripts/convert-md-images.js <input.md> [output.md] [选项]

选项:
  -o, --output <path>       输出文件路径（默认输出到 exported/<原文件名>）
  --base-url <url>          站点域名（默认: ${DEFAULT_BASE_URL}）
  --build-dir <dir>         Docusaurus build 目录（默认: <项目根目录>/build）
  --static-dir <dir>        Docusaurus static 目录（默认: <项目根目录>/static）
  --no-assets-hash          不匹配 build/assets/images 下的带 hash 文件，直接拼接域名
  -h, --help                显示帮助信息

示例:
  node scripts/convert-md-images.js blog/2026-09-20-codex-browser-use-harness.md
  node scripts/convert-md-images.js blog/2026-09-20-codex-browser-use-harness.md -o /tmp/post.md
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {
    input: null,
    output: null,
    baseUrl: DEFAULT_BASE_URL,
    buildDir: null,
    staticDir: null,
    useAssetsHash: true,
    help: false,
  };

  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "-o" || arg === "--output") {
      options.output = args[++i];
    } else if (arg === "--base-url") {
      options.baseUrl = args[++i];
    } else if (arg === "--build-dir") {
      options.buildDir = args[++i];
    } else if (arg === "--static-dir") {
      options.staticDir = args[++i];
    } else if (arg === "--no-assets-hash") {
      options.useAssetsHash = false;
    } else if (arg.startsWith("-")) {
      throw new Error(`未知参数: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional[0]) options.input = positional[0];
  if (!options.output && positional[1]) options.output = positional[1];

  return options;
}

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
  const bySize = new Map(); // size -> [{ filename, fullPath, sha256?: string }]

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
  if (!assetsIndex.exists || !fs.existsSync(localFilePath)) {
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

function isAbsoluteUrl(url) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url);
}

function splitUrlSuffix(rawUrl) {
  const match = rawUrl.match(/^([^?#]+)([?#].*)?$/);
  return {
    pathname: match ? match[1] : rawUrl,
    suffix: match && match[2] ? match[2] : "",
  };
}

function resolveImageUrl(rawUrl, ctx) {
  const trimmed = rawUrl.trim();
  if (!trimmed || isAbsoluteUrl(trimmed)) {
    return null;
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
  if (ctx.useAssetsHash && localFilePath) {
    const hashedFilename = findHashedAsset(localFilePath, ctx.assetsIndex);
    if (hashedFilename) {
      const encodedName = encodeURIComponent(hashedFilename);
      return {
        url: `${ctx.baseUrl}/assets/images/${encodedName}${suffix}`,
        source: "build/assets/images",
      };
    }
  }

  // 2. 回退：对于 static 下的路径（例如被 webpack inline 的小 svg 或 <img src="/img/...">），直接拼接站点域名
  if (pathname.startsWith("/")) {
    if (localFilePath && !fs.existsSync(localFilePath)) {
      ctx.warnings.push(`未找到本地图片文件: ${trimmed} (${localFilePath})`);
    }
    return {
      url: `${ctx.baseUrl}${pathname}${suffix}`,
      source: "static-path",
    };
  }

  // 3. 文件相对路径但未能映射到 build/assets/images
  if (localFilePath && localFilePath.startsWith(ctx.staticDir + path.sep)) {
    const relFromStatic =
      "/" + path.relative(ctx.staticDir, localFilePath).split(path.sep).join("/");
    return {
      url: `${ctx.baseUrl}${relFromStatic}${suffix}`,
      source: "static-relative",
    };
  }

  ctx.warnings.push(`无法解析相对图片路径（未在 build/assets/images 或 static 中找到）: ${trimmed}`);
  return null;
}

/**
 * 替换单行内的 Markdown 图片语法与 HTML/JSX 图片标签 src 属性。
 */
function replaceImagesInLine(line, ctx) {
  // 1. Markdown 图片: ![alt](url) 或 ![alt](url "title") 或 ![alt](<url>)
  let result = line.replace(
    /!\[([^\]]*)\]\((\s*(?:<[^>]+>|[^\s)]+))(\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g,
    (fullMatch, alt, rawTarget, titlePart = "") => {
      const trimmedTarget = rawTarget.trim();
      const wrappedInAngles =
        trimmedTarget.startsWith("<") && trimmedTarget.endsWith(">");
      const rawUrl = wrappedInAngles
        ? trimmedTarget.slice(1, -1)
        : trimmedTarget;

      const resolved = resolveImageUrl(rawUrl, ctx);
      if (!resolved) return fullMatch;

      ctx.replacements.push({
        from: rawUrl,
        to: resolved.url,
        source: resolved.source,
      });

      const finalTarget = wrappedInAngles ? `<${resolved.url}>` : resolved.url;
      return `![${alt}](${finalTarget}${titlePart})`;
    }
  );

  // 2. HTML / JSX 标签中的 src 属性: <img ... src="..." /> 或 <HeroImage ... src="..." />
  result = result.replace(
    /(<(?:img|HeroImage)\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi,
    (fullMatch, prefix, quote, rawUrl) => {
      const resolved = resolveImageUrl(rawUrl, ctx);
      if (!resolved) return fullMatch;

      ctx.replacements.push({
        from: rawUrl,
        to: resolved.url,
        source: resolved.source,
      });

      return `${prefix}${quote}${resolved.url}${quote}`;
    }
  );

  return result;
}

function convertMarkdown(content, ctx) {
  const lines = content.split(/\r?\n/);
  const eol = content.includes("\r\n") ? "\r\n" : "\n";

  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  const outputLines = lines.map((line) => {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (
        marker[0] === fenceChar &&
        marker.length >= fenceLen &&
        /^\s*(`{3,}|~{3,})\s*$/.test(line)
      ) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
      return line;
    }

    if (inFence) {
      return line;
    }

    return replaceImagesInLine(line, ctx);
  });

  return outputLines.join(eol);
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv);
  } catch (err) {
    console.error(`参数错误: ${err.message}\n`);
    printHelp();
    process.exit(1);
  }

  if (options.help || !options.input) {
    printHelp();
    process.exit(options.help ? 0 : 1);
  }

  const projectRoot = path.resolve(__dirname, "..");
  const inputPath = path.resolve(process.cwd(), options.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`找不到输入文件: ${inputPath}`);
    process.exit(1);
  }

  const outputPath = options.output
    ? path.resolve(process.cwd(), options.output)
    : path.join(projectRoot, "exported", path.basename(inputPath));

  if (path.resolve(inputPath) === path.resolve(outputPath)) {
    console.error("输出路径不能与输入路径相同，请使用 -o 指定新的输出文件。");
    process.exit(1);
  }

  const buildDir = options.buildDir
    ? path.resolve(process.cwd(), options.buildDir)
    : path.join(projectRoot, "build");
  const staticDir = options.staticDir
    ? path.resolve(process.cwd(), options.staticDir)
    : path.join(projectRoot, "static");
  const baseUrl = options.baseUrl.replace(/\/+$/, "");

  const assetsIndex = options.useAssetsHash
    ? buildAssetsIndex(buildDir)
    : { assetsDir: "", exists: false, bySize: new Map() };

  if (options.useAssetsHash && !assetsIndex.exists) {
    console.warn(
      `提示: 未找到 ${assetsIndex.assetsDir}，将回退为直接拼接 ${baseUrl}。如需带 hash 的 /assets/images 路径，请先运行 pnpm build。`
    );
  }

  const ctx = {
    baseUrl,
    buildDir,
    staticDir,
    inputDir: path.dirname(inputPath),
    useAssetsHash: options.useAssetsHash,
    assetsIndex,
    replacements: [],
    warnings: [],
  };

  const original = fs.readFileSync(inputPath, "utf8");
  const converted = convertMarkdown(original, ctx);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, converted, "utf8");

  console.log(`已输出: ${outputPath}`);
  console.log(`共替换 ${ctx.replacements.length} 处图片路径:`);
  for (const r of ctx.replacements) {
    console.log(`  [${r.source}] ${r.from} -> ${r.to}`);
  }

  if (ctx.warnings.length > 0) {
    console.warn("\n警告:");
    for (const w of ctx.warnings) {
      console.warn(`  - ${w}`);
    }
  }
}

main();
