const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const DEFAULT_SCRIPT_CANDIDATES = [
  process.env.TINYPNG_SCRIPT,
  path.join(os.homedir(), ".agents/skills/tinypng-compress/scripts/tinypng_compress.py"),
  path.join(os.homedir(), ".codex/skills/tinypng-compress/scripts/tinypng_compress.py"),
].filter(Boolean);

function findTinyPngScript() {
  for (const p of DEFAULT_SCRIPT_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * 优先复用本机 tinypng-compress skill 脚本进行并发压缩与免费额度汇报；
 * 若本机不存在该脚本，则回退使用 TINYPNG_API_KEY 直连 TinyPNG REST API。
 */
async function compressImagesWithTinyPng(filePaths, options = {}) {
  const targets = (filePaths || []).filter((p) => p && fs.existsSync(p));
  if (targets.length === 0) {
    return { results: [], summary: null, provider: "none" };
  }

  const scriptPath = findTinyPngScript();
  if (scriptPath) {
    return compressViaSkillScript(scriptPath, targets, options);
  }

  if (process.env.TINYPNG_API_KEY) {
    return compressViaRestApi(process.env.TINYPNG_API_KEY, targets);
  }

  throw new Error(
    "未找到 tinypng_compress.py 脚本，且未设置 TINYPNG_API_KEY 环境变量（可加 --no-compress 跳过压缩）"
  );
}

function compressViaSkillScript(scriptPath, targets, options) {
  const args = [scriptPath, "--in-place", "--json"];
  if (options.ignoreCache) {
    args.push("--ignore-cache");
  }
  args.push(...targets);

  let stdout = "";
  try {
    stdout = execFileSync("python3", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    // 即使部分失败（exit 1），脚本仍可能输出 JSON 详情
    stdout = err.stdout ? String(err.stdout) : "";
    if (!stdout.trim().startsWith("{")) {
      const stderr = err.stderr ? String(err.stderr).trim() : err.message;
      throw new Error(`TinyPNG 脚本执行失败: ${stderr}`);
    }
  }

  const parsed = JSON.parse(stdout);
  return {
    provider: "tinypng-skill",
    results: parsed.results || [],
    summary: parsed.summary || null,
  };
}

async function compressViaRestApi(apiKey, targets) {
  const authHeader =
    "Basic " + Buffer.from(`api:${apiKey}`).toString("base64");
  const results = [];
  let monthlyUsed = null;

  for (const filePath of targets) {
    const originalBuf = fs.readFileSync(filePath);
    const shrinkRes = await fetch("https://api.tinify.com/shrink", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/octet-stream",
      },
      body: originalBuf,
    });

    if (!shrinkRes.ok) {
      const errText = await shrinkRes.text();
      throw new Error(`TinyPNG API 请求失败 (${shrinkRes.status}): ${errText}`);
    }

    const countHeader = shrinkRes.headers.get("compression-count");
    if (countHeader) monthlyUsed = parseInt(countHeader, 10);

    const meta = await shrinkRes.json();
    const outUrl = meta && meta.output && meta.output.url;
    if (!outUrl) {
      throw new Error("TinyPNG API 响应缺少 output.url");
    }

    const dlRes = await fetch(outUrl, {
      headers: { Authorization: authHeader },
    });
    if (!dlRes.ok) {
      throw new Error(`下载 TinyPNG 压缩结果失败 (${dlRes.status})`);
    }

    const compressedBuf = Buffer.from(await dlRes.arrayBuffer());
    if (compressedBuf.length < originalBuf.length) {
      fs.writeFileSync(filePath, compressedBuf);
      results.push({
        source: filePath,
        destination: filePath,
        status: "compressed",
        original_bytes: originalBuf.length,
        final_bytes: compressedBuf.length,
        saved_bytes: originalBuf.length - compressedBuf.length,
      });
    } else {
      results.push({
        source: filePath,
        destination: filePath,
        status: "kept",
        original_bytes: originalBuf.length,
        final_bytes: originalBuf.length,
        saved_bytes: 0,
      });
    }
  }

  return {
    provider: "tinypng-api",
    results,
    summary: {
      monthly_used: monthlyUsed,
      monthly_remaining: monthlyUsed != null ? Math.max(0, 500 - monthlyUsed) : null,
    },
  };
}

module.exports = {
  findTinyPngScript,
  compressImagesWithTinyPng,
};
