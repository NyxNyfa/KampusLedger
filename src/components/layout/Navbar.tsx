"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight, LogOut } from "lucide-react";
import { ConnectWalletButton } from "../wallet/ConnectWalletButton";

interface ClientSession {
  sub: string;
  role: "admin" | "ormawa" | "keuangan" | "kemahasiswaan";
  name: string;
  ormawa?: string;
  unit?: string;
  walletPubkey?: string;
}

export const Navbar = () => {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<ClientSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.ok) {
        setSession(json.data.session);
      } else {
        setSession(null);
      }
    } catch {
      setSession(null);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadSession();
    const onChanged = () => loadSession();
    window.addEventListener("kl:session-changed", onChanged);
    return () => window.removeEventListener("kl:session-changed", onChanged);
  }, [loadSession, pathname]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setSession(null);
      window.dispatchEvent(new Event("kl:session-changed"));
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const navItems = (() => {
    if (session?.role === "admin") {
      return [
        { href: "/admin", label: "ADMIN UNIVERSITAS" },
        { href: "/transparansi", label: "KAMPUS EXPLORER" },
      ];
    }
    if (session?.role === "ormawa") {
      return [
        { href: "/ormawa", label: "RUANG ORMAWA" },
        { href: "/transparansi", label: "KAMPUS EXPLORER" },
      ];
    }
    if (session?.role === "keuangan") {
      return [
        { href: "/keuangan", label: "BIRO KEUANGAN" },
        { href: "/transparansi", label: "KAMPUS EXPLORER" },
      ];
    }
    if (session?.role === "kemahasiswaan") {
      return [
        { href: "/kemahasiswaan", label: "KEMAHASISWAAN" },
        { href: "/transparansi", label: "KAMPUS EXPLORER" },
      ];
    }
    return [{ href: "/transparansi", label: "KAMPUS EXPLORER" }];
  })();

  return (
    <header className="w-full h-16 border-b border-[var(--border)] bg-[var(--bg)]">
      <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 h-full flex items-center justify-between gap-4">
        {/* Left: Brand Icon + Text (FIELD NOTES reference) */}
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[var(--text)] no-underline shrink-0"
        >
          <img
            src="/brand/logo-icon-filled.jpg"
            alt=""
            width={28}
            height={28}
            className="w-7 h-7 rounded-[7px] object-cover shrink-0"
          />
          <span
            className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text)] font-semibold"
            translate="no"
          >
            KAMPUSLEDGER
          </span>
        </Link>

        {/* Center: Subtle Uppercase Navigation */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-5"
        >
          {navItems.map((item, idx) => {
            const active =
              pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(`${item.href}/`));
            return (
              <React.Fragment key={item.href}>
                {idx > 0 && (
                  <span
                    className="text-[var(--border-strong)] font-mono text-[11px]"
                    aria-hidden="true"
                  >
                    /
                  </span>
                )}
                <Link
                  href={item.href}
                  className={`font-mono text-[11px] uppercase tracking-[0.14em] transition-colors whitespace-nowrap ${
                    active
                      ? "text-[var(--text)] font-semibold"
                      : "text-[var(--text-muted)] hover:text-[var(--primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Right: Session / Login */}
        <div className="flex items-center gap-3 shrink-0">
          {!loaded ? (
            <div className="h-8 w-24 rounded-[3px] bg-[var(--surface-2)]" />
          ) : !session ? (
            <Link
              href="/masuk"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text)] hover:text-[var(--primary)] transition-colors whitespace-nowrap"
            >
              <span>Masuk institusi</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            </Link>
          ) : (
            <>
              <span className="hidden sm:inline-flex items-center gap-2 text-[12px] text-[var(--text-muted)] max-w-[240px] truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
                <span className="truncate font-medium text-[var(--text)]">
                  {session.ormawa || session.unit || session.name}
                </span>
              </span>

              {session.role === "kemahasiswaan" && <ConnectWalletButton />}

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[12px] font-medium text-[var(--text)] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{loggingOut ? "Keluar…" : "Keluar"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
