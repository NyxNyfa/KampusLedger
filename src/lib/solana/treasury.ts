import fs from "node:fs";
import path from "node:path";
import { Keypair, Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import bs58 from "bs58";
import { SOLANA_CONFIG } from "./config";

let cachedTreasury: Keypair | null = null;

function getTreasuryFilePath(): string {
  const filename = `treasury-${SOLANA_CONFIG.network}.json`;
  return path.resolve(
    process.cwd(),
    process.env.DATA_DIR || "server/data",
    filename
  );
}

/**
 * Loads or automatically creates the Campus Treasury Keypair (Fee Payer).
 */
export function getTreasuryKeypair(): Keypair {
  if (cachedTreasury) return cachedTreasury;

  // 1. Cek environment variable
  const envKey =
    process.env.TREASURY_SECRET_KEY || process.env.CAMPUS_TREASURY_KEY;
  if (envKey) {
    try {
      const trimmed = envKey.trim();
      if (trimmed.startsWith("[")) {
        const secret = Uint8Array.from(JSON.parse(trimmed));
        cachedTreasury = Keypair.fromSecretKey(secret);
        return cachedTreasury;
      }
      const secret = bs58.decode(trimmed);
      cachedTreasury = Keypair.fromSecretKey(secret);
      return cachedTreasury;
    } catch (e: any) {
      console.error("[Treasury] Gagal memuat keypair dari ENV:", e.message);
    }
  }

  // 2. Cek berkas penyimpanan lokal
  const treasuryFile = getTreasuryFilePath();
  try {
    if (fs.existsSync(treasuryFile)) {
      const raw = fs.readFileSync(treasuryFile, "utf8");
      const secret = Uint8Array.from(JSON.parse(raw));
      cachedTreasury = Keypair.fromSecretKey(secret);
      return cachedTreasury;
    }
  } catch (e: any) {
    console.error(`[Treasury] Gagal membaca ${treasuryFile}:`, e.message);
  }

  // 3. Buat keypair baru otomatis jika belum ada
  const newKeypair = Keypair.generate();
  try {
    const dir = path.dirname(treasuryFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      treasuryFile,
      JSON.stringify(Array.from(newKeypair.secretKey)),
      "utf8"
    );
    console.log(
      `[Treasury] Keypair baru diinisialisasi di ${treasuryFile} (${newKeypair.publicKey.toBase58()})`
    );
  } catch (e: any) {
    console.warn("[Treasury] Tidak dapat menulis berkas keypair:", e.message);
  }

  cachedTreasury = newKeypair;
  return cachedTreasury;
}

/**
 * Cek saldo dan otomatis minta airdrop pada localnet / devnet sesuai aturan jaringan.
 */
export async function ensureTreasuryFunded(connection: Connection): Promise<{
  publicKey: string;
  balanceSol: number;
  airdropped: boolean;
}> {
  const treasury = getTreasuryKeypair();
  let balance = await connection.getBalance(treasury.publicKey, "confirmed");
  let airdropped = false;

  if (SOLANA_CONFIG.network === "localnet") {
    if (balance < 1 * LAMPORTS_PER_SOL) {
      const sig = await connection.requestAirdrop(
        treasury.publicKey,
        100 * LAMPORTS_PER_SOL
      );
      const latest = await connection.getLatestBlockhash("confirmed");
      await connection.confirmTransaction(
        {
          signature: sig,
          blockhash: latest.blockhash,
          lastValidBlockHeight: latest.lastValidBlockHeight,
        },
        "confirmed"
      );
      balance = await connection.getBalance(treasury.publicKey, "confirmed");
      airdropped = true;
    }
  } else if (SOLANA_CONFIG.network === "devnet") {
    if (balance < 0.05 * LAMPORTS_PER_SOL) {
      try {
        const sig = await connection.requestAirdrop(
          treasury.publicKey,
          1 * LAMPORTS_PER_SOL
        );
        const latest = await connection.getLatestBlockhash("confirmed");
        await connection.confirmTransaction(
          {
            signature: sig,
            blockhash: latest.blockhash,
            lastValidBlockHeight: latest.lastValidBlockHeight,
          },
          "confirmed"
        );
        balance = await connection.getBalance(treasury.publicKey, "confirmed");
        airdropped = true;
      } catch (e: any) {
        console.warn("[Treasury] Gagal meminta airdrop devnet:", e.message);
      }
    }
  }

  return {
    publicKey: treasury.publicKey.toBase58(),
    balanceSol: balance / LAMPORTS_PER_SOL,
    airdropped,
  };
}
