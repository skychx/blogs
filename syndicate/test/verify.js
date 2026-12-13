const fs = require("fs");
const path = require("path");
const assert = require("assert");
const {
  convertFile,
  convertFileToZhihuHtml,
  buildAssetsIndex,
} = require("../index");

const projectRoot = path.resolve(__dirname, "../..");
const blogDir = path.join(projectRoot, "blog");
const assetsIndex = buildAssetsIndex(path.join(projectRoot, "build"));

function stripCodeBlocks(html) {
  return html.replace(/<pre\b[\s\S]*?<\/pre>/gi, "");
}

function verifyHtmlInvariants(fileName, result) {
  const html = result.fragmentHtml;
  const nonCodeHtml = stripCodeBlocks(html);

  // 1. 必须以 <section id="nice" 包裹
  assert.ok(
    html.startsWith('<section id="nice"'),
    `[${fileName}] 输出应以 <section id="nice" 开头`
  );

  // 2. 不允许残留任何非微信公众号平台的 <a href="..."> 外链
  for (const m of nonCodeHtml.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"/gi)) {
    const href = m[1];
    assert.ok(
      /^https?:\/\/(?:[a-z0-9-]+\.)?weixin\.qq\.com\//i.test(href),
      `[${fileName}] 发现未转为脚注的外部链接: ${href}`
    );
  }

  // 3. 不允许残留任何未转换的相对路径图片
  for (const m of nonCodeHtml.matchAll(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"/gi)) {
    const src = m[1];
    assert.ok(
      /^(?:https?:\/\/|data:)/i.test(src),
      `[${fileName}] 发现未转绝对路径的图片: ${src}`
    );
  }

  // 4. 不允许残留任何相对路径脚注 URL
  for (const fn of result.footnotes) {
    assert.ok(
      /^(?:https?:\/\/|mailto:|tel:)/i.test(fn.url),
      `[${fileName}] 发现未转绝对路径的脚注 URL: ${fn.url}`
    );
  }

  // 5. 不允许残留 Docusaurus admonition 原始语法或 truncate / import
  assert.ok(
    !/^:::(?:info|tip|note|warning|caution|danger)\b/m.test(nonCodeHtml),
    `[${fileName}] 残留未转换的 ::: admonition 语法`
  );
  assert.ok(
    !/\{\/\*\s*truncate\s*\*\/\}/i.test(nonCodeHtml),
    `[${fileName}] 残留未清理的 truncate 标记`
  );
  assert.ok(
    !/import\s+\{\s*HeroImage\s*\}/i.test(nonCodeHtml),
    `[${fileName}] 残留未清理的 MDX import 语句`
  );
}

console.log("=== 1. 验证样本文章 blog/2026/2026-09-20-codex-browser-use-harness.md ===");
const samplePath = path.join(blogDir, "2026", "2026-09-20-codex-browser-use-harness.md");
const sampleRes = convertFile(samplePath, { assetsIndex });
verifyHtmlInvariants("2026/2026-09-20-codex-browser-use-harness.md", sampleRes);

// 验证样本关键特征
assert.ok(
  sampleRes.fragmentHtml.includes('data-admonition="info"'),
  "样本应包含转换后的 info admonition"
);
assert.ok(
  sampleRes.fragmentHtml.includes('data-details="true"'),
  "样本应包含转换后的 details 卡片"
);
assert.ok(
  sampleRes.fragmentHtml.includes("hljs-keyword"),
  "样本应包含 highlight.js 代码高亮"
);
assert.ok(
  sampleRes.footnotes.some(
    (f) => f.url === "https://supercodepower.com/codex-computer-use-harness"
  ),
  "相对链接 ./codex-computer-use-harness 应转为完整绝对路径"
);
assert.ok(
  sampleRes.footnotes.some(
    (f) =>
      f.url ===
      "https://supercodepower.com/codex-computer-use-harness#ax-snapshot"
  ),
  "带锚点相对链接 ./codex-computer-use-harness#ax-snapshot 应转为完整绝对路径"
);
assert.ok(
  sampleRes.fragmentHtml.includes("https://supercodepower.com/assets/images/browser_use_pipeline-"),
  "站内图片应映射为 build/assets/images 带 hash 的绝对 URL"
);
console.log(
  `✅ 样本校验通过（脚注 ${sampleRes.footnotes.length} 个，图片 ${sampleRes.stats.totalImages} 张，组件提醒 ${sampleRes.stats.customComponents.length} 个）`
);

function verifyZhihuHtmlInvariants(fileName, result) {
  const html = result.fragmentHtml;
  const nonCode = stripCodeBlocks(html);

  assert.ok(
    !/<(?:h1|h4|h5|h6)\b/i.test(nonCode),
    `[${fileName}] 知乎直粘 HTML 仅应包含 <h2>/<h3>，不应出现 h1/h4-h6`
  );
  assert.ok(
    !/<section\b/i.test(nonCode),
    `[${fileName}] 知乎直粘 HTML 不应包含 <section>（知乎 eP 会把 section 替换成 p）`
  );
  assert.ok(
    !/<p>\s*<img\b/i.test(nonCode),
    `[${fileName}] 知乎直粘 HTML 不应用 <p> 包裹独立图片（应用裸 <figure><img /></figure> 避免前后空行）`
  );
  for (const m of nonCode.matchAll(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi)) {
    assert.ok(
      !/<p\b/i.test(m[1]),
      `[${fileName}] 知乎直粘 HTML 的 <blockquote> 内部不应含 <p> 标签`
    );
  }
  for (const m of nonCode.matchAll(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"/gi)) {
    assert.ok(
      /^(?:https?:\/\/|data:)/i.test(m[1]),
      `[${fileName}] 知乎直粘 HTML 存在未转绝对路径图片: ${m[1]}`
    );
  }
  for (const m of nonCode.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"/gi)) {
    assert.ok(
      /^(?:https?:\/\/|mailto:|tel:)/i.test(m[1]),
      `[${fileName}] 知乎直粘 HTML 存在未转绝对路径链接: ${m[1]}`
    );
  }
}

console.log("\n=== 2. 批量校验 blog/ 全部文章（微信 HTML + 知乎直粘 HTML） ===");
const blogFiles = fs
  .readdirSync(blogDir, { recursive: true })
  .filter((f) => typeof f === "string" && (f.endsWith(".md") || f.endsWith(".mdx")))
  .sort();

let passed = 0;
const failures = [];

for (const file of blogFiles) {
  try {
    const fullPath = path.join(blogDir, file);
    const wxRes = convertFile(fullPath, { assetsIndex });
    verifyHtmlInvariants(file, wxRes);
    const zhihuHtmlRes = convertFileToZhihuHtml(fullPath, { assetsIndex });
    verifyZhihuHtmlInvariants(file, zhihuHtmlRes);
    passed++;
  } catch (err) {
    failures.push({ file, error: err.message });
  }
}

console.log(`批量测试结果: ${passed}/${blogFiles.length} 篇通过`);
if (failures.length > 0) {
  console.error("\n❌ 以下文章校验失败:");
  for (const f of failures) {
    console.error(`  - ${f.file}: ${f.error}`);
  }
  process.exit(1);
}

console.log("🎉 所有文章全部通过校验！");
