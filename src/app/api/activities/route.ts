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

export async function GET(req: NextRequest) {
  const session = getServerSession();
  const mineOnly = req.nextUrl.searchParams.get("mine") === "true";

  const where =
    mineOnly && session?.role === "ormawa"
      ? { createdById: session.sub }
      : {};

  const activities = await prisma.activity.findMany({
    where,
    orderBy: { createdAt: "desc" },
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

  return apiOk({
    activities: activities.map((a) => serializeActivity(a, session)),
  });
}

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["ormawa"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const fiscalYear = Number(body.fiscalYear || new Date().getFullYear());
    const budgetRequested = Number(body.budgetRequested);
    const proposalBase64 =
      typeof body.proposalBase64 === "string" ? body.proposalBase64 : "";
    const proposalFilename =
      typeof body.proposalFilename === "string" && body.proposalFilename.trim()
        ? body.proposalFilename.trim()
        : "proposal.pdf";

    if (title.length < 4 || title.length > 160) {
      return apiError(
        "VALIDATION_ERROR",
        "Judul kegiatan wajib diisi (4–160 karakter).",
        400
      );
    }
    if (description.length < 10) {
      return apiError(
        "VALIDATION_ERROR",
        "Ringkasan kegiatan minimal 10 karakter.",
        400
      );
    }
    if (!Number.isInteger(fiscalYear) || fiscalYear < 2020 || fiscalYear > 2100) {
      return apiError("VALIDATION_ERROR", "Tahun anggaran tidak valid.", 400);
    }
    if (!Number.isInteger(budgetRequested) || budgetRequested <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Plafon RAB pengajuan harus bilangan bulat rupiah lebih dari 0.",
        400
      );
    }
    if (!proposalBase64) {
      return apiError(
        "VALIDATION_ERROR",
        "Dokumen Proposal PDF wajib diunggah.",
        400
      );
    }

    const { buffer, detectedMime } = decodeBase64Payload(proposalBase64);
    const storedProposal = await saveUploadedFile({
      buffer,
      originalName: proposalFilename,
      mimeType: detectedMime || "application/pdf",
      category: "PROPOSAL_PDF",
      uploadedById: auth.session.sub,
    });

    const created = await prisma.activity.create({
      data: {
        title,
        description,
        organization: auth.session.ormawa || auth.session.unit || auth.session.name,
        fiscalYear,
        budgetRequested: BigInt(budgetRequested),
        status: "SUBMITTED",
        proposalFileId: storedProposal.id,
        createdById: auth.session.sub,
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
        receipts: true,
        disbursements: true,
      },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "ACTIVITY_SUBMITTED",
      entityType: "Activity",
      entityId: created.id,
      details: {
        activityIdNumber: created.activityIdNumber,
        title: created.title,
        budgetRequested,
      },
    });

    return apiOk({ activity: serializeActivity(created, auth.session) }, 201);
  } catch (error: any) {
    if (error instanceof FileValidationError) {
      return apiError(error.code as any, error.message, error.status);
    }
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal menyimpan pengajuan kegiatan.",
      500
    );
  }
}
