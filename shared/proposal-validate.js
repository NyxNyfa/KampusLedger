/**
 * F-01 (bagian 1): Validasi struktur/template proposal PDF.
 *
 * Modul AI ringan berbasis aturan (rule-based) yang berjalan 100% di klien:
 * memeriksa keberadaan seksi wajib proposal institusi. Tidak mengunggah
 * isi dokumen ke layanan pihak ketiga (privasi - PRD §8.1).
 */

const CHECKS = [
  {
    id: "pendahuluan",
    label: "Bab I — Pendahuluan / Latar Belakang",
    required: true,
    test: /pendahuluan|latar\s*belakang|rumusan\s*masalah/i,
  },
  {
    id: "tujuan",
    label: "Tujuan & sasaran kegiatan",
    required: false,
    test: /tujuan|sasaran|target\s*kegiatan|manfaat/i,
  },
  {
    id: "panitia",
    label: "Susunan panitia / struktur pengurus",
    required: true,
    test: /susunan\s*panitia|struktur\s*(panitia|pengurus|organisasi)|penanggung\s*jawab|pembina|ketua\s*panitia/i,
  },
  {
    id: "rab",
    label: "Rencana Anggaran Biaya (RAB)",
    required: true,
    test: /rencana\s*anggaran\s*biaya|\bRAB\b|anggaran\s*biaya|rincian\s*biaya/i,
  },
  {
    id: "jadwal",
    label: "Jadwal / rundown pelaksanaan",
    required: false,
    test: /jadwal\s*(kegiatan|pelaksanaan)|rundown|timeline|agenda/i,
  },
  {
    id: "penutup",
    label: "Penutup / lampiran",
    required: false,
    test: /penutup|kesimpulan|lampiran|daftar\s*pustaka/i,
  },
];

/** Cari angka rupiah terbesar sebagai usulan plafon anggaran. */
export function suggestBudget(text) {
  const matches = [...String(text).matchAll(/(\d{1,3}(?:\.\d{3})+|\d{6,})/g)].map((m) =>
    Number(m[1].replace(/\./g, ""))
  );
  const candidates = matches.filter((value) => Number.isFinite(value) && value >= 100_000);
  if (!candidates.length) return null;
  return Math.max(...candidates);
}

/**
 * @param {{text: string, bytes: number, encrypted: boolean, pageMarkers: number}} extraction
 * @returns {{ok: boolean, blocked: boolean, message: string, warnings: string[],
 *   score: number, checks: Array<{id:string,label:string,required:boolean,passed:boolean,evidence:string|null}>,
 *   missingSections: string[], scanned: boolean, wordCount: number, suggestedBudget: number|null}}
 */
export function validateProposalStructure(extraction) {
  const text = String(extraction?.text || "").replace(/\s+/g, " ").trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  const bytes = Number(extraction?.bytes || 0);
  const pageMarkers = Number(extraction?.pageMarkers || 0);
  const warnings = [];

  const scanned = wordCount < 60 && (bytes > 100_000 || pageMarkers > 0);
  if (extraction?.encrypted) {
    warnings.push("PDF terenkripsi - sebagian data tidak dapat dibaca.");
  }
  if (scanned) {
    warnings.push(
      "Tidak ada teks yang dapat diekstraksi. Berkas tampaknya hasil pindai (scan). Unggah PDF berbasis teks agar template dapat diperiksa."
    );
  }

  const checks = CHECKS.map((check) => {
    const match = text.match(check.test);
    return {
      id: check.id,
      label: check.label,
      required: check.required,
      passed: Boolean(match),
      evidence: match ? match[0].slice(0, 60) : null,
    };
  });

  const missingRequired = checks.filter((c) => c.required && !c.passed);
  const missingSections = checks.filter((c) => !c.passed).map((c) => c.label);
  const passed = checks.filter((c) => c.passed).length;
  const score = Math.round((passed / checks.length) * 100);
  const blocked = Boolean(extraction?.encrypted) || scanned || missingRequired.length > 0;

  let message = "Struktur proposal lengkap dan sesuai template.";
  if (scanned) {
    message = "PDF tidak memiliki teks yang dapat dibaca (hasil pindai).";
  } else if (missingRequired.length) {
    message = `Seksi wajib belum lengkap: ${missingRequired.map((c) => c.label).join(", ")}.`;
  } else if (missingSections.length) {
    message = `Struktur wajib lengkap. Seksi opsional belum ada: ${missingSections.join(", ")}.`;
  }

  return {
    ok: !blocked,
    blocked,
    message,
    warnings,
    score,
    checks,
    missingSections,
    scanned,
    wordCount,
    pageMarkers,
    suggestedBudget: suggestBudget(text),
    engine: "kampusledger-ai/1.0 (rule-based, offline)",
  };
}
