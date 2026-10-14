/**
 * Adapter Solana Devnet nyata (opsional).
 *
 * Diaktifkan dengan LEDGER_MODE=devnet. Hanya berjalan bila:
 *   1. paket opsional terpasang:  npm install
 *   2. RPC_URL, PROGRAM_ID dan KEMAHASISWAAN_KEYPAIR diisi di .env
 *
 * Kunci privat HANYA ada di server (PRD §6: "interaksi signing on-chain
 * diisolasi pada akun otoritas Kemahasiswaan"). Tidak pernah dikirim ke
 * browser, tidak pernah masuk repositori.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { config, explorerUrl } from "../config.js";
import { base58Decode } from "../../shared/base58.js";
import { decodeLedgerAccount } from "./borsh.js";
import { ONCHAIN_STATUS } from "../../shared/workflow.js";
import { store } from "../store.js";

let web3 = null;
let web3Error = null;

async function getWeb3() {
  if (web3) return web3;
  if (web3Error) throw web3Error;
  try {
    web3 = await import("@solana/web3.js");
    return web3;
  } catch {
    web3Error = new Error(
      "LEDGER_MODE=devnet memerlukan paket opsional. Jalankan `npm install` " +
        "untuk memasang @solana/web3.js, atau kembalikan LEDGER_MODE=simulation."
    );
    throw web3Error;
  }
}

/** Muat keypair dari array 64 angka atau string base58. */
export function loadAuthorityKeypair(secret) {
  let bytes;
  if (Array.isArray(secret)) {
    bytes = Uint8Array.from(secret);
  } else if (typeof secret === "string" && secret.trim().startsWith("[")) {
    bytes = Uint8Array.from(JSON.parse(secret));
  } else if (typeof secret === "string") {
    bytes = base58Decode(secret.trim());
  } else {
    throw new Error("format keypair tidak dikenali");
  }
  if (bytes.length !== 64) {
    throw new Error(
      `keypair harus 64 byte (32 secret + 32 public), diterima ${bytes.length}`
    );
  }
  return bytes;
}

// --- Borsh encode ---------------------------------------------------------
function u64le(value) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(value));
  return buf;
}

function borshString(value) {
  const body = Buffer.from(String(value), "utf8");
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
}

function borshBytes32(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("doc_hash harus 64 karakter hex");
  return Buffer.from(hex, "hex");
}

/** Discriminator instruksi Anchor: sha256("global:<name>")[0..8]. */
function instructionDiscriminator(name) {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

export const ledgerDevnet = {
  mode: "devnet",
  _connection: null,
  _authority: null,

  describe() {
    return {
      mode: this.mode,
      network: config.rpcUrl,
      programId: config.programId,
      keypairLoaded: Boolean(config.keypairPath),
    };
  },

  requireReady() {
    if (!config.rpcUrl) throw new Error("RPC_URL belum diisi di .env");
    if (!config.programId) throw new Error("PROGRAM_ID belum diisi di .env");
    if (!config.keypairPath) {
      throw new Error(
        "KEMAHASISWAAN_KEYPAIR belum diisi di .env. Seed otoritas Kemahasiswaan " +
          "harus disediakan operator (tidak boleh masuk repositori)."
      );
    }
    if (!fs.existsSync(config.keypairPath)) {
      throw new Error(`Berkas keypair tidak ditemukan: ${config.keypairPath}`);
    }
  },

  connection(lib) {
    if (!this._connection) this._connection = new lib.Connection(config.rpcUrl, "confirmed");
    return this._connection;
  },

  authority(lib) {
    if (!this._authority) {
      const raw = fs.readFileSync(config.keypairPath, "utf8").trim();
      this._authority = lib.Keypair.fromSecretKey(loadAuthorityKeypair(raw));
    }
    return this._authority;
  },

  pda(seeds, programId) {
    if (!web3) throw new Error("web3.js belum dimuat");
    return web3.PublicKey.findProgramAddressSync(seeds, new web3.PublicKey(programId))[0];
  },

  async sendIX(lib, name, args, buildAccounts) {
    this.requireReady();
    const { Transaction, TransactionInstruction, PublicKey, SystemProgram } = lib;
    const authority = this.authority(lib);
    const connection = this.connection(lib);
    const programId = new PublicKey(config.programId);

    const data = Buffer.concat([
      Buffer.from(instructionDiscriminator(name)),
      ...args.map((arg) => (Buffer.isBuffer(arg) ? arg : Buffer.from(arg))),
    ]);

    const keys = buildAccounts({
      programId,
      authority: authority.publicKey,
      systemProgram: SystemProgram.programId,
      pda: (seeds) => this.pda(seeds, config.programId),
    });

    const ix = new TransactionInstruction({ keys, programId, data });
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({
      feePayer: authority.publicKey,
      blockhash,
      lastValidBlockHeight,
    });
    tx.add(ix);
    const signature = await connection.sendTransaction(tx, [authority]);
    await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight },
      "confirmed"
    );
    return signature;
  },

  async ensureConfig() {
    const lib = await getWeb3();
    const configPda = this.pda([Buffer.from("config")], config.programId);
    const info = await this.connection(lib).getAccountInfo(configPda);
    if (info) return configPda;
    return this.sendIX(lib, "initialize_config", [], ({ authority, systemProgram, pda }) => [
      { pubkey: pda([Buffer.from("config")]), isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: systemProgram, isSigner: false, isWritable: false },
    ]);
  },

  async initLedger(activityNumber) {
    const lib = await getWeb3();
    await this.ensureConfig();
    const ledgerPda = this.pda(
      [Buffer.from("ledger"), Buffer.from(u64le(activityNumber))],
      config.programId
    );
    const info = await this.connection(lib).getAccountInfo(ledgerPda);
    if (info) return { account: ledgerPda, existed: true };
    const signature = await this.sendIX(
      lib,
      "init_ledger",
      [u64le(activityNumber)],
      ({ authority, systemProgram, pda }) => [
        { pubkey: pda([Buffer.from("config")]), isSigner: false, isWritable: true },
        {
          pubkey: pda([Buffer.from("ledger"), Buffer.from(u64le(activityNumber))]),
          isSigner: false,
          isWritable: true,
        },
        { pubkey: authority, isSigner: true, isWritable: false },
        { pubkey: authority, isSigner: true, isWritable: true },
        { pubkey: systemProgram, isSigner: false, isWritable: false },
      ]
    );
    return { account: ledgerPda, signature };
  },

  async mutateLedger(lib, name, activityNumber, args = []) {
    return this.sendIX(lib, name, [u64le(activityNumber), ...args], ({ authority, pda }) => [
      { pubkey: pda([Buffer.from("config")]), isSigner: false, isWritable: true },
      {
        pubkey: pda([Buffer.from("ledger"), Buffer.from(u64le(activityNumber))]),
        isSigner: false,
        isWritable: true,
      },
      { pubkey: authority, isSigner: true, isWritable: true },
    ]);
  },

  async approveLedger(activityNumber) {
    const lib = await getWeb3();
    return this.mutateLedger(lib, "approve_ledger", activityNumber);
  },

  async recordDisbursement(activityNumber, amount) {
    const lib = await getWeb3();
    return this.mutateLedger(lib, "record_disbursement", activityNumber, [u64le(amount)]);
  },

  async submitLpj(activityNumber) {
    const lib = await getWeb3();
    return this.mutateLedger(lib, "submit_lpj", activityNumber);
  },

  async notarize({ activityNumber, docHashHex, metadataCid }) {
    const lib = await getWeb3();
    return this.mutateLedger(lib, "notarize_lpj", activityNumber, [
      borshBytes32(docHashHex),
      borshString(metadataCid),
    ]);
  },

  async fetchRecord(activityId) {
    const lib = await getWeb3();
    const ledgerPda = this.pda(
      [Buffer.from("ledger"), Buffer.from(u64le(activityId))],
      config.programId
    );
    const info = await this.connection(lib).getAccountInfo(ledgerPda);
    if (!info) return null;
    const decoded = decodeLedgerAccount(info.data);
    if (!decoded) return null;
    const local = store.getNotarization(activityId);
    return {
      activityId,
      onchainStatus: decoded.status,
      docHashHex: decoded.docHashHex,
      disbursedAmount: decoded.disbursedAmount,
      metadataCid: decoded.metadataCid,
      signerPubkey: decoded.verifierBase58,
      finalizedTimestamp: decoded.finalizedTimestamp,
      slot: local?.slot ?? 0,
      txSignature: local?.txSignature ?? null,
      status: decoded.status,
    };
  },

  async verifyHash(activityId, digestHex) {
    const record = await this.fetchRecord(activityId);
    if (!record || record.status !== 4) return { found: false, reason: "not-finalized" };
    return { found: true, match: record.docHashHex === digestHex, record };
  },

  /** Mirror mutasi state (non-notarize) ke basis lokal agar UI punya history. */
  recordState(activity, { actor, signature }) {
    return store.putNotarization({
      activityId: activity.id,
      onchainStatus: ONCHAIN_STATUS[activity.status] ?? 0,
      docHashHex: activity.lpj?.sha256 ?? null,
      disbursedAmount: activity.disbursement?.amount ?? 0,
      metadataCid: activity.lpj?.cid ?? null,
      signerPubkey: null,
      slot: 0,
      txSignature: signature ?? null,
      finalizedTimestamp: null,
      status: ONCHAIN_STATUS[activity.status] ?? 0,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    });
  },

  explorerTx(signature) {
    return explorerUrl("tx", signature);
  },
};
