/**
 * Konfigurasi runtime KampusLedger.
 *
 * Semua nilai dibaca dari environment variable. Tidak ada secret yang
 * ditulis di dalam kode repositori (PRD 9.2 kriteria #3).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

/** Minimal .env loader (tanpa dependensi) - isi tidak pernah dilog. */
function loadDotEnv() {
  const envFile = process.env.KL_ENV_FILE || path.join(ROOT, ".env");
  if (!fs.existsSync(envFile)) return;
  const raw = fs.readFileSync(envFile, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const ROOT_DIR = ROOT;
export const WEB_DIR = path.join(ROOT, "web");

export const config = {
  port: num(process.env.PORT, 8787),
  dataDir: path.resolve(ROOT, process.env.DATA_DIR || "server/data"),
  filesDir: path.resolve(ROOT, process.env.DATA_DIR || "server/data", "files"),
  dbFile: path.resolve(ROOT, process.env.DATA_DIR || "server/data", "db.json"),
  ledgerMode: process.env.LEDGER_MODE === "devnet" ? "devnet" : "simulation",
  rpcUrl: process.env.RPC_URL || "https://api.devnet.solana.com",
  programId: process.env.PROGRAM_ID || null,
  keypairPath: process.env.KEMAHASISWAAN_KEYPAIR || null,
  ipfsApi: process.env.IPFS_API || null,
  ipfsToken: process.env.IPFS_TOKEN || null,
  maxUploadBytes: num(process.env.MAX_UPLOAD_BYTES, 25 * 1024 * 1024),
  explorerCluster: process.env.EXPLORER_CLUSTER || "devnet",
};

/** Public, non-secret config yang dikirim ke browser. */
export function publicConfig() {
  return {
    ledgerMode: config.ledgerMode,
    rpcUrl: config.ledgerMode === "devnet" ? config.rpcUrl : null,
    programId: config.programId,
    explorerCluster: config.explorerCluster,
    maxUploadBytes: config.maxUploadBytes,
    replication: config.ipfsApi ? "ipfs" : "local",
  };
}

export function explorerUrl(kind, id) {
  const base = `https://explorer.solana.com/${kind}/${id}`;
  const params = new URLSearchParams({ cluster: config.explorerCluster });
  return `${base}?${params.toString()}`;
}
