/**
 * Decoder Borsh untuk akun `LedgerAccount` program KampusLedger.
 * Dipakai saat LEDGER_MODE=devnet untuk membaca state on-chain tanpa
 * memerlukan library Anchor di sisi server.
 */
import crypto from "node:crypto";
import { base58Encode } from "../../shared/base58.js";

/** discriminator Anchor = sha256("account:LedgerAccount")[0..8] */
export const LEDGER_DISCRIMINATOR = crypto
  .createHash("sha256")
  .update("account:LedgerAccount")
  .digest()
  .subarray(0, 8);

function readU64LE(bytes, offset) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const value = view.getBigUint64(offset, true);
  return { value: Number(value), next: offset + 8 };
}

function readI64LE(bytes, offset) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const raw = view.getBigUint64(offset, true);
  const value = raw >= BigInt("0x8000000000000000") ? raw - BigInt("0x10000000000000000") : raw;
  return { value: Number(value), next: offset + 8 };
}

function readU32LE(bytes, offset) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { value: view.getUint32(offset, true), next: offset + 4 };
}

/**
 * @param {Uint8Array|Buffer} data
 * @returns {null | {activityId:number, docHashHex:string, disbursedAmount:number,
 *   status:number, verifierBase58:string, finalizedTimestamp:number, metadataCid:string}}
 */
export function decodeLedgerAccount(data) {
  const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
  if (bytes.length < 8) return null;
  for (let i = 0; i < 8; i += 1) {
    if (bytes[i] !== LEDGER_DISCRIMINATOR[i]) return null;
  }
  let offset = 8;
  const activityId = readU64LE(bytes, offset);
  offset = activityId.next;
  const docHash = bytes.subarray(offset, offset + 32);
  offset += 32;
  const amount = readU64LE(bytes, offset);
  offset = amount.next;
  const status = bytes[offset];
  offset += 1;
  const verifier = bytes.subarray(offset, offset + 32);
  offset += 32;
  const timestamp = readI64LE(bytes, offset);
  offset = timestamp.next;
  const bump = bytes[offset];
  offset += 1;
  const cidLen = readU32LE(bytes, offset);
  offset = cidLen.next;
  const cidBytes = bytes.subarray(offset, offset + cidLen.value);
  const decoder = new TextDecoder();
  return {
    activityId: activityId.value,
    docHashHex: Buffer.from(docHash).toString("hex"),
    disbursedAmount: amount.value,
    status,
    verifierBase58: base58Encode(verifier),
    finalizedTimestamp: timestamp.value,
    bump,
    metadataCid: decoder.decode(cidBytes),
  };
}
