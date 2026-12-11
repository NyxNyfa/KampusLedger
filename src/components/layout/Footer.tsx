import React from "react";
import { ExternalLink } from "lucide-react";

export const Footer = () => {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] py-6 mt-auto">
      <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[12px]">
        <div className="flex items-center gap-2.5">
          <img
            src="/brand/logo-icon-filled.jpg"
            alt=""
            width={22}
            height={22}
            className="w-[22px] h-[22px] rounded-[5px] shrink-0 object-cover"
          />
          <div>
            <span className="font-mono uppercase tracking-[0.12em] text-[11px] font-medium text-[var(--text)]" translate="no">
              KampusLedger
            </span>
            <span className="mx-2 text-[var(--border-strong)]">·</span>
            <span>
              Transparansi anggaran &amp; notarisasi integritas dokumen LPJ ormawa berbasis PostgreSQL, IPFS, dan Solana.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
          <a
            href="https://explorer.solana.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors"
          >
            <span>SOLANA EXPLORER</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          <a
            href="https://phantom.app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors"
          >
            <span>PHANTOM</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
};
