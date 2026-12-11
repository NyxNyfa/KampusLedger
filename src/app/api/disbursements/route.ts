import { NextRequest } from "next/server";
import { Connection } from "@solana/web3.js";
import { apiError, apiOk } from "@/lib/api-contract";
import { getServerSession, requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  decodeBase64Payload,
  FileValidationError,
  saveUploadedFile,
} from "@/lib/storage/files";
import { SOLANA_CONFIG } from "@/lib/solana/config";
import { fetchLedger } from "@/lib/solana/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const session = getServerSession();
  const canSeeBankRef =
    session?.role === "keuangan" ||
    session?.role === "kemahasiswaan" ||
    session?.role === "admin";

  const rows = await prisma.disbursement.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      activity: {
        select: {
          id: true,
          activityIdNumber: true,
          title: true,
          organization: true,
          status: true,
        },
      },
      proofFile: {
        select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
      },
    },
  });

  const list = rows.map((d) => ({
    id: d.id,
    activityId: d.activityId,
    activityIdNumber: d.activity.activityIdNumber,
    activityTitle: d.activity.title,
    organization: d.activity.organization,
    activityStatus: d.activity.status,
    amount: Number(d.amount),
    transferDate: d.transferDate,
    recordedByName: d.recordedByName,
    onChainTxSignature: d.onChainTxSignature,
    createdAt: d.createdAt.toISOString(),
    ...(canSeeBankRef
      ? {
          bankRef: d.bankRef,
          notes: d.notes,
          proofFileId: d.proofFileId,
          proofFileName: d.proofFile?.originalName ?? null,
        }
      : {}),
  }));

  return apiOk({ disbursements: list });
}

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["keuangan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const {
      activityId,
      amount,
      transferDate,
      bankReference,
      notes,
      overrideConfirmed,
      proofBase64,
      proofFilename,
    } = body;

    if (!activityId || typeof activityId !== "string") {
      return apiError("VALIDATION_ERROR", "activityId wajib dipilih.", 400);
    }

    const activity = await prisma.activity.findUnique({
      where: { id: activityId },
    });
    if (!activity) {
      return apiError("NOT_FOUND", "Kegiatan tidak ditemukan di database.", 404);
    }

    if (
      activity.status !== "APPROVED" &&
      activity.status !== "DISBURSEMENT_RECORDED"
    ) {
      return apiError(
        "CONFLICT",
        `Pencairan hanya dapat dicatat untuk kegiatan berstatus APPROVED (saat ini ${activity.status}).`,
        409
      );
    }

    const numericAmount = Number(amount);
    if (!Number.isInteger(numericAmount) || numericAmount <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Nominal transfer harus berupa bilangan bulat rupiah lebih dari 0.",
        400
      );
    }

    if (
      typeof transferDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(transferDate)
    ) {
      return apiError(
        "VALIDATION_ERROR",
        "Tanggal transfer wajib berformat YYYY-MM-DD.",
        400
      );
    }

    if (typeof bankReference !== "string" || bankReference.trim().length < 4) {
      return apiError(
        "VALIDATION_ERROR",
        "Nomor referensi transfer bank wajib diisi (minimal 4 karakter).",
        400
      );
    }

    const plafon = Number(activity.budgetApproved ?? activity.budgetRequested);
    if (numericAmount > plafon && overrideConfirmed !== true) {
      return apiError(
        "VALIDATION_ERROR",
        `Nominal transfer (Rp ${numericAmount.toLocaleString("id-ID")}) melebihi plafon RAB disetujui (Rp ${plafon.toLocaleString("id-ID")}). Centang konfirmasi persetujuan plafon untuk melanjutkan.`,
        422,
        { plafon, requestedAmount: numericAmount }
      );
    }

    // Verifikasi status on-chain di Solana Localnet/Devnet
    const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
    const ledger = await fetchLedger(connection, activity.activityIdNumber);
    if (!ledger.exists || ledger.statusLabel === "DRAFT") {
      return apiError(
        "CONFLICT",
        "Proposal kegiatan belum berstatus APPROVED di ledger Solana on-chain.",
        409,
        { statusLabel: ledger.statusLabel }
      );
    }
    if (ledger.statusLabel === "FINALIZED") {
      return apiError(
        "CONFLICT",
        "Kegiatan sudah FINALIZED di on-chain dan tidak dapat diubah lagi.",
        409
      );
    }

    let proofFileId: string | null = null;
    if (typeof proofBase64 === "string" && proofBase64.length > 0) {
      const { buffer, detectedMime } = decodeBase64Payload(proofBase64);
      const storedProof = await saveUploadedFile({
        buffer,
        originalName:
          typeof proofFilename === "string" && proofFilename.trim()
            ? proofFilename.trim()
            : "bukti-transfer.pdf",
        mimeType: detectedMime || "application/pdf",
        category: "TRANSFER_PROOF",
        uploadedById: auth.session.sub,
      });
      proofFileId = storedProof.id;
    }

    const created = await prisma.disbursement.create({
      data: {
        activityId: activity.id,
        amount: BigInt(numericAmount),
        bankRef: bankReference.trim(),
        transferDate,
        notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
        proofFileId,
        recordedById: auth.session.sub,
        recordedByName: auth.session.name,
      },
      include: {
        proofFile: {
          select: { id: true, originalName: true },
        },
      },
    });

    await prisma.activity.update({
      where: { id: activity.id },
      data: { status: "DISBURSEMENT_RECORDED" },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "DISBURSEMENT_RECORDED",
      entityType: "Disbursement",
      entityId: created.id,
      details: {
        activityId: activity.id,
        activityIdNumber: activity.activityIdNumber,
        amount: numericAmount,
        transferDate,
      },
    });

    return apiOk(
      {
        disbursement: {
          id: created.id,
          activityId: created.activityId,
          activityIdNumber: activity.activityIdNumber,
          amount: Number(created.amount),
          bankRef: created.bankRef,
          transferDate: created.transferDate,
          notes: created.notes,
          proofFileId: created.proofFileId,
          proofFileName: created.proofFile?.originalName ?? null,
          recordedByName: created.recordedByName,
          createdAt: created.createdAt.toISOString(),
        },
      },
      201
    );
  } catch (error: any) {
    if (error instanceof FileValidationError) {
      return apiError(error.code as any, error.message, error.status);
    }
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal mencatat pencairan dana.",
      500
    );
  }
}
