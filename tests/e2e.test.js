/**
 * E2E (headless) alur KampusLedger sesuai PRD §9.2 #2:
 *   proposal -> simulasi transfer -> ekstraksi nota -> notarisasi on-chain
 *   -> verifikasi hash valid di portal Musker (+ uji dokumen diubah)
 *
 * Jalankan: npm test   (server harus berjalan di PORT, default 8787)
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { buildPdf } from "../shared/pdfgen.js";
import { makeReceiptPng } from "../shared/pnggen.js";
import { extractPdfText } from "../shared/pdf-text.js";
import { validateProposalStructure } from "../shared/proposal-validate.js";
import { parseReceiptText } from "../shared/receipt-parse.js";
import { sha256ToCid, cidToSha256, normalizeDigestInput } from "../shared/multihash.js";
import { canSubmitLpj, canTransition, Status } from "../shared/workflow.js";

const BASE = process.env.KL_BASE_URL || `http://localhost:${process.env.PORT || 8787}`;
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const toBase64Str = (value) => Buffer.from(value).toString("base64");

const results = [];
const test = async (name, fn) => {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  ✔ ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.log(`  ✘ ${name}: ${error.message}`);
    process.exitCode = 1;
  }
};

async function api(method, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-session-token": token,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

let token = "";
async function login(role, name) {
  const { payload } = await api("POST", "/api/session", { role, name });
  token = payload.token;
  return payload.session;
}

const PROPOSAL_LINES = [
  "PROPOSAL KEGIATAN UJI COBA END TO END",
  "BEM Fakultas Teknik",
  "BAB I PENDAHULUAN",
  "1.1 Latar Belakang",
  "Kegiatan ini bertujuan menguji alur KampusLedger dari pengajuan hingga notarisasi.",
  "1.2 Tujuan dan Sasaran",
  "Memberikan wadah uji coba sistematis.",
  "BAB II PEMBAHASAN",
  "2.1 Susunan Panitia",
  "Penanggung jawab, pembina, bendahara, dan sekretaris.",
  "2.2 Rencana Anggaran Biaya",
  "Rincian RAB kegiatan terlampir pada tabel berikut.",
  "2.3 Jadwal Pelaksanaan",
  "Hari pertama registrasi, hari kedua acara inti, hari ketiga penutupan.",
  "BAB III PENUTUP",
  "3.1 Penutup dan Lampiran",
  "Demikian proposal ini diajukan.",
];

console.log("\nKampusLedger — pengujian end-to-end\n");

await test("layanan API aktif & mode ledger terbaca", async () => {
  const response = await fetch(`${BASE}/api/reference`);
  const payload = await response.json();
  assert.ok(payload.ok, "API tidak merespons ok");
  assert.ok(payload.backend, "backend ledger tidak dilaporkan");
});

await test("validasi AI memproses proposal PDF", async () => {
  const bytes = buildPdf({ lines: PROPOSAL_LINES, title: "Proposal" });
  const extraction = await extractPdfText(bytes);
  assert.ok(extraction.text.length > 100, "teks PDF tidak terekstraksi");
  const validation = validateProposalStructure(extraction);
  assert.equal(validation.blocked, false, "struktur proposal wajib lengkap");
  assert.ok(validation.score >= 80, `skor struktur rendah: ${validation.score}`);
});

await test("hash & CID konsisten (round-trip)", async () => {
  const bytes = buildPdf({ lines: ["uji hash"] });
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  const cid = sha256ToCid(digest);
  assert.match(cid, /^bafkrei/, `CID tidak lazim: ${cid}`);
  assert.equal(cidToSha256(cid).digestHex, digest);
  assert.equal(normalizeDigestInput(cid), digest);
  assert.equal(normalizeDigestInput(digest.toUpperCase()), digest);
});

await test("parser nota belanja menghasilkan vendor/date/total/item", async () => {
  const parsed = parseReceiptText(
    ["TOKO BUKU MAJU JAYA", "12/03/2026", "Kertas HVS A4 2x 14.000 28.000", "Pulpen AE7 10x 2.500 25.000", "TOTAL 53.000"].join("\n")
  );
  assert.equal(parsed.total, 53000);
  assert.equal(parsed.date, "2026-03-12");
  assert.match(parsed.vendor, /MAJU JAYA/);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].total, 28000);
});

await test("guard workflow: LPJ tertahan sebelum dana cair", () => {
  assert.equal(canTransition(Status.APPROVED, Status.LPJ_SUBMITTED), false);
  assert.equal(canSubmitLpj(Status.DRAFT), false);
  assert.equal(canSubmitLpj(Status.DISBURSED), true);
  assert.equal(canTransition(Status.FINALIZED, Status.DRAFT), false);
});

// --- alur utama -----------------------------------------------------------
// reset data demo agar pengujian deterministik dan dapat diulang
{
  await login("auditor", "Auditor Uji");
  const reset = await api("POST", "/api/admin/reset", {});
  if (!reset.payload.ok) throw new Error("gagal mereset data demo");
}

await login("ukm", "Bendahara Uji Coba");

let activityId = "";
await test("UKM membuat pengajuan + unggah proposal", async () => {
  const proposal = buildPdf({ lines: PROPOSAL_LINES, title: "Proposal" });
  const validation = validateProposalStructure(await extractPdfText(proposal));
  const { payload } = await api("POST", "/api/activities", {
    title: "Uji Coba End to End KampusLedger",
    ukmName: "BEM Fakultas Teknik",
    rab: {
      items: [
        { label: "Konsumsi", amount: 2_000_000 },
        { label: "ATK", amount: 1_000_000 },
      ],
    },
    proposal: {
      name: "proposal-e2e.pdf",
      mime: "application/pdf",
      size: proposal.length,
      dataBase64: b64(proposal),
      validation,
    },
  });
  assert.ok(payload.ok, payload.error?.message);
  activityId = payload.activity.id;
  assert.equal(payload.activity.status, "DRAFT");
  assert.equal(payload.activity.proposal.validation.score >= 80, true);
});

await test("UKM mengajukan proposal ke Kemahasiswaan", async () => {
  const { payload } = await api("POST", `/api/activities/${activityId}/submit`, {});
  assert.equal(payload.activity.status, "SUBMITTED");
});

await login("kemahasiswaan", "Staf Kemahasiswaan");

await test("Kemahasiswaan menolak proposal tanpa catatan (harus gagal)", async () => {
  const { status, payload } = await api("POST", `/api/activities/${activityId}/decision`, { action: "reject", note: "kurang" });
  assert.equal(status, 400);
  assert.match(payload.error.code, /NOTE_TOO_SHORT/);
});

await test("Kemahasiswaan menyetujui proposal", async () => {
  const { payload } = await api("POST", `/api/activities/${activityId}/decision`, {
    action: "approve",
    note: "Sesuai template.",
  });
  assert.equal(payload.activity.status, "APPROVED");
});

await test("nominal transfer di atas plafon RAB ditolak tanpa konfirmasi", async () => {
  const proof = buildPdf({ lines: ["BUKTI TRANSFER"] });
  const { status, payload } = await api("POST", `/api/activities/${activityId}/disbursement`, {
    amount: 9_000_000,
    date: "2026-05-01",
    proof: { name: "bukti.pdf", mime: "application/pdf", size: proof.length, dataBase64: b64(proof) },
  });
  assert.equal(status, 422);
  assert.equal(payload.error.code, "PLAFON_EXCEEDED");
});

await test("pencatatan dana mengunci nominal (status DISBURSED)", async () => {
  const proof = buildPdf({ lines: ["BUKTI TRANSFER BANK", "Jumlah: Rp3.000.000", "Tanggal: 1 Mei 2026"] });
  const { payload } = await api("POST", `/api/activities/${activityId}/disbursement`, {
    amount: 3_000_000,
    date: "2026-05-01",
    bankName: "Bank Republik Indonesia",
    reference: "TRF-E2E-001",
    proof: { name: "bukti-transfer.pdf", mime: "application/pdf", size: proof.length, dataBase64: b64(proof) },
  });
  assert.equal(payload.activity.status, "DISBURSED");
  assert.equal(payload.activity.disbursement.lockedAmount, 3_000_000);
  assert.equal(payload.activity.recap.remaining, 3_000_000);
});

await login("ukm", "Bendahara Uji Coba");

await test("ekstraksi nota menghasilkan rekap otomatis", async () => {
  const image = makeReceiptPng({ rows: 3 });
  const text = [
    "TOKO BUKU MAJU JAYA",
    "12/03/2026",
    "Kertas HVS A4 2x 14.000 28.000",
    "Pulpen Standard AE7 10x 2.500 25.000",
    "TOTAL 53.000",
  ].join("\n");
  const parsed = parseReceiptText(text);
  const { payload } = await api("POST", `/api/activities/${activityId}/receipts`, {
    file: { name: "nota-1.png", mime: "image/png", size: image.length, dataBase64: b64(image) },
    ocr: parsed,
    redaction: { redacted: parsed.pii.length > 0, types: parsed.pii.map((item) => item.type) },
  });
  assert.ok(payload.ok, payload.error?.message);
  assert.equal(payload.activity.recap.spent, 53000);
  assert.equal(payload.activity.recap.remaining, 2_947_000);
});

/** Siapkan kegiatan siap-nota: submit -> approve -> disburse (lembar & cepat). */
async function prepareDisbursedActivity(title) {
  await login("ukm", "Bendahara Uji Coba");
  const proposal = buildPdf({ lines: PROPOSAL_LINES, title: "Proposal" });
  const validation = validateProposalStructure(await extractPdfText(proposal));
  const created = await api("POST", "/api/activities", {
    title,
    ukmName: "BEM Fakultas Teknik",
    rab: { items: [{ label: "Operasional", amount: 2_000_000 }] },
    proposal: {
      name: "proposal-helper.pdf",
      mime: "application/pdf",
      size: proposal.length,
      dataBase64: b64(proposal),
      validation,
    },
  });
  const id = created.payload.activity.id;
  await api("POST", `/api/activities/${id}/submit`, {});
  await login("kemahasiswaan", "Staf Kemahasiswaan");
  await api("POST", `/api/activities/${id}/decision`, { action: "approve" });
  const proof = buildPdf({ lines: ["BUKTI TRANSFER"] });
  await api("POST", `/api/activities/${id}/disbursement`, {
    amount: 2_000_000,
    date: "2026-05-02",
    proof: { name: "bukti.pdf", mime: "application/pdf", size: proof.length, dataBase64: b64(proof) },
  });
  await login("ukm", "Bendahara Uji Coba");
  return id;
}

await test("nota ganda untuk kegiatan berbeda ditolak (T-02)", async () => {
  const image = makeReceiptPng({ rows: 3, width: 487 }); // dimensi unik agar hash tidak bentrok dengan data demo
  const text = ["TOKO KEDUA", "12/03/2026", "Buku 1x 25.000 25.000", "TOTAL 25.000"].join("\n");
  const parsed = parseReceiptText(text);
  const payload = {
    file: { name: "nota-shared.png", mime: "image/png", size: image.length, dataBase64: b64(image) },
    ocr: parsed,
  };

  const first = await api("POST", `/api/activities/${activityId}/receipts`, payload);
  assert.ok(first.payload.ok, first.payload.error?.message);

  const otherId = await prepareDisbursedActivity("Kegiatan lain untuk uji duplikasi");
  const duplicate = await api("POST", `/api/activities/${otherId}/receipts`, payload);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.payload.error.code, "DUPLICATE_RECEIPT");
  assert.match(duplicate.payload.error.message, new RegExp(activityId));
});

await test("pengajuan LPJ sebelum dana cair ditolak (guard F-03)", async () => {
  await login("ukm", "Bendahara Uji Coba");
  const draft = await api("POST", "/api/activities", {
    title: "Kegiatan tanpa pencairan dana",
    ukmName: "BEM Fakultas Teknik",
    rab: { items: [{ label: "Operasional", amount: 500_000 }] },
  });
  const lpj = buildPdf({ lines: ["LPJ"] });
  const { status, payload } = await api("POST", `/api/activities/${draft.payload.activity.id}/lpj`, {
    file: { name: "lpj.pdf", mime: "application/pdf", size: lpj.length, dataBase64: b64(lpj) },
  });
  assert.equal(status, 409);
  assert.equal(payload.error.code, "BAD_STATUS");
});

await test("LPJ final diunggah dan hash/CID dihitung server", async () => {
  const lpj = buildPdf({
    lines: ["LAPORAN PERTANGGUNGJAWABAN (LPJ)", "Kegiatan uji coba end to end.", "Total pengeluaran: Rp53000"],
    title: "LPJ",
  });
  const expected = crypto.createHash("sha256").update(lpj).digest("hex");
  const { payload } = await api("POST", `/api/activities/${activityId}/lpj`, {
    file: { name: "lpj-e2e.pdf", mime: "application/pdf", size: lpj.length, dataBase64: b64(lpj) },
  });
  assert.equal(payload.activity.status, "LPJ_SUBMITTED");
  assert.equal(payload.activity.lpj.sha256, expected);
  assert.equal(payload.activity.lpj.cid, sha256ToCid(expected));
});

await login("kemahasiswaan", "Staf Kemahasiswaan");

await test("notarisasi on-chain menulis activity_id/doc_hash/nominal/signer", async () => {
  const { payload } = await api("POST", `/api/activities/${activityId}/notarize`, {});
  assert.ok(payload.ok, payload.error?.message);
  const note = payload.record;
  assert.equal(note.docHash, payload.activity.lpj.sha256);
  assert.equal(note.disbursedAmount, 3_000_000);
  assert.ok(note.signerPubkey && note.signerPubkey.length > 20);
  assert.ok(note.txSignature);
  assert.equal(payload.activity.status, "FINALIZED");
});

await test("status FINALIZED bersifat permanen (tidak dapat di-override)", async () => {
  const { status, payload } = await api("POST", `/api/activities/${activityId}/notarize`, {});
  assert.equal(status, 409);
  assert.equal(payload.error.code, "ALREADY_FINALIZED");

  const receipt = await api("POST", `/api/activities/${activityId}/receipts`, {
    file: {
      name: "nota-late.png",
      mime: "image/png",
      size: 10,
      dataBase64: toBase64Str("nota-telat"),
    },
    ocr: { total: 1000 },
  });
  assert.equal(receipt.status, 409);
});

await test("portal Musker: hash asli tervalidasi (badge hijau)", async () => {
  const lpj = buildPdf({
    lines: ["LAPORAN PERTANGGUNGJAWABAN (LPJ)", "Kegiatan uji coba end to end.", "Total pengeluaran: Rp53000"],
    title: "LPJ",
  });
  const digest = crypto.createHash("sha256").update(lpj).digest("hex");
  const { payload } = await api("POST", "/api/audit/verify", { activityId, digest });
  assert.equal(payload.status, "VALID", JSON.stringify(payload));
});

await test("portal Musker: perubahan 1 bit gagal verifikasi (T-03)", async () => {
  const lpj = buildPdf({
    lines: ["LAPORAN PERTANGGUNGJAWABAN (LPJ)", "Kegiatan uji coba end to end.", "Total pengeluaran: Rp53000"],
    title: "LPJ",
  });
  const tampered = Buffer.from(lpj);
  tampered[Math.floor(tampered.length / 2)] = tampered[Math.floor(tampered.length / 2)] === 0x20 ? 0x21 : 0x20;
  const digest = crypto.createHash("sha256").update(tampered).digest("hex");
  const { payload } = await api("POST", "/api/audit/verify", { activityId, digest });
  assert.equal(payload.status, "TAMPERED");
});

await test("verifikasi menerima CID sebagai masukan", async () => {
  const lpj = buildPdf({
    lines: ["LAPORAN PERTANGGUNGJAWABAN (LPJ)", "Kegiatan uji coba end to end.", "Total pengeluaran: Rp53000"],
    title: "LPJ",
  });
  const digest = crypto.createHash("sha256").update(lpj).digest("hex");
  const { payload } = await api("POST", "/api/audit/verify", { activityId, digest: sha256ToCid(digest) });
  assert.equal(payload.status, "VALID");
});

await test("record audit publik tidak memuat PII", async () => {
  const response = await fetch(`${BASE}/api/audit/${activityId}`);
  const record = await response.json();
  const json = JSON.stringify(record);
  for (const keyword of ["rekening", "telepon", "no_hp", "nim", "nidn", "tanda tangan"]) {
    assert.ok(!new RegExp(`"${keyword}"|\\b${keyword}\\b`, "i").test(json), `seharusnya tidak memuat "${keyword}"`);
  }
  const scrubbed = json
    .replace(/"docHash":"[0-9a-f]{64}"/g, "")
    .replace(/"cid":"[a-z0-9]+"/g, "")
    .replace(/"txSignature":"[A-Za-z0-9]+"/g, "")
    .replace(/"signerPubkey":"[A-Za-z0-9]+"/g, "")
    .replace(/"slot":\d+/g, "");
  assert.ok(!/\d{9,}/.test(scrubbed), "terdapat deret digit panjang");
  assert.ok(record.record.docHash);
  assert.ok(record.record.signerPubkey);
});

const failed = results.filter((r) => !r.ok);
console.log(`\nSelesai: ${results.length - failed.length}/${results.length} pengujian lulus.\n`);
if (failed.length) {
  console.log("Pengujian gagal:");
  for (const item of failed) console.log(`  - ${item.name}: ${item.error}`);
  process.exitCode = 1;
}
