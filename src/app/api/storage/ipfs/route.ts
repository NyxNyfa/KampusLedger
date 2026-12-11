import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { pinBufferToIpfs } from "@/lib/storage/ipfs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["ormawa", "kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    const { contentBase64, filename } = body || {};

    if (!contentBase64 || typeof contentBase64 !== "string") {
      return apiError(
        "VALIDATION_ERROR",
        "contentBase64 dokumen wajib disertakan.",
        400
      );
    }

    const cleanB64 = contentBase64.replace(/^data:[\w/+.-]+;base64,/, "");
    const fileBuffer = Buffer.from(cleanB64, "base64");

    if (fileBuffer.length === 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Berkas kosong tidak dapat dipin ke IPFS.",
        400
      );
    }
    if (fileBuffer.length > MAX_PDF_BYTES) {
      return apiError(
        "PAYLOAD_TOO_LARGE",
        "Ukuran berkas melebihi batas maksimum 15 MB.",
        413
      );
    }

    const result = await pinBufferToIpfs(
      fileBuffer,
      typeof filename === "string" && filename.trim()
        ? filename.trim()
        : "lpj-document.pdf",
      "application/pdf"
    );

    return apiOk(result);
  } catch (error: any) {
    console.error("[API /api/storage/ipfs] Pinning gagal:", error?.message || error);
    return apiError(
      "SERVICE_UNAVAILABLE",
      `Layanan IPFS tidak dapat dijangkau (${error?.message || "unknown error"}). Pastikan node Kubo IPFS aktif (docker compose up -d ipfs) atau PINATA_JWT valid.`,
      503
    );
  }
}
