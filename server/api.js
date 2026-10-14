/**
 * Lapisan API & aturan bisnis KampusLedger.
 *
 * Tanggung jawab:
 *  - otorisasi peran (UKM / Kemahasiswaan / Auditor-Publik)
 *  - state machine workflow (F-03) + guard afkir ketaatan
 *  - hash berkas otoritatif di sisi server (browser hanya perantara)
 *  - delegasi notarisasi ke adapter ledger (simulasi / devnet)
 */
import crypto from "node:crypto";
import { config, publicConfig, explorerUrl } from "./config.js";
import { store } from "./store.js";
import {
  sendJson,
  sendError,
  readJsonBody,
  decodeFilePayload,
  getHeader,
} from "./http.js";
import { sha256ToCid, normalizeDigestInput } from "../shared/multihash.js";
import {
  ONCHAIN_STATUS,
  Status,
  canTransition,
  canSubmitLpj,
  requireTransition,
} from "../shared/workflow.js";
import {
  describeBackend,
  ensureAccount,
  fetchRecord,
  mirrorState,
  notarizeActivity,
  verifyHash,
} from "./adapters/ledger.js";

/** Sesi demo dalam memori (tanpa password, tanpa secret persistence). */
export const sessions = new Map();

const ROLES = {
  UKM: "ukm",
  KEMAHASISWAAN: "kemahasiswaan",
  AUDITOR: "auditor",
};

export const DEMO_ACCOUNTS = [
  { role: ROLES.UKM, name: "Bendahara BEM", ukm: "BEM Fakultas Teknik" },
  { role: ROLES.UKM, name: "Ketua UKM Robotics", ukm: "UKM Robotics" },
  { role: ROLES.KEMAHASISWAAN, name: "Staf Kemahasiswaan", ukm: "—" },
  { role: ROLES.AUDITOR, name: "Auditor Musker", ukm: "—" },
];

const sessionFor = (req) => {
  const token = getHeader(req, "x-session-token");
  if (!token) return null;
  return sessions.get(token) || null;
};

function authorize(req, roles) {
  const session = sessionFor(req);
  if (!session) {
    return { error: () => sendError(req.__res, 401, "NO_SESSION", "Sesi tidak ditemukan, silakan masuk kembali.") };
  }
  if (roles && !roles.includes(session.role)) {
    return { error: () => sendError(req.__res, 403, "FORBIDDEN", "Peran Anda tidak berwenang untuk aksi ini.") };
  }
  return { session };
}

const fail = (message, code = "INVALID", status = 400, extra = {}) =>
  Object.assign(new Error(message), { code, status, ...extra });

// ---------------------------------------------------------------------------
// Aturan bisnis
// ---------------------------------------------------------------------------

function transition(activity, to, { actor, note, signature }) {
  requireTransition(activity.status, to);
  activity.status = to;
  activity.updatedAt = new Date().toISOString();
  store.addAudit({
    activityId: activity.id,
    actor: actor || "sistem",
    role: "—",
    action: `status:${to}`,
    detail: note || `status berubah menjadi ${to}`,
  });
  mirrorState(activity, { actor, signature });
}

function publicActivity(activity) {
  // Ringkasan aman untuk tampilan (tanpa data PII).
  const spent = (activity.receipts || []).reduce((sum, r) => sum + (r.ocr?.total || 0), 0);
  const disbursed = activity.disbursement?.amount ?? 0;
  return {
    id: activity.id,
    activityNumber: activity.activityNumber,
    title: activity.title,
    ukmName: activity.ukmName,
    ownerName: activity.ownerName,
    status: activity.status,
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt,
    rab: activity.rab,
    proposal: activity.proposal
      ? {
          fileName: activity.proposal.fileName,
          size: activity.proposal.size,
          sha256: activity.proposal.sha256,
          uploadedAt: activity.proposal.uploadedAt,
          validation: activity.proposal.validation,
        }
      : null,
    disbursement: activity.disbursement,
    receipts: (activity.receipts || []).map((r) => ({
      id: r.id,
      fileName: r.fileName,
      size: r.size,
      sha256: r.sha256,
      uploadedAt: r.uploadedAt,
      redaction: r.redaction,
      ocr: r.ocr,
      manualAdjusted: Boolean(r.manualAdjusted),
    })),
    recap: { disbursed, spent, remaining: disbursed - spent },
    lpj: activity.lpj
      ? {
          fileName: activity.lpj.fileName,
          size: activity.lpj.size,
          sha256: activity.lpj.sha256,
          cid: activity.lpj.cid,
          submittedAt: activity.lpj.submittedAt,
          version: activity.lpj.version,
        }
      : null,
    decision: activity.decision,
    revisions: activity.revisions || [],
    notarization: activity.notarization || null,
  };
}

// ---------------------------------------------------------------------------
// Handler API
// ---------------------------------------------------------------------------

export const handlers = {
  "GET /api/config": {
    public: true,
    handle() {
      return { status: 200, body: { ok: true, config: publicConfig() } };
    },
  },

  "POST /api/session": {
    public: true,
    handle(body) {
      const role = String(body.role || "");
      const name = String(body.name || "").slice(0, 64);
      if (!Object.values(ROLES).includes(role)) {
        throw fail("Peran tidak dikenal", "BAD_ROLE", 400);
      }
      if (name.length < 3) throw fail("Nama minimal 3 karakter", "BAD_NAME", 400);
      const token = crypto.randomBytes(24).toString("hex"); // hanya di memori
      const session = { token, role, name, createdAt: Date.now() };
      sessions.set(token, session);
      return { status: 200, body: { ok: true, token, session: { role, name } } };
    },
  },

  "GET /api/reference": {
    public: true,
    handle() {
      return {
        status: 200,
        body: {
          ok: true,
          backend: describeBackend(),
          accounts: DEMO_ACCOUNTS,
          roles: ROLES,
          statusEnum: ONCHAIN_STATUS,
        },
      };
    },
  },

  "POST /api/activities": {
    roles: [ROLES.UKM],
    handle(body, session) {
      const title = String(body.title || "").trim();
      const ukmName = String(body.ukmName || "").trim();
      const items = Array.isArray(body.rab?.items) ? body.rab.items : [];
      if (title.length < 5) throw fail("Judul kegiatan minimal 5 karakter", "BAD_TITLE");
      if (ukmName.length < 3) throw fail("Nama UKM/organisasi minimal 3 karakter", "BAD_UKM");
      if (items.length === 0) throw fail("Minimal satu pos RAB diperlukan", "NO_RAB");

      const cleanItems = items.map((item, index) => {
        const label = String(item.label || "").trim();
        const amount = Number(item.amount);
        if (!label) throw fail(`Pos RAB #${index + 1} belum diberi label`, "BAD_RAB_ITEM");
        if (!Number.isFinite(amount) || amount <= 0) {
          throw fail(`Nominal pos "${label}" tidak valid`, "BAD_RAB_ITEM");
        }
        return { label, amount: Math.round(amount) };
      });
      const rabTotal = cleanItems.reduce((sum, item) => sum + item.amount, 0);

      // Proposal wajib disertakan saat pembuatan draft (unggahan langsung).
      let proposal = null;
      if (body.proposal?.dataBase64) {
        const file = decodeFilePayload(body.proposal);
        proposal = {
          ...store.saveFile(file.buffer, file.name, file.mime),
          fileName: file.name,
          mime: file.mime,
          validation: body.proposal.validation || null,
          uploadedAt: new Date().toISOString(),
        };
      }

      const number = (store.data.counters.activity || 0) + 1;
      const id = `KL-${new Date().getFullYear()}-${String(number).padStart(4, "0")}`;
      store.data.counters.activity = number;

      const activity = {
        id,
        activityNumber: number,
        title,
        ukmName,
        ownerName: session.name,
        status: Status.DRAFT,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rab: { items: cleanItems, total: rabTotal },
        proposal,
        disbursement: null,
        receipts: [],
        lpj: null,
        decision: null,
        revisions: [],
        notarization: null,
      };
      store.insertActivity(activity);
      ensureAccount(activity).catch(() => {});
      store.addAudit({
        activityId: id,
        actor: session.name,
        role: ROLES.UKM,
        action: "create",
        detail: `Draf kegiatan "${title}" dibuat (RAB ${rabTotal})`,
      });
      return { status: 201, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "GET /api/activities": {
    handle(_body, session) {
      let list = store.listActivities();
      if (session.role === ROLES.UKM) {
        list = list.filter((a) => a.ownerName === session.name || a.ownerName === "—");
      }
      const query = String(_body.query || "").trim().toLowerCase();
      if (query) {
        list = list.filter(
          (a) =>
            a.id.toLowerCase().includes(query) ||
            a.title.toLowerCase().includes(query) ||
            a.ukmName.toLowerCase().includes(query)
        );
      }
      const status = String(_body.status || "");
      if (status) list = list.filter((a) => a.status === status);
      return {
        status: 200,
        body: {
          ok: true,
          activities: list.map(publicActivity),
          backend: describeBackend(),
        },
      };
    },
  },

  "GET /api/activities/:id": {
    async handle(_body, _session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      const record = await fetchRecord(activity.id);
      return {
        status: 200,
        body: { ok: true, activity: publicActivity(activity), record, audit: store.auditFor(activity.id) },
      };
    },
  },

  "POST /api/activities/:id/proposal": {
    roles: [ROLES.UKM, ROLES.KEMAHASISWAAN],
    async handle(body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (session.role === ROLES.UKM && activity.ownerName !== session.name) {
        throw fail("Kegiatan ini bukan milik akun Anda", "NOT_OWNER", 403);
      }
      if (activity.status === Status.FINALIZED) {
        throw fail("Dokumen sudah disahkan, tidak dapat diubah", "ALREADY_FINALIZED", 409);
      }
      const file = decodeFilePayload(body);
      if (String(file.mime) !== "application/pdf") {
        throw fail("Proposal harus berformat PDF", "BAD_TYPE");
      }
      activity.proposal = {
        ...store.saveFile(file.buffer, file.name, file.mime),
        fileName: file.name,
        mime: file.mime,
        validation: body.validation || null,
        uploadedAt: new Date().toISOString(),
      };
      activity.updatedAt = new Date().toISOString();
      store.save();
      store.addAudit({
        activityId: activity.id,
        actor: session.name,
        role: session.role,
        action: "upload:proposal",
        detail: `Proposal diunggah (${file.name})`,
      });
      return { status: 200, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/submit": {
    roles: [ROLES.UKM],
    handle(_body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (activity.ownerName !== session.name) throw fail("Bukan pemilik kegiatan", "NOT_OWNER", 403);
      if (!activity.proposal) throw fail("Proposal PDF wajib diunggah lebih dulu", "NO_PROPOSAL");
      if (activity.proposal.validation?.blocked) {
        throw fail(
          activity.proposal.validation.message || "Validasi template AI belum lolos",
          "AI_TEMPLATE_REJECTED",
          422
        );
      }
      transition(activity, Status.SUBMITTED, { actor: session.name });
      store.updateActivity(activity.id, {});
      return { status: 200, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/decision": {
    roles: [ROLES.KEMAHASISWAAN],
    handle(body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      const action = String(body.action || "");
      const note = String(body.note || "").trim();

      if (action === "approve") {
        if (activity.status !== Status.SUBMITTED) {
          throw fail("Hanya proposal berstatus SUBMITTED yang dapat disetujui", "BAD_STATUS", 409);
        }
        activity.decision = { approvedAt: new Date().toISOString(), approver: session.name, note: note || null };
        transition(activity, Status.APPROVED, { actor: session.name, note: note || "Proposal disetujui" });
      } else if (action === "reject") {
        if (activity.status !== Status.SUBMITTED) {
          throw fail("Hanya proposal berstatus SUBMITTED yang dapat ditolak", "BAD_STATUS", 409);
        }
        if (note.length < 10) {
          throw fail("Catatan revisi minimal 10 karakter", "NOTE_TOO_SHORT", 400);
        }
        activity.revisions = [...(activity.revisions || []), { note, createdAt: new Date().toISOString(), reviewer: session.name }];
        activity.decision = { rejectedAt: new Date().toISOString(), reviewer: session.name, note };
        transition(activity, Status.REVISION_REQUESTED, { actor: session.name, note });
      } else {
        throw fail("Aksi tidak dikenal (approve|reject)", "BAD_ACTION", 400);
      }
      store.updateActivity(activity.id, {});
      return { status: 200, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/disbursement": {
    roles: [ROLES.KEMAHASISWAAN],
    handle(body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (activity.status === Status.FINALIZED) {
        throw fail("Aktivitas sudah difinalisasi", "ALREADY_FINALIZED", 409);
      }
      if (!canTransition(activity.status, Status.DISBURSED)) {
        throw fail("Proposal harus disetujui sebelum pencatatan dana", "BAD_STATUS", 409, {
          currentStatus: activity.status,
        });
      }
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw fail("Nominal transfer tidak valid", "BAD_AMOUNT");
      }
      const plafon = activity.rab.total;
      const override = Boolean(body.overrideApproved);
      if (amount > plafon && !override) {
        // PRD 5.2: tolak penyimpanan bila melebihi plafon tanpa konfirmasi admin.
        throw fail(
          `Nominal ${amount} melebihi plafon RAB ${plafon}. Konfirmasi persetujuan admin diperlukan.`,
          "PLAFON_EXCEEDED",
          422,
          { amount, plafon }
        );
      }
      const date = String(body.date || "");
      const proofFile = decodeFilePayload(body.proof || {});
      const allowed = ["application/pdf", "image/jpeg", "image/png"];
      if (!allowed.includes(String(proofFile.mime))) {
        throw fail("Bukti transfer harus PDF/JPG/PNG", "BAD_TYPE");
      }
      const proofStored = store.saveFile(proofFile.buffer, proofFile.name, proofFile.mime);

      activity.disbursement = {
        amount: Math.round(amount),
        date,
        bankName: String(body.bankName || "").slice(0, 64),
        reference: String(body.reference || "").slice(0, 64),
        proofFileId: proofStored.fileId,
        proofFileName: proofFile.name,
        proofSha256: proofStored.sha256,
        recordedBy: session.name,
        recordedAt: new Date().toISOString(),
        overrideUsed: amount > plafon,
        lockedAmount: Math.round(amount),
        locked: true,
      };
      transition(activity, Status.DISBURSED, {
        actor: session.name,
        note: `Dana dicatat: ${amount}${activity.disbursement.overrideUsed ? " (melebihi plafon, dengan konfirmasi admin)" : ""}`,
      });
      store.updateActivity(activity.id, {});
      return { status: 200, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/receipts": {
    roles: [ROLES.UKM, ROLES.KEMAHASISWAAN],
    handle(body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (![Status.DISBURSED, Status.LPJ_SUBMITTED].includes(activity.status)) {
        throw fail("Nota belanja hanya dapat diunggah setelah dana dicairkan", "BAD_STATUS", 409);
      }
      if (activity.status === Status.FINALIZED) {
        throw fail("Dokumen sudah disahkan", "ALREADY_FINALIZED", 409);
      }
      const file = decodeFilePayload(body.file || {});
      const maxReceipt = 5 * 1024 * 1024;
      if (file.size > maxReceipt) {
        throw fail("Ukuran foto nota maksimal 5 MB", "FILE_TOO_LARGE", 413);
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(String(file.mime))) {
        throw fail("Nota belanja harus berformat JPG/PNG", "BAD_TYPE");
      }

      // T-02: cegah replay nota untuk kegiatan lain (hash biner berulang).
      const stored = store.saveFile(file.buffer, file.name, file.mime);
      const existing = store.findReceiptOwner(stored.sha256);
      if (existing && existing !== activity.id) {
        store.removeFile(stored.fileId);
        throw fail(
          `Nota belanja ini sudah pernah diunggah pada kegiatan ${existing}`,
          "DUPLICATE_RECEIPT",
          409,
          { firstSeenIn: existing }
        );
      }

      const ocr = body.ocr || null;
      const receipt = {
        id: `RCP-${activity.id}-${String((activity.receipts || []).length + 1).padStart(2, "0")}`,
        fileId: stored.fileId,
        sha256: stored.sha256,
        fileName: file.name,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        redaction: body.redaction || { redacted: false, types: [] },
        ocr: ocr
          ? {
              vendor: String(ocr.vendor || "").slice(0, 96),
              date: String(ocr.date || "").slice(0, 32),
              items: Array.isArray(ocr.items)
                ? ocr.items.slice(0, 40).map((item) => ({
                    label: String(item.label || "").slice(0, 120),
                    qty: Number(item.qty) || 1,
                    price: Number(item.price) || 0,
                    total: Number(item.total) || 0,
                  }))
                : [],
              total: Number(ocr.total) || 0,
              confidence: Number(ocr.confidence) || 0,
              warnings: Array.isArray(ocr.warnings) ? ocr.warnings.slice(0, 20) : [],
            }
          : null,
        manualAdjusted: Boolean(body.manualAdjusted),
      };
      if (receipt.ocr && !Number.isFinite(receipt.ocr.total)) receipt.ocr.total = 0;
      activity.receipts = [...(activity.receipts || []), receipt];
      store.indexReceipt(stored.sha256, activity.id);
      activity.updatedAt = new Date().toISOString();
      store.updateActivity(activity.id, {});
      store.addAudit({
        activityId: activity.id,
        actor: session.name,
        role: session.role,
        action: "upload:receipt",
        detail: `Nota ${file.name} diunggah (hash ${stored.sha256.slice(0, 12)}…)`,
      });
      return { status: 201, body: { ok: true, receipt, activity: publicActivity(activity) } };
    },
  },

  "PATCH /api/activities/:id/receipts/:receiptId": {
    roles: [ROLES.UKM, ROLES.KEMAHASISWAAN],
    handle(body, _session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      const receipt = (activity.receipts || []).find((r) => r.id === params.receiptId);
      if (!receipt) throw fail("Nota tidak ditemukan", "NOT_FOUND", 404);
      if (activity.status === Status.FINALIZED) {
        throw fail("Dokumen sudah disahkan", "ALREADY_FINALIZED", 409);
      }
      const ocr = body.ocr || {};
      receipt.ocr = {
        vendor: String(ocr.vendor ?? receipt.ocr?.vendor ?? "").slice(0, 96),
        date: String(ocr.date ?? receipt.ocr?.date ?? "").slice(0, 32),
        items: Array.isArray(ocr.items)
          ? ocr.items.map((item) => ({
              label: String(item.label || "").slice(0, 120),
              qty: Number(item.qty) || 1,
              price: Number(item.price) || 0,
              total: Number(item.total) || 0,
            }))
          : (receipt.ocr?.items ?? []),
        total: Number(ocr.total ?? receipt.ocr?.total ?? 0) || 0,
        confidence: Number(ocr.confidence ?? receipt.ocr?.confidence ?? 1) || 0,
        warnings: Array.isArray(ocr.warnings) ? ocr.warnings.slice(0, 20) : [],
      };
      receipt.manualAdjusted = true;
      activity.updatedAt = new Date().toISOString();
      store.updateActivity(activity.id, {});
      store.addAudit({
        activityId: activity.id,
        actor: _session.name,
        role: _session.role,
        action: "ocr:manual-adjust",
        detail: `Hasil OCR nota ${receipt.id} disesuaikan manual`,
      });
      return { status: 200, body: { ok: true, receipt, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/lpj": {
    roles: [ROLES.UKM],
    handle(body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (activity.ownerName !== session.name) throw fail("Bukan pemilik kegiatan", "NOT_OWNER", 403);
      if (!canSubmitLpj(activity.status)) {
        // F-03: blokir LPJ sebelum proposal disetujui & bukti transfer dicatat.
        throw fail(
          "LPJ hanya dapat diajukan setelah proposal disetujui dan dana dicairkan",
          "BAD_STATUS",
          409,
          { currentStatus: activity.status }
        );
      }
      if (activity.status === Status.FINALIZED) {
        throw fail("Dokumen sudah disahkan, LPJ tidak dapat diajukan ulang", "ALREADY_FINALIZED", 409);
      }
      const file = decodeFilePayload(body.file || {});
      if (String(file.mime) !== "application/pdf") throw fail("LPJ harus berformat PDF", "BAD_TYPE");
      const stored = store.saveFile(file.buffer, file.name, file.mime);
      const sha256 = stored.sha256;
      activity.lpj = {
        fileId: stored.fileId,
        fileName: file.name,
        size: file.size,
        sha256,
        cid: sha256ToCid(sha256),
        submittedAt: new Date().toISOString(),
        submittedBy: session.name,
        version: (activity.lpj?.version ?? 0) + 1,
      };
      transition(activity, Status.LPJ_SUBMITTED, { actor: session.name, note: `LPJ final diunggah v${activity.lpj.version}` });
      store.updateActivity(activity.id, {});
      return { status: 200, body: { ok: true, activity: publicActivity(activity) } };
    },
  },

  "POST /api/activities/:id/notarize": {
    roles: [ROLES.KEMAHASISWAAN],
    async handle(_body, session, params) {
      const activity = store.getActivity(params.id);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (activity.status === Status.FINALIZED) {
        throw fail("Dokumen sudah tersahkan permanen", "ALREADY_FINALIZED", 409);
      }
      if (activity.status !== Status.LPJ_SUBMITTED) {
        throw fail("LPJ final harus diajukan terlebih dahulu", "BAD_STATUS", 409);
      }
      if (!activity.lpj?.fileId) throw fail("LPJ final belum tersedia", "NO_LPJ");
      if (!activity.disbursement?.lockedAmount) {
        throw fail("Nominal dana belum dikunci", "NO_DISBURSEMENT", 409);
      }

      // Hash otoritatif dihitung ulang dari berkas tersimpan (bukan dari klien).
      const digest = store.fileDigest(activity.lpj.fileId);
      if (!digest) throw fail("Berkas LPJ hilang dari penyimpanan", "FILE_MISSING", 500);
      if (digest !== activity.lpj.sha256) {
        activity.lpj.sha256 = digest;
        activity.lpj.cid = sha256ToCid(digest);
      }

      const record = await notarizeActivity(activity, { actor: session.name });
      activity.notarization = {
        txSignature: record.txSignature,
        docHash: digest,
        cid: activity.lpj.cid,
        disbursedAmount: activity.disbursement.lockedAmount,
        signerPubkey: record.signerPubkey,
        finalizedAt: new Date(
          (record.finalizedTimestamp || Math.floor(Date.now() / 1000)) * 1000
        ).toISOString(),
        slot: record.slot ?? null,
        mode: describeBackend().mode,
        explorerUrl: record.txSignature
          ? describeBackend().mode === "devnet"
            ? explorerUrl("tx", record.txSignature)
            : null
          : null,
      };
      activity.status = Status.FINALIZED;
      activity.updatedAt = new Date().toISOString();
      store.save();
      store.addAudit({
        activityId: activity.id,
        actor: session.name,
        role: ROLES.KEMAHASISWAAN,
        action: "notarize",
        detail: `Hash LPJ dicatat on-chain (${digest.slice(0, 16)}…)`,
      });
      return {
        status: 200,
        body: { ok: true, activity: publicActivity(activity), record: activity.notarization },
      };
    },
  },

  // --- Portal audit (publik, tanpa PII) -------------------------------------

  "GET /api/audit/records": {
    public: true,
    handle() {
      const records = store
        .listNotarizations()
        .filter((n) => n.status === ONCHAIN_STATUS.FINALIZED && n.docHashHex)
        .map((n) => {
          const activity = store.getActivity(n.activityId);
          return {
            activityId: n.activityId,
            title: activity?.title ?? "(kegiatan tidak ditemukan)",
            ukmName: activity?.ukmName ?? "—",
            docHash: n.docHashHex,
            cid: n.metadataCid,
            disbursedAmount: n.disbursedAmount,
            finalizedAt: n.finalizedTimestamp
              ? new Date(n.finalizedTimestamp * 1000).toISOString()
              : null,
            signerPubkey: n.signerPubkey,
            txSignature: n.txSignature,
            fileName: activity?.lpj?.fileName ?? null,
          };
        });
      return { status: 200, body: { ok: true, records } };
    },
  },

  "GET /api/audit/:activityId": {
    public: true,
    async handle(_body, _s, params) {
      const activity = store.getActivity(params.activityId);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      const record = await fetchRecord(activity.id);
      const finalized = activity.status === Status.FINALIZED && record?.status === ONCHAIN_STATUS.FINALIZED;
      return {
        status: 200,
        body: {
          ok: true,
          record: {
            activityId: activity.id,
            title: activity.title,
            ukmName: activity.ukmName,
            status: activity.status,
            finalized,
            docHash: activity.lpj?.sha256 ?? record?.docHashHex ?? null,
            cid: activity.lpj?.cid ?? record?.metadataCid ?? null,
            disbursedAmount: activity.disbursement?.lockedAmount ?? record?.disbursedAmount ?? 0,
            finalizedAt: activity.notarization?.finalizedAt ?? null,
            signerPubkey: activity.notarization?.signerPubkey ?? record?.signerPubkey ?? null,
            txSignature: activity.notarization?.txSignature ?? record?.txSignature ?? null,
            slot: activity.notarization?.slot ?? record?.slot ?? null,
            mode: describeBackend().mode,
            fileName: activity.lpj?.fileName ?? null,
            fileSize: activity.lpj?.size ?? null,
            fileId: activity.status === Status.FINALIZED ? (activity.lpj?.fileId ?? null) : null,
            spendSummary: {
              disbursed: activity.disbursement?.lockedAmount ?? 0,
              spent: (activity.receipts || []).reduce((s, r) => s + (r.ocr?.total || 0), 0),
              receiptCount: (activity.receipts || []).length,
            },
          },
        },
      };
    },
  },

  "GET /api/audit/:activityId/file": {
    public: true,
    handle(_body, _s, params) {
      const activity = store.getActivity(params.activityId);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);
      if (activity.status !== Status.FINALIZED || !activity.lpj?.fileId) {
        throw fail(
          "Berkas LPJ hanya tersedia untuk dokumen yang telah disahkan on-chain.",
          "NOT_FINALIZED",
          409
        );
      }
      const file = store.getFile(activity.lpj.fileId);
      if (!file) throw fail("Berkas tidak ditemukan", "NOT_FOUND", 404);
      return {
        status: 200,
        body: null,
        file: { stream: file, mime: "application/pdf", name: activity.lpj.fileName },
      };
    },
  },

  "POST /api/audit/verify": {
    public: true,
    async handle(body) {
      const activityId = String(body.activityId || "").trim().toUpperCase();
      const digestInput = String(body.digest || "").trim();
      const activity = store.getActivity(activityId);
      if (!activity) throw fail("Kegiatan tidak ditemukan", "NOT_FOUND", 404);

      const digest = normalizeDigestInput(digestInput);
      if (!digest) {
        throw fail(
          "Format hash/CID tidak valid. Gunakan SHA-256 (64 hex) atau CID bafkrei…",
          "BAD_DIGEST",
          400
        );
      }
      const result = await verifyHash(activityId, digest);
      if (!result.found) {
        return {
          status: 200,
          body: {
            ok: true,
            status: "NOT_FINALIZED",
            message:
              activity.status === "FINALIZED"
                ? "Catatan on-chain tidak ditemukan untuk kegiatan ini."
                : "Dokumen kegiatan ini belum disahkan (status: " + activity.status + ").",
          },
        };
      }
      return {
        status: 200,
        body: {
          ok: true,
          status: result.match ? "VALID" : "TAMPERED",
          match: result.match,
          digest,
          record: {
            docHash: result.record.docHashHex,
            cid: result.record.metadataCid,
            disbursedAmount: result.record.disbursedAmount,
            signerPubkey: result.record.signerPubkey,
            finalizedTimestamp: result.record.finalizedTimestamp,
            txSignature: result.record.txSignature,
            mode: describeBackend().mode,
          },
        },
      };
    },
  },

  "GET /api/files/:fileId": {
    handle(_body, _s, params) {
      const file = store.getFile(params.fileId);
      if (!file) throw fail("Berkas tidak ditemukan", "NOT_FOUND", 404);
      const mimeByExt = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
      return {
        status: 200,
        body: null,
        file: { stream: file, mime: mimeByExt[file.extension] || "application/octet-stream" },
      };
    },
  },

  "POST /api/admin/reset": {
    roles: [ROLES.KEMAHASISWAAN, ROLES.UKM, ROLES.AUDITOR],
    async handle(_body, session) {
      const { resetDemoData } = await import("./seed.js");
      await resetDemoData();
      store.addAudit({
        activityId: null,
        actor: session.name,
        role: session.role,
        action: "admin:reset",
        detail: "Data demo dikembalikan ke kondisi awal dan di-seed ulang",
      });
      return { status: 200, body: { ok: true, activities: store.listActivities().length } };
    },
  },
};

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

const ROUTES = Object.entries(handlers).map(([pattern, definition]) => {
  const [method, path] = pattern.split(" ");
  const keys = [];
  const regex = new RegExp(
    "^" +
      path
        .split("/")
        .map((segment) => (segment.startsWith(":") ? (keys.push(segment.slice(1)), "([^/]+)") : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
        .join("/") +
      "$"
  );
  return { method, regex, keys, definition };
});

export async function handleApi(req, res, pathname, query) {
  const url = new URL(req.url, "http://localhost");
  for (const route of ROUTES) {
    if (route.method !== req.method) continue;
    const match = route.regex.exec(pathname);
    if (!match) continue;
    const params = {};
    route.keys.forEach((key, index) => {
      params[key] = decodeURIComponent(match[index + 1]);
    });

    req.__res = res;
    let body = {};
    if (req.method === "POST" || req.method === "PATCH") {
      try {
        body = await readJsonBody(req, config.maxUploadBytes * 2);
      } catch (error) {
        return sendError(res, error.status || 400, error.code || "BAD_BODY", error.message);
      }
    }

    if (!route.definition.public) {
      const auth = authorize(req, route.definition.roles);
      if (auth.error) return auth.error();
      body.__session = auth.session;
    }

    try {
      const session = body.__session || { role: "auditor", name: "auditor" };
      const result = await route.definition.handle(body, session, params);
      if (result.file) {
        const { stream } = result.file;
        res.writeHead(200, {
          "content-type": result.file.mime,
          "content-length": stream.size,
          "content-disposition": `inline; filename="${stream.name}"`,
        });
        const fs = await import("node:fs");
        fs.createReadStream(stream.path).pipe(res);
        return;
      }
      return sendJson(res, result.status || 200, result.body);
    } catch (error) {
      if (error.code === "INTERNAL") console.error(error);
      return sendError(res, error.status || 500, error.code || "INTERNAL", error.message);
    }
  }
  return null; // bukan route API
}
