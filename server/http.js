/**
 * Utilitas HTTP dasar (tanpa dependensi).
 */
import fs from "node:fs";
import path from "node:path";
import { WEB_DIR } from "./config.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

export function sendError(res, status, code, message, extra = {}) {
  sendJson(res, status, { ok: false, error: { code, message, ...extra } });
}

/** Baca body JSON dengan batas ukuran. */
export function readJsonBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(Object.assign(new Error("Berkas terlalu besar"), { code: "PAYLOAD_TOO_LARGE", status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(
          Object.assign(new Error("Body JSON tidak valid"), {
            code: "BAD_JSON",
            status: 400,
            cause: error,
          })
        );
      }
    });
    req.on("error", (error) => {
      if (error.code === "ECONNRESET") return resolve({});
      reject(
        Object.assign(new Error(error.message), { code: "STREAM_ERROR", status: 400, cause: error })
      );
    });
  });
}

/** Decode base64 dengan validasi ukuran. */
export function decodeFilePayload({ name, mime, size, dataBase64 }) {
  if (!dataBase64) throw Object.assign(new Error("Berkas kosong"), { code: "MISSING_FILE" });
  const buffer = Buffer.from(String(dataBase64), "base64");
  if (!buffer.length) {
    throw Object.assign(new Error("Berkas kosong"), { code: "MISSING_FILE" });
  }
  return { buffer, name: name || "berkas", mime: mime || "application/octet-stream", size: size ?? buffer.length };
}

/** Sajikan berkas statis dari web/ (dan shared/). */
export function serveStatic(req, res, urlPath) {
  const decode = (value) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };

  let roots = [{ root: WEB_DIR, prefix: "" }];
  if (urlPath === "/shared" || urlPath.startsWith("/shared/")) {
    roots = [
      {
        root: path.resolve(WEB_DIR, "..", "shared"),
        prefix: "/shared",
      },
    ];
  }

  for (const { root, prefix } of roots) {
    const rel = urlPath === "/" ? "index.html" : urlPath.slice(prefix.length) || "/";
    const candidate = path.normalize(path.join(root, decode(rel)));
    if (!candidate.startsWith(path.normalize(root))) continue; // path traversal guard
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
    const ext = path.extname(candidate).toLowerCase();
    // no-store: modul ES tidak boleh tersimpan di cache (mencegah versi basi).
    const cacheable = ext === ".png" || ext === ".jpg" || ext === ".svg" || ext === ".ico" || ext === ".woff2";
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": cacheable ? "public, max-age=86400" : "no-store",
      "content-length": fs.statSync(candidate).size,
    });
    fs.createReadStream(candidate).pipe(res);
    return true;
  }
  return false;
}

export function getHeader(req, name) {
  const key = Object.keys(req.headers).find((h) => h.toLowerCase() === name.toLowerCase());
  return key ? req.headers[key] : undefined;
}
