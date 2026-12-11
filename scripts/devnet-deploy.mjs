import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import bs58 from "bs58";

function loadEnvLocalKey(keyName) {
  if (process.env[keyName]?.trim()) return process.env[keyName].trim();
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return "";
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    if (k === keyName) {
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1).trim();
      }
      return val;
    }
  }
  return "";
}

function parseKeypair(rawSecret) {
  if (rawSecret.startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(rawSecret)));
  }
  return Keypair.fromSecretKey(bs58.decode(rawSecret));
}

async function main() {
  const rawSecret =
    loadEnvLocalKey("DEPLOYER_SECRET_KEY") ||
    loadEnvLocalKey("TREASURY_SECRET_KEY");

  if (!rawSecret) {
    throw new Error(
      "TREASURY_SECRET_KEY (atau DEPLOYER_SECRET_KEY) belum diisi di .env.local."
    );
  }

  let deployer;
  try {
    deployer = parseKeypair(rawSecret);
  } catch (err) {
    throw new Error(
      `Format TREASURY_SECRET_KEY tidak valid (harus Base58 dari Phantom atau JSON array 64 angka): ${err.message}`
    );
  }

  const rpcUrl =
    loadEnvLocalKey("DEVNET_RPC_URL") || "https://api.devnet.solana.com";
  const connection = new Connection(rpcUrl, "confirmed");
  const balanceLamports = await connection.getBalance(deployer.publicKey, "confirmed");
  const balanceSol = balanceLamports / LAMPORTS_PER_SOL;

  console.log(`[devnet:deploy] Deployer Pubkey : ${deployer.publicKey.toBase58()}`);
  console.log(`[devnet:deploy] Devnet RPC      : ${rpcUrl}`);
  console.log(`[devnet:deploy] Devnet Balance  : ${balanceSol.toFixed(4)} SOL`);

  if (balanceSol < 1.9) {
    throw new Error(
      `Saldo Devnet (${balanceSol.toFixed(4)} SOL) kurang dari minimum ~2.0 SOL untuk deploy program 250 KB. Silakan isi saldo Devnet terlebih dahulu melalui https://faucet.solana.com/ ke alamat ${deployer.publicKey.toBase58()}.`
    );
  }

  const contractsDir = path.resolve(process.cwd(), "contracts");
  const tmpKeypairPath = path.join(
    contractsDir,
    "target",
    "deploy",
    ".deployer-tmp.json"
  );

  try {
    fs.writeFileSync(
      tmpKeypairPath,
      JSON.stringify(Array.from(deployer.secretKey)),
      { encoding: "utf8", mode: 0o600 }
    );

    console.log("[devnet:deploy] Menjalankan solana program deploy ke Devnet via Docker...");
    execFileSync(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${contractsDir}:/workdir`,
        "backpackapp/build:v0.30.1",
        "solana",
        "program",
        "deploy",
        "/workdir/target/deploy/kampus_ledger.so",
        "--program-id",
        "/workdir/target/deploy/kampus_ledger-keypair.json",
        "--keypair",
        "/workdir/target/deploy/.deployer-tmp.json",
        "--url",
        rpcUrl,
        "--use-rpc",
        "--with-compute-unit-price",
        "10000",
        "--max-sign-attempts",
        "100",
      ],
      { stdio: "inherit" }
    );

    console.log("[devnet:deploy] DEPLOY KE SOLANA DEVNET BERHASIL!");
  } finally {
    if (fs.existsSync(tmpKeypairPath)) {
      fs.unlinkSync(tmpKeypairPath);
    }
  }
}

main().catch((err) => {
  console.error("\n[devnet:deploy] GAGAL:", err.message || err);
  process.exit(1);
});
