import { Connection } from "@solana/web3.js";
import { apiError, apiOk } from "@/lib/api-contract";
import { SOLANA_CONFIG, getProgramId } from "@/lib/solana/config";
import { ensureTreasuryFunded } from "@/lib/solana/treasury";
import { fetchConfig } from "@/lib/solana/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const programId = getProgramId();
    const connection = new Connection(SOLANA_CONFIG.rpcUrl, "confirmed");

    const programAccount = await connection.getAccountInfo(
      programId,
      "confirmed"
    );
    const programDeployed = Boolean(programAccount?.executable);

    const [treasury, config] = await Promise.all([
      ensureTreasuryFunded(connection),
      fetchConfig(connection),
    ]);

    return apiOk({
      network: SOLANA_CONFIG.network,
      rpcUrl: SOLANA_CONFIG.publicRpcUrl,
      programId: programId.toBase58(),
      programDeployed,
      treasury: {
        publicKey: treasury.publicKey,
        balanceSol: treasury.balanceSol,
      },
      config: {
        initialized: config.initialized,
        authority: config.authority,
      },
    });
  } catch (error: any) {
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memeriksa status Solana.",
      500
    );
  }
}
