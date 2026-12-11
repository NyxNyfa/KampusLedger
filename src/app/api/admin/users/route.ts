import { NextRequest } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { UserRole as PrismaUserRole } from "@prisma/client";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import {
  hashPassword,
  InstitutionalRole,
  mapPrismaRole,
  mapRoleToPrisma,
} from "@/lib/auth/users";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const auth = requireApiRole(["admin"]);
  if (auth.errorResponse) return auth.errorResponse;

  const [users, auditLogs] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
        organization: true,
        walletAddress: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        actorEmail: true,
        actorRole: true,
        action: true,
        entityType: true,
        entityId: true,
        detailsJson: true,
        createdAt: true,
      },
    }),
  ]);

  return apiOk({
    users: users.map((u) => ({
      ...u,
      role: mapPrismaRole(u.role),
    })),
    auditLogs,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["admin"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const role = body.role as InstitutionalRole | "kemahasiswaan";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const organization =
      typeof body.organization === "string" ? body.organization.trim() : "";

    if (!name || name.length < 2) {
      return apiError("VALIDATION_ERROR", "Nama lengkap minimal 2 karakter.", 400);
    }
    if (!organization || organization.length < 2) {
      return apiError("VALIDATION_ERROR", "Nama organisasi/unit wajib diisi.", 400);
    }

    // Kemahasiswaan account: identified by Solana Phantom walletAddress (no password login)
    if (role === "kemahasiswaan") {
      const walletAddress =
        typeof body.walletAddress === "string" ? body.walletAddress.trim() : "";
      if (!walletAddress) {
        return apiError(
          "VALIDATION_ERROR",
          "Alamat Phantom Wallet Solana wajib diisi untuk peran Kemahasiswaan.",
          400
        );
      }
      try {
        new PublicKey(walletAddress);
      } catch {
        return apiError(
          "VALIDATION_ERROR",
          "Alamat wallet bukan kunci publik Solana yang valid.",
          400
        );
      }

      const existingWallet = await prisma.user.findUnique({
        where: { walletAddress },
      });
      if (existingWallet) {
        return apiError(
          "CONFLICT",
          `Wallet "${walletAddress}" sudah terdaftar pada akun lain.`,
          409
        );
      }

      const email =
        typeof body.email === "string" && body.email.trim().includes("@")
          ? body.email.trim().toLowerCase()
          : `kemahasiswaan.${walletAddress.slice(0, 8).toLowerCase()}@wallet.kampusledger`;

      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail) {
        return apiError(
          "CONFLICT",
          `Email "${email}" sudah terdaftar di sistem.`,
          409
        );
      }

      const created = await prisma.user.create({
        data: {
          email,
          name,
          organization,
          role: PrismaUserRole.KEMAHASISWAAN,
          walletAddress,
          passwordHash: "wallet-only-siws",
          isActive: true,
        },
        select: {
          id: true,
          email: true,
          role: true,
          name: true,
          organization: true,
          walletAddress: true,
          isActive: true,
          createdAt: true,
        },
      });

      await recordAuditLog({
        actorId: auth.session.sub,
        actorEmail: auth.session.name,
        actorRole: auth.session.role,
        action: "KEMAHASISWAAN_WALLET_REGISTERED",
        entityType: "User",
        entityId: created.id,
        details: { walletAddress, organization },
      });

      return apiOk(
        {
          user: {
            ...created,
            role: mapPrismaRole(created.role),
          },
        },
        201
      );
    }

    // Institutional email + password roles (ormawa, keuangan, admin)
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !email.includes("@")) {
      return apiError("VALIDATION_ERROR", "Format email tidak valid.", 400);
    }
    if (password.length < 8) {
      return apiError("VALIDATION_ERROR", "Kata sandi minimal 8 karakter.", 400);
    }
    if (role !== "ormawa" && role !== "keuangan" && role !== "admin") {
      return apiError(
        "VALIDATION_ERROR",
        "Peran harus 'ormawa', 'keuangan', 'kemahasiswaan', atau 'admin'.",
        400
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return apiError(
        "CONFLICT",
        `Email "${email}" sudah terdaftar di sistem.`,
        409
      );
    }

    const created = await prisma.user.create({
      data: {
        email,
        name,
        organization,
        role: mapRoleToPrisma(role),
        passwordHash: hashPassword(password),
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
        organization: true,
        walletAddress: true,
        isActive: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorId: auth.session.sub,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      details: { email: created.email, role, organization: created.organization },
    });

    return apiOk(
      {
        user: {
          ...created,
          role: mapPrismaRole(created.role),
        },
      },
      201
    );
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal membuat akun pengguna.",
      500
    );
  }
}
