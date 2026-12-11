"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Transaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import type { SessionUser } from "@/lib/auth/session";
import type { ActivityDto } from "@/lib/activities-dto";
import { formatRupiah, STATUS_META } from "@/lib/format";
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Stamp,
  Lock,
  MessageSquareWarning,
  Wallet,
} from "lucide-react";

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function KemahasiswaanClient({ session }: { session: SessionUser }) {
  const { publicKey, connected, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();

  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [configInitialized, setConfigInitialized] = useState<boolean | null>(null);
  const [chainAuthority, setChainAuthority] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [revisionNotes, setRevisionNotes] = useState("");
  const [approvedBudgetInput, setApprovedBudgetInput] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [actRes, statusRes] = await Promise.all([
        fetch("/api/activities", { cache: "no-store" }),
        fetch("/api/solana/status", { cache: "no-store" }),
      ]);
      const actJson = await actRes.json();
      if (actRes.ok && actJson.ok) {
        const list: ActivityDto[] = actJson.data.activities || [];
        setActivities(list);
        if (list.length > 0 && !list.some((a) => a.id === selectedId)) {
          setSelectedId(list[0].id);
        }
      }
      const statusJson = await statusRes.json();
      if (statusRes.ok && statusJson.ok) {
        setConfigInitialized(Boolean(statusJson.data.config?.initialized));
        setChainAuthority(statusJson.data.config?.authority || null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat data Kemahasiswaan.");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selected = activities.find((a) => a.id === selectedId) || null;

  useEffect(() => {
    if (selected) {
      setApprovedBudgetInput(
        String(selected.budgetApproved ?? selected.budgetRequested)
      );
      setRevisionNotes("");
    }
  }, [selected?.id]);

  const signAndSponsorTx = async (txBase64: string) => {
    if (!connected || !publicKey || !signTransaction) {
      setVisible(true);
      throw new Error("Hubungkan Phantom Wallet terlebih dahulu untuk menandatangani transaksi.");
    }
    const tx = Transaction.from(base64ToUint8Array(txBase64));
    const signed = await signTransaction(tx);
    const signedBase64 = uint8ArrayToBase64(
      signed.serialize({ requireAllSignatures: false })
    );
    const sponsorRes = await fetch("/api/tx/sponsor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signedTxBase64: signedBase64 }),
    });
    const sponsorJson = await sponsorRes.json();
    if (!sponsorRes.ok || !sponsorJson.ok) {
      throw new Error(
        sponsorJson.error?.message || "Relayer gagal menyiarkan transaksi on-chain."
      );
    }
    return sponsorJson.data as { txSignature: string; explorerUrl: string };
  };

  const handleBootstrapConfig = async () => {
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    setBusyAction("bootstrap");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/solana/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authorityPubkey: publicKey.toBase58() }),
      });
      const json = await res.json();
      if (res.status === 409) {
        setSuccessMsg("Config PDA sudah terinisialisasi on-chain.");
      } else if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal menginisialisasi Config PDA.");
      } else {
        setSuccessMsg(
          `Otoritas Kemahasiswaan berhasil diinisialisasi di Solana (tx: ${json.data.txSignature.slice(0, 16)}…).`
        );
      }
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal menginisialisasi Config PDA.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestRevision = async () => {
    if (!selected) return;
    if (revisionNotes.trim().length < 5) {
      setErrorMsg("Tuliskan catatan revisi minimal 5 karakter.");
      return;
    }
    setBusyAction("revision");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/activities/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "request_revision",
          revisionNotes: revisionNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mengirim permintaan revisi.");
      }
      setSuccessMsg("Permintaan revisi telah dikirim ke Ormawa.");
      setRevisionNotes("");
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal meminta revisi.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveOnChain = async () => {
    if (!selected) return;
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    setBusyAction("approve");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const buildRes = await fetch("/api/tx/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_approve",
          activityId: selected.activityIdNumber,
          authorityPubkey: publicKey.toBase58(),
        }),
      });
      const buildJson = await buildRes.json();
      if (!buildRes.ok || !buildJson.ok) {
        throw new Error(buildJson.error?.message || "Gagal menyusun transaksi persetujuan.");
      }

      const { txSignature } = await signAndSponsorTx(buildJson.data.transactionBase64);

      const reviewRes = await fetch(`/api/activities/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "approve",
          budgetApproved: Number(approvedBudgetInput || selected.budgetRequested),
          txSignature,
          solanaPda: null,
        }),
      });
      const reviewJson = await reviewRes.json();
      if (!reviewRes.ok || !reviewJson.ok) {
        throw new Error(reviewJson.error?.message || "Gagal memperbarui status di PostgreSQL.");
      }

      setSuccessMsg(
        `Proposal #${selected.activityIdNumber} disetujui on-chain (tx: ${txSignature.slice(0, 16)}…). Kini siap dicairkan oleh Biro Keuangan.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal menyetujui proposal on-chain.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleLockDisbursementOnChain = async () => {
    if (!selected) return;
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    const latestDisb = selected.disbursements[0];
    if (!latestDisb) {
      setErrorMsg("Belum ada catatan pencairan dari Biro Keuangan untuk kegiatan ini.");
      return;
    }

    setBusyAction("disburse");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const buildRes = await fetch("/api/tx/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_disbursement",
          activityId: selected.activityIdNumber,
          authorityPubkey: publicKey.toBase58(),
          amount: latestDisb.amount,
        }),
      });
      const buildJson = await buildRes.json();
      if (!buildRes.ok || !buildJson.ok) {
        throw new Error(buildJson.error?.message || "Gagal menyusun transaksi pencairan on-chain.");
      }

      const { txSignature } = await signAndSponsorTx(buildJson.data.transactionBase64);

      const reviewRes = await fetch(`/api/activities/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "confirm_disbursement",
          txSignature,
        }),
      });
      const reviewJson = await reviewRes.json();
      if (!reviewRes.ok || !reviewJson.ok) {
        throw new Error(reviewJson.error?.message || "Gagal memperbarui status DISBURSED.");
      }

      setSuccessMsg(
        `Pencairan ${formatRupiah(latestDisb.amount)} dikunci di Solana (tx: ${txSignature.slice(0, 16)}…). Ormawa kini dapat mengunggah LPJ Final.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal mengunci pencairan on-chain.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestLpjRevision = async () => {
    if (!selected) return;
    if (revisionNotes.trim().length < 5) {
      setErrorMsg("Tuliskan catatan revisi LPJ minimal 5 karakter.");
      return;
    }
    setBusyAction("lpj-revision");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/activities/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "request_lpj_revision",
          revisionNotes: revisionNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mengirim permintaan revisi LPJ.");
      }
      setSuccessMsg("Permintaan revisi LPJ telah dikirim kembali ke Ormawa.");
      setRevisionNotes("");
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal meminta revisi LPJ.");
    } finally {
      setBusyAction(null);
    }
  };

  const handlePinAndNotarizeLpj = async () => {
    if (!selected) return;
    if (!connected || !publicKey) {
      setVisible(true);
      return;
    }
    setBusyAction("notarize");
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // 1. Pin Full Bundled LPJ PDF ke IPFS nyata (Pinata atau Kubo lokal)
      const pinRes = await fetch(`/api/activities/${selected.id}/pin-lpj`, {
        method: "POST",
      });
      const pinJson = await pinRes.json();
      if (!pinRes.ok || !pinJson.ok) {
        throw new Error(pinJson.error?.message || "Gagal memin berkas LPJ ke IPFS.");
      }

      const { cid, sha256Hex, provider } = pinJson.data;

      // 2. Susun transaksi notarize on-chain (otomatis gabung record_disbursement bila belum DISBURSED)
      const buildRes = await fetch("/api/tx/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "notarize",
          activityId: selected.activityIdNumber,
          authorityPubkey: publicKey.toBase58(),
          amount:
            selected.disbursedTotalAmount ||
            selected.budgetApproved ||
            selected.budgetRequested,
          docHashHex: sha256Hex,
          metadataCid: cid,
        }),
      });
      const buildJson = await buildRes.json();
      if (!buildRes.ok || !buildJson.ok) {
        throw new Error(buildJson.error?.message || "Gagal menyusun transaksi notarisasi LPJ.");
      }

      // 3. Tandatangani via Phantom & broadcast gasless
      const { txSignature } = await signAndSponsorTx(buildJson.data.transactionBase64);

      // 4. Finalisasi status di PostgreSQL
      const reviewRes = await fetch(`/api/activities/${selected.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "finalize_lpj",
          txSignature,
        }),
      });
      const reviewJson = await reviewRes.json();
      if (!reviewRes.ok || !reviewJson.ok) {
        throw new Error(reviewJson.error?.message || "Gagal menandai status FINALIZED.");
      }

      setSuccessMsg(
        `LPJ #${selected.activityIdNumber} dipin ke IPFS (${provider}, CID ${cid.slice(0, 14)}…) dan dinotarisasi FINALIZED di Solana (tx: ${txSignature.slice(0, 16)}…).`
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memin & menotarisasi LPJ.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      {/* Editorial Header */}
      <header className="pb-6 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            DIREKTORAT KEMAHASISWAAN / 01 · VERIFIKASI &amp; NOTARISASI ON-CHAIN
          </p>
          <h1 className="text-[30px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)]">
            Otoritas verifikasi{" "}
            <span className="font-serif italic font-normal text-[var(--primary)]">
              proposal &amp; LPJ
            </span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Sesi SIWS aktif:{" "}
            <code className="font-mono text-[12px] text-[var(--text)]">
              {session.walletPubkey || session.sub}
            </code>
            . Seluruh biaya gas transaksi Solana disponsori otomatis oleh Treasury Relayer (0 SOL untuk penandatangan).
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Segarkan</span>
        </button>
      </header>

      {/* Bootstrap Config Banner if uninitialized */}
      {configInitialized === false && (
        <div className="p-5 border-l-2 border-[var(--primary)] bg-[var(--surface-2)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[12px] font-mono uppercase tracking-wider text-[var(--primary)]">
              INISIALISASI KONTRAK SOLANA DIPERLUKAN
            </p>
            <p className="text-[13px] text-[var(--text)]">
              Program Solana belum memiliki otoritas Kemahasiswaan yang terdaftar on-chain. Klik tombol di samping untuk mendaftarkan wallet Phantom Anda sebagai otoritas resmi (gasless).
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleBootstrapConfig}
            className="h-9 px-4 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Wallet className="w-4 h-4" aria-hidden="true" />
            <span>
              {busyAction === "bootstrap" ? "Menginisialisasi…" : "Inisialisasi Otoritas On-Chain"}
            </span>
          </button>
        </div>
      )}

      {chainAuthority && (
        <div className="text-[12px] font-mono text-[var(--text-muted)] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--ok)] shrink-0" aria-hidden="true" />
          <span className="truncate">
            Otoritas Config PDA aktif: <strong className="text-[var(--text)]">{chainAuthority}</strong>
          </span>
        </div>
      )}

      <div aria-live="polite">
        {errorMsg && (
          <div className="p-3.5 border-l-2 border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] text-[13px] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 border-l-2 border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)] text-[13px] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      {/* Main Split: Activity Queue (Left 4) + Action Panel (Right 8) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <section className="lg:col-span-4 space-y-3">
          <div className="pb-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              ANTREAN VERIFIKASI
            </p>
            <h2 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
              Kegiatan ({activities.length})
            </h2>
          </div>

          {loading ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">Memuat kegiatan…</p>
          ) : activities.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">
              Belum ada pengajuan kegiatan dari Ormawa.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
              {activities.map((a) => {
                const meta = STATUS_META[a.status] || { short: a.status };
                const active = a.id === selectedId;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    className={`w-full text-left py-3.5 px-3 transition-colors ${
                      active ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        #{a.activityIdNumber} · {a.organization}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--primary)]">
                        {meta.short}
                      </span>
                    </div>
                    <p className="text-[14px] font-medium text-[var(--text)] mt-1">
                      {a.title}
                    </p>
                    <p className="text-[12px] font-mono text-[var(--text-muted)] mt-1 tabular-nums">
                      {formatRupiah(a.budgetApproved ?? a.budgetRequested)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-8 space-y-6">
          {!selected ? (
            <div className="p-8 border border-[var(--border)] bg-[var(--surface)] rounded-[4px] text-[13px] text-[var(--text-muted)]">
              Pilih kegiatan di daftar sebelah kiri untuk meninjau proposal, mengunci pencairan, atau menotarisasi LPJ final ke IPFS &amp; Solana.
            </div>
          ) : (
            <>
              <div className="pb-5 border-b border-[var(--border)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    KEGIATAN #{selected.activityIdNumber} · {selected.organization}
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 border border-[var(--border-strong)] rounded-[3px] bg-[var(--surface)]">
                    {STATUS_META[selected.status]?.label || selected.status}
                  </span>
                </div>
                <h2 className="text-[22px] font-semibold text-[var(--text)]">
                  {selected.title}
                </h2>
                <p className="text-[14px] text-[var(--text-muted)] leading-relaxed">
                  {selected.description}
                </p>

                <div className="flex flex-wrap gap-4 pt-2 text-[12px]">
                  {selected.proposalFile && (
                    <a
                      href={`/api/files/${selected.proposalFile.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline font-medium"
                    >
                      <span>Buka Proposal PDF</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                  {selected.lpjFile && (
                    <a
                      href={`/api/files/${selected.lpjFile.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline font-medium"
                    >
                      <span>Buka LPJ Final PDF</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                  {selected.disbursements[0]?.proofFileId && (
                    <a
                      href={`/api/files/${selected.disbursements[0].proofFileId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline font-medium"
                    >
                      <span>Lihat Bukti Transfer Keuangan</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              {/* Action 1: Proposal Review (SUBMITTED / REVISION_REQUESTED) */}
              {(selected.status === "SUBMITTED" ||
                selected.status === "REVISION_REQUESTED") && (
                <div className="space-y-5">
                  <div className="p-5 border border-[var(--border-strong)] bg-[var(--surface)] rounded-[4px] space-y-4">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--primary)]">
                      TAHAP 1 · PERSETUJUAN PROPOSAL ON-CHAIN
                    </p>
                    <div className="space-y-1.5">
                      <label htmlFor="km-budget" className="block text-[12px] font-medium text-[var(--text)]">
                        Plafon RAB Disetujui (Rupiah)
                      </label>
                      <input
                        id="km-budget"
                        type="number"
                        min={1000}
                        value={approvedBudgetInput}
                        onChange={(e) => setApprovedBudgetInput(e.target.value)}
                        className="w-full sm:w-72 h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleApproveOnChain}
                      className="h-10 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {busyAction === "approve"
                          ? "Menandatangani di Phantom…"
                          : "Setujui Proposal & Kunci di Solana"}
                      </span>
                    </button>
                  </div>

                  <div className="p-5 border border-[var(--border)] bg-[var(--surface)] rounded-[4px] space-y-3">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--warn)]">
                      ATAU MINTA REVISI KE ORMAWA
                    </p>
                    <textarea
                      rows={2}
                      value={revisionNotes}
                      onChange={(e) => setRevisionNotes(e.target.value)}
                      placeholder="Tuliskan catatan perbaikan proposal atau RAB…"
                      className="w-full p-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleRequestRevision}
                      className="h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <MessageSquareWarning className="w-4 h-4 text-[var(--warn)]" aria-hidden="true" />
                      <span>{busyAction === "revision" ? "Mengirim…" : "Minta Revisi"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Action 2: Lock Disbursement On-Chain (DISBURSEMENT_RECORDED) */}
              {selected.status === "DISBURSEMENT_RECORDED" && (
                <div className="p-5 border border-[var(--border-strong)] bg-[var(--surface)] rounded-[4px] space-y-4">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--primary)]">
                    TAHAP 2 · KUNCI PENCAIRAN ON-CHAIN
                  </p>
                  {selected.disbursements[0] && (
                    <div className="text-[13px] space-y-1 text-[var(--text-muted)]">
                      <p>
                        Nominal dicatat Biro Keuangan:{" "}
                        <strong className="text-[var(--text)] tabular-nums">
                          {formatRupiah(selected.disbursements[0].amount)}
                        </strong>
                      </p>
                      <p className="font-mono text-[12px]">
                        Tanggal: {selected.disbursements[0].transferDate} · Ref:{" "}
                        {selected.disbursements[0].bankRef || "—"}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleLockDisbursementOnChain}
                    className="h-10 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-60"
                  >
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {busyAction === "disburse"
                        ? "Mengunci Pencairan di Solana…"
                        : "Kunci Pencairan On-Chain (record_disbursement)"}
                    </span>
                  </button>
                </div>
              )}

              {/* Action 3: Review LPJ -> Pin IPFS & Notarize OR Request LPJ Revision (LPJ_SUBMITTED) */}
              {selected.status === "LPJ_SUBMITTED" && (
                <div className="space-y-5">
                  <div className="p-5 border border-[var(--border-strong)] bg-[var(--surface)] rounded-[4px] space-y-4">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--primary)]">
                      TAHAP 3 · PERSETUJUAN FULL LPJ + NOTA &amp; NOTARISASI ON-CHAIN
                    </p>
                    <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
                      Periksa berkas <strong className="text-[var(--text)]">Full LPJ PDF</strong> yang sudah dibundel otomatis dengan rekap &amp; lampiran foto nota. Jika sudah sesuai, klik tombol di bawah untuk memin ke IPFS dan mengunci hash <code className="font-mono">SHA-256</code> secara permanen di Solana.
                    </p>
                    {selected.lpjSha256Hex && (
                      <p className="text-[11px] font-mono text-[var(--text)] break-all bg-[var(--surface-2)] p-2.5 rounded-[3px]">
                        SHA-256 Full LPJ PDF: {selected.lpjSha256Hex}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handlePinAndNotarizeLpj}
                      className="h-10 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
                    >
                      <Stamp className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {busyAction === "notarize"
                          ? "Memin IPFS & Menotarisasi…"
                          : "Setujui, Pin IPFS & Notarisasi Final On-Chain"}
                      </span>
                    </button>
                  </div>

                  <div className="p-5 border border-[var(--border)] bg-[var(--surface)] rounded-[4px] space-y-3">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--warn)]">
                      ATAU MINTA REVISI LPJ &amp; NOTA KE ORMAWA
                    </p>
                    <textarea
                      rows={2}
                      value={revisionNotes}
                      onChange={(e) => setRevisionNotes(e.target.value)}
                      placeholder="Tuliskan catatan perbaikan LPJ atau kekurangan bukti nota…"
                      className="w-full p-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleRequestLpjRevision}
                      className="h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
                    >
                      <MessageSquareWarning className="w-4 h-4 text-[var(--warn)] shrink-0" aria-hidden="true" />
                      <span>
                        {busyAction === "lpj-revision" ? "Mengirim…" : "Minta Revisi LPJ"}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Finalized Summary */}
              {selected.status === "FINALIZED" && (
                <div className="p-5 border-l-2 border-[var(--ok)] bg-[var(--ok-soft)] space-y-2 text-[13px]">
                  <p className="font-semibold text-[var(--ok)]">
                    Kegiatan Tersertifikasi Permanen (FINALIZED)
                  </p>
                  {selected.lpjIpfsCid && (
                    <p className="font-mono text-[11px] text-[var(--text)] break-all">
                      IPFS ({selected.lpjIpfsProvider}): {selected.lpjIpfsCid}
                    </p>
                  )}
                  {selected.notarizeTxSignature && (
                    <p className="font-mono text-[11px] text-[var(--text)] break-all">
                      Tx Notarisasi: {selected.notarizeTxSignature}
                    </p>
                  )}
                </div>
              )}

              {/* Receipts Summary for Reviewer */}
              {selected.receipts.length > 0 && (
                <div className="pt-2 space-y-3">
                  <div className="pb-2 border-b border-[var(--border)]">
                    <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      NOTA BELANJA ORMAWA ({selected.receipts.length} · TOTAL{" "}
                      {formatRupiah(selected.receiptTotalAmount)})
                    </p>
                  </div>
                  <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                    {selected.receipts.map((r) => (
                      <div key={r.id} className="py-2.5 flex items-center justify-between text-[13px]">
                        <div>
                          <span className="font-medium text-[var(--text)]">{r.vendor}</span>
                          <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                            {r.receiptDate}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums text-[var(--text)]">
                            {formatRupiah(r.totalAmount)}
                          </span>
                          <a
                            href={`/api/files/${r.fileId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[12px] text-[var(--primary)] hover:underline"
                          >
                            Foto
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
