import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  decodeBase64Payload,
  FileValidationError,
  readStoredFileBuffer,
  saveUploadedFile,
} from "@/lib/storage/files";
import { buildBundledLpjPdf } from "@/lib/pdf/bundle-lpj";
import { serializeActivity } from "@/lib/activities-dto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_LPJ_SUBMIT_STATUSES = [
  "APPROVED",
  "DISBURSEMENT_RECORDED",
  "DISBURSED",
  "LPJ_SUBMITTED",
];

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["ormawa"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const id = context.params.id;
    const activity = await prisma.activity.findUnique({
      where: { id },
      include: {
        receipts: {
          orderBy: { createdAt: "asc" },
          include: { file: true },
        },
        disbursements: true,
      },
    });

    if (!activity) {
      return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
    }
    if (activity.createdById !== auth.session.sub) {
      return apiError(
        "FORBIDDEN",
        "Anda hanya dapat mengirim LPJ untuk kegiatan milik organisasi Anda.",
        403
      );
    }
    if (!ALLOWED_LPJ_SUBMIT_STATUSES.includes(activity.status)) {
      return apiError(
        "CONFLICT",
        `Pengajuan LPJ final tersedia setelah proposal disetujui (status APPROVED/DISBURSEMENT_RECORDED/DISBURSED). Status saat ini: ${activity.status}.`,
        409
      );
    }

    const body = await req.json().catch(() => null);
    const { lpjBase64, filename } = body || {};
    if (!lpjBase64 || typeof lpjBase64 !== "string") {
      return apiError(
        "VALIDATION_ERROR",
        "Berkas PDF LPJ Final (lpjBase64) wajib diunggah.",
        400
      );
    }

    const { buffer: rawLpjBuffer, detectedMime } = decodeBase64Payload(lpjBase64);
    if (detectedMime && detectedMime !== "application/pdf") {
      return apiError(
        "UNSUPPORTED_MEDIA_TYPE",
        "Dokumen LPJ harus berupa berkas PDF.",
        415
      );
    }
    if (rawLpjBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return apiError(
        "VALIDATION_ERROR",
        "Berkas bukan dokumen PDF yang valid.",
        400
      );
    }

    const disbursedTotalAmount = activity.disbursements.reduce(
      (sum, d) => sum + Number(d.amount),
      0
    );

    // Auto-build Full LPJ PDF = LPJ PDF + Rekapitulasi Nota + Lampiran Foto Nota
    const bundled = await buildBundledLpjPdf({
      lpjPdfBuffer: rawLpjBuffer,
      activityIdNumber: activity.activityIdNumber,
      title: activity.title,
      organization: activity.organization,
      fiscalYear: activity.fiscalYear,
      budgetApproved: Number(
        activity.budgetApproved ?? activity.budgetRequested
      ),
      disbursedTotalAmount,
      receipts: activity.receipts.map((r) => ({
        vendor: r.vendor,
        receiptDate: r.receiptDate,
        totalAmount: Number(r.totalAmount),
        imageHash: r.imageHash,
        ocrModel: r.ocrModel,
        mimeType: r.file.mimeType,
        imageBuffer: readStoredFileBuffer(r.file.storagePath),
      })),
    });

    const baseName =
      typeof filename === "string" && filename.trim()
        ? filename.trim().replace(/\.pdf$/i, "")
        : `lpj-${activity.activityIdNumber}`;

    const storedBundledLpj = await saveUploadedFile({
      buffer: bundled.buffer,
      originalName: `${baseName}-full-bundle.pdf`,
      mimeType: "application/pdf",
      category: "LPJ_PDF",
      uploadedById: auth.session.sub,
    });

    const updated = await prisma.activity.update({
      where: { id },
      data: {
        status: "LPJ_SUBMITTED",
        revisionNotes: null,
        lpjFileId: storedBundledLpj.id,
        lpjSha256Hex: storedBundledLpj.sha256Hex,
      },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true, organization: true },
        },
        proposalFile: {
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            sha256Hex: true,
          },
        },
        lpjFile: {
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            sha256Hex: true,
          },
        },
        receipts: {
          orderBy: { createdAt: "desc" },
          include: {
            file: {
              select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
            },
          },
        },
        disbursements: {
          orderBy: { createdAt: "desc" },
          include: {
            proofFile: {
              select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
            },
          },
        },
      },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "LPJ_BUNDLED_SUBMITTED",
      entityType: "Activity",
      entityId: id,
      details: {
        lpjFileId: storedBundledLpj.id,
        lpjSha256Hex: storedBundledLpj.sha256Hex,
        sizeBytes: storedBundledLpj.sizeBytes,
        pageCount: bundled.pageCount,
        attachedReceiptCount: bundled.attachedReceiptCount,
      },
    });

    return apiOk({
      activity: serializeActivity(updated, auth.session),
      bundleInfo: {
        pageCount: bundled.pageCount,
        attachedReceiptCount: bundled.attachedReceiptCount,
        sha256Hex: storedBundledLpj.sha256Hex,
      },
    });
  } catch (error: any) {
    if (error instanceof FileValidationError) {
      return apiError(error.code as any, error.message, error.status);
    }
    console.error("[API /api/activities/[id]/lpj] Error:", error);
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal membundel dan mengirim dokumen LPJ final.",
      500
    );
  }
}
