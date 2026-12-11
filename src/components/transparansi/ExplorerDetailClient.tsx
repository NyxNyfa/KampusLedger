"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import type { ActivityDto } from "@/lib/activities-dto";
import { formatBytes, formatRupiah, STATUS_META } from "@/lib/format";
import {
  ArrowLeft,
  ExternalLink,
  Copy,
  Check,
  FileText,
  Receipt,
  Banknote,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";

interface OnChainLedgerInfo {
  exists: boolean;
  statusLabel?: string;
  pda?: string;
  docHashHex?: string;
  metadataCid?: string;
  disbursedAmount?: number;
}

export function ExplorerDetailClient({ activityId }: { activityId: string }) {
  const [activity, setActivity] = useState<ActivityDto | null>(null);
  const [chainLedger, setChainLedger] = useState<OnChainLedgerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/activities/${activityId}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Kegiatan tidak ditemukan.");
      }
      const act: ActivityDto = json.data.activity;
      setActivity(act);

      try {
        const ledgerRes = await fetch(`/api/ledger/${act.activityIdNumber}`, {
          cache: "no-store",
        });
        const ledgerJson = await ledgerRes.json();
        if (ledgerRes.ok && ledgerJson.ok) {
          setChainLedger(ledgerJson.data);
        }
      } catch {
        // Biarkan chainLedger null jika RPC sementara tidak terjangkau
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat detail transaksi.");
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  if (loading) {
    return (
      <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-12 text-[13px] text-[var(--text-muted)]">
        Memuat rincian transaksi &amp; dokumen bukti…
      </div>
    );
  }

  if (errorMsg || !activity) {
    return (
      <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-12 space-y-4">
        <p className="text-[15px] font-medium text-[var(--danger)]">
          {errorMsg || "Data kegiatan tidak ditemukan."}
        </p>
        <Link
          href="/transparansi"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--primary)] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kembali ke Kampus Explorer</span>
        </Link>
      </div>
    );
  }

  const meta = STATUS_META[activity.status] || {
    label: activity.status,
    short: activity.status,
    tone: "muted",
  };

  const txTimeline = [
    {
      key: "approve",
      step: "01 · PERSETUJUAN PROPOSAL",
      instruction: "init_ledger + approve_ledger",
      signature: activity.approveTxSignature,
      detail: `Plafon disetujui: ${formatRupiah(activity.budgetApproved ?? activity.budgetRequested)}`,
    },
    {
      key: "disburse",
      step: "02 · PENGUNCIAN PENCAIRAN DANA",
      instruction: "record_disbursement",
      signature: activity.disburseTxSignature,
      detail: `Dana dicairkan: ${formatRupiah(activity.disbursedTotalAmount)}`,
    },
    {
      key: "notarize",
      step: "03 · NOTARISASI LPJ FINAL & IPFS",
      instruction: "notarize_lpj",
      signature: activity.notarizeTxSignature,
      detail: activity.lpjIpfsCid
        ? `IPFS (${activity.lpjIpfsProvider || "ipfs"}): ${activity.lpjIpfsCid}`
        : "Menunggu notarisasi LPJ final",
    },
  ];

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      {/* Back Breadcrumb */}
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/transparansi"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Kembali ke Kampus Explorer</span>
        </Link>

        <button
          type="button"
          onClick={loadDetail}
          className="h-8 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[12px] font-medium text-[var(--text)] inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Segarkan</span>
        </button>
      </div>

      {/* Activity Header */}
      <header className="pb-6 border-b border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            INSPEKSI LEDGER · KEGIATAN #{activity.activityIdNumber} · TA {activity.fiscalYear}
          </span>
          <span
            className={`px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-[3px] border ${
              meta.tone === "ok"
                ? "border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)]"
                : meta.tone === "warn"
                ? "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--warn)]"
                : meta.tone === "accent"
                ? "border-[var(--primary)]/25 bg-[var(--primary-soft)] text-[var(--primary)]"
                : "border-[var(--border-strong)] text-[var(--text-muted)]"
            }`}
          >
            {meta.label}
          </span>
        </div>

        <h1 className="text-[28px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)] text-balance">
          {activity.title}
        </h1>
        <p className="text-[14px] text-[var(--text-muted)] max-w-3xl leading-relaxed">
          {activity.organization} — {activity.description}
        </p>
      </header>

      {/* Budget Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)]">
        <div className="py-5 sm:pr-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            PLAFON RAB DISETUJUI
          </p>
          <p className="mt-1.5 text-[24px] font-semibold tabular-nums text-[var(--text)]">
            {formatRupiah(activity.budgetApproved ?? activity.budgetRequested)}
          </p>
        </div>
        <div className="py-5 sm:px-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            TOTAL DANA DICAIRKAN
          </p>
          <p className="mt-1.5 text-[24px] font-semibold tabular-nums text-[var(--primary)]">
            {formatRupiah(activity.disbursedTotalAmount)}
          </p>
        </div>
        <div className="py-5 sm:pl-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            TOTAL NOTA BELANJA
          </p>
          <p className="mt-1.5 text-[24px] font-semibold tabular-nums text-[var(--text)]">
            {formatRupiah(activity.receiptTotalAmount)}{" "}
            <span className="text-[13px] font-normal text-[var(--text-muted)]">
              ({activity.receiptCount} nota)
            </span>
          </p>
        </div>
      </section>

      {/* Main 2-Column Layout: Left On-Chain Tx Hashes (6) + Right Bound Evidence Documents (6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left: Solscan-style On-Chain Tx Hashes */}
        <section className="lg:col-span-6 space-y-5">
          <div className="pb-2 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                JEJAK BLOCKCHAIN SOLANA
              </p>
              <h2 className="text-[18px] font-semibold text-[var(--text)] mt-0.5">
                Riwayat Tx Hash &amp; PDA
              </h2>
            </div>
            {chainLedger?.exists && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ok)]">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ON-CHAIN: {chainLedger.statusLabel}</span>
              </span>
            )}
          </div>

          {chainLedger?.pda && (
            <div className="p-3.5 bg-[var(--surface)] border border-[var(--border)] rounded-[4px] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  ALAMAT PDA LEDGER
                </p>
                <p className="text-[12px] font-mono text-[var(--text)] truncate mt-0.5">
                  {chainLedger.pda}
                </p>
              </div>
              <button
                type="button"
                aria-label="Salin alamat PDA"
                onClick={() => handleCopy("pda", chainLedger.pda!)}
                className="p-2 rounded-[4px] border border-[var(--border)] hover:bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0"
              >
                {copiedKey === "pda" ? (
                  <Check className="w-3.5 h-3.5 text-[var(--ok)]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          )}

          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {txTimeline.map((tx) => (
              <div key={tx.key} className="py-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    {tx.step}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {tx.instruction}
                  </span>
                </div>

                {tx.signature ? (
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[12px] font-mono text-[var(--primary)] break-all">
                      {tx.signature}
                    </code>
                    <button
                      type="button"
                      aria-label={`Salin Tx Hash ${tx.key}`}
                      onClick={() => handleCopy(tx.key, tx.signature!)}
                      className="p-1.5 rounded-[4px] border border-[var(--border)] hover:bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0"
                    >
                      {copiedKey === tx.key ? (
                        <Check className="w-3.5 h-3.5 text-[var(--ok)]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                ) : (
                  <p className="text-[12px] font-mono text-[var(--text-muted)]">
                    Belum tercatat di blockchain
                  </p>
                )}

                <p className="text-[12px] text-[var(--text-muted)]">{tx.detail}</p>
              </div>
            ))}
          </div>

          {activity.lpjSha256Hex && (
            <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-[4px] space-y-2">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                SIDIK JARI KRIPTOGRAFIS LPJ FINAL (SHA-256)
              </p>
              <p className="text-[11px] font-mono text-[var(--text)] break-all">
                {activity.lpjSha256Hex}
              </p>
              {activity.lpjIpfsCid && activity.lpjIpfsGatewayUrl && (
                <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    IPFS CID: {activity.lpjIpfsCid}
                  </span>
                  <a
                    href={activity.lpjIpfsGatewayUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Buka di IPFS</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: Bound Evidence Documents (Read-Only Direct Access) */}
        <section className="lg:col-span-6 space-y-6">
          <div className="pb-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              DOKUMEN BUKTI TERIKAT
            </p>
            <h2 className="text-[18px] font-semibold text-[var(--text)] mt-0.5">
              Proposal, Transfer, Nota &amp; LPJ
            </h2>
          </div>

          {/* 1. Proposal & LPJ PDF */}
          <div className="space-y-3">
            <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-[4px] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  PROPOSAL &amp; RAB
                </p>
                {activity.proposalFile ? (
                  <>
                    <p className="text-[14px] font-medium text-[var(--text)] truncate mt-0.5">
                      {activity.proposalFile.originalName}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
                      {formatBytes(activity.proposalFile.sizeBytes)} · SHA-256{" "}
                      {activity.proposalFile.sha256Hex.slice(0, 12)}…
                    </p>
                  </>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
                    Belum ada berkas proposal.
                  </p>
                )}
              </div>
              {activity.proposalFile && (
                <a
                  href={`/api/files/${activity.proposalFile.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[12px] font-medium text-[var(--primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Lihat PDF</span>
                </a>
              )}
            </div>

            <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-[4px] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  DOKUMEN LPJ FINAL
                </p>
                {activity.lpjFile ? (
                  <>
                    <p className="text-[14px] font-medium text-[var(--text)] truncate mt-0.5">
                      {activity.lpjFile.originalName}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
                      {formatBytes(activity.lpjFile.sizeBytes)} · SHA-256{" "}
                      {activity.lpjFile.sha256Hex.slice(0, 12)}…
                    </p>
                  </>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
                    Belum ada LPJ final yang diunggah.
                  </p>
                )}
              </div>
              {activity.lpjFile && (
                <a
                  href={`/api/files/${activity.lpjFile.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Buka LPJ PDF</span>
                </a>
              )}
            </div>
          </div>

          {/* 2. Disbursements & Transfer Proofs */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)] flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>BUKTI PENCAIRAN BIRO KEUANGAN ({activity.disbursements.length})</span>
            </p>
            {activity.disbursements.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                Belum ada pencairan yang dicatat.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {activity.disbursements.map((d) => (
                  <div
                    key={d.id}
                    className="py-3 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold tabular-nums text-[var(--text)]">
                        {formatRupiah(d.amount)}
                      </p>
                      <p className="text-[12px] font-mono text-[var(--text-muted)] truncate">
                        {d.transferDate} · Ref: {d.bankRef || "—"} · {d.recordedByName}
                      </p>
                    </div>
                    {d.proofFileId ? (
                      <a
                        href={`/api/files/${d.proofFileId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[12px] font-medium text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                      >
                        Lihat Bukti →
                      </a>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        Tanpa lampiran
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Receipts */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)] flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>NOTA BELANJA TERPINDAI ({activity.receipts.length})</span>
            </p>
            {activity.receipts.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                Belum ada nota belanja yang diunggah.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {activity.receipts.map((r) => (
                  <div
                    key={r.id}
                    className="py-3 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text)] truncate">
                        {r.vendor}
                      </p>
                      <p className="text-[12px] font-mono text-[var(--text-muted)]">
                        {r.receiptDate} · hash {r.imageHash.slice(0, 10)}…
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono font-medium tabular-nums text-[var(--text)]">
                        {formatRupiah(r.totalAmount)}
                      </span>
                      <a
                        href={`/api/files/${r.fileId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[12px] font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
                      >
                        Foto →
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
