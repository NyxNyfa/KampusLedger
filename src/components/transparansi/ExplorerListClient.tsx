"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import type { ActivityDto } from "@/lib/activities-dto";
import { formatRupiah, STATUS_META } from "@/lib/format";
import {
  Search,
  RefreshCw,
  ArrowUpRight,
  FileText,
  ExternalLink,
} from "lucide-react";

interface ChainStatus {
  network: string;
  programDeployed: boolean;
  programId: string;
  configInitialized: boolean;
}

function getLatestTxHash(a: ActivityDto): { hash: string; label: string } | null {
  if (a.notarizeTxSignature) {
    return { hash: a.notarizeTxSignature, label: "Notarize LPJ" };
  }
  if (a.disburseTxSignature) {
    return { hash: a.disburseTxSignature, label: "Lock Disbursement" };
  }
  if (a.approveTxSignature) {
    return { hash: a.approveTxSignature, label: "Approve Proposal" };
  }
  return null;
}

function countBoundDocs(a: ActivityDto): number {
  let count = 0;
  if (a.proposalFile) count += 1;
  if (a.lpjFile) count += 1;
  count += a.receipts.length;
  count += a.disbursements.filter((d) => Boolean(d.proofFileId)).length;
  return count;
}

export function ExplorerListClient() {
  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [chain, setChain] = useState<ChainStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [actRes, statusRes] = await Promise.all([
        fetch("/api/activities", { cache: "no-store" }),
        fetch("/api/solana/status", { cache: "no-store" }),
      ]);
      const actJson = await actRes.json();
      if (actRes.ok && actJson.ok) {
        setActivities(actJson.data.activities || []);
      }
      const statusJson = await statusRes.json();
      if (statusRes.ok && statusJson.ok) {
        setChain({
          network: statusJson.data.network || "localnet",
          programDeployed: Boolean(statusJson.data.programDeployed),
          programId: statusJson.data.programId || "",
          configInitialized: Boolean(statusJson.data.config?.initialized),
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = activities.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.title.toLowerCase().includes(q) ||
      a.organization.toLowerCase().includes(q) ||
      String(a.activityIdNumber).includes(q) ||
      a.status.toLowerCase().includes(q) ||
      (a.approveTxSignature || "").toLowerCase().includes(q) ||
      (a.disburseTxSignature || "").toLowerCase().includes(q) ||
      (a.notarizeTxSignature || "").toLowerCase().includes(q) ||
      (a.lpjIpfsCid || "").toLowerCase().includes(q)
    );
  });

  const totalApprovedBudget = activities.reduce(
    (sum, a) => sum + (a.budgetApproved ?? a.budgetRequested),
    0
  );
  const totalDisbursed = activities.reduce(
    (sum, a) => sum + a.disbursedTotalAmount,
    0
  );
  const finalizedCount = activities.filter((a) => a.status === "FINALIZED").length;
  const totalOnChainTxs = activities.reduce((sum, a) => {
    let n = 0;
    if (a.approveTxSignature) n += 1;
    if (a.disburseTxSignature) n += 1;
    if (a.notarizeTxSignature) n += 1;
    return sum + n;
  }, 0);
  const absorptionPct =
    totalApprovedBudget > 0
      ? Math.min(100, Math.round((totalDisbursed / totalApprovedBudget) * 1000) / 10)
      : 0;

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      {/* Editorial Header */}
      <header className="pb-6 border-b border-[var(--border)] flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 min-w-0 max-w-2xl">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            KAMPUS EXPLORER · TRANSPARANSI ANGGARAN
          </p>
          <h1 className="text-[32px] sm:text-[38px] leading-[1.12] tracking-[-0.02em] font-semibold text-[var(--text)] text-balance">
            Audit transaksi{" "}
            <span className="font-serif italic font-normal text-[var(--primary)]">
              &amp; dokumen bukti
            </span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)] text-pretty leading-relaxed">
            Telusuri seluruh transaksi on-chain dan buka langsung dokumen bukti yang terikat pada setiap{" "}
            <code className="font-mono text-[var(--text)]">Tx Hash</code> (Proposal PDF, Bukti Transfer, Foto Nota, dan LPJ Final).
          </p>
        </div>

        <div className="flex items-center gap-3 self-start lg:self-end shrink-0">
          <div className="text-right hidden sm:block">
            <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              JARINGAN LEDGER
            </p>
            <p className="text-[12px] font-mono text-[var(--text)] flex items-center justify-end gap-1.5 mt-0.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  chain?.programDeployed ? "bg-[var(--ok)]" : "bg-[var(--warn)]"
                }`}
              />
              <span>
                {chain
                  ? `${chain.network.toUpperCase()} · ${chain.programDeployed ? "AKTIF" : "OFFLINE"}`
                  : "MEMERIKSA…"}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Segarkan</span>
          </button>
        </div>
      </header>

      {/* Solscan-style Global Search Bar */}
      <section className="space-y-2">
        <label htmlFor="explorer-search" className="sr-only">
          Cari berdasarkan Tx Hash, CID IPFS, ID kegiatan, judul, atau nama ormawa
        </label>
        <div className="relative">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="explorer-search"
            name="search"
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari berdasarkan Tx Hash, CID IPFS, ID kegiatan, judul, atau nama ormawa…"
            className="w-full h-11 pl-10 pr-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
          />
        </div>
      </section>

      {/* Hairline KPI Strip */}
      <section className="grid grid-cols-1 lg:grid-cols-12 border-y border-[var(--border)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--border)]">
        <div className="lg:col-span-5 py-6 lg:pr-8 space-y-3">
          <div className="flex items-baseline justify-between">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              REALISASI PENCAIRAN DANA
            </p>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              ANGGARAN KAMPUS
            </span>
          </div>
          <p className="text-[36px] leading-none font-semibold tabular-nums text-[var(--text)]">
            {absorptionPct.toFixed(1)}
            <span className="text-[18px] font-normal text-[var(--text-muted)] ml-1">%</span>
          </p>
          <div className="space-y-1.5">
            <div className="h-1.5 w-full bg-[var(--accent-soft)]/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-300"
                style={{ width: `${absorptionPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
              <span>CAIR {formatRupiah(totalDisbursed)}</span>
              <span>PLAFON {formatRupiah(totalApprovedBudget)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 divide-x divide-[var(--border)]">
          <div className="py-6 px-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              TRANSAKSI ON-CHAIN
            </p>
            <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
              {totalOnChainTxs}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Tx Hash tercatat di Solana
            </p>
          </div>
          <div className="py-6 px-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              TOTAL KEGIATAN
            </p>
            <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
              {activities.length}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Aktif di buku besar
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 border-t sm:border-t-0 border-[var(--border)] py-6 px-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              LPJ FINALIZED
            </p>
            <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--primary)]">
              {finalizedCount}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              Terikat SHA-256 &amp; IPFS
            </p>
          </div>
        </div>
      </section>

      {/* Solscan-Style Transactions & Evidence Table */}
      <section className="space-y-4">
        <div className="pb-2 border-b border-[var(--border)] flex items-baseline justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              DAFTAR TRANSAKSI &amp; KEGIATAN
            </p>
            <h2 className="text-[18px] font-semibold text-[var(--text)] mt-0.5">
              Ledger Publik ({filtered.length})
            </h2>
          </div>
          <span className="text-[12px] text-[var(--text-muted)] hidden sm:inline">
            Klik Tx Hash atau baris kegiatan untuk melihat dokumen bukti
          </span>
        </div>

        {loading ? (
          <p className="text-[13px] text-[var(--text-muted)] py-8">
            Memuat data buku besar…
          </p>
        ) : filtered.length === 0 ? (
          <div className="py-10 border-b border-[var(--border)] space-y-2">
            <p className="text-[15px] font-medium text-[var(--text)]">
              {activities.length === 0
                ? "Belum ada transaksi atau kegiatan yang tercatat."
                : "Tidak ada kegiatan atau Tx Hash yang cocok dengan pencarian Anda."}
            </p>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md leading-relaxed">
              Setiap kegiatan yang diajukan Ormawa dan disahkan on-chain akan langsung tampil di Explorer ini lengkap dengan Tx Hash dan dokumen buktinya.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-strong)] text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-medium">Tx Hash Terbaru</th>
                  <th className="py-2.5 px-3 font-medium">Kegiatan &amp; Ormawa</th>
                  <th className="py-2.5 px-3 font-medium text-right">Plafon / Cair</th>
                  <th className="py-2.5 px-3 font-medium text-center">Dokumen</th>
                  <th className="py-2.5 px-3 font-medium text-right">Status</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-[13px]">
                {filtered.map((act) => {
                  const latestTx = getLatestTxHash(act);
                  const docCount = countBoundDocs(act);
                  const meta = STATUS_META[act.status] || {
                    short: act.status,
                    tone: "muted",
                  };

                  return (
                    <tr
                      key={act.id}
                      className="hover:bg-[var(--surface-2)]/60 transition-colors"
                    >
                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        {latestTx ? (
                          <div className="space-y-0.5">
                            <Link
                              href={`/transparansi/${act.id}`}
                              className="font-mono text-[12px] text-[var(--primary)] hover:underline font-medium"
                              title={latestTx.hash}
                            >
                              {latestTx.hash.slice(0, 8)}…{latestTx.hash.slice(-6)}
                            </Link>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {latestTx.label}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="font-mono text-[12px] text-[var(--text-muted)]">
                              Menunggu on-chain
                            </span>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              ID #{act.activityIdNumber}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 max-w-[320px]">
                        <Link
                          href={`/transparansi/${act.id}`}
                          className="font-medium text-[var(--text)] hover:text-[var(--primary)] transition-colors line-clamp-1"
                        >
                          #{act.activityIdNumber} · {act.title}
                        </Link>
                        <div className="text-[12px] text-[var(--text-muted)] mt-0.5 flex items-center gap-2">
                          <span className="truncate">{act.organization}</span>
                          <span>· TA {act.fiscalYear}</span>
                        </div>
                        {act.lpjIpfsCid && act.lpjIpfsGatewayUrl && (
                          <a
                            href={act.lpjIpfsGatewayUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--primary)] hover:underline mt-0.5"
                          >
                            <span>IPFS: {act.lpjIpfsCid.slice(0, 14)}…</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-medium text-[var(--text)]">
                          {formatRupiah(act.budgetApproved ?? act.budgetRequested)}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)]">
                          Cair: {formatRupiah(act.disbursedTotalAmount)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <Link
                          href={`/transparansi/${act.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[var(--surface-2)] border border-[var(--border)] text-[12px] font-mono text-[var(--text)] hover:border-[var(--primary)] transition-colors"
                        >
                          <FileText className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                          <span>{docCount}</span>
                        </Link>
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-[3px] border ${
                            meta.tone === "ok"
                              ? "border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)]"
                              : meta.tone === "warn"
                              ? "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--warn)]"
                              : meta.tone === "accent"
                              ? "border-[var(--primary)]/25 bg-[var(--primary-soft)] text-[var(--primary)]"
                              : "border-[var(--border-strong)] text-[var(--text-muted)]"
                          }`}
                        >
                          {meta.short}
                        </span>
                      </td>

                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        <Link
                          href={`/transparansi/${act.id}`}
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--primary)] hover:underline"
                        >
                          <span>Inspeksi</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
