import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { getServerSession, requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  decodeBase64Payload,
  FileValidationError,
  saveUploadedFile,
} from "@/lib/storage/files";
import { serializeActivity } from "@/lib/activities-dto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const session = getServerSession();
  const id = context.params.id;

  const activity = await prisma.activity.findUnique({
    where: { id },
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

  if (!activity) {
    return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
  }

  return apiOk({ activity: serializeActivity(activity, session) });
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["ormawa"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const id = context.params.id;
    const existing = await prisma.activity.findUnique({ where: { id } });
    if (!existing) {
      return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
    }
    if (existing.createdById !== auth.session.sub) {
      return apiError(
        "FORBIDDEN",
        "Anda hanya dapat merevisi pengajuan milik organisasi Anda.",
        403
      );
    }
    if (
      existing.status !== "SUBMITTED" &&
      existing.status !== "REVISION_REQUESTED"
    ) {
      return apiError(
        "CONFLICT",
        `Proposal dengan status ${existing.status} tidak dapat direvisi lagi.`,
        409
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const data: Record<string, unknown> = {
      status: "SUBMITTED",
      revisionNotes: null,
    };

    if (typeof body.title === "string" && body.title.trim().length >= 4) {
      data.title = body.title.trim();
    }
    if (typeof body.description === "string" && body.description.trim().length >= 10) {
      data.description = body.description.trim();
    }
    if (body.budgetRequested !== undefined) {
      const budget = Number(body.budgetRequested);
      if (!Number.isInteger(budget) || budget <= 0) {
        return apiError(
          "VALIDATION_ERROR",
          "Plafon RAB harus berupa bilangan bulat rupiah positif.",
          400
        );
      }
      data.budgetRequested = BigInt(budget);
    }

    if (typeof body.proposalBase64 === "string" && body.proposalBase64.length > 0) {
      const { buffer, detectedMime } = decodeBase64Payload(body.proposalBase64);
      const stored = await saveUploadedFile({
        buffer,
        originalName:
          typeof body.proposalFilename === "string" && body.proposalFilename.trim()
            ? body.proposalFilename.trim()
            : "proposal-revisi.pdf",
        mimeType: detectedMime || "application/pdf",
        category: "PROPOSAL_PDF",
        uploadedById: auth.session.sub,
      });
      data.proposalFileId = stored.id;
    }

    const updated = await prisma.activity.update({
      where: { id },
      data,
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
        receipts: true,
        disbursements: true,
      },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "ACTIVITY_REVISED",
      entityType: "Activity",
      entityId: updated.id,
      details: { activityIdNumber: updated.activityIdNumber },
    });

    return apiOk({ activity: serializeActivity(updated, auth.session) });
  } catch (error: any) {
    if (error instanceof FileValidationError) {
      return apiError(error.code as any, error.message, error.status);
    }
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memperbarui revisi proposal.",
      500
    );
  }
}
