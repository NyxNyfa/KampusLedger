"use client";

import React, { useEffect, useState, useCallback } from "react";
import type { SessionUser } from "@/lib/auth/session";
import { UserPlus, RefreshCw, KeyRound, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";

interface ManagedUser {
  id: string;
  email: string;
  role: "admin" | "ormawa" | "keuangan" | "kemahasiswaan";
  name: string;
  organization: string;
  walletAddress: string | null;
  isActive: boolean;
  createdAt: string;
}

interface AuditEntry {
  id: string;
  actorEmail: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  detailsJson: string | null;
  createdAt: string;
}

export function AdminClient({ session }: { session: SessionUser }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create form
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [role, setRole] = useState<"ormawa" | "keuangan" | "kemahasiswaan" | "admin">("ormawa");
  const [password, setPassword] = useState("");
  const [walletAddress, setWalletAddress] = useState("");
  const [creating, setCreating] = useState(false);

  // Inline password reset
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal memuat data akun.");
      }
      setUsers(json.data.users || []);
      setAuditLogs(json.data.auditLogs || []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat data admin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const payload =
        role === "kemahasiswaan"
          ? { role, name, organization, walletAddress, ...(email.trim() ? { email } : {}) }
          : { email, name, organization, role, password };

      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal membuat akun.");
      }
      setSuccessMsg(
        role === "kemahasiswaan"
          ? `Wallet Kemahasiswaan ${json.data.user.walletAddress} berhasil didaftarkan.`
          : `Akun ${json.data.user.email} (${json.data.user.role}) berhasil dibuat.`
      );
      setEmail("");
      setName("");
      setOrganization("");
      setPassword("");
      setWalletAddress("");
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Terjadi kesalahan saat membuat akun.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (user: ManagedUser) => {
    setUpdatingId(user.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal memperbarui status akun.");
      }
      setSuccessMsg(
        `Status akun ${user.email} diubah menjadi ${!user.isActive ? "Aktif" : "Nonaktif"}.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memperbarui akun.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleResetPassword = async (userId: string) => {
    if (newPassword.length < 8) {
      setErrorMsg("Kata sandi baru minimal 8 karakter.");
      return;
    }
    setUpdatingId(userId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mereset kata sandi.");
      }
      setSuccessMsg(`Kata sandi untuk ${json.data.user.email} berhasil diperbarui.`);
      setResetUserId(null);
      setNewPassword("");
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal mereset kata sandi.");
    } finally {
      setUpdatingId(null);
    }
  };

  const ormawaCount = users.filter((u) => u.role === "ormawa" && u.isActive).length;
  const keuanganCount = users.filter((u) => u.role === "keuangan" && u.isActive).length;
  const adminCount = users.filter((u) => u.role === "admin" && u.isActive).length;

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      {/* Editorial Header */}
      <header className="pb-6 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            ADMINISTRASI / 01 · MANAJEMEN IDENTITAS
          </p>
          <h1 className="text-[30px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)]">
            Direktori akun <span className="font-serif italic font-normal text-[var(--primary)]">institusi</span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)] max-w-2xl">
            Masuk sebagai <span className="font-medium text-[var(--text)]">{session.name}</span> ({session.unit}). Kelola akun Ormawa dan Biro Keuangan secara terpusat; Kemahasiswaan diautentikasi langsung via Phantom SIWS on-chain.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-2 self-start sm:self-auto transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Muat Ulang</span>
        </button>
      </header>

      {/* Hairline KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)]">
        <div className="py-5 sm:pr-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            AKUN ORMAWA AKTIF
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
            {ormawaCount}
          </p>
        </div>
        <div className="py-5 sm:px-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            STAF BIRO KEUANGAN AKTIF
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
            {keuanganCount}
          </p>
        </div>
        <div className="py-5 sm:pl-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            ADMIN UNIVERSITAS
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
            {adminCount}
          </p>
        </div>
      </section>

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

      {/* Main 2-Column Editorial Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left: Create Account Form */}
        <section className="lg:col-span-4 space-y-4">
          <div className="pb-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              PROVISIONING AKUN BARU
            </p>
            <h2 className="text-[17px] font-semibold text-[var(--text)] mt-0.5">
              Buat Akun Institusi
            </h2>
          </div>

          <form onSubmit={handleCreateUser} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-role" className="block text-[12px] font-medium text-[var(--text)]">
                Peran Sistem
              </label>
              <select
                id="admin-role"
                value={role}
                onChange={(e) =>
                  setRole(e.target.value as "ormawa" | "keuangan" | "kemahasiswaan" | "admin")
                }
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
              >
                <option value="ormawa">Ormawa (Bendahara / Ketua UKM)</option>
                <option value="keuangan">Biro Keuangan (Staf Pencairan)</option>
                <option value="kemahasiswaan">Kemahasiswaan (Phantom Wallet)</option>
                <option value="admin">Admin Universitas</option>
              </select>
            </div>

            {role === "kemahasiswaan" ? (
              <div className="space-y-1.5">
                <label htmlFor="admin-wallet" className="block text-[12px] font-medium text-[var(--text)]">
                  Alamat Phantom Wallet Solana
                </label>
                <input
                  id="admin-wallet"
                  name="walletAddress"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  value={walletAddress}
                  onChange={(e) => setWalletAddress(e.target.value)}
                  placeholder="Masukkan public key Solana (Base58)…"
                  className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] font-mono text-[var(--text)]"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="admin-email" className="block text-[12px] font-medium text-[var(--text)]">
                  Email Institusi
                </label>
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="bendahara.hmif@univ.ac.id…"
                  className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="admin-name" className="block text-[12px] font-medium text-[var(--text)]">
                Nama Lengkap / Jabatan
              </label>
              <input
                id="admin-name"
                name="name"
                type="text"
                autoComplete="off"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pejabat / bendahara…"
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-org" className="block text-[12px] font-medium text-[var(--text)]">
                Organisasi / Unit Kerja
              </label>
              <input
                id="admin-org"
                name="organization"
                type="text"
                autoComplete="off"
                required
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Contoh: HMIF / Direktorat Kemahasiswaan…"
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
              />
            </div>

            {role !== "kemahasiswaan" && (
              <div className="space-y-1.5">
                <label htmlFor="admin-password" className="block text-[12px] font-medium text-[var(--text)]">
                  Kata Sandi Awal (min. 8 karakter)
                </label>
                <input
                  id="admin-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter…"
                  className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] text-[var(--text)]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full h-10 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>{creating ? "Menyimpan ke PostgreSQL…" : "Buat Akun"}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-[var(--border)] text-[12px] text-[var(--text-muted)] space-y-1">
            <p className="font-medium text-[var(--text)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Otoritas Kemahasiswaan (On-Chain)</span>
            </p>
            <p>
              Peran Direktorat Kemahasiswaan tidak menggunakan kata sandi; autentikasi diverifikasi secara kriptografis melalui tanda tangan Ed25519 Phantom Wallet (SIWS) yang cocok dengan otoritas PDA Solana.
            </p>
          </div>
        </section>

        {/* Right: Registered Users Table */}
        <section className="lg:col-span-8 space-y-4">
          <div className="pb-2 border-b border-[var(--border)] flex items-baseline justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                DAFTAR PENGGUNA TERDAFTAR
              </p>
              <h2 className="text-[17px] font-semibold text-[var(--text)] mt-0.5">
                Akun PostgreSQL ({users.length})
              </h2>
            </div>
          </div>

          {loading ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">Memuat direktori akun…</p>
          ) : users.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">
              Belum ada akun terdaftar selain Admin Universitas. Gunakan formulir di samping untuk menambahkan akun Ormawa atau Biro Keuangan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-strong)] text-[11px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    <th className="py-2.5 pr-4 font-medium">Pengguna & Email</th>
                    <th className="py-2.5 px-3 font-medium">Peran</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 pl-3 text-right font-medium">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] text-[13px]">
                  {users.map((u) => (
                    <React.Fragment key={u.id}>
                      <tr className="hover:bg-[var(--surface-2)]/60 transition-colors">
                        <td className="py-3 pr-4">
                          <div className="font-medium text-[var(--text)]">{u.name}</div>
                          <div className="text-[12px] text-[var(--text-muted)]">{u.organization}</div>
                          <div className="text-[12px] font-mono text-[var(--text-muted)] break-all">
                            {u.walletAddress ? `Wallet: ${u.walletAddress}` : u.email}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-block px-2 py-0.5 text-[11px] font-mono uppercase tracking-wider border border-[var(--border-strong)] text-[var(--text)] rounded-[3px]">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                              u.isActive ? "text-[var(--ok)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                u.isActive ? "bg-[var(--ok)]" : "bg-[var(--border-strong)]"
                              }`}
                            />
                            {u.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setResetUserId(resetUserId === u.id ? null : u.id);
                              setNewPassword("");
                            }}
                            className="px-2.5 py-1 text-[12px] border border-[var(--border-strong)] rounded-[3px] text-[var(--text)] hover:bg-[var(--surface-2)] inline-flex items-center gap-1"
                          >
                            <KeyRound className="w-3 h-3" aria-hidden="true" />
                            <span>Sandi</span>
                          </button>
                          {u.id !== session.sub && (
                            <button
                              type="button"
                              disabled={updatingId === u.id}
                              onClick={() => handleToggleActive(u)}
                              className="px-2.5 py-1 text-[12px] border border-[var(--border-strong)] rounded-[3px] text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                            >
                              {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                          )}
                        </td>
                      </tr>
                      {resetUserId === u.id && (
                        <tr className="bg-[var(--surface-2)]">
                          <td colSpan={4} className="py-3 px-4">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="password"
                                minLength={8}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder={`Kata sandi baru untuk ${u.email} (min. 8 karakter)`}
                                className="flex-1 h-9 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] text-[var(--text)]"
                              />
                              <button
                                type="button"
                                disabled={updatingId === u.id}
                                onClick={() => handleResetPassword(u.id)}
                                className="h-9 px-4 rounded-[4px] bg-[var(--primary)] text-white text-[12px] font-medium hover:bg-[var(--primary-strong)] disabled:opacity-60"
                              >
                                Simpan Sandi
                              </button>
                              <button
                                type="button"
                                onClick={() => setResetUserId(null)}
                                className="h-9 px-3 rounded-[4px] border border-[var(--border-strong)] text-[12px] text-[var(--text-muted)]"
                              >
                                Batal
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Audit Log Section */}
          <div className="pt-8 space-y-3">
            <div className="pb-2 border-b border-[var(--border)]">
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                JEJAK AUDIT SISTEM
              </p>
              <h3 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
                Log Aktivitas Terbaru
              </h3>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">Belum ada catatan audit.</p>
            ) : (
              <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                {auditLogs.slice(0, 15).map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[12px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] px-1.5 py-0.5 bg-[var(--accent-tint)] text-[var(--text)] rounded-[3px] shrink-0">
                        {log.action}
                      </span>
                      <span className="text-[var(--text)] truncate">
                        {log.actorEmail || log.actorRole}
                      </span>
                      {log.entityType && (
                        <span className="text-[var(--text-muted)] font-mono truncate">
                          · {log.entityType}
                          {log.entityId ? `#${log.entityId.slice(0, 8)}` : ""}
                        </span>
                      )}
                    </div>
                    <time className="font-mono text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                      {new Date(log.createdAt).toLocaleString("id-ID")}
                    </time>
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
