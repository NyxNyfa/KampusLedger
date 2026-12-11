import crypto from "node:crypto";
import { Connection, PublicKey } from "@solana/web3.js";
import { findConfigPda, findLedgerPda } from "./instructions";

export const CONFIG_DISCRIMINATOR = crypto
  .createHash("sha256")
  .update("account:Config")
  .digest()
  .subarray(0, 8);

export const LEDGER_DISCRIMINATOR = crypto
  .createHash("sha256")
  .update("account:LedgerAccount")
  .digest()
  .subarray(0, 8);

export type LedgerStatusLabel =
  | "NOT_REGISTERED"
  | "DRAFT"
  | "APPROVED"
  | "DISBURSED"
  | "LPJ_SUBMITTED"
  | "FINALIZED";

const STATUS_LABELS: Record<number, LedgerStatusLabel> = {
  0: "DRAFT",
  1: "APPROVED",
  2: "DISBURSED",
  3: "LPJ_SUBMITTED",
  4: "FINALIZED",
};

function matchesDiscriminator(data: Buffer, expected: Buffer): boolean {
  if (data.length < 8) return false;
  return data.subarray(0, 8).equals(expected);
}

export function decodeConfig(data: Uint8Array | Buffer): {
  authority: string;
  bump: number;
} | null {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (!matchesDiscriminator(buf, CONFIG_DISCRIMINATOR) || buf.length < 41) {
    return null;
  }
  const authority = new PublicKey(buf.subarray(8, 40)).toBase58();
  const bump = buf[40];
  return { authority, bump };
}

export function decodeLedger(data: Uint8Array | Buffer): {
  activityId: number;
  docHashHex: string;
  disbursedAmount: number;
  status: number;
  statusLabel: LedgerStatusLabel;
  verifier: string;
  finalizedTimestamp: number;
  bump: number;
  metadataCid: string;
} | null {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (!matchesDiscriminator(buf, LEDGER_DISCRIMINATOR) || buf.length < 98) {
    return null;
  }

  let offset = 8;
  const activityId = Number(buf.readBigUInt64LE(offset));
  offset += 8;

  const docHashHex = buf.subarray(offset, offset + 32).toString("hex");
  offset += 32;

  const disbursedAmount = Number(buf.readBigUInt64LE(offset));
  offset += 8;

  const status = buf[offset];
  offset += 1;

  const verifier = new PublicKey(buf.subarray(offset, offset + 32)).toBase58();
  offset += 32;

  const finalizedTimestamp = Number(buf.readBigInt64LE(offset));
  offset += 8;

  const bump = buf[offset];
  offset += 1;

  const cidLen = buf.readUInt32LE(offset);
  offset += 4;

  const metadataCid = buf
    .subarray(offset, offset + cidLen)
    .toString("utf8");

  return {
    activityId,
    docHashHex,
    disbursedAmount,
    status,
    statusLabel: STATUS_LABELS[status] || "NOT_REGISTERED",
    verifier,
    finalizedTimestamp,
    bump,
    metadataCid,
  };
}

export async function fetchConfig(connection: Connection): Promise<{
  initialized: boolean;
  authority: string | null;
  pda: string;
}> {
  const [configPda] = findConfigPda();
  const info = await connection.getAccountInfo(configPda, "confirmed");
  if (!info) {
    return {
      initialized: false,
      authority: null,
      pda: configPda.toBase58(),
    };
  }
  const decoded = decodeConfig(info.data);
  return {
    initialized: Boolean(decoded),
    authority: decoded?.authority ?? null,
    pda: configPda.toBase58(),
  };
}

export async function fetchLedger(
  connection: Connection,
  activityId: number | bigint
): Promise<{
  exists: boolean;
  pda: string;
  status: number | null;
  statusLabel: LedgerStatusLabel;
  docHashHex: string | null;
  disbursedAmount: number;
  verifier: string | null;
  finalizedTimestamp: number;
  metadataCid: string;
  lastSignature: string | null;
}> {
  const [ledgerPda] = findLedgerPda(activityId);
  const info = await connection.getAccountInfo(ledgerPda, "confirmed");

  if (!info) {
    return {
      exists: false,
      pda: ledgerPda.toBase58(),
      status: null,
      statusLabel: "NOT_REGISTERED",
      docHashHex: null,
      disbursedAmount: 0,
      verifier: null,
      finalizedTimestamp: 0,
      metadataCid: "",
      lastSignature: null,
    };
  }

  const decoded = decodeLedger(info.data);
  if (!decoded) {
    return {
      exists: false,
      pda: ledgerPda.toBase58(),
      status: null,
      statusLabel: "NOT_REGISTERED",
      docHashHex: null,
      disbursedAmount: 0,
      verifier: null,
      finalizedTimestamp: 0,
      metadataCid: "",
      lastSignature: null,
    };
  }

  let lastSignature: string | null = null;
  try {
    const sigs = await connection.getSignaturesForAddress(ledgerPda, {
      limit: 1,
    });
    lastSignature = sigs[0]?.signature ?? null;
  } catch {
    // Abaikan jika getSignaturesForAddress gagal
  }

  return {
    exists: true,
    pda: ledgerPda.toBase58(),
    status: decoded.status,
    statusLabel: decoded.statusLabel,
    docHashHex: decoded.docHashHex,
    disbursedAmount: decoded.disbursedAmount,
    verifier: decoded.verifier,
    finalizedTimestamp: decoded.finalizedTimestamp,
    metadataCid: decoded.metadataCid,
    lastSignature,
  };
}
