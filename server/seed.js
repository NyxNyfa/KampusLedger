/**
 * Data demo sintetis (PRD §9.1: tidak ada identitas/rekening riil).
 * Dibangun memakai jalur API yang sama dengan aplikasi nyata, sehingga
 * state, hash, dan notarisasi demo konsisten dengan produksi.
 */
import { handlers } from "./api.js";
import { store } from "./store.js";
import { buildPdf } from "../shared/pdfgen.js";
import { makeReceiptPng } from "../shared/pnggen.js";
import { parseReceiptText } from "../shared/receipt-parse.js";

const toBase64 = (bytes) => Buffer.from(bytes).toString("base64");

const PROPOSAL_LINES = (title, ukm) => [
  `PROPOSAL KEGIATAN ${title.toUpperCase()}`,
  `${ukm} - Tahun Anggaran 2026`,
  "",
  "BAB I PENDAHULUAN",
  "1.1 Latar Belakang",
  "Kegiatan ini diselenggarakan untuk meningkatkan kapasitas mahasiswa melalui",
  "serangkaian rangkaian acatan terstruktur, Terukur, dan akuntabel.",
  "1.2 Tujuan dan Sasaran",
  "Tujuan kegiatan adalah memberikan wadah pengembangan diri. Sasaran target",
  "adalah 150 peserta aktif dari berbagai program studi.",
  "",
  "BAB II PEMBAHASAN",
  "2.1 Konsep Kegiatan",
  "Kegiatan dilaksanakan dalam bentuk seminar, lomba, dan penutupan.",
  "2.2 Susunan Panitia",
  "Penanggung jawab: Ketua Umum. Pembina: Wakil Ketua. Bendahara dan Sekretaris.",
  "Susunan panitia lengkap terlampir pada bagian panitia.",
  "2.3 Rencana Anggaran Biaya",
  "Rincian anggaran biaya (RAB) kegiatan terlampir pada tabel berikut.",
  "2.4 Jadwal Pelaksanaan",
  "Jadwal kegiatan: hari pertama registrasi, hari kedua acara inti, hari ketiga penutupan.",
  "",
  "BAB III PENUTUP",
  "3.1 Penutup",
  "Demikian proposal ini diajukan untuk dapat ditindaklanjuti.",
  "3.2 Lampiran",
  "Lampiran: struktur organisasi, RAB rinci, dan jurnal kegiatan.",
];

const LPJ_LINES = (title, ukm, amount, spent, remaining) => [
  `LAPORAN PERTANGGUNGJAWABAN (LPJ) ${title.toUpperCase()}`,
  `${ukm} - Tahun Anggaran 2026`,
  "",
  "1. RINGKASAN KEGIATAN",
  "Kegiatan telah dilaksanakan sesuai proposal yang disetujui.",
  "",
  "2. REKAPITULASI DANA",
  `Dana yang diterima : Rp${amount.toLocaleString("id-ID")}`,
  `Total pengeluaran  : Rp${spent.toLocaleString("id-ID")}`,
  `Sisa saldo         : Rp${remaining.toLocaleString("id-ID")}`,
  "",
  "3. RINCIAN PENGGELUARAN",
  "Seluruh rincian pengeluaran didukung oleh nota belanja asli yang",
  "telah diekstrak dan direkapitulasi pada sistem.",
  "",
  "4. LAMPIRAN",
  "Lampiran nota belanja tersedia pada repositori kegiatan.",
  "",
  "Mengetahui,",
  "Ketua Panitia",
  "(tertanda)",
];

const RECEIPT_TEXTS = [
  "TOKO BUKU MAJU JAYA\nJl. Merdeka No. 45 Bandung\n12/03/2026\nKertas HVS A4 2x 14.000 28.000\nMap Snelhecter 5x 4.500 22.500\nPulpen Standard AE7 10x 2.500 25.000\nTOTAL 75.500",
  "FOTOCOPY MANDIRI\nGedung Rektorat Lt.1\n18/03/2026\nFotokopi proposta 400 lembar 1x 250 100.000\nJilid softcover 25x 8.000 200.000\nTOTAL 300.000",
  "WARUNG NASI BUNDA RAHMA\nDekat Kampus Timur\n19/03/2026\nKonsumsi panitia 40 porsi 15.000 600.000\nTOTAL 600.000\nTelp 08123456789",
];

function pdfFile(lines, name, validation) {
  const bytes = buildPdf({ lines, title: name });
  return {
    name,
    mime: "application/pdf",
    size: bytes.length,
    dataBase64: toBase64(bytes),
    validation,
  };
}

function pngFile(name, rows = 9) {
  const bytes = makeReceiptPng({ rows });
  return {
    name,
    mime: "image/png",
    size: bytes.length,
    dataBase64: toBase64(bytes),
  };
}

async function call(pattern, body, session, params = {}) {
  const result = await handlers[pattern].handle(body, session, params);
  return result.body;
}

function mustOk(body, label) {
  if (!body?.ok) throw new Error(`seed gagal pada ${label}: ${JSON.stringify(body)}`);
}

const sessionUkm = { role: "ukm", name: "Bendahara BEM" };
const sessionUkm2 = { role: "ukm", name: "Ketua UKM Robotics" };
const sessionKema = { role: "kemahasiswaan", name: "Staf Kemahasiswaan" };

export function seedIfEmpty() {
  if (store.listActivities().length > 0) return;
  buildDemoData().catch((error) => {
    console.error("[seed] gagal membuat data demo:", error);
  });
}

export async function resetDemoData() {
  store.reset();
  await buildDemoData();
}

export async function buildDemoData() {
  // 1) Kegiatan sudah FINALIZED (contoh portal audit) ---------------------
  const rabA = [
    { label: "Konsumsi panitia & peserta", amount: 2_500_000 },
    { label: "Perlengkapan & ATK", amount: 1_800_000 },
    { label: "Publikasi & desain", amount: 1_200_000 },
    { label: "Sewa sound system", amount: 2_000_000 },
  ];
  const created = await call(
    "POST /api/activities",
    {
      title: "Seminar Nasional Kewirausahaan Mahasiswa",
      ukmName: "BEM Fakultas Teknik",
      rab: { items: rabA },
      proposal: pdfFile(PROPOSAL_LINES("Seminar Nasional Kewirausahaan", "BEM Fakultas Teknik"), "proposal-seminar-nasional.pdf", {
        ok: true,
        blocked: false,
        score: 100,
        missingSections: [],
        message: "Struktur proposal lengkap dan sesuai template institusi.",
        warnings: [],
        wordCount: 640,
        pageMarkers: 1,
        suggestedBudget: 7500000,
        engine: "kampusledger-ai/1.0 (rule-based, offline)",
      }),
    },
    sessionUkm
  );
  mustOk(created, "buat kegiatan A");
  const idA = created.activity.id;

  mustOk(
    await call("POST /api/activities/:id/submit", {}, sessionUkm, { id: idA }),
    "submit A"
  );
  mustOk(
    await call(
      "POST /api/activities/:id/decision",
      { action: "approve", note: "Struktur proposal sesuai template institusi." },
      sessionKema,
      { id: idA }
    ),
    "approve A"
  );
  mustOk(
    await call(
      "POST /api/activities/:id/disbursement",
      {
        amount: 7_500_000,
        date: "2026-03-10",
        bankName: "Bank Republik Indonesia",
        reference: "TRF-20260310-00412",
        proof: pdfFile(["BUKTI TRANSFER BANK", "Penerima : BEM Fakultas Teknik", "Jumlah : Rp7.500.000", "Tanggal : 10 Maret 2026"], "bukti-transfer-seminar.pdf"),
      },
      sessionKema,
      { id: idA }
    ),
    "disburse A"
  );

  let spentA = 0;
  for (let i = 0; i < RECEIPT_TEXTS.length; i += 1) {
    const ocr = parseReceiptText(RECEIPT_TEXTS[i]);
    spentA += ocr.total || 0;
    mustOk(
      await call(
        "POST /api/activities/:id/receipts",
        {
          file: pngFile(`nota-${i + 1}.png`, 9 - i),
          ocr,
          redaction: { redacted: ocr.pii.length > 0, types: ocr.pii.map((p) => p.type) },
        },
        sessionUkm,
        { id: idA }
      ),
      `receipt A${i + 1}`
    );
  }
  const remainingA = 7_500_000 - spentA;

  mustOk(
    await call(
      "POST /api/activities/:id/lpj",
      {
        file: pdfFile(
          LPJ_LINES("Seminar Nasional Kewirausahaan", "BEM Fakultas Teknik", 7_500_000, spentA, remainingA),
          "lpj-seminar-nasional.pdf"
        ),
      },
      sessionUkm,
      { id: idA }
    ),
    "lpj A"
  );
  mustOk(
    await call("POST /api/activities/:id/notarize", {}, sessionKema, { id: idA }),
    "notarize A"
  );

  // 2) Kegiatan DISBURSED (menunggu LPJ) ----------------------------------
  const created2 = await call(
    "POST /api/activities",
    {
      title: "Kompetisi Robotik Tingkat Jawa Barat",
      ukmName: "UKM Robotics",
      rab: {
        items: [
          { label: "Komponen elektronik", amount: 8_000_000 },
          { label: "Perlengkapan arena", amount: 2_500_000 },
          { label: "Konsumsi lomba", amount: 1_500_000 },
        ],
      },
      proposal: pdfFile(PROPOSAL_LINES("Kompetisi Robotik", "UKM Robotics"), "proposal-robotik.pdf", {
        ok: true,
        blocked: false,
        score: 100,
        missingSections: [],
        message: "Struktur proposal lengkap dan sesuai template institusi.",
        warnings: [],
        wordCount: 520,
        pageMarkers: 1,
        engine: "kampusledger-ai/1.0 (rule-based, offline)",
      }),
    },
    sessionUkm2
  );
  mustOk(created2, "buat kegiatan B");
  const idB = created2.activity.id;
  mustOk(await call("POST /api/activities/:id/submit", {}, sessionUkm2, { id: idB }), "submit B");
  mustOk(
    await call(
      "POST /api/activities/:id/decision",
      { action: "reject", note: "RAB belum memuat rincian biaya transport antar kota dan biaya Tiket lomba. Mohon diperbarui." },
      sessionKema,
      { id: idB }
    ),
    "reject B"
  );
  mustOk(await call("POST /api/activities/:id/submit", {}, sessionUkm2, { id: idB }), "submit B2");
  mustOk(
    await call("POST /api/activities/:id/decision", { action: "approve" }, sessionKema, { id: idB }),
    "approve B"
  );
  mustOk(
    await call(
      "POST /api/activities/:id/disbursement",
      {
        amount: 11_000_000,
        date: "2026-04-02",
        bankName: "Bank Mandiri",
        reference: "TRF-20260402-00211",
        proof: pdfFile(["BUKTI TRANSFER BANK", "Jumlah : Rp11.000.000", "Tanggal : 2 April 2026"], "bukti-transfer-robotik.pdf"),
      },
      sessionKema,
      { id: idB }
    ),
    "disburse B"
  );
  const ocrB1 = parseReceiptText("RAPID ELECTRONIK\nJl. Asia Afrika No.12\n05/04/2026\nArduino Mega 3x 185.000 555.000\nSensor Ultrasonik 10x 35.000 350.000\nMotor Driver 6x 48.000 288.000\nTOTAL 1.193.000");
  mustOk(
    await call(
      "POST /api/activities/:id/receipts",
      { file: pngFile("nota-robotik-1.png", 6), ocr: ocrB1, redaction: { redacted: false, types: [] } },
      sessionUkm2,
      { id: idB }
    ),
    "receipt B1"
  );
  const ocrB2 = parseReceiptText("GUDANG KOMPONEN JAYA\nBandung Electronic Center\n07/04/2026\nArduino Mega 2x 185.000 370.000\nBaterai LiPo 4x 120.000 480.000\nTOTAL 850.000");
  mustOk(
    await call(
      "POST /api/activities/:id/receipts",
      { file: pngFile("nota-robotik-2.png", 4), ocr: ocrB2, redaction: { redacted: false, types: [] } },
      sessionUkm2,
      { id: idB }
    ),
    "receipt B2"
  );

  // 3) Kegiatan SUBMITTED (menunggu review) -------------------------------
  const created3 = await call(
    "POST /api/activities",
    {
      title: "Pentas Seni dan Pameran Karya Mahasiswa",
      ukmName: "UKM Seni Kriya",
      rab: {
        items: [
          { label: "Dekorasi panggung", amount: 1_750_000 },
          { label: "Katalog pameran", amount: 900_000 },
        ],
      },
      proposal: pdfFile(PROPOSAL_LINES("Pentas Seni", "UKM Seni Kriya"), "proposal-pentas-seni.pdf", {
        ok: true,
        blocked: false,
        score: 100,
        missingSections: [],
        message: "Struktur proposal lengkap dan sesuai template institusi.",
        warnings: [],
        wordCount: 520,
        pageMarkers: 1,
        engine: "kampusledger-ai/1.0 (rule-based, offline)",
      }),
    },
    { role: "ukm", name: "Ketua UKM Seni" }
  );
  mustOk(created3, "buat kegiatan C");
  mustOk(
    await call("POST /api/activities/:id/submit", {}, { role: "ukm", name: "Ketua UKM Seni" }, { id: created3.activity.id }),
    "submit C"
  );

  // 4) Kegiatan DRAFT ------------------------------------------------------
  const created4 = await call(
    "POST /api/activities",
    {
      title: "Bakti Sosial Desa Wanasari",
      ukmName: "BEM Fakultas Teknik",
      rab: { items: [{ label: "Sembako warga", amount: 3_000_000 }] },
      proposal: null,
    },
    sessionUkm
  );
  mustOk(created4, "buat kegiatan D");

  console.log(`[seed] ${store.listActivities().length} kegiatan demo dibuat`);
}
