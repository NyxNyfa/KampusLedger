/**
 * Ledger SIMULASI (default untuk prototipe Modul 1).
 *
 * Mirror persis skema akun on-chain (activity_id, doc_hash,
 * disbursed_amount, status, verifier_pubkey, finalized_timestamp) di basis
 * data lokal, sehingga seluruh alur end-to-end dapat diuji tanpa biaya devnet.
 *
 * Tanda tangan transaksi dibuat secara DETERMINISTIK dari konten notarisasi
 * (bukan acak), dan "signer pubkey" di sini hanya placeholder tampilan -
 * bukan keypair, tidak dapat menandatangani apa pun.
 */
import crypto from "node:crypto";
import { base58Encode } from "../../shared/base58.js";
import { ONCHAIN_STATUS } from "../../shared/workflow.js";
import { store } from "../store.js";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/**
 * Signature deterministik berbasis hash konten (kelas signature Solana).
 * Sengaja tidak memakai Math.random agar pengujian dapat direproduksi.
 */
function deterministicSignature(payload) {
  const digest = crypto.createHash("sha512").update(payload).digest();
  let out = "";
  for (let i = 0; i < 64; i += 2) {
    out += BASE58[digest[i] % 58];
    if (i + 1 < digest.length) out += BASE58[digest[i + 1] % 58];
  }
  return out.slice(0, 64);
}

/** Pubkey placeholder deterministik untuk otoritas Kemahasiswaan (simulasi). */
function simulatedAuthority() {
  return base58Encode(crypto.createHash("sha256").update("kampus-ledger/demo/kemahasiswaan-authority").digest());
}

/** Slot simulasi: monoton, berawal dari basis mirip devnet. */
function nextSlot() {
  const slots = store.listNotarizations().map((n) => Number(n.slot) || 0);
  const base = 320_000_000;
  const max = slots.length ? Math.max(...slots) : base - 1;
  return Math.max(base, max) + 1;
}

export const ledgerSim = {
  mode: "simulation",

  describe() {
    return {
      mode: this.mode,
      network: "local-mirror",
      note:
        "Ledger simulasi lokal dengan skema akun identik Solana Devnet. " +
        "Aktifkan LEDGER_MODE=devnet untuk notarisasi nyata.",
      authority: simulatedAuthority(),
    };
  },

  requireReady() {
    // simulasi selalu siap
  },

  /** Simpan mirror state (dipanggil tiap mutasi status off-chain). */
  recordState(activity, { actor }) {
    const existing = store.getNotarization(activity.id);
    if (existing && existing.status === 4) return existing; // finalized immutable
    return store.putNotarization({
      activityId: activity.id,
      onchainStatus: ONCHAIN_STATUS[activity.status] ?? 0,
      docHashHex: existing?.docHashHex ?? null,
      disbursedAmount: activity.disbursement?.amount ?? 0,
      metadataCid: existing?.metadataCid ?? null,
      signerPubkey: simulatedAuthority(),
      slot: existing?.slot ?? nextSlot(),
      txSignature: existing?.txSignature ?? null,
      finalizedTimestamp: existing?.finalizedTimestamp ?? null,
      status: existing?.status ?? ONCHAIN_STATUS[activity.status] ?? 0,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    });
  },

  notarize({ activityId, docHashHex, metadataCid, amount }) {
    const slot = nextSlot();
    const payload = `${activityId}|${docHashHex}|${metadataCid}|${amount}|${slot}`;
    const record = {
      activityId,
      onchainStatus: ONCHAIN_STATUS.FINALIZED,
      docHashHex,
      disbursedAmount: amount,
      metadataCid,
      signerPubkey: simulatedAuthority(),
      slot,
      txSignature: deterministicSignature(payload),
      finalizedTimestamp: Math.floor(Date.now() / 1000),
      status: ONCHAIN_STATUS.FINALIZED,
      updatedAt: new Date().toISOString(),
      updatedBy: "kemahasiswaan",
    };
    store.putNotarization(record);
    return record;
  },

  fetchRecord(activityId) {
    return store.getNotarization(activityId);
  },

  verifyHash(activityId, digestHex) {
    const record = store.getNotarization(activityId);
    if (!record || record.status !== ONCHAIN_STATUS.FINALIZED || !record.docHashHex) {
      return { found: false, reason: "not-finalized" };
    }
    return { found: true, match: record.docHashHex === digestHex, record };
  },
};
