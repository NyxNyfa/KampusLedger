import {
  ComputeBudgetProgram,
  Connection,
  Transaction,
  PublicKey,
  SendTransactionError,
} from "@solana/web3.js";
import { SOLANA_CONFIG, getProgramId, explorerTxUrl } from "./config";
import { getTreasuryKeypair, ensureTreasuryFunded } from "./treasury";
import {
  instructionDiscriminator,
  buildInitializeConfigInstruction,
  buildInitLedgerInstruction,
  buildApproveInstruction,
  buildRecordDisbursementInstruction,
  buildSubmitLpjInstruction,
  buildNotarizeInstruction,
} from "./instructions";
import { fetchConfig, fetchLedger } from "./ledger";

export type LedgerAction =
  | "register_approve"
  | "approve"
  | "record_disbursement"
  | "submit_lpj"
  | "notarize";

export interface BuildActionTxParams {
  action: LedgerAction;
  activityId: number | bigint;
  authorityPubkey: string;
  amount?: number;
  docHashHex?: string;
  metadataCid?: string;
}

export interface BuildTxResult {
  transactionBase64: string;
  recentBlockhash: string;
  feePayer: string;
}

export interface SponsorResult {
  txSignature: string;
  explorerUrl: string;
}

export class RelayerTransactionError extends Error {
  logs: string[];
  constructor(message: string, logs: string[] = []) {
    super(message);
    this.name = "RelayerTransactionError";
    this.logs = logs;
  }
}

const INIT_LEDGER_DISC = instructionDiscriminator("init_ledger");

export async function buildActionTx(
  params: BuildActionTxParams
): Promise<BuildTxResult> {
  const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
  const treasury = getTreasuryKeypair();
  await ensureTreasuryFunded(connection);

  const authority = new PublicKey(params.authorityPubkey);
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");

  const tx = new Transaction({
    feePayer: treasury.publicKey,
    blockhash,
    lastValidBlockHeight,
  });

  switch (params.action) {
    case "register_approve": {
      tx.add(
        buildInitLedgerInstruction({
          activityId: params.activityId,
          authorityPubkey: authority,
          payerPubkey: treasury.publicKey,
        }),
        buildApproveInstruction({
          activityId: params.activityId,
          authorityPubkey: authority,
        })
      );
      break;
    }
    case "approve": {
      tx.add(
        buildApproveInstruction({
          activityId: params.activityId,
          authorityPubkey: authority,
        })
      );
      break;
    }
    case "record_disbursement": {
      if (!params.amount || params.amount <= 0) {
        throw new Error("Nominal pencairan (amount) harus lebih besar dari 0.");
      }
      tx.add(
        buildRecordDisbursementInstruction({
          activityId: params.activityId,
          amount: params.amount,
          authorityPubkey: authority,
        })
      );
      break;
    }
    case "submit_lpj": {
      tx.add(
        buildSubmitLpjInstruction({
          activityId: params.activityId,
          authorityPubkey: authority,
        })
      );
      break;
    }
    case "notarize": {
      if (!params.docHashHex) {
        throw new Error("docHashHex wajib diisi untuk aksi notarize.");
      }
      if (!params.metadataCid) {
        throw new Error("metadataCid wajib diisi untuk aksi notarize.");
      }
      // Jika status ledger on-chain masih DRAFT/APPROVED (belum record_disbursement),
      // gabungkan record_disbursement + notarize_lpj dalam 1 transaksi agar cukup 1 tanda tangan Phantom
      const onChain = await fetchLedger(connection, params.activityId);
      if (
        onChain.exists &&
        (onChain.statusLabel === "DRAFT" || onChain.statusLabel === "APPROVED")
      ) {
        const disbAmount =
          params.amount && params.amount > 0 ? Math.round(params.amount) : 1;
        tx.add(
          buildRecordDisbursementInstruction({
            activityId: params.activityId,
            amount: disbAmount,
            authorityPubkey: authority,
          })
        );
      }
      tx.add(
        buildNotarizeInstruction({
          activityId: params.activityId,
          docHashHex: params.docHashHex,
          metadataCid: params.metadataCid,
          authorityPubkey: authority,
        })
      );
      break;
    }
    default:
      throw new Error(`Aksi tidak dikenali: ${params.action}`);
  }

  const serialized = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return {
    transactionBase64: serialized.toString("base64"),
    recentBlockhash: blockhash,
    feePayer: treasury.publicKey.toBase58(),
  };
}

export async function sponsorAndBroadcast(
  signedTxBase64: string
): Promise<SponsorResult> {
  const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
  const treasury = getTreasuryKeypair();
  const programId = getProgramId();

  const txBuffer = Buffer.from(signedTxBase64, "base64");
  const tx = Transaction.from(txBuffer);

  // Validasi ketat sebelum treasury menandatangani
  if (!tx.feePayer || !tx.feePayer.equals(treasury.publicKey)) {
    throw new RelayerTransactionError(
      "feePayer transaksi harus sama dengan pubkey treasury relayer."
    );
  }

  if (tx.instructions.length === 0) {
    throw new RelayerTransactionError("Transaksi tidak memiliki instruksi.");
  }

  let hasLedgerInstruction = false;

  for (const ix of tx.instructions) {
    // Izinkan instruksi ComputeBudget bawaan yang otomatis disisipkan oleh Phantom Wallet
    if (ix.programId.equals(ComputeBudgetProgram.programId)) {
      if (ix.keys.length > 0) {
        throw new RelayerTransactionError(
          "Instruksi ComputeBudget tidak boleh menyertakan akun tambahan."
        );
      }
      continue;
    }

    if (!ix.programId.equals(programId)) {
      throw new RelayerTransactionError(
        `Program ID instruksi tidak sah: ${ix.programId.toBase58()}`
      );
    }

    hasLedgerInstruction = true;

    const isInitLedger =
      ix.data.length >= 8 && ix.data.subarray(0, 8).equals(INIT_LEDGER_DISC);

    for (let i = 0; i < ix.keys.length; i++) {
      if (ix.keys[i].pubkey.equals(treasury.publicKey)) {
        if (!(isInitLedger && i === 3)) {
          throw new RelayerTransactionError(
            "Treasury hanya diizinkan menjadi akun pembayar rent (index 3) pada instruksi init_ledger."
          );
        }
      }
    }
  }

  if (!hasLedgerInstruction) {
    throw new RelayerTransactionError(
      "Transaksi harus memuat minimal satu instruksi program KampusLedger."
    );
  }

  await ensureTreasuryFunded(connection);

  // Co-sign dengan treasury sebagai fee payer (+ verifier pada init_ledger jika ada)
  tx.partialSign(treasury);

  if (!tx.verifySignatures()) {
    throw new RelayerTransactionError(
      "Verifikasi tanda tangan transaksi gagal (tanda tangan otoritas tidak lengkap atau tidak valid)."
    );
  }

  try {
    const rawTx = tx.serialize();
    const txSignature = await connection.sendRawTransaction(rawTx, {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });

    const latest = await connection.getLatestBlockhash("confirmed");
    const confirmation = await connection.confirmTransaction(
      {
        signature: txSignature,
        blockhash: latest.blockhash,
        lastValidBlockHeight: latest.lastValidBlockHeight,
      },
      "confirmed"
    );

    if (confirmation.value.err) {
      throw new RelayerTransactionError(
        `Transaksi gagal dikonfirmasi: ${JSON.stringify(confirmation.value.err)}`
      );
    }

    return {
      txSignature,
      explorerUrl: explorerTxUrl(txSignature),
    };
  } catch (err: any) {
    if (err instanceof RelayerTransactionError) throw err;

    let logs: string[] = [];
    if (err instanceof SendTransactionError) {
      try {
        logs = (await err.getLogs(connection)) || err.logs || [];
      } catch {
        logs = err.logs || [];
      }
    } else if (Array.isArray(err?.logs)) {
      logs = err.logs;
    }

    throw new RelayerTransactionError(
      err?.message || "Eksekusi transaksi on-chain gagal.",
      logs
    );
  }
}

export async function bootstrapConfig(
  authorityPubkey: string
): Promise<{ txSignature: string; explorerUrl: string; authority: string }> {
  if (
    SOLANA_CONFIG.network !== "localnet" &&
    SOLANA_CONFIG.network !== "devnet"
  ) {
    throw new Error(
      "Bootstrap otoritas otomatis hanya diizinkan pada jaringan localnet atau devnet."
    );
  }

  const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");
  const existing = await fetchConfig(connection);
  if (existing.initialized) {
    const err: any = new Error(
      `Config sudah diinisialisasi dengan otoritas ${existing.authority}.`
    );
    err.statusCode = 409;
    throw err;
  }

  const treasury = getTreasuryKeypair();
  await ensureTreasuryFunded(connection);

  const authority = new PublicKey(authorityPubkey);
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");

  const tx = new Transaction({
    feePayer: treasury.publicKey,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(
    buildInitializeConfigInstruction({
      authorityPubkey: authority,
      payerPubkey: treasury.publicKey,
    })
  );

  tx.sign(treasury);

  try {
    const txSignature = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });
    await connection.confirmTransaction(
      { signature: txSignature, blockhash, lastValidBlockHeight },
      "confirmed"
    );

    return {
      txSignature,
      explorerUrl: explorerTxUrl(txSignature),
      authority: authority.toBase58(),
    };
  } catch (err: any) {
    let logs: string[] = [];
    if (err instanceof SendTransactionError) {
      try {
        logs = (await err.getLogs(connection)) || err.logs || [];
      } catch {
        logs = err.logs || [];
      }
    }
    throw new RelayerTransactionError(
      err?.message || "Gagal menginisialisasi Config on-chain.",
      logs
    );
  }
}
