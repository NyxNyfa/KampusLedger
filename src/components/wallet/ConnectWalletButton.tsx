"use client";

import React, { FC, useState, useEffect, useRef } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wallet, LogOut, Check, Copy, ChevronDown } from "lucide-react";

function getNetworkLabel(): string {
  const net = (process.env.NEXT_PUBLIC_SOLANA_NETWORK || "localnet").toLowerCase();
  if (net === "mainnet-beta" || net === "mainnet") return "Mainnet";
  if (net === "devnet") return "Devnet";
  return "Localnet";
}

export const ConnectWalletButton: FC = () => {
  const { publicKey, disconnect, connected, connecting } = useWallet();
  const { setVisible } = useWalletModal();
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [menuOpen]);

  if (!mounted) {
    return (
      <div className="h-9 w-36 bg-[var(--surface-2)] rounded-[6px] border border-[var(--border)]" />
    );
  }

  const networkLabel = getNetworkLabel();
  const base58 = publicKey?.toBase58();
  const truncated = base58 ? `${base58.slice(0, 4)}…${base58.slice(-4)}` : "";

  const handleCopy = () => {
    if (base58) {
      navigator.clipboard.writeText(base58);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!connected) {
    return (
      <button
        type="button"
        onClick={() => setVisible(true)}
        disabled={connecting}
        className="inline-flex items-center gap-2 h-9 px-3.5 text-[13px] font-medium text-white bg-[var(--primary)] hover:bg-[var(--primary-strong)] rounded-[6px] transition-colors disabled:opacity-60"
      >
        <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{connecting ? "Menghubungkan…" : "Hubungkan Phantom"}</span>
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-1 h-9 px-1.5 bg-[var(--surface)] border border-[var(--border-strong)] rounded-[6px]">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold text-[var(--ok)] bg-[var(--ok-soft)] rounded-[4px]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)]" aria-hidden="true" />
          {networkLabel}
        </span>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-mono font-medium text-[var(--text)] hover:text-[var(--primary)] transition-colors"
        >
          <span>{truncated}</span>
          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
        </button>
      </div>

      {menuOpen && (
        <div
          role="menu"
          data-ui="wallet-menu"
          className="absolute right-0 z-50 w-64 mt-1.5 py-1.5 bg-[var(--surface)] border border-[var(--border-strong)] rounded-[4px]"
        >
          <div className="px-3 py-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Alamat Wallet Phantom
            </p>
            <p className="font-mono text-[11px] text-[var(--text)] truncate mt-0.5" title={base58}>
              {base58}
            </p>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopy}
            className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--ok)]" aria-hidden="true" />
                <span className="text-[var(--ok)] font-medium">Tersalin ke Clipboard</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                <span>Salin Alamat Wallet</span>
              </>
            )}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              disconnect();
              setMenuOpen(false);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Putuskan Koneksi Wallet</span>
          </button>
        </div>
      )}
    </div>
  );
};
