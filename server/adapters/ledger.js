/**
 * Fasade ledger: memilih backend simulasi atau Solana Devnet sesuai
 * LEDGER_MODE. Menyediakan API seragam untuk lapisan API HTTP.
 */
import { config } from "../config.js";
import { ledgerSim } from "./ledger-sim.js";
import { ledgerDevnet } from "./ledger-devnet.js";

const backend = config.ledgerMode === "devnet" ? ledgerDevnet : ledgerSim;

export const ledger = backend;
export const ledgerMode = config.ledgerMode;

export function describeBackend() {
  return backend.describe();
}

/** Simpan mirror state on-chain untuk sebuah aktivitas. */
export function mirrorState(activity, { actor, signature } = {}) {
  return backend.recordState(activity, { actor, signature });
}

/** Siapkan akun ledger on-chain (idempoten). */
export async function ensureAccount(activity) {
  if (config.ledgerMode !== "devnet") return mirrorState(activity, {});
  return backend.initLedger(activity.activityNumber);
}

/**
 * Notarisasi final (F-04): menulis doc_hash + metadata CID on-chain dan
 * mengembalikan tanda tangan transaksi.
 */
export async function notarizeActivity(activity, { actor } = {}) {
  const docHashHex = activity.lpj?.sha256;
  if (!docHashHex) throw new Error("LPJ final belum diunggah");
  const metadataCid = activity.lpj?.cid || "";

  const record = await backend.notarize({
    activityId: activity.id,
    activityNumber: activity.activityNumber,
    docHashHex,
    metadataCid,
    amount: activity.disbursement?.amount ?? 0,
  });

  const txSignature = typeof record === "string" ? record : record.txSignature;
  mirrorState(activity, { actor, signature: txSignature });
  return typeof record === "string" ? { txSignature, signerPubkey: null } : record;
}

/** Baca record on-chain (devnet) atau mirror (simulasi). */
export function fetchRecord(activityId) {
  const record = backend.fetchRecord(activityId);
  return Promise.resolve(record);
}

/** Verifikasi hash dokumen terhadap catatan on-chain (F-05 / T-03). */
export function verifyHash(activityId, digestHex) {
  const result = backend.verifyHash(activityId, digestHex);
  return Promise.resolve(result);
}
