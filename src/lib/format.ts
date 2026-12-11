export function formatRupiah(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Rp 0";
  }
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_META: Record<
  string,
  { label: string; short: string; tone: "muted" | "warn" | "accent" | "ok" }
> = {
  SUBMITTED: {
    label: "Diajukan (Menunggu Review)",
    short: "DIAJUKAN",
    tone: "muted",
  },
  REVISION_REQUESTED: {
    label: "Perlu Revisi Proposal",
    short: "REVISI",
    tone: "warn",
  },
  APPROVED: {
    label: "Disetujui On-Chain",
    short: "APPROVED",
    tone: "accent",
  },
  DISBURSEMENT_RECORDED: {
    label: "Transfer Dicatat Keuangan",
    short: "TRANSFER",
    tone: "accent",
  },
  DISBURSED: {
    label: "Dana Cair On-Chain",
    short: "DISBURSED",
    tone: "accent",
  },
  LPJ_SUBMITTED: {
    label: "LPJ Diunggah (Menunggu Notarisasi)",
    short: "LPJ DIAJUKAN",
    tone: "warn",
  },
  FINALIZED: {
    label: "Tersertifikasi On-Chain & IPFS",
    short: "FINALIZED",
    tone: "ok",
  },
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Gagal membaca berkas."));
      }
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsDataURL(file);
  });
}

export async function sha256FileHex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
