import { NextRequest } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { UserRole as PrismaUserRole } from "@prisma/client";
import { apiError, apiOk } from "@/lib/api-contract";
import {
  buildSessionPayload,
  clearNonceCookie,
  setSessionCookie,
  verifyNonceCookie,
} from "@/lib/auth/session";
import {
  InstitutionalRole,
  verifyInstitutionalCredentials,
  verifySolanaSignature,
} from "@/lib/auth/users";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { SOLANA_CONFIG } from "@/lib/solana/config";
import { fetchConfig } from "@/lib/solana/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    if (body.method === "credentials") {
      const { email, password, expectedRole } = body;
      if (
        typeof email !== "string" ||
        !email.trim() ||
        typeof password !== "string" ||
        !password
      ) {
        return apiError(
          "VALIDATION_ERROR",
          "Email dan kata sandi wajib diisi.",
          400
        );
      }

      const roleFilter: InstitutionalRole | undefined =
        expectedRole === "admin" ||
        expectedRole === "ormawa" ||
        expectedRole === "keuangan"
          ? expectedRole
          : undefined;

      const account = await verifyInstitutionalCredentials(
        email,
        password,
        roleFilter
      );
      if (!account) {
        return apiError(
          "UNAUTHORIZED",
          "Email atau kata sandi tidak sesuai, atau akun sedang nonaktif.",
          401
        );
      }

      const session = buildSessionPayload({
        sub: account.id,
        role: account.role,
        name: account.name,
        ormawa: account.role === "ormawa" ? account.organization : undefined,
        unit: account.organization,
      });

      await recordAuditLog({
        actorId: account.id,
        actorEmail: account.email,
        actorRole: account.role,
        action: "USER_LOGIN",
        entityType: "User",
        entityId: account.id,
      });

      const res = apiOk({ session });
      setSessionCookie(res, session);
      return res;
    }

    if (body.method === "solana") {
      const { publicKey, message, signatureBase64 } = body;
      if (
        typeof publicKey !== "string" ||
        typeof message !== "string" ||
        typeof signatureBase64 !== "string"
      ) {
        return apiError(
          "VALIDATION_ERROR",
          "publicKey, message, dan signatureBase64 wajib diisi.",
          400
        );
      }

      try {
        new PublicKey(publicKey);
      } catch {
        return apiError(
          "VALIDATION_ERROR",
          "publicKey bukan alamat Solana yang valid.",
          400
        );
      }

      const nonceMatch = message.match(/Nonce:\s*([0-9a-f]{32})/);
      if (!nonceMatch || !verifyNonceCookie(nonceMatch[1])) {
        return apiError(
          "UNAUTHORIZED",
          "Nonce login tidak valid atau kedaluwarsa. Silakan minta tanda tangan ulang.",
          401
        );
      }

      if (!verifySolanaSignature(publicKey, message, signatureBase64)) {
        return apiError(
          "UNAUTHORIZED",
          "Tanda tangan Ed25519 Phantom tidak valid.",
          401
        );
      }

      // 1. Cek pendaftaran wallet resmi Kemahasiswaan di PostgreSQL (dikelola Admin Universitas)
      const registeredWalletUser = await prisma.user.findFirst({
        where: {
          walletAddress: publicKey,
          role: PrismaUserRole.KEMAHASISWAAN,
          isActive: true,
        },
      });

      if (!registeredWalletUser) {
        return apiError(
          "FORBIDDEN",
          "Wallet ini tidak terdaftar sebagai otoritas Kemahasiswaan. Login wallet hanya diperuntukkan bagi Direktorat Kemahasiswaan.",
          403,
          { reason: "WALLET_NOT_REGISTERED", walletAddress: publicKey }
        );
      }

      // 2. Cek kecocokan dengan otoritas on-chain Solana Config PDA bila sudah diinisialisasi
      try {
        const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
        const cfg = await fetchConfig(connection);
        if (cfg.initialized && cfg.authority && cfg.authority !== publicKey) {
          return apiError(
            "FORBIDDEN",
            `Wallet ini tidak cocok dengan otoritas Kemahasiswaan aktif di blockchain Solana (${cfg.authority}).`,
            403,
            {
              reason: "WALLET_CHAIN_MISMATCH",
              expectedAuthority: cfg.authority,
              walletAddress: publicKey,
            }
          );
        }
      } catch {
        // Pengecekan on-chain tetap menegakkan otoritas saat mutasi
      }

      const session = buildSessionPayload({
        sub: registeredWalletUser.id,
        role: "kemahasiswaan",
        name: registeredWalletUser.name,
        unit: registeredWalletUser.organization,
        walletPubkey: publicKey,
      });

      await recordAuditLog({
        actorId: registeredWalletUser.id,
        actorEmail: publicKey,
        actorRole: "kemahasiswaan",
        action: "WALLET_SIWS_LOGIN",
        entityType: "Wallet",
        entityId: publicKey,
      });

      const res = apiOk({ session });
      clearNonceCookie(res);
      setSessionCookie(res, session);
      return res;
    }

    return apiError(
      "VALIDATION_ERROR",
      "Metode login harus 'credentials' atau 'solana'.",
      400
    );
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memproses autentikasi.",
      500
    );
  }
}
