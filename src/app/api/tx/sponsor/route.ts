import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import {
  sponsorAndBroadcast,
  RelayerTransactionError,
} from "@/lib/solana/relayer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    const { signedTxBase64 } = body || {};

    if (!signedTxBase64 || typeof signedTxBase64 !== "string") {
      return apiError(
        "VALIDATION_ERROR",
        "signedTxBase64 wajib disertakan.",
        400
      );
    }

    const result = await sponsorAndBroadcast(signedTxBase64);
    return apiOk(result);
  } catch (error: any) {
    console.error("[API /api/tx/sponsor] Error:", error);
    const logs =
      error instanceof RelayerTransactionError
        ? error.logs
        : Array.isArray(error?.logs)
        ? error.logs
        : [];
    const status = error instanceof RelayerTransactionError ? 400 : 500;
    return apiError(
      error instanceof RelayerTransactionError
        ? "RELAYER_ERROR"
        : "INTERNAL_ERROR",
      error?.message || "Gagal mensponsori dan menyiarkan transaksi.",
      status,
      { logs }
    );
  }
}
