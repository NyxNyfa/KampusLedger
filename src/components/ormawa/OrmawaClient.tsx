"use client";

import React, { useEffect, useState, useCallback } from "react";
import type { SessionUser } from "@/lib/auth/session";
import type { ActivityDto } from "@/lib/activities-dto";
import {
  fileToDataUrl,
  formatBytes,
  formatRupiah,
  STATUS_META,
} from "@/lib/format";
import {
  FileText,
  Upload,
  Receipt,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Plus,
  ExternalLink,
} from "lucide-react";

export function OrmawaClient({ session }: { session: SessionUser }) {
  const [activities, setActivities] = useState<ActivityDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // New proposal form
  const [showNewForm, setShowNewForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fiscalYear, setFiscalYear] = useState(new Date().getFullYear());
  const [budgetRequested, setBudgetRequested] = useState("");
  const [proposalFile, setProposalFile] = useState<File | null>(null);
  const [submittingProposal, setSubmittingProposal] = useState(false);

  // Revision form
  const [revTitle, setRevTitle] = useState("");
  const [revDesc, setRevDesc] = useState("");
  const [revBudget, setRevBudget] = useState("");
  const [revFile, setRevFile] = useState<File | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);

  // Receipt OCR & inline edit + LPJ upload
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [editVendor, setEditVendor] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [lpjFile, setLpjFile] = useState<File | null>(null);
  const [uploadingLpj, setUploadingLpj] = useState(false);

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/activities?mine=true", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal memuat kegiatan.");
      }
      const list: ActivityDto[] = json.data.activities || [];
      setActivities(list);
      if (list.length > 0 && !list.some((a) => a.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memuat daftar kegiatan.");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  const selected = activities.find((a) => a.id === selectedId) || null;

  useEffect(() => {
    if (selected) {
      setRevTitle(selected.title);
      setRevDesc(selected.description);
      setRevBudget(String(selected.budgetRequested));
      setRevFile(null);
    }
  }, [selected?.id]);

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalFile) {
      setErrorMsg("Dokumen Proposal PDF wajib dipilih.");
      return;
    }
    setSubmittingProposal(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const proposalBase64 = await fileToDataUrl(proposalFile);
      const res = await fetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          fiscalYear: Number(fiscalYear),
          budgetRequested: Number(budgetRequested),
          proposalBase64,
          proposalFilename: proposalFile.name,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mengajukan proposal.");
      }
      setSuccessMsg(
        `Proposal #${json.data.activity.activityIdNumber} (${json.data.activity.title}) berhasil diajukan.`
      );
      setTitle("");
      setDescription("");
      setBudgetRequested("");
      setProposalFile(null);
      setShowNewForm(false);
      setSelectedId(json.data.activity.id);
      await loadActivities();
    } catch (err: any) {
      setErrorMsg(err?.message || "Terjadi kesalahan saat mengajukan proposal.");
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmittingRevision(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let proposalBase64: string | undefined;
      let proposalFilename: string | undefined;
      if (revFile) {
        proposalBase64 = await fileToDataUrl(revFile);
        proposalFilename = revFile.name;
      }

      const res = await fetch(`/api/activities/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: revTitle,
          description: revDesc,
          budgetRequested: Number(revBudget),
          ...(proposalBase64 ? { proposalBase64, proposalFilename } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal mengirim revisi.");
      }
      setSuccessMsg("Revisi proposal berhasil dikirim ulang ke Kemahasiswaan.");
      setRevFile(null);
      await loadActivities();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal mengirim revisi proposal.");
    } finally {
      setSubmittingRevision(false);
    }
  };

  const handleScanReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setScanningReceipt(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const imageBase64 = await fileToDataUrl(file);
      const res = await fetch("/api/ocr/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: selected.id,
          imageBase64,
          filename: file.name,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal memindai nota belanja.");
      }
      const r = json.data.receipt;
      setSuccessMsg(
        `Nota "${r.vendor}" sebesar ${formatRupiah(r.totalAmount)} berhasil dipindai. Periksa hasil pindai di bawah atau edit bila perlu.`
      );
      setEditingReceiptId(r.id);
      setEditVendor(r.vendor);
      setEditDate(r.receiptDate);
      setEditAmount(String(r.totalAmount));
      await loadActivities();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal memindai nota.");
    } finally {
      setScanningReceipt(false);
      e.target.value = "";
    }
  };

  const startEditReceipt = (r: {
    id: string;
    vendor: string;
    receiptDate: string;
    totalAmount: number;
  }) => {
    setEditingReceiptId(r.id);
    setEditVendor(r.vendor);
    setEditDate(r.receiptDate);
    setEditAmount(String(r.totalAmount));
    setErrorMsg(null);
  };

  const handleSaveReceiptEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReceiptId) return;
    setSavingReceipt(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/receipts/${editingReceiptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor: editVendor,
          receiptDate: editDate,
          totalAmount: Number(editAmount),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal menyimpan perubahan nota.");
      }
      setSuccessMsg("Data nota belanja berhasil diperbarui.");
      setEditingReceiptId(null);
      await loadActivities();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal menyimpan perubahan nota.");
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleUploadLpj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lpjFile || !selected) {
      setErrorMsg("Pilih berkas PDF LPJ terlebih dahulu sebelum submit.");
      return;
    }
    setUploadingLpj(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const lpjBase64 = await fileToDataUrl(lpjFile);
      const res = await fetch(`/api/activities/${selected.id}/lpj`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lpjBase64,
          filename: lpjFile.name,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Gagal membundel & mengirim berkas LPJ.");
      }
      const info = json.data?.bundleInfo;
      setSuccessMsg(
        `Full LPJ PDF berhasil dibundel otomatis (${info?.pageCount ?? "-"} halaman termasuk ${info?.attachedReceiptCount ?? 0} lampiran foto nota) dan dikirim ke Kemahasiswaan untuk persetujuan & notarisasi.`
      );
      setLpjFile(null);
      await loadActivities();
    } catch (err: any) {
      setErrorMsg(err?.message || "Gagal membundel & mengirim LPJ final.");
    } finally {
      setUploadingLpj(false);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto px-5 sm:px-8 lg:px-10 py-10 space-y-10">
      {/* Editorial Header */}
      <header className="pb-6 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="space-y-1.5 min-w-0 max-w-2xl">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
            ORMAWA / 01 · PENGAJUAN &amp; PERTANGGUNGJAWABAN
          </p>
          <h1 className="text-[30px] sm:text-[34px] leading-[1.15] tracking-[-0.02em] font-semibold text-[var(--text)] text-balance">
            Ruang kerja{" "}
            <span className="font-serif italic font-normal text-[var(--primary)]">
              {session.ormawa || session.unit || session.name}
            </span>
          </h1>
          <p className="text-[14px] text-[var(--text-muted)] text-pretty leading-relaxed">
            Ajukan proposal kegiatan, unggah nota belanja untuk pemindaian otomatis, dan serahkan PDF LPJ final tanpa perlu dompet kripto.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-end shrink-0">
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="h-9 px-4 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{showNewForm ? "Tutup Form" : "Ajukan Kegiatan"}</span>
          </button>
          <button
            type="button"
            onClick={loadActivities}
            disabled={loading}
            className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--text)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Segarkan</span>
          </button>
        </div>
      </header>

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

      {/* Collapsible New Proposal Form */}
      {showNewForm && (
        <section className="p-6 border border-[var(--border-strong)] bg-[var(--surface)] rounded-[4px] space-y-5">
          <div className="pb-3 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              PENGAJUAN BARU
            </p>
            <h2 className="text-[18px] font-semibold text-[var(--text)] mt-0.5">
              Formulir Proposal Kegiatan &amp; RAB
            </h2>
          </div>

          <form onSubmit={handleCreateProposal} className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5 md:col-span-2">
              <label htmlFor="prop-title" className="block text-[12px] font-medium text-[var(--text)]">
                Judul Kegiatan
              </label>
              <input
                id="prop-title"
                name="title"
                type="text"
                autoComplete="off"
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Musyawarah Kerja & Pelatihan Kepemimpinan 2026…"
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px]"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label htmlFor="prop-desc" className="block text-[12px] font-medium text-[var(--text)]">
                Ringkasan Kegiatan &amp; Tujuan
              </label>
              <textarea
                id="prop-desc"
                name="description"
                rows={3}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan rincian singkat agenda, target peserta, dan kebutuhan anggaran…"
                className="w-full p-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prop-budget" className="block text-[12px] font-medium text-[var(--text)]">
                Plafon RAB Pengajuan (Rupiah)
              </label>
              <input
                id="prop-budget"
                name="budgetRequested"
                type="number"
                inputMode="numeric"
                autoComplete="off"
                required
                min={1000}
                step={1000}
                value={budgetRequested}
                onChange={(e) => setBudgetRequested(e.target.value)}
                placeholder="15000000…"
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prop-year" className="block text-[12px] font-medium text-[var(--text)]">
                Tahun Anggaran
              </label>
              <input
                id="prop-year"
                name="fiscalYear"
                type="number"
                inputMode="numeric"
                autoComplete="off"
                required
                min={2024}
                max={2100}
                value={fiscalYear}
                onChange={(e) => setFiscalYear(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[14px] tabular-nums"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label htmlFor="prop-file" className="block text-[12px] font-medium text-[var(--text)]">
                Dokumen Proposal &amp; RAB (PDF, maks. 10 MB)
              </label>
              <input
                id="prop-file"
                type="file"
                accept="application/pdf"
                required
                onChange={(e) => setProposalFile(e.target.files?.[0] || null)}
                className="block w-full text-[13px] text-[var(--text-muted)] file:mr-3 file:py-2 file:px-3 file:rounded-[4px] file:border file:border-[var(--border-strong)] file:bg-[var(--surface-2)] file:text-[var(--text)] file:text-[12px] file:font-medium"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-3 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="h-9 px-4 rounded-[4px] border border-[var(--border-strong)] text-[13px] text-[var(--text-muted)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingProposal}
                className="h-9 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium disabled:opacity-60"
              >
                {submittingProposal ? "Mengunggah & Menyimpan…" : "Kirim Pengajuan Proposal"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Split: My Activities (Left 4) + Selected Activity Detail & Actions (Right 8) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <section className="lg:col-span-4 space-y-3">
          <div className="pb-2 border-b border-[var(--border)]">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
              DAFTAR KEGIATAN SAYA
            </p>
            <h2 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
              Pengajuan ({activities.length})
            </h2>
          </div>

          {loading ? (
            <p className="text-[13px] text-[var(--text-muted)] py-4">Memuat kegiatan…</p>
          ) : activities.length === 0 ? (
            <div className="py-6 space-y-2 text-[13px] text-[var(--text-muted)]">
              <p className="font-medium text-[var(--text)]">Belum ada pengajuan kegiatan.</p>
              <p>
                Klik tombol <strong className="text-[var(--text)]">Ajukan Kegiatan</strong> di kanan atas untuk mengunggah proposal pertama Anda.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
              {activities.map((a) => {
                const meta = STATUS_META[a.status] || { short: a.status, tone: "muted" };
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
                        #{a.activityIdNumber}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--primary)]">
                        {meta.short}
                      </span>
                    </div>
                    <p className="text-[14px] font-medium text-[var(--text)] mt-1 line-clamp-2">
                      {a.title}
                    </p>
                    <p className="text-[12px] font-mono text-[var(--text-muted)] mt-1 tabular-nums">
                      {formatRupiah(a.budgetApproved ?? a.budgetRequested)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-8 space-y-8">
          {!selected ? (
            <div className="p-8 border border-[var(--border)] bg-[var(--surface)] rounded-[4px] text-[13px] text-[var(--text-muted)]">
              Pilih kegiatan di daftar sebelah kiri atau ajukan kegiatan baru untuk mulai mengelola proposal, nota belanja, dan LPJ final.
            </div>
          ) : (
            <>
              {/* Activity Overview */}
              <div className="pb-6 border-b border-[var(--border)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    KEGIATAN #{selected.activityIdNumber} · TA {selected.fiscalYear}
                  </span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)]">
                    {STATUS_META[selected.status]?.label || selected.status}
                  </span>
                </div>

                <div>
                  <h2 className="text-[22px] font-semibold text-[var(--text)]">
                    {selected.title}
                  </h2>
                  <p className="text-[14px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    {selected.description}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 border-y border-[var(--border)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)]">
                  <div className="py-3 sm:pr-4">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                      PLAFON RAB
                    </p>
                    <p className="text-[16px] font-semibold tabular-nums text-[var(--text)] mt-0.5">
                      {formatRupiah(selected.budgetApproved ?? selected.budgetRequested)}
                    </p>
                  </div>
                  <div className="py-3 sm:px-4">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                      DANA CAIR
                    </p>
                    <p className="text-[16px] font-semibold tabular-nums text-[var(--primary)] mt-0.5">
                      {formatRupiah(selected.disbursedTotalAmount)}
                    </p>
                  </div>
                  <div className="py-3 sm:pl-4">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                      TOTAL NOTA TERPINDAI
                    </p>
                    <p className="text-[16px] font-semibold tabular-nums text-[var(--text)] mt-0.5">
                      {formatRupiah(selected.receiptTotalAmount)} ({selected.receiptCount})
                    </p>
                  </div>
                </div>

                {selected.proposalFile && (
                  <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>
                        Proposal: <strong className="text-[var(--text)]">{selected.proposalFile.originalName}</strong> ({formatBytes(selected.proposalFile.sizeBytes)})
                      </span>
                    </span>
                    <a
                      href={`/api/files/${selected.proposalFile.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline font-medium"
                    >
                      <span>Lihat PDF</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>

              {/* Revision Banner & Form */}
              {selected.status === "REVISION_REQUESTED" && (
                <div className="p-5 border-l-2 border-[var(--warn)] bg-[var(--warn-soft)] space-y-4">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--warn)]">
                      CATATAN REVISI KEMAHASISWAAN
                    </p>
                    <p className="text-[14px] text-[var(--text)] mt-1">
                      {selected.revisionNotes}
                    </p>
                  </div>

                  <form onSubmit={handleSubmitRevision} className="space-y-3 pt-3 border-t border-[var(--border)]">
                    <div className="space-y-1">
                      <label htmlFor="rev-title" className="block text-[12px] font-medium text-[var(--text)]">
                        Judul Kegiatan Revisi
                      </label>
                      <input
                        id="rev-title"
                        name="revisionTitle"
                        type="text"
                        autoComplete="off"
                        required
                        value={revTitle}
                        onChange={(e) => setRevTitle(e.target.value)}
                        className="w-full h-9 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="rev-desc" className="block text-[12px] font-medium text-[var(--text)]">
                        Ringkasan Revisi
                      </label>
                      <textarea
                        id="rev-desc"
                        name="revisionDescription"
                        rows={2}
                        required
                        value={revDesc}
                        onChange={(e) => setRevDesc(e.target.value)}
                        className="w-full p-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="rev-budget" className="block text-[12px] font-medium text-[var(--text)]">
                          Plafon RAB Revisi (Rupiah)
                        </label>
                        <input
                          id="rev-budget"
                          name="revisionBudget"
                          type="number"
                          inputMode="numeric"
                          autoComplete="off"
                          required
                          min={1000}
                          value={revBudget}
                          onChange={(e) => setRevBudget(e.target.value)}
                          className="w-full h-9 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="rev-file" className="block text-[12px] font-medium text-[var(--text)]">
                          Ganti Proposal PDF (Opsional)
                        </label>
                        <input
                          id="rev-file"
                          name="revisionProposalFile"
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => setRevFile(e.target.files?.[0] || null)}
                          className="block w-full text-[12px] text-[var(--text-muted)]"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submittingRevision}
                      className="h-9 px-4 rounded-[4px] bg-[var(--primary)] text-white text-[13px] font-medium hover:bg-[var(--primary-strong)] whitespace-nowrap disabled:opacity-60 transition-colors"
                    >
                      {submittingRevision ? "Mengirim Revisi…" : "Kirim Ulang Proposal Revisi"}
                    </button>
                  </form>
                </div>
              )}

              {/* Receipt Scanner + Inline Edit */}
              <div className="space-y-4">
                <div className="pb-2 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      BUKTI PENGELUARAN · PEMINDAIAN OTOMATIS
                    </p>
                    <h3 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
                      Nota Belanja ({selected.receipts.length})
                    </h3>
                  </div>

                  {selected.status !== "FINALIZED" && (
                    <label className="h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[12px] font-medium text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleScanReceipt}
                        disabled={scanningReceipt}
                        className="sr-only"
                      />
                      <Receipt className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span>
                        {scanningReceipt ? "Memindai, mohon tunggu…" : "Unggah Nota"}
                      </span>
                    </label>
                  )}
                </div>

                {selected.receipts.length === 0 ? (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Belum ada nota belanja yang diunggah. Unggah foto nota JPG/PNG untuk pemindaian otomatis (hasil pindai dapat diedit bila perlu, dengan deteksi duplikat SHA-256 aktif).
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                    {selected.receipts.map((r) => {
                      const isEditing = editingReceiptId === r.id;
                      return (
                        <div key={r.id} className="py-3 space-y-3 text-[13px]">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--text)]">{r.vendor}</p>
                              <p className="text-[12px] text-[var(--text-muted)] font-mono">
                                {r.receiptDate} · hash {r.imageHash.slice(0, 10)}…
                              </p>
                            </div>
                            <div className="flex items-center gap-3.5 shrink-0">
                              <span className="font-semibold tabular-nums text-[var(--text)]">
                                {formatRupiah(r.totalAmount)}
                              </span>
                              {selected.status !== "FINALIZED" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isEditing
                                      ? setEditingReceiptId(null)
                                      : startEditReceipt(r)
                                  }
                                  className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)]"
                                >
                                  {isEditing ? "Batal" : "Edit"}
                                </button>
                              )}
                              <a
                                href={`/api/files/${r.fileId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[12px] text-[var(--primary)] hover:underline"
                              >
                                Foto
                              </a>
                            </div>
                          </div>

                          {isEditing && selected.status !== "FINALIZED" && (
                            <form
                              onSubmit={handleSaveReceiptEdit}
                              className="p-3.5 bg-[var(--surface-2)] border border-[var(--border)] rounded-[4px] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                            >
                              <div className="sm:col-span-5 space-y-1">
                                <label
                                  htmlFor={`edit-vendor-${r.id}`}
                                  className="block text-[11px] font-medium text-[var(--text)]"
                                >
                                  Deskripsi / Nama Toko
                                </label>
                                <input
                                  id={`edit-vendor-${r.id}`}
                                  name="vendor"
                                  type="text"
                                  autoComplete="off"
                                  required
                                  minLength={2}
                                  value={editVendor}
                                  onChange={(e) => setEditVendor(e.target.value)}
                                  className="w-full h-9 px-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] text-[var(--text)]"
                                />
                              </div>

                              <div className="sm:col-span-3 space-y-1">
                                <label
                                  htmlFor={`edit-date-${r.id}`}
                                  className="block text-[11px] font-medium text-[var(--text)]"
                                >
                                  Tanggal
                                </label>
                                <input
                                  id={`edit-date-${r.id}`}
                                  name="receiptDate"
                                  type="date"
                                  required
                                  value={editDate}
                                  onChange={(e) => setEditDate(e.target.value)}
                                  className="w-full h-9 px-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] text-[var(--text)]"
                                />
                              </div>

                              <div className="sm:col-span-2 space-y-1">
                                <label
                                  htmlFor={`edit-amount-${r.id}`}
                                  className="block text-[11px] font-medium text-[var(--text)]"
                                >
                                  Nominal (Rp)
                                </label>
                                <input
                                  id={`edit-amount-${r.id}`}
                                  name="totalAmount"
                                  type="number"
                                  inputMode="numeric"
                                  required
                                  min={1}
                                  value={editAmount}
                                  onChange={(e) => setEditAmount(e.target.value)}
                                  className="w-full h-9 px-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] text-[13px] tabular-nums text-[var(--text)]"
                                />
                              </div>

                              <div className="sm:col-span-2 flex justify-end">
                                <button
                                  type="submit"
                                  disabled={savingReceipt}
                                  className="w-full h-9 px-3 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[12px] font-medium whitespace-nowrap disabled:opacity-60"
                                >
                                  {savingReceipt ? "Menyimpan…" : "Simpan"}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Final LPJ Auto-Bundle & Submit */}
              <div className="space-y-4 pt-2">
                <div className="pb-2 border-b border-[var(--border)]">
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    DOKUMEN LPJ FINAL &amp; AUTO-BUILD BUNDEL NOTA
                  </p>
                  <h3 className="text-[16px] font-semibold text-[var(--text)] mt-0.5">
                    Unggah LPJ &amp; Submit ke Kemahasiswaan
                  </h3>
                </div>

                {selected.revisionNotes &&
                  selected.status !== "REVISION_REQUESTED" &&
                  selected.status !== "FINALIZED" && (
                    <div className="p-4 border-l-2 border-[var(--warn)] bg-[var(--warn-soft)] space-y-1">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[var(--warn)]">
                        CATATAN REVISI LPJ DARI KEMAHASISWAAN
                      </p>
                      <p className="text-[13px] text-[var(--text)]">
                        {selected.revisionNotes}
                      </p>
                    </div>
                  )}

                {selected.status === "APPROVED" ||
                selected.status === "DISBURSEMENT_RECORDED" ||
                selected.status === "DISBURSED" ||
                selected.status === "LPJ_SUBMITTED" ? (
                  <form onSubmit={handleUploadLpj} className="space-y-4">
                    <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
                      Unggah berkas <strong className="text-[var(--text)]">PDF LPJ</strong> Anda. Saat Anda menekan tombol submit, sistem akan otomatis membangun{" "}
                      <strong className="text-[var(--text)]">Full LPJ PDF</strong> yang menggabungkan dokumen LPJ beserta rekap &amp; lampiran{" "}
                      <strong className="text-[var(--text)]">{selected.receipts.length} foto nota belanja</strong>, lalu mengunci hash{" "}
                      <code className="font-mono">SHA-256</code> bundel tersebut untuk persetujuan Kemahasiswaan.
                    </p>

                    <div className="space-y-1.5">
                      <label htmlFor="lpj-pdf-input" className="block text-[12px] font-medium text-[var(--text)]">
                        Berkas PDF LPJ (maks. 10 MB)
                      </label>
                      <input
                        id="lpj-pdf-input"
                        name="lpjFile"
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => setLpjFile(e.target.files?.[0] || null)}
                        className="block w-full text-[13px] text-[var(--text-muted)] file:mr-3 file:py-2 file:px-3 file:rounded-[4px] file:border file:border-[var(--border-strong)] file:bg-[var(--surface-2)] file:text-[var(--text)] file:text-[12px] file:font-medium"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={uploadingLpj || !lpjFile}
                        className="h-10 px-5 rounded-[4px] bg-[var(--primary)] hover:bg-[var(--primary-strong)] text-white text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50 transition-colors"
                      >
                        <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {uploadingLpj
                            ? "Membundel Full LPJ PDF & Mengirim…"
                            : selected.status === "LPJ_SUBMITTED"
                            ? "Build Ulang & Submit Revisi LPJ"
                            : "Build Full LPJ + Nota & Submit ke Kemahasiswaan"}
                        </span>
                      </button>

                      {selected.lpjFile && (
                        <a
                          href={`/api/files/${selected.lpjFile.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[13px] font-medium text-[var(--primary)] inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Lihat Full LPJ PDF Terbundel</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {selected.lpjSha256Hex && (
                      <p className="text-[11px] font-mono text-[var(--text-muted)] break-all">
                        SHA-256 Full LPJ PDF: {selected.lpjSha256Hex}
                      </p>
                    )}
                  </form>
                ) : selected.status === "FINALIZED" ? (
                  <div className="p-4 border-l-2 border-[var(--ok)] bg-[var(--ok-soft)] text-[13px] space-y-1.5">
                    <p className="font-medium text-[var(--ok)]">
                      Full LPJ PDF + Lampiran Nota telah dinotarisasi permanen di Solana &amp; IPFS ({selected.lpjIpfsProvider}).
                    </p>
                    {selected.lpjFile && (
                      <a
                        href={`/api/files/${selected.lpjFile.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--primary)] hover:underline"
                      >
                        <span>Buka Full LPJ PDF Terbundel</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {selected.lpjIpfsCid && (
                      <p className="font-mono text-[11px] text-[var(--text)] break-all">
                        CID: {selected.lpjIpfsCid}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    Unggah &amp; submit LPJ Final akan aktif setelah proposal kegiatan disetujui Kemahasiswaan (status <code className="font-mono">APPROVED</code>).
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
