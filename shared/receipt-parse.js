/**
 * F-01 (bagian 2): parser teks nota belanja Indonesia.
 *
 * Murni fungsi atas teks (hasil OCR maupun tempel manual), sehingga dapat
 * diuji tanpa mesin OCR:
 *   parseReceiptText("TOKO MAJU JAYA\n12/03/2026\nKertas A4 2x 60.000 120.000\nTinta 1x 35.000 35.000\nTOTAL 155.000")
 * -> { vendor, date, items, total, ... }
 */

const BULAN = [
  "januari",
  "februari",
  "maret",
  "april",
  "mei",
  "juni",
  "juli",
  "agustus",
  "september",
  "oktober",
  "november",
  "desember",
];

const BULAN_SINGKAT = ["jan", "feb", "mar", "apr", "mei", "jun", "jul", "agu", "sep", "okt", "nov", "des"];

const MONTH_NAME_TO_NUMBER = (() => {
  const map = {};
  BULAN.forEach((name, index) => {
    map[name] = index + 1;
    map[BULAN_SINGKAT[index]] = index + 1;
  });
  return map;
})();

/** Parse angka gaya Indonesia: "1.250.000", "1,250,000", "Rp1.250.000". */
export function parseNumber(raw) {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/[^\d.,-]/g, "");
  if (!cleaned) return null;
  const hasCommaAsDecimal = /\d,\d{1,2}$/.test(cleaned);
  let digits = cleaned;
  if (hasCommaAsDecimal) {
    digits = cleaned.replace(/[.,](?=\d{1,2}$)/, "#").replace(/[.,]/g, "").replace("#", ".");
    const value = Number(digits);
    return Number.isFinite(value) ? value : null;
  }
  digits = cleaned.replace(/[.,]/g, "");
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function toIsoDate(day, month, year) {
  const d = Number(day);
  const m = Number(month);
  let y = Number(year);
  if (!d || !m || !y) return null;
  if (y < 100) y += y < 70 ? 2000 : 1900;
  if (d < 1 || d > 31 || m < 1 || m > 12) return null;
  // sanity check lewat Date
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Deteksi tanggal dari teks nota. */
export function findDate(lines) {
  for (const line of lines) {
    const numeric = line.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
    if (numeric) {
      const iso = toIsoDate(numeric[1], numeric[2], numeric[3]);
      if (iso) return { iso, raw: numeric[0] };
    }
    const named = line.match(/\b(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})\b/);
    if (named && MONTH_NAME_TO_NUMBER[named[2].toLowerCase()]) {
      const iso = toIsoDate(named[1], MONTH_NAME_TO_NUMBER[named[2].toLowerCase()], named[3]);
      if (iso) return { iso, raw: named[0] };
    }
  }
  return null;
}

function vendorFromLines(lines) {
  const skip = /(struk|nota|bon|invoice|kuitansi|receipt)/i;
  for (const line of lines.slice(0, 6)) {
    const clean = line.replace(/[^\w\s.&'-]/g, "").trim();
    if (clean.length < 3) continue;
    if (skip.test(clean)) continue;
    if (/\d{3,}/.test(clean)) continue;
    if (clean.length > 48) continue;
    // utamakan baris bertipe badan usaha/penanda toko
    if (/\b(to?a?ko|warung|ud\.?|cv\.?|pt\.?|bengkel|laundry|fotocopy|mart|store|kantin|kedai|warkop)\b/i.test(clean)) {
      return clean;
    }
  }
  // fallback: baris pertama non-angka
  for (const line of lines.slice(0, 6)) {
    const clean = line.replace(/[^\w\s.&'-]/g, "").trim();
    if (clean.length < 3 || /\d{4,}/.test(clean)) continue;
    return clean;
  }
  return null;
}

/** Hitung total dari baris "TOTAL/JUMLH/GRAND TOTAL/BAYAR". */
export function findTotal(lines) {
  const totalPattern = /(grand\s*total|total\s*(harga|belanja|bayar|akhir)?|jumlah\s*(harga|bayar)?|total\s*tagihan|tagihan|bayar|tunai|dibayar)/i;
  const candidates = [];
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (!totalPattern.test(line)) continue;
    const numbers = [...line.matchAll(/\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d{4,}/g)]
      .map((m) => parseNumber(m[0]))
      .filter((value) => Number.isFinite(value) && value >= 100);
    if (numbers.length) {
      candidates.push({ total: Math.max(...numbers), line, index });
      break;
    }
  }
  if (candidates.length) return candidates[0].total;
  // fallback: nominal terbesar pada dokumen (hematis)
  const all = [];
  for (const line of lines) {
    for (const match of line.matchAll(/\d{1,3}(?:\.\d{3})+/g)) {
      const value = parseNumber(match[0]);
      if (Number.isFinite(value) && value >= 1000) all.push(value);
    }
  }
  return all.length ? Math.max(...all) : null;
}

/** Deteksi data pribadi (PII) yang harus disamarkan sebelum diunggah (PRD §8.1). */
export function detectPii(text) {
  const found = [];
  const lines = String(text || "").split(/\r?\n/);
  const rules = [
    { type: "rekening", label: "Nomor rekening", test: /\b\d{9,18}\b/, group: (m) => m[0] },
    { type: "nim", label: "NIM / NIDN", test: /\b(?:nim|nidn|npm)[\s:.-]*\d{6,14}\b/i, group: (m) => m[0] },
    { type: "telepon", label: "Nomor telepon", test: /\b(?:\+?62|0)8\d{7,12}\b/, group: (m) => m[0] },
    { type: "nik", label: "NIK/KTP", test: /\b\d{16}\b/, group: (m) => m[0] },
    { type: "email", label: "Email", test: /\b[\w.%-]+@[\w.-]+\.[a-z]{2,}\b/i, group: (m) => m[0] },
    { type: "ttd", label: "Tanda tangan basah (nama terdeteksi)", test: /\b(ttd|tanda tangan|hormat\s*kami|kasir)\b/i, group: (m) => m[0] },
  ];
  for (const line of lines) {
    for (const rule of rules) {
      const match = line.match(rule.test);
      if (match) found.push({ type: rule.type, label: rule.label, value: rule.group(match) });
    }
  }
  // dedup
  const seen = new Set();
  return found.filter((item) => {
    const key = `${item.type}:${item.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * @param {string} text
 * @returns {{vendor: string|null, date: string|null, items: Array<{label:string,qty:number,price:number,total:number}>,
 *   total: number|null, warnings: string[], confidence: number, pii: Array<object>, lines: string[]}}
 */
export function parseReceiptText(text) {
  const rawLines = String(text || "")
    .split(/\r?\n+/)
    .map((line) => line.replace(/\s{2,}/g, " ").trim())
    .filter(Boolean);
  const lines = rawLines.filter((line) => !/^\W*$/.test(line));

  const date = findDate(lines);
  const vendor = vendorFromLines(lines);
  const total = findTotal(lines);
  const items = parseItems(lines);
  const pii = detectPii(text);

  const warnings = [];
  if (!vendor) warnings.push("Nama vendor tidak terdeteksi - mohon lengkapi manual.");
  if (!date) warnings.push("Tanggal nota tidak terbaca - mohon lengkapi manual.");
  if (!total) warnings.push("Nominal total tidak terbaca - mohon lengkapi manual.");
  if (items.length === 0) warnings.push("Rincian item belum dapat diparse otomatis.");
  if (total && items.length) {
    const sum = items.reduce((acc, item) => acc + (item.total || 0), 0);
    if (sum > 0 && Math.abs(sum - total) > Math.max(1000, total * 0.02)) {
      warnings.push(
        `Jumlah item (${sum}) tidak sinkron dengan total nota (${total}) - periksa kembali hasil OCR.`
      );
    }
  }
  if (pii.length) {
    warnings.push(
      `Data pribadi terdeteksi (${pii.map((p) => p.label).join(", ")}) dan akan disamarkan sebelum disimpan.`
    );
  }

  let confidence = 0.3;
  if (vendor) confidence += 0.15;
  if (date) confidence += 0.15;
  if (total) confidence += 0.2;
  if (items.length >= 2) confidence += 0.1;
  if (total && items.length) {
    const sum = items.reduce((acc, item) => acc + (item.total || 0), 0);
    if (sum > 0 && Math.abs(sum - total) <= Math.max(1000, total * 0.02)) confidence += 0.1;
  }
  confidence = Math.min(0.99, Number(confidence.toFixed(2)));

  return { vendor, date: date?.iso ?? null, items, total, warnings, confidence, pii, lines };
}

function parseItems(lines) {
  const items = [];
  const skipLine =
    /(total|subtotal|jumlah|bayar|tunai|kembali|ppn|pajak|diskon|struk|nota|kasir|tanggal|alamat|telp|telepon|npwp|terima kasih)/i;
  for (const line of lines) {
    if (skipLine.test(line)) continue;
    const numbers = [...line.matchAll(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d{1,6})(?:,\d{1,2})?(?![\d.,])/g)];
    if (numbers.length < 2) continue;
    const values = numbers.map((m) => parseNumber(m[0])).filter((v) => Number.isFinite(v));
    if (values.length < 2) continue;
    const firstIndex = numbers[0].index;
    const label = line
      .slice(0, firstIndex)
      .replace(/[^\w\s.&'()-]/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (label.length < 3) continue;
    const qty = values[0] > 0 && values[0] < 1000 && values.length >= 2 ? values[0] : 1;
    const lineTotal = values[values.length - 1];
    const price = values.length >= 3 ? values[values.length - 2] : lineTotal / Math.max(1, qty);
    items.push({ label, qty, price: Math.round(price), total: Math.round(lineTotal) });
  }
  return items.slice(0, 40);
}

/** Rekap otomatis: akumulasi pengeluaran & sisa saldo (PRD F-01). */
export function recap({ disbursed = 0, receipts = [] }) {
  const spent = receipts.reduce((sum, r) => sum + (r?.ocr?.total || r?.total || 0), 0);
  return {
    disbursed,
    spent,
    remaining: disbursed - spent,
    usagePercent: disbursed > 0 ? Math.round((spent / disbursed) * 100) : 0,
    overBudget: spent > disbursed,
  };
}
