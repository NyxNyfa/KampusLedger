"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { ShieldAlert, ArrowLeft, LogOut } from "lucide-react";

function WalletDitolakContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { disconnect, connected } = useWallet();

  const wallet = searchParams.get("wallet") || "";
  const reason = searchParams.get("reason") || "WALLET_NOT_REGISTERED";

  const handleDisconnectAndReturn = async () => {
    try {
      if (connected) {
        await disconnect();
      }
    } finally {
      router.push("/masuk");
    }
  };

  return (
    <div className="max-w-[560px] mx-auto px-4 py-16 space-y-8">
      <header className="pb-6 border-b border-[var(--border)] space-y-3">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--danger)]">
          <ShieldAlert className="w-4 h-4" aria-hidden="true" />
          <span>AKSES WALLET DITOLAK</span>
        </div>
        <h1 className="text-[30px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)] text-balance">
          Wallet tidak terdaftar untuk{" "}
          <span className="font-serif italic font-normal text-[var(--primary)]">
            Kemahasiswaan
          </span>
        </h1>
        <p className="text-[14px] text-[var(--text-muted)] text-pretty leading-relaxed">
          Login menggunakan Phantom Wallet hanya diperuntukkan bagi otoritas resmi{" "}
          <strong className="font-medium text-[var(--text)]">
            Direktorat Kemahasiswaan
          </strong>{" "}
          yang alamat wallet-nya telah didaftarkan oleh Admin Universitas.
        </p>
      </header>

      <div className="p-5 border-l-2 border-[var(--danger)] bg-[var(--danger-soft)] space-y-2 text-[13px]">
        <p className="font-medium text-[var(--danger)]">
          {reason === "WALLET_CHAIN_MISMATCH"
            ? "Alamat wallet tidak cocok dengan otoritas Kemahasiswaan yang aktif di blockchain Solana."
            : "Alamat wallet yang Anda hubungkan belum terdaftar sebagai akun Kemahasiswaan yang aktif."}
        </p>
        {wallet && (
          <p className="font-mono text-[12px] text-[var(--text)] break-all pt-1">
            Wallet terhubung: {wallet}
          </p>
        )}
      </div>

      <div className="space-y-3 text-[13px] text-[var(--text-muted)] leading-relaxed">
        <p>
          Jika Anda berasal dari <strong className="text-[var(--text)]">Ormawa</strong>,{" "}
          <strong className="text-[var(--text)]">Biro Keuangan</strong>, atau{" "}
          <strong className="text-[var(--text)]">Admin Universitas</strong>, silakan masuk menggunakan{" "}
          <strong className="text-[var(--text)]">Email Institusi dan Kata Sandi</strong>.
        </p>
        <p>
          Jika Anda adalah verifikator Kemahasiswaan yang mengganti wallet, hubungi{" "}
          <strong className="text-[var(--text)]">Admin Universitas</strong> untuk mendaftarkan alamat wallet resmi Anda.
        </p>
      </div>

      <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleDisconnectAndReturn}
          className="h-10 px-4 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Putuskan Wallet &amp; Kembali ke Masuk</span>
        </button>

        <Link
          href="/transparansi"
          className="h-10 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Portal Transparansi Publik</span>
        </Link>
      </div>
    </div>
  );
}

export default function WalletDitolakPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[560px] mx-auto px-4 py-16 text-[13px] text-[var(--text-muted)]">
          Memuat informasi…
        </div>
      }
    >
      <WalletDitolakContent />
    </Suspense>
  );
}
