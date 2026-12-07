const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

let envLoaded = false;

function loadEnv() {
  if (envLoaded) return;
  envLoaded = true;
  const syndicateEnv = path.resolve(__dirname, "..", ".env");
  const rootEnv = path.resolve(__dirname, "..", "..", ".env");
  if (fs.existsSync(syndicateEnv)) {
    dotenv.config({ path: syndicateEnv, quiet: true });
  }
  if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv, quiet: true });
  }
}

function getCosConfig() {
  loadEnv();
  const secretId = (process.env.COS_SECRET_ID || "").trim();
  const secretKey = (process.env.COS_SECRET_KEY || "").trim();
  const bucket = (process.env.COS_BUCKET || "image-1255652541").trim();
  const region = (process.env.COS_REGION || "").trim();
  const domain = (
    process.env.COS_DOMAIN ||
    (bucket ? `https://${bucket}.file.myqcloud.com` : "")
  )
    .trim()
    .replace(/\/+$/, "");
  const prefix = (process.env.COS_PREFIX || "uPic/wx/")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/?$/, "/");

  return {
    secretId,
    secretKey,
    bucket,
    region,
    domain,
    prefix,
    configured: Boolean(secretId && secretKey && bucket && region),
  };
}

function createCosClient(config) {
  const COS = require("cos-nodejs-sdk-v5");
  return new COS({
    SecretId: config.secretId,
    SecretKey: config.secretKey,
    Timeout: 30000,
    KeepAlive: false,
  });
}

function isRetryableNetworkError(err) {
  const msg = String((err && (err.message || err.error || err.code)) || "");
  return /socket hang up|TLS|ECONNRESET|ETIMEDOUT|EPIPE|network|timeout/i.test(
    msg
  );
}

/**
 * 上传本地图片到腾讯云 COS（内置网络瞬断自动重试），返回可公网访问的完整图片 URL。
 */
async function uploadFileToCos(localFilePath, objectFileName, options = {}) {
  const config = getCosConfig();
  if (!config.configured) {
    throw new Error(
      "腾讯云 COS 尚未配置完整，请在 syndicate/.env 中设置 COS_SECRET_ID、COS_SECRET_KEY、COS_BUCKET 和 COS_REGION"
    );
  }

  const maxAttempts = options.retries || 3;
  const key = `${config.prefix}${objectFileName.replace(/^\/+/, "")}`;
  const bodyBuffer = fs.readFileSync(localFilePath);

  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const cos = createCosClient(config);
      await new Promise((resolve, reject) => {
        cos.putObject(
          {
            Bucket: config.bucket,
            Region: config.region,
            Key: key,
            Body: bodyBuffer,
            ContentLength: bodyBuffer.length,
            ContentType: "image/png",
          },
          (err, data) => {
            if (err) return reject(err);
            resolve(data);
          }
        );
      });
      const baseUrl =
        config.domain ||
        `https://${config.bucket}.cos.${config.region}.myqcloud.com`;
      return {
        key,
        url: `${baseUrl}/${key}`,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isRetryableNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

module.exports = {
  loadEnv,
  getCosConfig,
  uploadFileToCos,
};
