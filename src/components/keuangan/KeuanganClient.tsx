"use client";

import React, { useEffect, useState, useCallback } from "react";
import type { SessionUser } from "@/lib/auth/session";
import type { ActivityDto } from "@/lib/activities-dto";
import { fileToDataUrl, formatRupiah, STATUS_META } from "@/lib/format";
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Banknote,
} from "lucide-react";

export function KeuanganClient({ session }: { session: SessionUser }) {
  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Disbursement form
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [bankReference, setBankReference] = useState("");
  const [notes, setNotes] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/activities", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal memuat daftar kegiatan.");
      }
      const list: ActivityDto[] = json.data.activities || [];
      setActivities(list);
      if (list.length > 0 && !list.some((a) => a.id === selectedId)) {
        const eligible = list.find((a) => a.status === "APPROVED");
        setSelectedId(eligible?.id || list[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat data keuangan.");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selected = activities.find((a) => a.id === selectedId) || null;
  const plafon = selected
    ? selected.budgetApproved ?? selected.budgetRequested
    : 0;
  const exceedsPlafon = Boolean(selected && Number(amount) > plafon);

  useEffect(() => {
    if (selected) {
      setAmount(String(selected.budgetApproved ?? selected.budgetRequested));
      setOverrideConfirmed(false);
      setBankReference("");
      setNotes("");
      setProofFile(null);
    }
  }, [selected?.id]);

  const handleSubmitDisbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let proofBase64: string | undefined;
      let proofFilename: string | undefined;
      if (proofFile) {
        proofBase64 = await fileToDataUrl(proofFile);
        proofFilename = proofFile.name;
      }

      const res = await fetch("/api/disbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: selected.id,
          amount: Number(amount),
          transferDate,
          bankReference,
          notes,
          overrideConfirmed,
          ...(proofBase64 ? { proofBase64, proofFilename } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mencatat pencairan dana.");
      }
      setSuccessMsg(
        `Transfer bank sebesar ${formatRupiah(Number(amount))} (Ref: ${bankReference}) berhasil dicatat di PostgreSQL. Menunggu penguncian on-chain oleh Kemahasiswaan.`
      );
      setBankReference("");
      setNotes("");
      setProofFile(null);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || "Terjadi kesalahan saat mencatat transfer.");
    } finally {
      setSubmitting(false);
    }
  };

  const approvedCount = activities.filter((a) => a.status === "APPROVED").length;
  const recordedCount = activities.filter(
    (a) => a.status === "DISBURSEMENT_RECORDED"
  ).length;
  const totalDisbursed = activities.reduce(
    (s, a) => s + a.disbursedTotalAmount,
    0
  );

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      <header className="pb-6 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            BIRO KEUANGAN / 01 · PENCAIRAN &amp; VERIFIKASI RAB
          </p>
          <h1 className="text-[30px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)]">
            Pencatatan transfer{" "}
            <span className="font-serif italic font-normal text-[var(--primary)]">
              anggaran kegiatan
            </span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)]">
            Masuk sebagai <span className="font-medium text-[var(--text)]">{session.name}</span> ({session.unit}). Catat pencairan dana untuk kegiatan berstatus <code className="font-mono">APPROVED</code> dengan perlindungan plafon RAB (F-02).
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

      <section className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)]">
        <div className="py-5 sm:pr-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            SIAP DICAIRKAN (APPROVED)
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--primary)]">
            {approvedCount}
          </p>
        </div>
        <div className="py-5 sm:px-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            MENUNGGU KUNCI ON-CHAIN
          </p>
          <p className="mt-2 text-[28px] font-semibold tabular-nums text-[var(--text)]">
            {recordedCount}
          </p>
        </div>
        <div className="py-5 sm:pl-6">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
            TOTAL DANA TERCATAT
          </p>
          <p className="mt-2 text-[26px] font-semibold tabular-nums text-[var(--text)]">
            {formatRupiah(totalDisbursed)}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left: Activities list */}
        <section className="lg:col-span-5 space-y-3">
          <div className="pb-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              ANTREAN KEGIATAN
            </p>
            <h2 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
              Semua Kegiatan ({activities.length})
            </h2>
          </div>

          {loading ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">Memuat kegiatan…</p>
          ) : activities.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)] py-6">
              Belum ada kegiatan yang diajukan di sistem.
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
                      Plafon: {formatRupiah(a.budgetApproved ?? a.budgetRequested)} · Cair:{" "}
                      {formatRupiah(a.disbursedTotalAmount)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Disbursement Form & History */}
        <section className="lg:col-span-7 space-y-6">
          {!selected ? (
            <div className="p-6 border border-[var(--border)] bg-[var(--surface)] rounded-[4px] text-[13px] text-[var(--text-muted)]">
              Pilih kegiatan di daftar sebelah kiri untuk melihat rincian RAB atau mencatat transfer bank.
            </div>
          ) : (
            <>
              <div className="pb-4 border-b border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    KEGIATAN #{selected.activityIdNumber}
                  </span>
                  {selected.proposalFile && (
                    <a
                      href={`/api/files/${selected.proposalFile.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12px] text-[var(--primary)] hover:underline inline-flex items-center gap-1"
                    >
                      <span>Buka Proposal PDF</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <h2 className="text-[20px] font-semibold text-[var(--text)]">
                  {selected.title}
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  {selected.organization} · Plafon RAB disetujui:{" "}
                  <strong className="text-[var(--text)] tabular-nums">
                    {formatRupiah(plafon)}
                  </strong>
                </p>
              </div>

              {selected.status === "APPROVED" ||
              selected.status === "DISBURSEMENT_RECORDED" ? (
                <form onSubmit={handleSubmitDisbursement} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="disb-amount" className="block text-[12px] font-medium text-[var(--text)]">
                        Nominal Transfer (Rupiah)
                      </label>
                      <input
                        id="disb-amount"
                        type="number"
                        required
                        min={1}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] tabular-nums"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="disb-date" className="block text-[12px] font-medium text-[var(--text)]">
                        Tanggal Transfer
                      </label>
                      <input
                        id="disb-date"
                        type="date"
                        required
                        value={transferDate}
                        onChange={(e) => setTransferDate(e.target.value)}
                        className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="disb-ref" className="block text-[12px] font-medium text-[var(--text)]">
                      Nomor Referensi Transfer Bank (Privat — UU PDP)
                    </label>
                    <input
                      id="disb-ref"
                      type="text"
                      required
                      minLength={4}
                      value={bankReference}
                      onChange={(e) => setBankReference(e.target.value)}
                      placeholder="Contoh: BNI-TRX-20261124-00182"
                      className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="disb-proof" className="block text-[12px] font-medium text-[var(--text)]">
                      Unggah Bukti Transfer (PDF/JPG/PNG, opsional, tersimpan privat)
                    </label>
                    <input
                      id="disb-proof"
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                      className="block w-full text-[13px] text-[var(--text-muted)] file:mr-3 file:py-2 file:px-3 file:rounded-[4px] file:border file:border-[var(--border-strong)] file:bg-[var(--surface-2)] file:text-[var(--text)] file:text-[12px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="disb-notes" className="block text-[12px] font-medium text-[var(--text)]">
                      Catatan Pencairan (Opsional)
                    </label>
                    <input
                      id="disb-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Termin 1 / pencairan penuh sesuai SK"
                      className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px]"
                    />
                  </div>

                  {exceedsPlafon && (
                    <label className="flex items-start gap-2.5 p-3.5 border-l-2 border-[var(--warn)] bg-[var(--warn-soft)] text-[12px] text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={overrideConfirmed}
                        onChange={(e) => setOverrideConfirmed(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Peringatan Plafon RAB (F-02):</strong> Nominal melebihi plafon disetujui ({formatRupiah(plafon)}). Saya mengonfirmasi persetujuan khusus dari pimpinan Biro Keuangan.
                      </span>
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-60"
                  >
                    <Banknote className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? "Menyimpan Pencairan…" : "Catat Pencairan Dana"}</span>
                  </button>
                </form>
              ) : (
                <p className="text-[13px] text-[var(--text-muted)]">
                  Formulir pencairan hanya tersedia saat status kegiatan <code className="font-mono">APPROVED</code> atau <code className="font-mono">DISBURSEMENT_RECORDED</code> (saat ini <code className="font-mono">{selected.status}</code>).
                </p>
              )}

              {/* Disbursement History */}
              <div className="pt-4 space-y-3">
                <div className="pb-2 border-b border-[var(--border)]">
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    RIWAYAT TRANSFER KEGIATAN INI
                  </p>
                </div>
                {selected.disbursements.length === 0 ? (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Belum ada pencairan yang dicatat untuk kegiatan ini.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                    {selected.disbursements.map((d) => (
                      <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                        <div>
                          <p className="font-semibold tabular-nums text-[var(--text)]">
                            {formatRupiah(d.amount)}
                          </p>
                          <p className="text-[12px] text-[var(--text-muted)] font-mono">
                            {d.transferDate} · Ref: {d.bankRef || "—"} · oleh {d.recordedByName}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 text-[12px]">
                          {d.proofFileId && (
                            <a
                              href={`/api/files/${d.proofFileId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--primary)] hover:underline"
                            >
                              Bukti Transfer
                            </a>
                          )}
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {d.onChainTxSignature ? "LOCKED ON-CHAIN" : "MENUNGGU LOCK"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
