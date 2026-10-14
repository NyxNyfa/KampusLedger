/**
 * Penyimpanan data off-chain KampusLedger.
 *
 * - Metadata aktivitas & hasil AI: single JSON (server/data/db.json).
 * - Berkas (proposal PDF, bukti transfer, foto nota, LPJ final):
 *   content-addressed di server/data/files/<2-hex>/<sha256>.
 *
 * Sesuai PRD §7 SEMUA berkas & PII berada off-chain; hanya hash yang
 * diteruskan ke Solana Devnet.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const EMPTY_DB = () => ({
  version: 1,
  counters: { activity: 0 },
  activities: [],
  receiptIndex: {}, // sha256 foto nota -> activityId (T-02)
  notarizations: [], // mirror state on-chain
  auditLog: [],
});

function ensureDirs() {
  fs.mkdirSync(config.filesDir, { recursive: true });
}

class Store {
  #persistTimer = null;

  constructor() {
    ensureDirs();
    this.data = this.#read();
    this.#persistTimer = null;
  }

  #read() {
    if (!fs.existsSync(config.dbFile)) return EMPTY_DB();
    try {
      const parsed = JSON.parse(fs.readFileSync(config.dbFile, "utf8"));
      const base = EMPTY_DB();
      return { ...base, ...parsed, counters: { ...base.counters, ...(parsed.counters || {}) } };
    } catch (error) {
      console.warn("[store] db.json tidak bisa dibaca, memulai dari nol:", error.message);
      return EMPTY_DB();
    }
  }

  /** Simpan atomik (tmp + rename) sehingga aman terhadap crash. */
  save() {
    ensureDirs();
    const tmp = `${config.dbFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, config.dbFile);
  }

  /** Debounce persist untuk endpoint yang menulis sering. */
  saveSoon(delay = 50) {
    if (this.#persistTimer) clearTimeout(this.#persistTimer);
    this.#persistTimer = setTimeout(() => {
      this.#persistTimer = null;
      this.save();
    }, delay);
  }

  reset() {
    for (const act of this.data.activities) {
      if (act.proposal?.fileId) this.removeFile(act.proposal.fileId);
      if (act.disbursement?.proofFileId) this.removeFile(act.disbursement.proofFileId);
      if (act.lpj?.fileId) this.removeFile(act.lpj.fileId);
      for (const receipt of act.receipts || []) this.removeFile(receipt.fileId);
    }
    this.data = EMPTY_DB();
    this.save();
  }

  // --- aktivitas ---------------------------------------------------------
  listActivities() {
    return [...this.data.activities].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  getActivity(id) {
    return this.data.activities.find((a) => a.id === id) || null;
  }

  insertActivity(activity) {
    this.data.activities.push(activity);
    this.save();
    return activity;
  }

  updateActivity(id, patch) {
    const activity = this.getActivity(id);
    if (!activity) return null;
    Object.assign(activity, patch, { updatedAt: new Date().toISOString() });
    this.save();
    return activity;
  }

  nextActivityId(year = new Date().getFullYear()) {
    const counters = this.data.counters;
    counters.activity = (counters.activity || 0) + 1;
    const seq = String(counters.activity).padStart(4, "0");
    this.save();
    return `KL-${year}-${seq}`;
  }

  // --- berkas ------------------------------------------------------------
  /**
   * Simpan buffer sebagai berkas content-addressed.
   * @param {Buffer} buffer @param {string} name @param {string} mime
   * @returns {{fileId: string, sha256: string, size: number, mime: string, name: string}}
   */
  saveFile(buffer, name = "file", mime = "application/octet-stream") {
    ensureDirs();
    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const ext = extensionFor(name, mime);
    const dir = path.join(config.filesDir, sha256.slice(0, 2));
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${sha256}${ext}`);
    if (!fs.existsSync(target)) {
      const tmp = `${target}.tmp`;
      fs.writeFileSync(tmp, buffer);
      fs.renameSync(tmp, target);
    }
    return { fileId: sha256, sha256, size: buffer.length, mime, name };
  }

  getFile(fileId) {
    if (!/^[0-9a-f]{64}$/i.test(fileId)) return null;
    const dir = path.join(config.filesDir, fileId.slice(0, 2));
    if (!fs.existsSync(dir)) return null;
    const match = fs
      .readdirSync(dir)
      .find((entry) => entry.startsWith(fileId));
    if (!match) return null;
    const full = path.join(dir, match);
    return {
      fileId,
      sha256: fileId,
      path: full,
      size: fs.statSync(full).size,
      extension: path.extname(match),
      name: match,
    };
  }

  removeFile(fileId) {
    const found = this.getFile(fileId);
    if (found) fs.rmSync(found.path, { force: true });
  }

  fileDigest(fileId) {
    const found = this.getFile(fileId);
    if (!found) return null;
    return crypto.createHash("sha256").update(fs.readFileSync(found.path)).digest("hex");
  }

  // --- indeks nota (T-02) -------------------------------------------------
  findReceiptOwner(sha256) {
    return this.data.receiptIndex[sha256] || null;
  }

  indexReceipt(sha256, activityId) {
    this.data.receiptIndex[sha256] = activityId;
    this.save();
  }

  // --- notarisasi (mirror on-chain) ---------------------------------------
  listNotarizations() {
    return [...this.data.notarizations].sort((a, b) => (a.slot > b.slot ? -1 : 1));
  }

  getNotarization(activityId) {
    return this.data.notarizations.find((n) => n.activityId === activityId) || null;
  }

  putNotarization(record) {
    const existing = this.getNotarization(record.activityId);
    if (existing) {
      Object.assign(existing, record);
    } else {
      this.data.notarizations.push(record);
    }
    this.save();
    return this.getNotarization(record.activityId);
  }

  // --- audit log ----------------------------------------------------------
  addAudit(entry) {
    const record = {
      id: `LOG-${String(this.data.auditLog.length + 1).padStart(5, "0")}`,
      at: new Date().toISOString(),
      ...entry,
    };
    this.data.auditLog.push(record);
    if (this.data.auditLog.length > 2000) {
      this.data.auditLog = this.data.auditLog.slice(-2000);
    }
    this.saveSoon();
    return record;
  }

  auditFor(activityId) {
    return this.data.auditLog.filter((e) => e.activityId === activityId).reverse();
  }
}

function extensionFor(name, mime) {
  const fromName = path.extname(name || "").toLowerCase();
  if (fromName && /^\.[a-z0-9]{1,8}$/.test(fromName)) return fromName;
  const map = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "application/octet-stream": ".bin",
  };
  return map[mime] || ".bin";
}

export const store = new Store();
