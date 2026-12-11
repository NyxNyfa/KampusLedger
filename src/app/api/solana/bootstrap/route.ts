import { NextRequest } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { SOLANA_CONFIG } from "@/lib/solana/config";
import { bootstrapConfig, RelayerTransactionError } from "@/lib/solana/relayer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    if (
      SOLANA_CONFIG.network !== "localnet" &&
      SOLANA_CONFIG.network !== "devnet"
    ) {
      return apiError(
        "FORBIDDEN",
        "Bootstrap otoritas otomatis hanya diizinkan pada jaringan localnet atau devnet.",
        403
      );
    }

    const body = await req.json().catch(() => null);
    const { authorityPubkey } = body || {};

    if (!authorityPubkey || typeof authorityPubkey !== "string") {
      return apiError(
        "VALIDATION_ERROR",
        "authorityPubkey wajib diisi.",
        400
      );
    }

    try {
      new PublicKey(authorityPubkey);
    } catch {
      return apiError(
        "VALIDATION_ERROR",
        "authorityPubkey tidak valid.",
        400
      );
    }

    if (
      auth.session.walletPubkey &&
      authorityPubkey !== auth.session.walletPubkey
    ) {
      return apiError(
        "FORBIDDEN",
        "authorityPubkey harus sama dengan wallet Phantom yang sedang login.",
        403
      );
    }

    const result = await bootstrapConfig(authorityPubkey);
    return apiOk(result);
  } catch (error: any) {
    if (error?.statusCode === 409) {
      return apiError("CONFLICT", error.message, 409);
    }
    if (error instanceof RelayerTransactionError) {
      return apiError("RELAYER_ERROR", error.message, 400, {
        logs: error.logs,
      });
    }
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal menginisialisasi otoritas Config.",
      500
    );
  }
}
