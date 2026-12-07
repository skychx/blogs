const fs = require("fs");
const path = require("path");
const assert = require("assert");
const {
  convertFile,
  convertFileToZhihu,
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

console.log("=== 1. 验证样本文章 blog/2026-09-20-codex-browser-use-harness.md ===");
const samplePath = path.join(blogDir, "2026-09-20-codex-browser-use-harness.md");
const sampleRes = convertFile(samplePath, { assetsIndex });
verifyHtmlInvariants("2026-09-20-codex-browser-use-harness.md", sampleRes);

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

function stripMarkdownFences(md) {
  const lines = md.split("\n");
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        inFence = true;
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        // 检查围栏头部不能带 Docusaurus title= 或 {1,2}
        assert.ok(
          !/\btitle\s*=|\{\d/.test(trimmed),
          `知乎代码块围栏残留 Docusaurus 元信息: ${trimmed}`
        );
        continue;
      }
      out.push(line);
    } else {
      if (new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).test(line)) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  return out.join("\n");
}

function stripInlineCode(text) {
  return text.replace(/`[^`\n]+`/g, "");
}

function verifyZhihuInvariants(fileName, result) {
  const md = result.markdown;
  const nonCode = stripInlineCode(stripMarkdownFences(md));

  assert.ok(
    !/^---\n[\s\S]*?\nslug:/m.test(md),
    `[${fileName}] 知乎 Markdown 残留 Frontmatter`
  );
  assert.ok(
    !/^:::(?:info|tip|note|warning|caution|danger)\b/m.test(nonCode),
    `[${fileName}] 知乎 Markdown 残留 ::: admonition`
  );
  assert.ok(
    !/<(?:details|summary|HeroImage|Columns|Column|Figure|Red)\b/i.test(nonCode),
    `[${fileName}] 知乎 Markdown 残留不支持的 JSX/HTML 标签`
  );
  assert.ok(
    !/^[ \t]*<br\s*\/?>[ \t]*$/im.test(nonCode),
    `[${fileName}] 知乎 Markdown 残留独立 <br /> 行`
  );
  assert.ok(
    !/\{\/\*\s*truncate\s*\*\/\}|<!--\s*truncate\s*-->/i.test(nonCode),
    `[${fileName}] 知乎 Markdown 残留 truncate 标记`
  );
  assert.ok(
    !/<!--\s*WX_COMPONENT:/i.test(nonCode),
    `[${fileName}] 知乎 Markdown 残留未清理的组件内部占位注释`
  );
  assert.ok(
    !/^#{3,6}[ \t]+/m.test(nonCode),
    `[${fileName}] 知乎 Markdown 不应出现 H3 及以上层级标题（应已重映射为 H1/H2 或加粗）`
  );

  // 检查图片与链接无未解析相对路径
  for (const m of nonCode.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
    const url = m[1];
    if (/[\s,]/.test(url)) continue;
    assert.ok(
      /^(?:https?:\/\/|mailto:|tel:)/i.test(url),
      `[${fileName}] 知乎 Markdown 发现未转绝对路径的 URL: ${url}`
    );
  }
}

console.log("\n=== 2. 批量校验 blog/ 全部文章（微信 HTML + 知乎 Markdown） ===");
const blogFiles = fs
  .readdirSync(blogDir)
  .filter((f) => f.endsWith(".md") || f.endsWith(".mdx"))
  .sort();

let passed = 0;
const failures = [];

for (const file of blogFiles) {
  try {
    const fullPath = path.join(blogDir, file);
    const wxRes = convertFile(fullPath, { assetsIndex });
    verifyHtmlInvariants(file, wxRes);
    const zhihuRes = convertFileToZhihu(fullPath, { assetsIndex });
    verifyZhihuInvariants(file, zhihuRes);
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
