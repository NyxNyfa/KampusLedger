import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { serializeActivity } from "@/lib/activities-dto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const id = context.params.id;
    const activity = await prisma.activity.findUnique({
      where: { id },
      include: { disbursements: { orderBy: { createdAt: "desc" }, take: 1 } },
    });

    if (!activity) {
      return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const decision = body.decision as string;

    if (decision === "request_revision") {
      if (
        activity.status !== "SUBMITTED" &&
        activity.status !== "REVISION_REQUESTED"
      ) {
        return apiError(
          "CONFLICT",
          `Tidak dapat meminta revisi pada status ${activity.status}.`,
          409
        );
      }
      const notes =
        typeof body.revisionNotes === "string" ? body.revisionNotes.trim() : "";
      if (notes.length < 5) {
        return apiError(
          "VALIDATION_ERROR",
          "Catatan revisi minimal 5 karakter wajib diisi.",
          400
        );
      }

      const updated = await prisma.activity.update({
        where: { id },
        data: {
          status: "REVISION_REQUESTED",
          revisionNotes: notes,
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true, organization: true } },
          proposalFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          lpjFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          receipts: true,
          disbursements: true,
        },
      });

      await recordAuditLog({
        actorEmail: auth.session.walletPubkey || auth.session.sub,
        actorRole: auth.session.role,
        action: "ACTIVITY_REVISION_REQUESTED",
        entityType: "Activity",
        entityId: id,
        details: { notes },
      });

      return apiOk({ activity: serializeActivity(updated, auth.session) });
    }

    if (decision === "approve") {
      if (
        activity.status !== "SUBMITTED" &&
        activity.status !== "REVISION_REQUESTED"
      ) {
        return apiError(
          "CONFLICT",
          `Proposal pada status ${activity.status} sudah diproses sebelumnya.`,
          409
        );
      }
      const txSignature =
        typeof body.txSignature === "string" ? body.txSignature.trim() : "";
      const solanaPda =
        typeof body.solanaPda === "string" ? body.solanaPda.trim() : null;
      const budgetApproved =
        body.budgetApproved !== undefined
          ? Number(body.budgetApproved)
          : Number(activity.budgetRequested);

      if (!txSignature) {
        return apiError(
          "VALIDATION_ERROR",
          "txSignature on-chain wajib disertakan setelah penandatanganan Phantom.",
          400
        );
      }
      if (!Number.isInteger(budgetApproved) || budgetApproved <= 0) {
        return apiError(
          "VALIDATION_ERROR",
          "Plafon anggaran disetujui tidak valid.",
          400
        );
      }

      const updated = await prisma.activity.update({
        where: { id },
        data: {
          status: "APPROVED",
          budgetApproved: BigInt(budgetApproved),
          revisionNotes: null,
          solanaPda: solanaPda || activity.solanaPda,
          approveTxSignature: txSignature,
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true, organization: true } },
          proposalFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          lpjFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          receipts: true,
          disbursements: true,
        },
      });

      await recordAuditLog({
        actorEmail: auth.session.walletPubkey || auth.session.sub,
        actorRole: auth.session.role,
        action: "ACTIVITY_APPROVED_ONCHAIN",
        entityType: "Activity",
        entityId: id,
        details: { txSignature, solanaPda, budgetApproved },
      });

      return apiOk({ activity: serializeActivity(updated, auth.session) });
    }

    if (decision === "confirm_disbursement") {
      if (
        activity.status !== "DISBURSEMENT_RECORDED" &&
        activity.status !== "APPROVED"
      ) {
        return apiError(
          "CONFLICT",
          `Penguncian pencairan on-chain hanya untuk status DISBURSEMENT_RECORDED/APPROVED (saat ini ${activity.status}).`,
          409
        );
      }
      const txSignature =
        typeof body.txSignature === "string" ? body.txSignature.trim() : "";
      if (!txSignature) {
        return apiError(
          "VALIDATION_ERROR",
          "txSignature on-chain record_disbursement wajib disertakan.",
          400
        );
      }

      if (activity.disbursements[0]) {
        await prisma.disbursement.update({
          where: { id: activity.disbursements[0].id },
          data: { onChainTxSignature: txSignature },
        });
      }

      const updated = await prisma.activity.update({
        where: { id },
        data: {
          status: "DISBURSED",
          disburseTxSignature: txSignature,
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true, organization: true } },
          proposalFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          lpjFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          receipts: true,
          disbursements: true,
        },
      });

      await recordAuditLog({
        actorEmail: auth.session.walletPubkey || auth.session.sub,
        actorRole: auth.session.role,
        action: "DISBURSEMENT_LOCKED_ONCHAIN",
        entityType: "Activity",
        entityId: id,
        details: { txSignature },
      });

      return apiOk({ activity: serializeActivity(updated, auth.session) });
    }

    if (decision === "request_lpj_revision") {
      if (activity.status !== "LPJ_SUBMITTED") {
        return apiError(
          "CONFLICT",
          `Permintaan revisi LPJ hanya untuk status LPJ_SUBMITTED (saat ini ${activity.status}).`,
          409
        );
      }
      const notes =
        typeof body.revisionNotes === "string" ? body.revisionNotes.trim() : "";
      if (notes.length < 5) {
        return apiError(
          "VALIDATION_ERROR",
          "Catatan revisi LPJ minimal 5 karakter wajib diisi.",
          400
        );
      }

      const fallbackStatus = activity.disburseTxSignature
        ? "DISBURSED"
        : activity.disbursements.length > 0
        ? "DISBURSEMENT_RECORDED"
        : "APPROVED";

      const updated = await prisma.activity.update({
        where: { id },
        data: {
          status: fallbackStatus,
          revisionNotes: notes,
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true, organization: true } },
          proposalFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          lpjFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          receipts: { include: { file: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } } } },
          disbursements: { include: { proofFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } } } },
        },
      });

      await recordAuditLog({
        actorEmail: auth.session.walletPubkey || auth.session.sub,
        actorRole: auth.session.role,
        action: "LPJ_REVISION_REQUESTED",
        entityType: "Activity",
        entityId: id,
        details: { notes },
      });

      return apiOk({ activity: serializeActivity(updated, auth.session) });
    }

    if (decision === "finalize_lpj") {
      if (activity.status !== "LPJ_SUBMITTED") {
        return apiError(
          "CONFLICT",
          `Notarisasi LPJ memerlukan status LPJ_SUBMITTED (saat ini ${activity.status}).`,
          409
        );
      }
      const txSignature =
        typeof body.txSignature === "string" ? body.txSignature.trim() : "";
      if (!txSignature) {
        return apiError(
          "VALIDATION_ERROR",
          "txSignature on-chain notarize_lpj wajib disertakan.",
          400
        );
      }

      if (activity.disbursements[0] && !activity.disbursements[0].onChainTxSignature) {
        await prisma.disbursement.update({
          where: { id: activity.disbursements[0].id },
          data: { onChainTxSignature: txSignature },
        });
      }

      const updated = await prisma.activity.update({
        where: { id },
        data: {
          status: "FINALIZED",
          revisionNotes: null,
          disburseTxSignature: activity.disburseTxSignature || txSignature,
          notarizeTxSignature: txSignature,
        },
        include: {
          createdBy: { select: { id: true, name: true, email: true, organization: true } },
          proposalFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          lpjFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true, sha256Hex: true } },
          receipts: { include: { file: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } } } },
          disbursements: { include: { proofFile: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } } } },
        },
      });

      await recordAuditLog({
        actorEmail: auth.session.walletPubkey || auth.session.sub,
        actorRole: auth.session.role,
        action: "LPJ_NOTARIZED_FINALIZED",
        entityType: "Activity",
        entityId: id,
        details: {
          txSignature,
          lpjIpfsCid: updated.lpjIpfsCid,
          lpjSha256Hex: updated.lpjSha256Hex,
        },
      });

      return apiOk({ activity: serializeActivity(updated, auth.session) });
    }

    return apiError(
      "VALIDATION_ERROR",
      "decision harus salah satu dari: request_revision, approve, confirm_disbursement, request_lpj_revision, finalize_lpj.",
      400
    );
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memproses review kegiatan.",
      500
    );
  }
}
