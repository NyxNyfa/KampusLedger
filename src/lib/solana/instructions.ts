import crypto from "node:crypto";
import {
  PublicKey,
  TransactionInstruction,
  SystemProgram,
} from "@solana/web3.js";
import { SOLANA_CONFIG, getProgramId } from "./config";

export function instructionDiscriminator(name: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

export function u64le(value: number | bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(value));
  return buf;
}

export function borshString(value: string): Buffer {
  const body = Buffer.from(String(value), "utf8");
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

export function borshBytes32(hex: string): Buffer {
  const clean = hex.replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/i.test(clean)) {
    throw new Error(
      "doc_hash harus berupa 64 karakter hex (32 bytes SHA-256)"
    );
  }
  return Buffer.from(clean, "hex");
}

export function findConfigPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [SOLANA_CONFIG.seeds.config],
    getProgramId()
  );
}

export function findLedgerPda(
  activityId: number | bigint
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [SOLANA_CONFIG.seeds.ledger, u64le(activityId)],
    getProgramId()
  );
}

export function buildInitializeConfigInstruction(params: {
  authorityPubkey: PublicKey;
  payerPubkey: PublicKey;
}): TransactionInstruction {
  const programId = getProgramId();
  const [configPda] = findConfigPda();

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configPda, isSigner: false, isWritable: true },
      { pubkey: params.authorityPubkey, isSigner: false, isWritable: false },
      { pubkey: params.payerPubkey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: instructionDiscriminator("initialize_config"),
  });
}

export function buildInitLedgerInstruction(params: {
  activityId: number | bigint;
  authorityPubkey: PublicKey;
  payerPubkey: PublicKey;
}): TransactionInstruction {
  const programId = getProgramId();
  const [configPda] = findConfigPda();
  const [ledgerPda] = findLedgerPda(params.activityId);

  const data = Buffer.concat([
    instructionDiscriminator("init_ledger"),
    u64le(params.activityId),
  ]);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configPda, isSigner: false, isWritable: true },
      { pubkey: ledgerPda, isSigner: false, isWritable: true },
      { pubkey: params.authorityPubkey, isSigner: true, isWritable: false },
      { pubkey: params.payerPubkey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

function buildMutateInstruction(params: {
  name: string;
  activityId: number | bigint;
  authorityPubkey: PublicKey;
  extraArgs?: Buffer[];
}): TransactionInstruction {
  const programId = getProgramId();
  const [configPda] = findConfigPda();
  const [ledgerPda] = findLedgerPda(params.activityId);

  const data = Buffer.concat([
    instructionDiscriminator(params.name),
    u64le(params.activityId),
    ...(params.extraArgs || []),
  ]);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configPda, isSigner: false, isWritable: true },
      { pubkey: ledgerPda, isSigner: false, isWritable: true },
      { pubkey: params.authorityPubkey, isSigner: true, isWritable: false },
    ],
    data,
  });
}

export function buildApproveInstruction(params: {
  activityId: number | bigint;
  authorityPubkey: PublicKey;
}): TransactionInstruction {
  return buildMutateInstruction({
    name: "approve_ledger",
    activityId: params.activityId,
    authorityPubkey: params.authorityPubkey,
  });
}

export function buildRecordDisbursementInstruction(params: {
  activityId: number | bigint;
  amount: number | bigint;
  authorityPubkey: PublicKey;
}): TransactionInstruction {
  return buildMutateInstruction({
    name: "record_disbursement",
    activityId: params.activityId,
    authorityPubkey: params.authorityPubkey,
    extraArgs: [u64le(params.amount)],
  });
}

export function buildSubmitLpjInstruction(params: {
  activityId: number | bigint;
  authorityPubkey: PublicKey;
}): TransactionInstruction {
  return buildMutateInstruction({
    name: "submit_lpj",
    activityId: params.activityId,
    authorityPubkey: params.authorityPubkey,
  });
}

export function buildNotarizeInstruction(params: {
  activityId: number | bigint;
  docHashHex: string;
  metadataCid: string;
  authorityPubkey: PublicKey;
}): TransactionInstruction {
  return buildMutateInstruction({
    name: "notarize_lpj",
    activityId: params.activityId,
    authorityPubkey: params.authorityPubkey,
    extraArgs: [
      borshBytes32(params.docHashHex),
      borshString(params.metadataCid),
    ],
  });
}
