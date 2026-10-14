import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { KampusLedger } from "../target/types/kampus_ledger";
import { expect } from "chai";

/**
 * Unit test for the KampusLedger state machine.
 * Run with: anchor test (requires a local validator, see contracts/README.md).
 */
describe("kampus-ledger", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.KampusLedger as Program<KampusLedger>;

  const [configPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId
  );
  const [ledgerPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("ledger"), new anchor.BN(42).toArrayLike(Buffer, "le", 8)],
    program.programId
  );

  it("initialises the Kemahasiswaan authority config", async () => {
    await program.methods
      .initializeConfig()
      .accounts({
        config: configPda,
        authority: provider.wallet.publicKey,
        payer: provider.wallet.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();
    const config = await program.account.config.fetch(configPda);
    expect(config.authority.toBase58()).to.equal(
      provider.wallet.publicKey.toBase58()
    );
  });

  it("runs the full lifecycle draft -> disbursed -> finalized", async () => {
    await program.methods
      .initLedger(new anchor.BN(42))
      .accounts({
        config: configPda,
        ledger: ledgerPda,
        authority: provider.wallet.publicKey,
        verifier: provider.wallet.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    await program.methods
      .approveLedger(new anchor.BN(42))
      .accounts({
        config: configPda,
        ledger: ledgerPda,
        authority: provider.wallet.publicKey,
      })
      .rpc();

    await program.methods
      .recordDisbursement(new anchor.BN(42), new anchor.BN(7_500_000))
      .accounts({
        config: configPda,
        ledger: ledgerPda,
        authority: provider.wallet.publicKey,
      })
      .rpc();

    await program.methods
      .submitLpj(new anchor.BN(42))
      .accounts({
        config: configPda,
        ledger: ledgerPda,
        authority: provider.wallet.publicKey,
      })
      .rpc();

    const docHash = Array.from(
      Buffer.from(
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        "hex"
      )
    );
    await program.methods
      .notarizeLpj(new anchor.BN(42), docHash, "bafkreidummy")
      .accounts({
        config: configPda,
        ledger: ledgerPda,
        authority: provider.wallet.publicKey,
      })
      .rpc();

    const ledger = await program.account.ledgerAccount.fetch(ledgerPda);
    expect(ledger.status).to.equal(4);
    expect(ledger.disbursedAmount.toNumber()).to.equal(7_500_000);
    expect(ledger.finalizedTimestamp.toNumber()).to.be.greaterThan(0);
  });

  it("rejects an unauthorised verifier (T-01)", async () => {
    const attacker = anchor.web3.Keypair.generate();
    const airdrop = await provider.connection.requestAirdrop(
      attacker.publicKey,
      anchor.web3.LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(airdrop);
    try {
      await program.methods
        .approveLedger(new anchor.BN(42))
        .accounts({
          config: configPda,
          ledger: ledgerPda,
          authority: attacker.publicKey,
        })
        .signers([attacker])
        .rpc();
      expect.fail("unauthorised signer was accepted");
    } catch (err) {
      expect(String(err)).to.contain("UnauthorizedVerifier");
    }
  });

  it("rejects mutation after finalisation (T-03)", async () => {
    try {
      await program.methods
        .recordDisbursement(new anchor.BN(42), new anchor.BN(9_999_999))
        .accounts({
          config: configPda,
          ledger: ledgerPda,
          authority: provider.wallet.publicKey,
        })
        .rpc();
      expect.fail("mutation after finalisation was accepted");
    } catch (err) {
      expect(String(err)).to.contain("AlreadyFinalized");
    }
  });
});
