/**
 * Format & parsing mata uang Rupiah dan tanggal (id-ID).
 * Dipakai bersama oleh server dan browser.
 */

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const plain = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** @param {number|bigint} value @returns {string} contoh: "Rp7.500.000" */
export function formatIdr(value) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return rupiah.format(0);
  // Intl memakai titik sebagai pemisah ribuan; PRD memakai gaya Indonesia.
  return rupiah.format(amount).replace(/\s/g, "");
}

/** @param {number|bigint} value @returns {string} contoh: "7.500.000" */
export function formatNumber(value) {
  return plain.format(Number(value ?? 0));
}

/**
 * Parse nominal rupiah yang diketik manusia: "7.500.000", "7.5jt", "Rp 7500000".
 * @param {string|number} input
 * @returns {number|null} null bila tidak bisa diinterpretasikan
 */
export function parseIdr(input) {
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input) : null;
  const raw = String(input ?? "").trim().toLowerCase();
  if (!raw) return null;
  const compact = raw.replace(/[^\d.,jt]/g, "");
  if (!compact) return null;
  let multiplier = 1;
  let digits = compact;
  if (/jt|juta/.test(compact)) {
    multiplier = 1_000_000;
    digits = compact.replace(/jt|juta/g, "");
  } else if (/rb|ribu/.test(compact)) {
    multiplier = 1_000;
    digits = compact.replace(/rb|ribu/g, "");
  }
  // "7.500.000" atau "7,500,000" atau "7500000"
  const parsed = Number(digits.replace(/(?!^)[.,]/g, ""));
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * multiplier);
}

/** @param {string|number|Date} value @returns {string} contoh: "12 Mar 2026" */
export function formatDate(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** @param {string|number|Date} value @returns {string} contoh: "12 Mar 2026, 14.05" */
export function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date).replace(/\./g, ".");
}

/** @param {number} bytes @returns {string} */
export function formatBytes(bytes) {
  const value = Number(bytes ?? 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

/** ISO date untuk <input type="date"> */
export function toDateInputValue(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Potong string tengah: untuk hash. */
export function ellipsizeMiddle(text, head = 10, tail = 8) {
  const value = String(text ?? "");
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}
