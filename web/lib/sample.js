/**
 * Generator contoh nota (canvas) & dokumen PDF untuk pengujian.
 * Memberi jalur demo deterministik tanpa perlu unggahan nyata.
 */
import { buildPdf } from "../../shared/pdfgen.js";

const RECEIPT_SAMPLE = {
  vendor: "TOKO BUKU MAJU JAYA",
  address: "Jl. Merdeka No. 45 Bandung",
  date: "12/03/2026",
  items: [
    { label: "Kertas HVS A4", qty: 2, price: 14000, total: 28000 },
    { label: "Map Snelhecter", qty: 5, price: 4500, total: 22500 },
    { label: "Pulpen Standard AE7", qty: 10, price: 2500, total: 25000 },
  ],
  total: 75500,
};

export function drawSampleReceipt(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#111827";
  ctx.font = "bold 26px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(RECEIPT_SAMPLE.vendor, width / 2, 52);
  ctx.font = "15px system-ui, sans-serif";
  ctx.fillStyle = "#4b5563";
  ctx.fillText(RECEIPT_SAMPLE.address, width / 2, 76);
  ctx.fillText(`Tanggal: ${RECEIPT_SAMPLE.date}`, width / 2, 98);
  ctx.fillText("--------------------------------", width / 2, 122);

  let y = 152;
  ctx.textAlign = "left";
  for (const item of RECEIPT_SAMPLE.items) {
    ctx.font = "17px system-ui, sans-serif";
    ctx.fillStyle = "#111827";
    ctx.fillText(item.label, 34, y);
    ctx.fillText(`${item.qty}x ${item.price.toLocaleString("id-ID")}`, 34, y + 22);
    ctx.textAlign = "right";
    ctx.fillText(item.total.toLocaleString("id-ID"), width - 34, y);
    ctx.textAlign = "left";
    y += 54;
  }
  ctx.fillText("--------------------------------", width / 2, y + 6);
  ctx.font = "bold 22px system-ui, sans-serif";
  ctx.fillText("TOTAL", 34, y + 46);
  ctx.textAlign = "right";
  ctx.fillText(`Rp${RECEIPT_SAMPLE.total.toLocaleString("id-ID")}`, width - 34, y + 46);
  ctx.textAlign = "left";
  ctx.font = "14px system-ui, sans-serif";
  ctx.fillStyle = "#6b7280";
  ctx.fillText("Terima kasih atas kunjungan Anda", 34, y + 82);
  return canvas;
}

export async function makeSampleReceiptBlob(width = 520, height = 520) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  drawSampleReceipt(canvas);
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob), "image/png")
  );
}

export function sampleReceiptText() {
  return [
    RECEIPT_SAMPLE.vendor,
    RECEIPT_SAMPLE.address,
    RECEIPT_SAMPLE.date,
    ...RECEIPT_SAMPLE.items.map(
      (item) => `${item.label} ${item.qty}x ${item.price.toLocaleString("id-ID")} ${item.total.toLocaleString("id-ID")}`
    ),
    `TOTAL ${RECEIPT_SAMPLE.total.toLocaleString("id-ID")}`,
  ].join("\n");
}

/** Unduh contoh LPJ PDF (dokumen yang belum pernah dinotarisasi). */
export function makeSampleLpjBytes({ title, ukm, amount = 0, spent = 0 } = {}) {
  const lines = [
    `LAPORAN PERTANGGUNGJAWABAN (LPJ) ${String(title || "Contoh Kegiatan").toUpperCase()}`,
    `${ukm || "Unit Kegiatan Mahasiswa"} - Contoh dokumen untuk pengujian portal audit.`,
    "",
    "1. Ringkasan Kegiatan",
    "Kegiatan telah dilaksanakan pada periode berjalan.",
    "",
    "2. Rekapitulasi Dana",
    `Dana yang diterima : Rp${amount.toLocaleString("id-ID")}`,
    `Total pengeluaran : Rp${spent.toLocaleString("id-ID")}`,
    `Sisa saldo        : Rp${(amount - spent).toLocaleString("id-ID")}`,
    "",
    "Catatan: berkas ini sengaja dibuat untuk menguji portal verifikasi Musker.",
    "Jika dokumen belum pernah dinotarisasi, status akan tercatat NOT_FINALIZED.",
  ];
  return buildPdf({ lines, title: "LPJ Contoh KampusLedger" });
}

export function downloadBytes(bytes, filename, mime = "application/pdf") {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
