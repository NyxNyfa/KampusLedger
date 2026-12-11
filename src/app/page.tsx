import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Search, ShieldCheck, FileCheck2, Blocks } from "lucide-react";
import { prisma } from "@/lib/db";
import { formatRupiah } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  let totalActivities = 0;
  let finalizedCount = 0;
  let totalDisbursed = 0;

  try {
    const [countAll, countFinal, disbAgg] = await Promise.all([
      prisma.activity.count(),
      prisma.activity.count({ where: { status: "FINALIZED" } }),
      prisma.disbursement.aggregate({ _sum: { amount: true } }),
    ]);
    totalActivities = countAll;
    finalizedCount = countFinal;
    totalDisbursed = Number(disbAgg._sum.amount ?? 0);
  } catch {
    // Tetap tampilkan landing page dengan angka 0 jika database belum terhubung
  }

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-14 sm:py-20 space-y-16">
      {/* Editorial Hero */}
      <section className="space-y-8 max-w-3xl">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--text-muted)]">
          KAMPUSLEDGER · EXPLORER TRANSPARANSI ANGGARAN ORMAWA
        </p>

        <h1 className="text-[38px] sm:text-[50px] leading-[1.08] tracking-[-0.025em] font-semibold text-[var(--text)] text-balance">
          Audit anggaran kampus yang{" "}
          <span className="font-serif italic font-normal text-[var(--primary)]">
            terbuka &amp; terverifikasi
          </span>
        </h1>

        <p className="text-[16px] sm:text-[17px] text-[var(--text-muted)] leading-relaxed text-pretty max-w-2xl">
          Setiap persetujuan proposal, pencairan dana, nota belanja, hingga dokumen LPJ final organisasi mahasiswa tercatat permanen pada blockchain Solana dan IPFS. Telusuri setiap{" "}
          <code className="font-mono text-[14px] text-[var(--text)]">Tx Hash</code> beserta dokumen buktinya secara langsung.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link
            href="/transparansi"
            className="h-11 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Audit &amp; Transparansi</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>

          <Link
            href="/masuk"
            className="h-11 px-5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text)] text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <span>Masuk Institusi</span>
            <ArrowUpRight className="w-4 h-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Live Hairline Metrics Strip */}
      <section
        aria-label="Ringkasan buku besar kampus"
        className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)]"
      >
        <div className="py-7 sm:pr-8">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            KEGIATAN TERCATAT
          </p>
          <p className="mt-2.5 text-[34px] font-semibold tabular-nums text-[var(--text)] leading-none">
            {totalActivities}
          </p>
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            Proposal &amp; buku besar ormawa aktif
          </p>
        </div>

        <div className="py-7 sm:px-8">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            TOTAL DANA CAIR
          </p>
          <p className="mt-2.5 text-[30px] sm:text-[34px] font-semibold tabular-nums text-[var(--text)] leading-none">
            {formatRupiah(totalDisbursed)}
          </p>
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            Terverifikasi Biro Keuangan &amp; on-chain
          </p>
        </div>

        <div className="py-7 sm:pl-8">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            LPJ TERSERTIFIKASI
          </p>
          <p className="mt-2.5 text-[34px] font-semibold tabular-nums text-[var(--primary)] leading-none">
            {finalizedCount}
          </p>
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            Dokumen final terikat SHA-256 &amp; IPFS
          </p>
        </div>
      </section>

      {/* Editorial 3-Step Transparency Flow */}
      <section className="space-y-6">
        <div className="pb-3 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
              ARSITEKTUR AKUNTABILITAS
            </p>
            <h2 className="text-[22px] font-semibold text-[var(--text)] mt-1">
              Satu jejak transaksi, seluruh dokumen bukti terverifikasi
            </h2>
          </div>
          <Link
            href="/transparansi"
            className="text-[13px] font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
          >
            Buka Kampus Explorer →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-2">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[var(--primary)]">
              <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.12em]">
                TAHAP 1 · PROPOSAL &amp; RAB
              </span>
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text)]">
              Pengajuan &amp; persetujuan on-chain
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
              Ormawa mengunggah proposal PDF dan plafon RAB. Direktorat Kemahasiswaan meninjau serta mengesahkan secara kriptografis menggunakan tanda tangan Phantom Wallet tanpa biaya gas.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[var(--primary)]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.12em]">
                TAHAP 2 · PENCAIRAN &amp; NOTA
              </span>
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text)]">
              Transfer terukur &amp; pemindaian nota
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
              Biro Keuangan mencatat transfer beserta bukti transfer sesuai plafon RAB. Ormawa mengunggah foto nota belanja nyata yang diperiksa anti-duplikat SHA-256 lintas basis data.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[var(--primary)]">
              <Blocks className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.12em]">
                TAHAP 3 · EXPLORER PUBLIK
              </span>
            </div>
            <h3 className="text-[16px] font-semibold text-[var(--text)]">
              Notarisasi IPFS &amp; audit Tx Hash
            </h3>
            <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
              LPJ final dipin ke IPFS dan hash SHA-256-nya dikunci di Solana. Siapa pun di lingkungan kampus dapat mengklik Tx Hash di Explorer untuk memeriksa langsung proposal, bukti transfer, nota, dan LPJ.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
