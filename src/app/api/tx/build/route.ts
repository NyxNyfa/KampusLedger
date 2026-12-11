import { NextRequest } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { buildActionTx, LedgerAction } from "@/lib/solana/relayer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_ACTIONS: LedgerAction[] = [
  "register_approve",
  "approve",
  "record_disbursement",
  "submit_lpj",
  "notarize",
];

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return apiError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }

    const {
      action,
      activityId,
      authorityPubkey,
      amount,
      docHashHex,
      metadataCid,
    } = body;

    if (!action || !VALID_ACTIONS.includes(action)) {
      return apiError(
        "VALIDATION_ERROR",
        `Parameter action wajib salah satu dari: ${VALID_ACTIONS.join(", ")}.`,
        400
      );
    }

    const numericId = Number(activityId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "activityId harus berupa bilangan bulat positif.",
        400
      );
    }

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
        "authorityPubkey bukan alamat Solana yang valid.",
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

    if (action === "record_disbursement") {
      const numAmount = Number(amount);
      if (!Number.isInteger(numAmount) || numAmount <= 0) {
        return apiError(
          "VALIDATION_ERROR",
          "amount harus berupa bilangan bulat positif untuk record_disbursement.",
          400
        );
      }
    }

    if (action === "notarize") {
      if (
        !docHashHex ||
        typeof docHashHex !== "string" ||
        !/^(0x)?[0-9a-f]{64}$/i.test(docHashHex)
      ) {
        return apiError(
          "VALIDATION_ERROR",
          "docHashHex (64 karakter hex SHA-256) wajib diisi untuk notarize.",
          400
        );
      }
      if (
        !metadataCid ||
        typeof metadataCid !== "string" ||
        Buffer.byteLength(metadataCid, "utf8") > 96
      ) {
        return apiError(
          "VALIDATION_ERROR",
          "metadataCid wajib diisi (maksimal 96 byte) untuk notarize.",
          400
        );
      }
    }

    const result = await buildActionTx({
      action,
      activityId: numericId,
      authorityPubkey,
      amount: amount !== undefined ? Number(amount) : undefined,
      docHashHex,
      metadataCid,
    });

    return apiOk(result);
  } catch (error: any) {
    console.error("[API /api/tx/build] Error:", error);
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal menyusun transaksi.",
      500
    );
  }
}
