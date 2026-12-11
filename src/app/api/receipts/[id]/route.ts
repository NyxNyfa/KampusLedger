import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["ormawa", "kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const receiptId = context.params.id;
    const existing = await prisma.receipt.findUnique({
      where: { id: receiptId },
      include: { activity: true },
    });

    if (!existing) {
      return apiError("NOT_FOUND", "Nota belanja tidak ditemukan.", 404);
    }

    if (
      auth.session.role === "ormawa" &&
      existing.activity.createdById !== auth.session.sub
    ) {
      return apiError(
        "FORBIDDEN",
        "Anda hanya dapat mengedit nota pada kegiatan milik organisasi Anda.",
        403
      );
    }

    if (existing.activity.status === "FINALIZED") {
      return apiError(
        "CONFLICT",
        "Kegiatan sudah berstatus FINALIZED sehingga nota tidak dapat diubah lagi.",
        409
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const vendor =
      typeof body.vendor === "string" ? body.vendor.trim() : existing.vendor;
    const receiptDate =
      typeof body.receiptDate === "string"
        ? body.receiptDate.trim()
        : existing.receiptDate;
    const totalAmount =
      body.totalAmount !== undefined
        ? Math.round(Number(body.totalAmount))
        : Number(existing.totalAmount);

    if (vendor.length < 2 || vendor.length > 160) {
      return apiError(
        "VALIDATION_ERROR",
        "Deskripsi / nama toko nota wajib diisi (2–160 karakter).",
        400
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(receiptDate)) {
      return apiError(
        "VALIDATION_ERROR",
        "Tanggal nota wajib berformat YYYY-MM-DD.",
        400
      );
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Nominal nota harus bilangan bulat rupiah lebih dari 0.",
        400
      );
    }

    const updated = await prisma.receipt.update({
      where: { id: receiptId },
      data: {
        vendor,
        receiptDate,
        totalAmount: BigInt(totalAmount),
      },
    });

    await recordAuditLog({
      actorId: auth.session.role === "ormawa" ? auth.session.sub : null,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "RECEIPT_EDITED",
      entityType: "Receipt",
      entityId: updated.id,
      details: {
        activityId: existing.activityId,
        vendor: updated.vendor,
        receiptDate: updated.receiptDate,
        totalAmount,
      },
    });

    return apiOk({
      receipt: {
        id: updated.id,
        activityId: updated.activityId,
        fileId: updated.fileId,
        imageHash: updated.imageHash,
        vendor: updated.vendor,
        receiptDate: updated.receiptDate,
        totalAmount: Number(updated.totalAmount),
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memperbarui data nota belanja.",
      500
    );
  }
}
