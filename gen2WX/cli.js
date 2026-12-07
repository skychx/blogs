#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { convertFile, DEFAULT_BASE_URL } = require("./index");
const { copyHtmlToMacClipboard } = require("./lib/preview");

function printHelp() {
  console.log(`用法:
  node gen2WX/cli.js <input.md> [output.html] [选项]

选项:
  -o, --output <path>       指定输出 HTML 路径（默认输出到 gen2WX/output/<slug>-wx.html）
  --fragment                仅输出纯公众号 HTML 片段（<section id="nice">...），不带浏览器预览壳
  --copy                    （macOS）同时将公众号富文本写入系统剪贴板，可直接 Cmd+V 粘贴到公众号
  --no-hero                 忽略文章顶部的 <HeroImage />（如果封面图单独上传到公众号）
  --all-footnotes           将微信公众号内链（mp.weixin.qq.com）也一并转为文末脚注
  --base-url <url>          站点域名（默认: ${DEFAULT_BASE_URL}）
  --build-dir <dir>         Docusaurus build 目录（默认: <项目根目录>/build）
  --static-dir <dir>        Docusaurus static 目录（默认: <项目根目录>/static）
  --no-assets-hash          不匹配 build/assets/images 下的带 hash 图片，直接拼接站点域名
  -h, --help                显示帮助信息

示例:
  node gen2WX/cli.js blog/2026-09-20-codex-browser-use-harness.md
  node gen2WX/cli.js blog/2026-09-20-codex-browser-use-harness.md --copy
  node gen2WX/cli.js blog/2026-09-20-codex-browser-use-harness.md --fragment -o gen2WX/output/post.html
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const options = {
    input: null,
    output: null,
    fragment: false,
    copy: false,
    includeHero: true,
    allFootnotes: false,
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
    } else if (arg === "--fragment") {
      options.fragment = true;
    } else if (arg === "--copy") {
      options.copy = true;
    } else if (arg === "--no-hero") {
      options.includeHero = false;
    } else if (arg === "--all-footnotes") {
      options.allFootnotes = true;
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

function deriveDefaultOutputPath(inputPath, frontmatter) {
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

  const safeName = rawSlug || "article";
  return path.join(__dirname, "output", `${safeName}-wx.html`);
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

  const inputPath = path.resolve(process.cwd(), options.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`找不到输入文件: ${inputPath}`);
    process.exit(1);
  }

  const result = convertFile(inputPath, {
    baseUrl: options.baseUrl,
    buildDir: options.buildDir
      ? path.resolve(process.cwd(), options.buildDir)
      : undefined,
    staticDir: options.staticDir
      ? path.resolve(process.cwd(), options.staticDir)
      : undefined,
    useAssetsHash: options.useAssetsHash,
    includeHero: options.includeHero,
    allFootnotes: options.allFootnotes,
    fragment: options.fragment,
  });

  const outputPath = options.output
    ? path.resolve(process.cwd(), options.output)
    : deriveDefaultOutputPath(inputPath, result.frontmatter);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, result.html, "utf8");

  console.log(`✅ 已生成公众号 HTML: ${outputPath}`);
  console.log(
    `   模式: ${options.fragment ? "纯片段 (--fragment)" : "带预览页与一键复制按钮"}`
  );
  console.log(
    `   统计: 外链脚注 ${result.stats.footnoteCount} 个 | 微信内链 ${result.stats.wxLinksKept} 个 | 图片 ${result.stats.totalImages} 张（相对路径转换 ${result.stats.imagesResolved.length} 处）`
  );

  if (result.stats.linksResolved.length > 0) {
    console.log(`   站内相对链接转换 (${result.stats.linksResolved.length} 处):`);
    for (const item of result.stats.linksResolved) {
      console.log(`     - ${item.from} -> ${item.to}`);
    }
  }

  if (options.copy) {
    try {
      copyHtmlToMacClipboard(result.fragmentHtml);
      console.log("📋 已写入 macOS 富文本剪贴板，可直接到微信公众号编辑器 Cmd+V 粘贴！");
    } catch (err) {
      console.error(`⚠️ 写入剪贴板失败: ${err.message}`);
    }
  }

  if (result.warnings.length > 0) {
    console.warn("\n⚠️ 提示 / 警告:");
    for (const w of result.warnings) {
      console.warn(`   - ${w}`);
    }
  }
}

main();
