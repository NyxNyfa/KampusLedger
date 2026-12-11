import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { hashPassword, mapPrismaRole } from "@/lib/auth/users";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = requireApiRole(["admin"]);
  if (auth.errorResponse) return auth.errorResponse;

  const userId = context.params.id;
  if (!userId) {
    return apiError("VALIDATION_ERROR", "ID pengguna tidak valid.", 400);
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      return apiError("NOT_FOUND", "Akun pengguna tidak ditemukan.", 404);
    }

    if (userId === auth.session.sub && body.isActive === false) {
      return apiError(
        "VALIDATION_ERROR",
        "Admin tidak dapat menonaktifkan akunnya sendiri.",
        400
      );
    }

    const data: Record<string, unknown> = {};
    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }
    if (typeof body.name === "string" && body.name.trim().length >= 2) {
      data.name = body.name.trim();
    }
    if (typeof body.organization === "string" && body.organization.trim().length >= 2) {
      data.organization = body.organization.trim();
    }
    if (typeof body.newPassword === "string" && body.newPassword.length > 0) {
      if (body.newPassword.length < 8) {
        return apiError(
          "VALIDATION_ERROR",
          "Kata sandi baru minimal 8 karakter.",
          400
        );
      }
      data.passwordHash = hashPassword(body.newPassword);
    }

    if (Object.keys(data).length === 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Tidak ada perubahan yang dikirim.",
        400
      );
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
        organization: true,
        isActive: true,
        updatedAt: true,
      },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: body.newPassword
        ? "USER_PASSWORD_RESET"
        : typeof body.isActive === "boolean"
        ? body.isActive
          ? "USER_ACTIVATED"
          : "USER_DEACTIVATED"
        : "USER_UPDATED",
      entityType: "User",
      entityId: updated.id,
      details: { email: updated.email, isActive: updated.isActive },
    });

    return apiOk({
      user: {
        ...updated,
        role: mapPrismaRole(updated.role),
      },
    });
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memperbarui akun pengguna.",
      500
    );
  }
}
