"use client";

import React, { Suspense, useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Wallet, AlertCircle, ShieldCheck, ArrowLeft } from "lucide-react";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function MasukForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "";

  const { publicKey, connected, connecting, signMessage } = useWallet();
  const { setVisible } = useWalletModal();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [submittingWallet, setSubmittingWallet] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pendingSiwsRef = useRef(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEmail(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "credentials",
          email,
          password,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error?.message || "Email atau kata sandi tidak sesuai.");
        return;
      }

      const role = json.data?.session?.role as
        | "admin"
        | "ormawa"
        | "keuangan"
        | undefined;

      window.dispatchEvent(new Event("kl:session-changed"));

      const roleHome =
        role === "admin"
          ? "/admin"
          : role === "keuangan"
          ? "/keuangan"
          : "/ormawa";
      const target =
        nextPath && nextPath.startsWith(roleHome) ? nextPath : roleHome;
      router.push(target);
      router.refresh();
    } catch {
      setErrorMsg("Tidak dapat menghubungi server autentikasi.");
    } finally {
      setSubmittingEmail(false);
    }
  };

  const executeSiwsLogin = useCallback(async () => {
    if (!publicKey) return;
    if (!signMessage) {
      setErrorMsg(
        "Wallet ini tidak mendukung signMessage (SIWS). Gunakan ekstensi Phantom."
      );
      return;
    }

    setSubmittingWallet(true);
    setErrorMsg(null);

    try {
      const nonceRes = await fetch("/api/auth/nonce", { method: "POST" });
      const nonceJson = await nonceRes.json();
      if (!nonceRes.ok || !nonceJson.ok) {
        throw new Error(
          nonceJson.error?.message || "Gagal membuat tantangan nonce SIWS."
        );
      }

      const { message } = nonceJson.data;
      const encoded = new TextEncoder().encode(message);
      const sigBytes = await signMessage(encoded);
      const signatureBase64 = bytesToBase64(sigBytes);

      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "solana",
          publicKey: publicKey.toBase58(),
          message,
          signatureBase64,
        }),
      });
      const loginJson = await loginRes.json();

      if (loginRes.status === 403) {
        const walletParam = encodeURIComponent(publicKey.toBase58());
        const reasonParam = encodeURIComponent(
          loginJson.error?.details?.reason || "WALLET_NOT_REGISTERED"
        );
        router.push(
          `/wallet-ditolak?wallet=${walletParam}&reason=${reasonParam}`
        );
        return;
      }

      if (!loginRes.ok || !loginJson.ok) {
        setErrorMsg(
          loginJson.error?.message || "Verifikasi tanda tangan Phantom ditolak."
        );
        return;
      }

      window.dispatchEvent(new Event("kl:session-changed"));
      const target = nextPath.startsWith("/kemahasiswaan")
        ? nextPath
        : "/kemahasiswaan";
      router.push(target);
      router.refresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Penandatanganan masuk dibatalkan.");
    } finally {
      setSubmittingWallet(false);
    }
  }, [publicKey, signMessage, nextPath, router]);

  // Jika pengguna baru saja menghubungkan wallet dari klik Connect Wallet, langsung lanjut SIWS
  useEffect(() => {
    if (pendingSiwsRef.current && connected && publicKey && !submittingWallet) {
      pendingSiwsRef.current = false;
      executeSiwsLogin();
    }
  }, [connected, publicKey, submittingWallet, executeSiwsLogin]);

  const handleSolanaSiwsLogin = async () => {
    setErrorMsg(null);
    if (!connected || !publicKey) {
      pendingSiwsRef.current = true;
      setVisible(true);
      return;
    }
    await executeSiwsLogin();
  };

  return (
    <div className="max-w-[480px] mx-auto px-4 py-12 space-y-8">
      <header className="space-y-3 pb-6 border-b border-[var(--border)]">
        <img
          src="/brand/logo-icon-filled.jpg"
          alt="KampusLedger"
          width={40}
          height={40}
          className="w-10 h-10 rounded-[10px] object-cover"
        />
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            AUTENTIKASI INSTITUSI
          </p>
          <h1 className="text-[30px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)] text-balance">
            Masuk ke{" "}
            <span className="font-serif italic font-normal text-[var(--primary)]">
              KampusLedger
            </span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)] text-pretty leading-relaxed">
            Sistem akan mengarahkan Anda secara otomatis ke dasbor sesuai peran akun institusi atau wallet Phantom yang terdaftar.
          </p>
        </div>
      </header>

      <div aria-live="polite">
        {errorMsg && (
          <div className="p-3.5 border-l-2 border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] text-[13px] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Top: Connect Wallet */}
      <section className="space-y-2.5">
        {connected && publicKey && (
          <div className="flex items-center justify-end">
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--ok)]">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {publicKey.toBase58().slice(0, 4)}…{publicKey.toBase58().slice(-4)}
              </span>
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleSolanaSiwsLogin}
          disabled={submittingWallet || submittingEmail}
          className="w-full h-10 rounded-[4px] border border-[var(--primary)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--primary)] text-[13px] font-medium transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {submittingWallet
              ? "Memverifikasi tanda tangan Phantom…"
              : connecting
              ? "Menghubungkan Phantom…"
              : connected
              ? "Masuk dengan Phantom Wallet"
              : "Connect Wallet"}
          </span>
        </button>
      </section>

      {/* Hairline Divider */}
      <div className="relative flex items-center" role="separator">
        <div className="flex-grow border-t border-[var(--border)]" />
        <span className="mx-3 text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
          atau masuk dengan email
        </span>
        <div className="flex-grow border-t border-[var(--border)]" />
      </div>

      {/* Bottom: Single Email & Password Form (Auto Role Detection) */}
      <form onSubmit={handleCredentialsSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-[12px] font-medium text-[var(--text)]"
          >
            Email Institusi
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="username"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@institusi.ac.id…"
            className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="block text-[12px] font-medium text-[var(--text)]"
          >
            Kata Sandi
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi akun Anda…"
            className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
          />
        </div>

        <button
          type="submit"
          disabled={submittingEmail || submittingWallet}
          className="w-full h-10 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          {submittingEmail ? "Memverifikasi kredensial…" : "Masuk"}
        </button>

        <p className="text-[12px] text-[var(--text-muted)] pt-2 border-t border-[var(--border)]">
          Butuh bantuan akun, pendaftaran baru, atau lupa kata sandi? Hubungi{" "}
          <strong className="font-medium text-[var(--text)]">Admin Universitas</strong>.
        </p>
      </form>

      <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between text-[13px]">
        <Link
          href="/transparansi"
          className="inline-flex items-center gap-1.5 font-medium text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Portal Transparansi Publik</span>
        </Link>
      </div>
    </div>
  );
}

export default function MasukPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[480px] mx-auto px-4 py-12 text-[13px] text-[var(--text-muted)]">
          Memuat halaman masuk…
        </div>
      }
    >
      <MasukForm />
    </Suspense>
  );
}
