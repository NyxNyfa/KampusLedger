/**
 * Workflow state machine KampusLedger (PRD F-03).
 *
 * DRAFT -> SUBMITTED -> APPROVED -> DISBURSED -> LPJ_SUBMITTED -> FINALIZED
 *            ^            |
 *            |            v
 *            +---- REVISION_REQUESTED (catatan revisi wajib)
 *
 * Modul ini sengaja bebas dependensi agar bisa diimpor oleh server (Node)
 * maupun browser (UI stepper + guard).
 */

export const Status = Object.freeze({
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  REVISION_REQUESTED: "REVISION_REQUESTED",
  APPROVED: "APPROVED",
  DISBURSED: "DISBURSED",
  LPJ_SUBMITTED: "LPJ_SUBMITTED",
  FINALIZED: "FINALIZED",
});

export const STATUS_ORDER = [
  Status.DRAFT,
  Status.SUBMITTED,
  Status.APPROVED,
  Status.DISBURSED,
  Status.LPJ_SUBMITTED,
  Status.FINALIZED,
];

/** Peta ke enum status program on-chain (PRD §7). */
export const ONCHAIN_STATUS = Object.freeze({
  [Status.DRAFT]: 0,
  [Status.SUBMITTED]: 0,
  [Status.REVISION_REQUESTED]: 0,
  [Status.APPROVED]: 1,
  [Status.DISBURSED]: 2,
  [Status.LPJ_SUBMITTED]: 3,
  [Status.FINALIZED]: 4,
});

export const STATUS_LABEL = Object.freeze({
  [Status.DRAFT]: "Draf",
  [Status.SUBMITTED]: "Diajukan",
  [Status.REVISION_REQUESTED]: "Perlu Revisi",
  [Status.APPROVED]: "Disetujui",
  [Status.DISBURSED]: "Dana Cair",
  [Status.LPJ_SUBMITTED]: "LPJ Diajukan",
  [Status.FINALIZED]: "Sah On-Chain",
});

export const STATUS_HINT = Object.freeze({
  [Status.DRAFT]: "Lengkapi proposal dan ajukan ke Kemahasiswaan.",
  [Status.SUBMITTED]: "Menunggu review Kemahasiswaan.",
  [Status.REVISION_REQUESTED]: "Perbaiki sesuai catatan lalu ajukan ulang.",
  [Status.APPROVED]: "Proposal disetujui. Menunggu pencatatan transfer.",
  [Status.DISBURSED]: "Dana telah dicairkan. Unggah nota belanja dan ajukan LPJ.",
  [Status.LPJ_SUBMITTED]: "LPJ final diajukan. Menunggu sah & notarisasi.",
  [Status.FINALIZED]: "Dokumen final telah dicatat permanen di Solana Devnet.",
});

/** Transisi sah: [from, to]. */
export const TRANSITIONS = Object.freeze([
  [Status.DRAFT, Status.SUBMITTED],
  [Status.SUBMITTED, Status.APPROVED],
  [Status.SUBMITTED, Status.REVISION_REQUESTED],
  [Status.REVISION_REQUESTED, Status.SUBMITTED],
  [Status.APPROVED, Status.DISBURSED],
  [Status.DISBURSED, Status.LPJ_SUBMITTED],
  [Status.LPJ_SUBMITTED, Status.FINALIZED],
]);

export function canTransition(from, to) {
  if (from === Status.FINALIZED) return false; // terminal, tidak bisa di-override
  return TRANSITIONS.some(([a, b]) => a === from && b === to);
}

export function requireTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new Error(
      `Transisi status tidak diizinkan: ${from} -> ${to}`
    );
  }
}

/**
 * Guard F-03: LPJ tidak boleh diajukan sebelum proposal disetujui DAN
 * bukti transfer dicatat.
 */
export function canSubmitLpj(status) {
  return status === Status.DISBURSED;
}

export function isTerminal(status) {
  return status === Status.FINALIZED;
}

/** Indeks untuk stepper UI (REVISION_REQUESTED dianggap sejajar SUBMITTED). */
export function stepIndex(status) {
  const map = { [Status.REVISION_REQUESTED]: 1 };
  const key = map[status] ?? status;
  const index = STATUS_ORDER.indexOf(key);
  return index === -1 ? 0 : index;
}

/** Badge tone untuk UI. */
export function statusTone(status) {
  switch (status) {
    case Status.FINALIZED:
      return "valid";
    case Status.APPROVED:
    case Status.DISBURSED:
      return "ok";
    case Status.REVISION_REQUESTED:
      return "danger";
    case Status.LPJ_SUBMITTED:
      return "pending";
    default:
      return "neutral";
  }
}

export function validateStatus(value) {
  return Object.hasOwn(ONCHAIN_STATUS, value ?? "");
}
