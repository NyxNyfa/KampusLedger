import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-contract";
import { prisma } from "@/lib/db";
import { readStoredFileBuffer } from "@/lib/storage/files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Akses baca (read-only) untuk dokumen bukti kegiatan di Explorer Transparansi internal kampus
 * (Proposal PDF, LPJ Final PDF, Foto Nota Belanja, dan Bukti Transfer).
 */
export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const fileId = context.params.id;
  if (!fileId) {
    return apiError("VALIDATION_ERROR", "ID berkas tidak valid.", 400);
  }

  const stored = await prisma.storedFile.findUnique({
    where: { id: fileId },
  });

  if (!stored) {
    return apiError("NOT_FOUND", "Berkas tidak ditemukan.", 404);
  }

  const buffer = readStoredFileBuffer(stored.storagePath);
  if (!buffer) {
    return apiError(
      "NOT_FOUND",
      "Konten berkas tidak ditemukan di penyimpanan server.",
      404
    );
  }

  const safeFilename = stored.originalName.replace(/["\r\n]/g, "_");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": stored.mimeType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `inline; filename="${safeFilename}"`,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-File-SHA256": stored.sha256Hex,
    },
  });
}
