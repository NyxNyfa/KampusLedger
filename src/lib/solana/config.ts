import { PublicKey } from "@solana/web3.js";

const network = process.env.NEXT_PUBLIC_SOLANA_NETWORK || "localnet";
const publicRpcUrl =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
  (network === "localnet"
    ? "http://127.0.0.1:8899"
    : network === "devnet"
    ? "https://api.devnet.solana.com"
    : "https://api.mainnet-beta.solana.com");

const rpcUrl = process.env.SOLANA_RPC_URL || publicRpcUrl;

export const SOLANA_CONFIG = {
  network,
  rpcUrl,
  publicRpcUrl,
  seeds: {
    config: Buffer.from("config"),
    ledger: Buffer.from("ledger"),
  },
};

export function getProgramId(): PublicKey {
  const raw =
    process.env.PROGRAM_ID || process.env.NEXT_PUBLIC_PROGRAM_ID || "";
  if (!raw.trim()) {
    throw new Error(
      "PROGRAM_ID / NEXT_PUBLIC_PROGRAM_ID belum dikonfigurasi di environment."
    );
  }
  try {
    return new PublicKey(raw.trim());
  } catch {
    throw new Error(`PROGRAM_ID tidak valid: "${raw}"`);
  }
}

export function explorerTxUrl(signature: string): string {
  if (SOLANA_CONFIG.network === "mainnet-beta") {
    return `https://explorer.solana.com/tx/${signature}`;
  }
  if (SOLANA_CONFIG.network === "localnet") {
    return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(
      SOLANA_CONFIG.publicRpcUrl
    )}`;
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=${SOLANA_CONFIG.network}`;
}

export function explorerAddressUrl(address: string): string {
  if (SOLANA_CONFIG.network === "mainnet-beta") {
    return `https://explorer.solana.com/address/${address}`;
  }
  if (SOLANA_CONFIG.network === "localnet") {
    return `https://explorer.solana.com/address/${address}?cluster=custom&customUrl=${encodeURIComponent(
      SOLANA_CONFIG.publicRpcUrl
    )}`;
  }
  return `https://explorer.solana.com/address/${address}?cluster=${SOLANA_CONFIG.network}`;
}
