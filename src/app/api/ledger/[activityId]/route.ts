import { NextRequest } from "next/server";
import { Connection } from "@solana/web3.js";
import { apiError, apiOk } from "@/lib/api-contract";
import {
  SOLANA_CONFIG,
  explorerAddressUrl,
  explorerTxUrl,
} from "@/lib/solana/config";
import { fetchLedger } from "@/lib/solana/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: { activityId: string } }
) {
  try {
    const rawId = context.params?.activityId;
    const numericId = Number(rawId);

    if (!Number.isInteger(numericId) || numericId <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "activityId tidak valid (harus integer positif).",
        400
      );
    }

    const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
    const ledger = await fetchLedger(connection, numericId);

    const explorerUrl = ledger.lastSignature
      ? explorerTxUrl(ledger.lastSignature)
      : ledger.exists
      ? explorerAddressUrl(ledger.pda)
      : null;

    return apiOk({
      ...ledger,
      explorerUrl,
    });
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal membaca ledger on-chain.",
      500
    );
  }
}
