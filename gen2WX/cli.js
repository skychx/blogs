#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const {
  convertFileAsync,
  convertFileToZhihuAsync,
  DEFAULT_BASE_URL,
} = require("./index");
const {
  copyHtmlToMacClipboard,
  copyTextToMacClipboard,
} = require("./lib/preview");

function printHelp() {
  console.log(`用法:
  pnpm gen2wx <input.md> [output] [选项]
  pnpm gen2zhihu <input.md> [output.md] [选项]
  node gen2WX/cli.js <input.md> [output] [选项]

选项:
  -t, --target <wx|zhihu|all> 输出目标（默认: wx；zhihu 输出知乎标准 Markdown；all 同时生成两者）
  --zhihu                     等价于 --target zhihu
  -o, --output <path>         指定输出路径（默认: gen2WX/output/<slug>-wx.html 或 <slug>-zhihu.md）
  --fragment                  （wx 模式）仅输出纯公众号 HTML 片段（<section id="nice">...）
  --copy                      （macOS）将转换结果直接写入剪贴板（wx 写入富文本 HTML，zhihu 写入纯 Markdown）
  --no-hero                   忽略文章顶部的 <HeroImage />（zhihu 模式默认已跳过）
  --with-hero                 （zhihu 模式）显式保留文章顶部的 <HeroImage />
  --all-footnotes             （wx 模式）将微信公众号内链（mp.weixin.qq.com）也转为文末脚注
  --no-capture                关闭交互式 React 组件与 SVG 图片的自动截图
  --no-svg-capture            仅对交互式组件截图，不对 .svg 图片转 PNG
  --no-compress               跳过 TinyPNG 压缩
  --no-upload                 仅保存压缩后的 PNG 到本地 gen2WX/output/assets/，不上传腾讯云 COS
  --embed-base64              （wx 模式）未上传图床时，将压缩后的 PNG 直接以 base64 内联到 HTML
  --refresh-cache             忽略本地媒体缓存，重新压缩并上传
  --base-url <url>            站点域名（默认: ${DEFAULT_BASE_URL}）
  --build-dir <dir>           Docusaurus build 目录（默认: <项目根目录>/build）
  --static-dir <dir>          Docusaurus static 目录（默认: <项目根目录>/static）
  --no-assets-hash            不匹配 build/assets/images 下的带 hash 图片，直接拼接站点域名
  -h, --help                  显示帮助信息

示例:
  pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md
  pnpm gen2zhihu blog/2026-09-20-codex-browser-use-harness.md --copy
  pnpm gen2wx blog/2026-09-20-codex-browser-use-harness.md --target all
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {
    input: null,
    output: null,
    target: "wx",
    fragment: false,
    copy: false,
    includeHero: null,
    allFootnotes: false,
    capture: true,
    captureSvg: true,
    compress: true,
    upload: true,
    embedBase64: false,
    refreshCache: false,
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
    } else if (arg === "-t" || arg === "--target") {
      options.target = String(args[++i] || "").toLowerCase();
    } else if (arg === "--zhihu") {
      options.target = "zhihu";
    } else if (arg === "-o" || arg === "--output") {
      options.output = args[++i];
    } else if (arg === "--fragment") {
      options.fragment = true;
    } else if (arg === "--copy") {
      options.copy = true;
    } else if (arg === "--no-hero") {
      options.includeHero = false;
    } else if (arg === "--with-hero") {
      options.includeHero = true;
    } else if (arg === "--all-footnotes") {
      options.allFootnotes = true;
    } else if (arg === "--no-capture") {
      options.capture = false;
    } else if (arg === "--no-svg-capture") {
      options.captureSvg = false;
    } else if (arg === "--no-compress") {
      options.compress = false;
    } else if (arg === "--no-upload") {
      options.upload = false;
    } else if (arg === "--embed-base64") {
      options.embedBase64 = true;
    } else if (arg === "--refresh-cache") {
      options.refreshCache = true;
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

  if (!["wx", "zhihu", "all"].includes(options.target)) {
    throw new Error(`--target 仅支持 wx、zhihu 或 all，当前值: ${options.target}`);
  }

  if (positional[0]) options.input = positional[0];
  if (!options.output && positional[1]) options.output = positional[1];

  return options;
}

function deriveSlug(inputPath, frontmatter) {
  const rawSlug =
    frontmatter && frontmatter.slug
      ? String(frontmatter.slug)
          .trim()
          .replace(/^\/+|\/+$/g, "")
          .replace(/\//g, "-")
      : path
          .basename(inputPath)
          .replace(/\.(mdx?|MDX?)$/, "")
          .replace(/^\d{4}-\d{2}-\d{2}-/, "");

  return rawSlug || "article";
}

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function printMediaAndLinks(result) {
  if (result.stats.capturedMedia && result.stats.capturedMedia.length > 0) {
    console.log(`   自动截图与压缩 (${result.stats.capturedMedia.length} 项):`);
    for (const item of result.stats.capturedMedia) {
      const savedPct =
        item.originalBytes > 0
          ? Math.round((1 - item.finalBytes / item.originalBytes) * 100)
          : 0;
      const tag = item.kind === "component" ? "组件" : "SVG";
      const cacheNote = item.cacheHit ? " [缓存命中]" : "";
      const targetNote = item.cosUrl
        ? ` -> ${item.cosUrl}`
        : ` -> ${item.finalSrc.startsWith("data:") ? "(base64 内联)" : item.localPath}`;
      console.log(
        `     - [${tag}] ${item.name} (${formatKB(item.originalBytes)} -> ${formatKB(item.finalBytes)}, -${savedPct}%)${cacheNote}${targetNote}`
      );
    }
    const summary = result.stats.tinyPngSummary;
    if (summary && (summary.monthly_used != null || summary.monthly_remaining != null)) {
      console.log(
        `   TinyPNG 额度: 本月已用 ${summary.monthly_used ?? "?"} / 剩余 ${summary.monthly_remaining ?? "?"}`
      );
    }
  }

  if (result.stats.linksResolved.length > 0) {
    console.log(`   站内相对链接转换 (${result.stats.linksResolved.length} 处):`);
    for (const item of result.stats.linksResolved) {
      console.log(`     - ${item.from} -> ${item.to}`);
    }
  }

  if (result.warnings.length > 0) {
    console.warn("\n⚠️ 提示 / 警告:");
    for (const w of result.warnings) {
      console.warn(`   - ${w}`);
    }
  }
}

async function main() {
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

  const inputPath = path.resolve(process.cwd(), options.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`找不到输入文件: ${inputPath}`);
    process.exit(1);
  }

  const sharedOpts = {
    baseUrl: options.baseUrl,
    buildDir: options.buildDir
      ? path.resolve(process.cwd(), options.buildDir)
      : undefined,
    staticDir: options.staticDir
      ? path.resolve(process.cwd(), options.staticDir)
      : undefined,
    useAssetsHash: options.useAssetsHash,
    capture: options.capture,
    captureSvg: options.captureSvg,
    compress: options.compress,
    upload: options.upload,
    refreshCache: options.refreshCache,
  };

  if (options.target === "wx" || options.target === "all") {
    const wxResult = await convertFileAsync(inputPath, {
      ...sharedOpts,
      includeHero: options.includeHero !== false,
      allFootnotes: options.allFootnotes,
      fragment: options.fragment,
      embedBase64: options.embedBase64,
    });

    const wxOutPath =
      options.output && options.target === "wx"
        ? path.resolve(process.cwd(), options.output)
        : path.join(
            __dirname,
            "output",
            `${deriveSlug(inputPath, wxResult.frontmatter)}-wx.html`
          );

    fs.mkdirSync(path.dirname(wxOutPath), { recursive: true });
    fs.writeFileSync(wxOutPath, wxResult.html, "utf8");

    console.log(`✅ 已生成公众号 HTML: ${wxOutPath}`);
    console.log(
      `   模式: ${options.fragment ? "纯片段 (--fragment)" : "带预览页与一键复制按钮"}`
    );
    console.log(
      `   统计: 外链脚注 ${wxResult.stats.footnoteCount} 个 | 微信内链 ${wxResult.stats.wxLinksKept} 个 | 图片 ${wxResult.stats.totalImages} 张（相对路径转换 ${wxResult.stats.imagesResolved.length} 处）`
    );
    printMediaAndLinks(wxResult);

    if (options.copy && options.target === "wx") {
      try {
        copyHtmlToMacClipboard(wxResult.fragmentHtml);
        console.log("📋 已写入 macOS 富文本剪贴板，可直接到微信公众号编辑器 Cmd+V 粘贴！");
      } catch (err) {
        console.error(`⚠️ 写入剪贴板失败: ${err.message}`);
      }
    }
  }

  if (options.target === "zhihu" || options.target === "all") {
    const zhihuResult = await convertFileToZhihuAsync(inputPath, {
      ...sharedOpts,
      includeHero: options.includeHero === true,
      // all 模式下第二个目标无需再次强制刷新缓存，直接复用刚刚上传的图床结果
      refreshCache: options.target === "all" ? false : options.refreshCache,
    });

    const zhihuOutPath =
      options.output && options.target === "zhihu"
        ? path.resolve(process.cwd(), options.output)
        : path.join(
            __dirname,
            "output",
            `${deriveSlug(inputPath, zhihuResult.frontmatter)}-zhihu.md`
          );

    fs.mkdirSync(path.dirname(zhihuOutPath), { recursive: true });
    fs.writeFileSync(zhihuOutPath, zhihuResult.markdown, "utf8");

    console.log(`✅ 已生成知乎 Markdown: ${zhihuOutPath}`);
    console.log(
      `   统计: 图片 ${zhihuResult.stats.totalImages} 张（相对路径转换 ${zhihuResult.stats.imagesResolved.length} 处）`
    );
    printMediaAndLinks(zhihuResult);

    if (options.copy && options.target === "zhihu") {
      try {
        copyTextToMacClipboard(zhihuResult.markdown);
        console.log("📋 已将知乎标准 Markdown 写入剪贴板，可直接到知乎编辑器粘贴或导入！");
      } catch (err) {
        console.error(`⚠️ 写入剪贴板失败: ${err.message}`);
      }
    }
  }
}

main().catch((err) => {
  console.error(`❌ 转换失败: ${err.message}`);
  process.exit(1);
});
