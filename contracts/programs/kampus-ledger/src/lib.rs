//! KampusLedger on-chain program (Solana Devnet).
//!
//! Scope (PRD §7 & §8.2):
//! * Only *integrity metadata* is stored on-chain. Raw LPJ/PDF files, receipt
//!   photos, bank identifiers and any student PII stay off-chain.
//! * The only account allowed to mutate state is the Kemahasiswaan authority
//!   held in the `Config` PDA (mitigates threat T-01 "Unauthorized Status
//!   Mutation": an attacker cannot push a raw RPC transaction to flip a status
//!   because the program rejects any signer that is not the authority).
//! * Finalisation is terminal: once `status == Finalized` the account can never
//!   transition back to a draft state (mitigates threat T-03 "Post-Approval
//!   Tampering" by pinning `doc_hash` forever).

use anchor_lang::prelude::*;

// NOTE: placeholder id (system program). Replace after `anchor build`.
declare_id!("Gnu4SkaK25kZbeUckqGLHJZ4kEqQ5RmiaXfc1jctF22J");

/// Max length of the IPFS CID / metadata URI stored on-chain.
pub const MAX_METADATA_CID_LEN: usize = 96;

/// PDA seed prefixes.
pub const CONFIG_SEED: &[u8] = b"config";
pub const LEDGER_SEED: &[u8] = b"ledger";

/// Lifecycle of an activity's document flow (PRD §5.3 / §7 status enum).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ActivityStatus {
    /// Proposal created, nothing approved yet.
    Draft = 0,
    /// Kemahasiswaan approved the proposal.
    Approved = 1,
    /// Bank transfer recorded + nominal locked (PRD F-02).
    Disbursed = 2,
    /// UKM uploaded the final LPJ document (off-chain).
    LpjSubmitted = 3,
    /// Hash pinned on-chain. Terminal state.
    Finalized = 4,
}

impl ActivityStatus {
    pub fn from_u8(value: u8) -> Option<Self> {
        match value {
            0 => Some(Self::Draft),
            1 => Some(Self::Approved),
            2 => Some(Self::Disbursed),
            3 => Some(Self::LpjSubmitted),
            4 => Some(Self::Finalized),
            _ => None,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Draft => "DRAFT",
            Self::Approved => "APPROVED",
            Self::Disbursed => "DISBURSED",
            Self::LpjSubmitted => "LPJ_SUBMITTED",
            Self::Finalized => "FINALIZED",
        }
    }
}

impl From<ActivityStatus> for u8 {
    fn from(value: ActivityStatus) -> Self {
        value as u8
    }
}

/// Program-wide configuration. Holds the single Kemahasiswaan authority that
/// is allowed to mutate ledger accounts.
#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Public key of the Kemahasiswaan verifier account (PRD §7 verifier_pubkey).
    pub authority: Pubkey,
    /// PDA bump.
    pub bump: u8,
}

/// On-chain notarisation record for one activity (PRD §7 field table).
#[account]
#[derive(InitSpace)]
pub struct LedgerAccount {
    /// Unique ormawa activity identifier.
    pub activity_id: u64,
    /// SHA-256 of the final LPJ document (all zeroes until finalised).
    pub doc_hash: [u8; 32],
    /// Nominal funds disbursed, in IDR minor-free rupiah units (u64).
    pub disbursed_amount: u64,
    /// See [`ActivityStatus`].
    pub status: u8,
    /// Authority that performed the last signed mutation.
    pub verifier_pubkey: Pubkey,
    /// Unix timestamp of finalisation, 0 while not finalised.
    pub finalized_timestamp: i64,
    /// PDA bump.
    pub bump: u8,
    /// IPFS CID (or storage URI) of the final LPJ + activity metadata.
    #[max_len(MAX_METADATA_CID_LEN)]
    pub metadata_cid: String,
}

impl LedgerAccount {
    pub fn status(&self) -> Option<ActivityStatus> {
        ActivityStatus::from_u8(self.status)
    }

    pub fn is_finalized(&self) -> bool {
        self.status == ActivityStatus::Finalized as u8
    }

    /// Duplicate-receipt / replay guard input (T-02) is computed off-chain, but
    /// the pinned `doc_hash` is what the Musker audit portal re-computes.
    pub fn hash_is_pinned(&self) -> bool {
        self.doc_hash != [0u8; 32]
    }
}

#[error_code]
pub enum KampusLedgerError {
    #[msg("Signer is not the Kemahasiswaan authority stored in the config account.")]
    UnauthorizedVerifier,
    #[msg("Invalid activity status transition requested.")]
    InvalidStatusTransition,
    #[msg("Activity is already finalized and cannot be mutated further.")]
    AlreadyFinalized,
    #[msg("Disbursed amount must be greater than zero.")]
    InvalidAmount,
    #[msg("A document hash is required for notarisation.")]
    MissingDocHash,
    #[msg("Metadata CID exceeds the maximum on-chain length.")]
    MetadataTooLong,
    #[msg("Activity id does not match the ledger account.")]
    ActivityIdMismatch,
}

// ---------------------------------------------------------------------------
// Account validation
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    /// The Kemahasiswaan authority. Only this key may mutate ledgers.
    /// CHECK: stored as data only, never written to.
    pub authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(activity_id: u64)]
pub struct InitLedger<'info> {
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = authority @ KampusLedgerError::UnauthorizedVerifier
    )]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = verifier,
        space = 8 + LedgerAccount::INIT_SPACE,
        seeds = [LEDGER_SEED, activity_id.to_le_bytes().as_ref()],
        bump
    )]
    pub ledger: Account<'info, LedgerAccount>,
    pub authority: Signer<'info>,
    #[account(mut)]
    pub verifier: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(activity_id: u64)]
pub struct MutateLedger<'info> {
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = authority @ KampusLedgerError::UnauthorizedVerifier
    )]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [LEDGER_SEED, activity_id.to_le_bytes().as_ref()],
        bump = ledger.bump,
        constraint = ledger.activity_id == activity_id @ KampusLedgerError::ActivityIdMismatch
    )]
    pub ledger: Account<'info, LedgerAccount>,
    pub authority: Signer<'info>,
}

// ---------------------------------------------------------------------------
// Instructions
// ---------------------------------------------------------------------------

#[program]
pub mod kampus_ledger {
    use super::*;

    /// Deploy-time (one-shot) registration of the Kemahasiswaan authority.
    pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.authority = ctx.accounts.authority.key();
        config.bump = ctx.bumps.config;
        Ok(())
    }

    /// Create the on-chain record for an activity (status = Draft).
    pub fn init_ledger(ctx: Context<InitLedger>, activity_id: u64) -> Result<()> {
        let ledger = &mut ctx.accounts.ledger;
        ledger.activity_id = activity_id;
        ledger.doc_hash = [0u8; 32];
        ledger.disbursed_amount = 0;
        ledger.status = ActivityStatus::Draft.into();
        ledger.verifier_pubkey = ctx.accounts.authority.key();
        ledger.finalized_timestamp = 0;
        ledger.bump = ctx.bumps.ledger;
        ledger.metadata_cid = String::new();
        Ok(())
    }

    /// Kemahasiswaan approves the proposal (PRD F-03).
    pub fn approve_ledger(ctx: Context<MutateLedger>, activity_id: u64) -> Result<()> {
        let ledger = &mut ctx.accounts.ledger;
        require!(!ledger.is_finalized(), KampusLedgerError::AlreadyFinalized);
        require!(
            ledger.status() == Some(ActivityStatus::Draft),
            KampusLedgerError::InvalidStatusTransition
        );
        ledger.status = ActivityStatus::Approved.into();
        ledger.verifier_pubkey = ctx.accounts.authority.key();
        Ok(())
    }

    /// Record a conventional bank transfer and lock the disbursed nominal
    /// (PRD F-02). Proof file lives off-chain; only the amount is on-chain.
    pub fn record_disbursement(
        ctx: Context<MutateLedger>,
        activity_id: u64,
        amount: u64,
    ) -> Result<()> {
        let ledger = &mut ctx.accounts.ledger;
        require!(!ledger.is_finalized(), KampusLedgerError::AlreadyFinalized);
        require!(amount > 0, KampusLedgerError::InvalidAmount);
        require!(
            matches!(
                ledger.status(),
                Some(ActivityStatus::Draft) | Some(ActivityStatus::Approved)
            ),
            KampusLedgerError::InvalidStatusTransition
        );
        ledger.disbursed_amount = amount;
        ledger.status = ActivityStatus::Disbursed.into();
        ledger.verifier_pubkey = ctx.accounts.authority.key();
        Ok(())
    }

    /// Flag that the UKM has uploaded the final LPJ draft off-chain.
    /// Hash is NOT pinned yet - finalisation happens in `notarize_lpj`.
    pub fn submit_lpj(ctx: Context<MutateLedger>, activity_id: u64) -> Result<()> {
        let ledger = &mut ctx.accounts.ledger;
        require!(!ledger.is_finalized(), KampusLedgerError::AlreadyFinalized);
        require!(
            ledger.status() == Some(ActivityStatus::Disbursed),
            KampusLedgerError::InvalidStatusTransition
        );
        ledger.status = ActivityStatus::LpjSubmitted.into();
        ledger.verifier_pubkey = ctx.accounts.authority.key();
        Ok(())
    }

    /// "Sahkan & Notarisasi": pin the SHA-256 of the final LPJ document plus
    /// its IPFS CID. Terminal and irreversible (PRD §5.3 acceptance criteria).
    pub fn notarize_lpj(
        ctx: Context<MutateLedger>,
        activity_id: u64,
        doc_hash: [u8; 32],
        metadata_cid: String,
    ) -> Result<()> {
        let ledger = &mut ctx.accounts.ledger;

        // T-01: only the configured Kemahasiswaan authority can reach here.
        require!(
            ctx.accounts.authority.key() == ctx.accounts.config.authority,
            KampusLedgerError::UnauthorizedVerifier
        );
        require!(
            !ledger.is_finalized(),
            KampusLedgerError::AlreadyFinalized
        );
        require!(
            matches!(
                ledger.status(),
                Some(ActivityStatus::LpjSubmitted) | Some(ActivityStatus::Disbursed)
            ),
            KampusLedgerError::InvalidStatusTransition
        );
        require!(doc_hash != [0u8; 32], KampusLedgerError::MissingDocHash);
        require!(
            metadata_cid.len() <= MAX_METADATA_CID_LEN,
            KampusLedgerError::MetadataTooLong
        );

        ledger.doc_hash = doc_hash;
        ledger.metadata_cid = metadata_cid;
        ledger.status = ActivityStatus::Finalized.into();
        ledger.verifier_pubkey = ctx.accounts.authority.key();
        ledger.finalized_timestamp = Clock::get()?.unix_timestamp;
        Ok(())
    }
}
