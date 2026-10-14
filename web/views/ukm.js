/**
 * View UKM (Bendahara/Ketua): pengajuan proposal, nota belanja, LPJ.
 */
import { api, fileToPayload, readFileBytes } from "../lib/api.js";
import * as ui from "../lib/ui.js";
import {
  alertBox,
  badge,
  button,
  card,
  dataTable,
  div,
  el,
  emptyState,
  fileDrop,
  formatBytes,
  formatDateTime,
  formatIdr,
  h,
  hashChip,
  icon,
  keyValue,
  modal,
  p,
  progress,
  span,
  navCard,
  statusBadge,
  statusStepper,
  statusHint,
  strong,
  toast,
} from "../lib/ui.js";
import { Status } from "../../shared/workflow.js";
import { extractPdfText } from "../../shared/pdf-text.js";
import { validateProposalStructure } from "../../shared/proposal-validate.js";
import { parseReceiptText } from "../../shared/receipt-parse.js";
import { sha256Hex } from "../../shared/digest.js";
import { sha256ToCid } from "../../shared/multihash.js";
import { analyzeReceipt } from "../lib/ocr.js";
import { imageSize, canvasToBlob, redactPiiOnCanvas } from "../lib/image.js";
import { makeSampleReceiptBlob } from "../lib/sample.js";

const TABS = [
  { id: "proposal", label: "Proposal & AI" },
  { id: "dana", label: "Penyaluran Dana" },
  { id: "nota", label: "Nota Belanja" },
  { id: "lpj", label: "LPJ Final" },
];

// ---------------------------------------------------------------------------
// Daftar kegiatan
// ---------------------------------------------------------------------------

export async function renderUkmList(root, ctx) {
  root.replaceChildren(h(1, "Kegiatan saya"), p("Pantau status pengajuan, nota belanja, dan sahnya LPJ.", "muted small"));

  const filter = ctx.query.tab || "aktif";
  const listEl = div("list grid-activities");
  const filterChips = ["aktif", "arsip"].map((key) =>
    button(key === filter ? `● ${key === "aktif" ? "Berjalan" : "Selesai/Arsip"}` : key === "aktif" ? "Berjalan" : "Selesai/Arsip", {
      variant: key === filter ? "primary" : "ghost",
      onClick: () => ctx.navigate(`#/ukm?tab=${key}`),
    })
  );
  root.append(div("row", ...filterChips, div("grow"), button("Ajukan kegiatan", { icon: "upload", id: "btn-new-activity" })), listEl, createForm(ctx));

  loadList(listEl, ctx, filter);
}

async function loadList(listEl, ctx, filter) {
  listEl.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memuat kegiatan…")));
  try {
    const { activities } = await api.activities();
    const filtered = activities.filter((activity) =>
      filter === "arsip" ? activity.status === Status.FINALIZED : activity.status !== Status.FINALIZED
    );
    if (!filtered.length) {
      listEl.append(emptyState("Belum ada kegiatan", "Ajukan kegiatan baru untuk memulai alur notarasi.", "Ajukan kegiatan", () => document.getElementById("btn-new-activity")?.click()));
      return;
    }
    listEl.replaceChildren(
      ...filtered.map((activity) =>
        navCard(
          `#/ukm/${activity.id}`,
          div(
            "activity-item-head",
            div("", strong(activity.title), div("activity-item-meta", span("", activity.id), span("", activity.ukmName))),
            statusBadge(activity.status)
          ),
          div(
            "activity-item-meta",
            span("", `Dana cair: ${formatIdr(activity.recap?.disbursed || 0)}`),
            span("", `Terpakai: ${formatIdr(activity.recap?.spent || 0)}`),
            span("", `Nota: ${activity.receipts?.length || 0}`)
          ),
          statusStepper(activity.status)
        )
      )
    );
    delegateNav(listEl, ctx.navigate);
  } catch (error) {
    listEl.append(alertBox(error.message, "danger"));
  }
}

// ---------------------------------------------------------------------------
// Form pengajuan baru + validasi AI proposal
// ---------------------------------------------------------------------------

function createForm(ctx) {
  const host = div("create-form");
  const state = {
    rows: [{ label: "", amount: "" }],
    file: null,
    validation: null,
    suggested: null,
  };

  const rowsHost = div("stack");
  const totalLabel = span("recap-number", formatIdr(0));

  const renderRows = () => {
    rowsHost.replaceChildren(
      ...state.rows.map((row, index) =>
        div(
          "row",
          el("input", {
            type: "text",
            placeholder: "Pos anggaran (mis. Konsumsi peserta)",
            value: row.label,
            class: "grow",
            oninput: (event) => {
              row.label = event.target.value;
            },
          }),
          el("input", {
            type: "text",
            inputmode: "numeric",
            placeholder: "Nominal",
            style: "max-width:150px",
            value: row.amount,
            oninput: (event) => {
              row.amount = event.target.value;
              recomputeTotal();
            },
          }),
          button("Hapus", {
            variant: "ghost",
            onClick: () => {
              state.rows.splice(index, 1);
              if (!state.rows.length) state.rows.push({ label: "", amount: "" });
              renderRows();
            },
          })
        )
      )
    );
  };

  const recomputeTotal = () => {
    const total = state.rows.reduce((sum, row) => {
      const parsed = Number(String(row.amount).replace(/[^\d]/g, ""));
      return Number.isFinite(parsed) ? sum + parsed : sum;
    }, 0);
    totalLabel.textContent = formatIdr(total);
  };

  renderRows();
  recomputeTotal();

  const aiReport = div("");

  const proposalDrop = fileDrop({
    accept: "application/pdf",
    label: "Unggah proposal PDF",
    hint: "Maksimal 25 MB · PDF berbasis teks",
    onChange: async (file) => {
      state.file = file;
      aiReport.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Menganalisis struktur dokumen…")));
      try {
        state.proposalPayload = await fileToPayload(file);
        const bytes = new Uint8Array(await readFileBytes(file));
        const extraction = await extractPdfText(bytes);
        const validation = validateProposalStructure(extraction);
        state.validation = validation;
        aiReport.replaceChildren(...renderValidation(validation));
        buttonFill.style.display =
          validation.suggestedBudget && state.rows.every((row) => !String(row.amount).replace(/[^\d]/g, ""))
            ? ""
            : "none";
      } catch (error) {
        aiReport.replaceChildren(alertBox(error.message, "danger"));
      }
    },
  });

  const buttonFill = button("Gunakan nominal usulan AI sebagai total RAB", {
    variant: "ghost",
    onClick: () => {
      const items = [
        { label: "Plafon usaha (dari dokumen proposal)", amount: state.validation.suggestedBudget },
      ];
      host.__setRab(items);
    },
  });
  buttonFill.style.display = "none";

  const titleInput = el("input", { type: "text", placeholder: "mis. Seminar Nasional Kewirausahaan" });
  const ukmInput = el("input", { type: "text", value: "BEM Fakultas Teknik" });

  const submitButton = button("Simpan draf kegiatan", { icon: "check", type: "submit" });

  const form = el(
    "form",
    {
      class: "card",
      onSubmit: (event) => {
        event.preventDefault();
        const items = state.rows
          .map((row) => ({ label: row.label.trim(), amount: Number(String(row.amount).replace(/[^\d]/g, "")) }))
          .filter((row) => row.label && Number.isFinite(row.amount) && row.amount > 0);
        if (titleInput.value.trim().length < 5) {
          toast("Nama kegiatan minimal 5 karakter", "error");
          return;
        }
        if (items.length === 0) {
          toast("Minimal satu pos RAB valid diperlukan", "error");
          return;
        }
        if (!state.proposalPayload) {
          toast("Unggah proposal PDF terlebih dahulu", "error");
          return;
        }
        submitButton.disabled = true;
        api
          .createActivity({
            title: titleInput.value.trim(),
            ukmName: ukmInput.value.trim(),
            rab: { items },
            proposal: { ...state.proposalPayload, validation: state.validation },
          })
          .then(() => {
            toast("Kegiatan berhasil dibuat sebagai draf", "success");
            host.replaceChildren();
            ctx.refresh();
          })
          .catch((error) => {
            toast(error.message, "error");
            submitButton.disabled = false;
          });
      },
    },
    [
      div("card-head", h(3, "Ajukan kegiatan baru")),
      div(
        "card-body",
        el("label", { class: "field" }, ["Nama kegiatan", titleInput]),
        el("label", { class: "field" }, ["Unit / organisasi", ukmInput]),
        div("section-title", icon("coins", 14), "Rencana Anggaran Biaya (RAB)"),
        rowsHost,
        div("row", [
          button("Tambah pos RAB", { variant: "secondary", onClick: () => { state.rows.push({label:"",amount:""}); renderRows(); } }),
          div("grow"),
          div("", span("recap-label", "Total RAB"), totalLabel),
        ]),
        buttonFill,
        div("divider"),
        div("section-title", icon("ai", 14), "Proposal PDF + validasi template AI"),
        proposalDrop,
        aiReport,
        div("row-end", submitButton)
      ),
    ]
  );

  host.__setRab = (items) => {
    state.rows = items;
    renderRows();
    recomputeTotal();
  };

  host.append(
    button("Ajukan kegiatan baru", {
      icon: "upload",
      id: "new-activity-trigger",
      variant: "secondary",
      onClick: () => host.append(form),
    }),
    form
  );
  form.remove();

  return host;
}

/** Kartu laporan validasi AI proposal (dipakai juga di detail kegiatan). */
export function renderValidation(validation) {
  const checks = validation.checks || [];
  const nodes = checks.map((check) => {
    const className = check.passed ? "check check-pass" : check.required ? "check check-required-fail" : "check check-fail";
    return div(
      className,
      icon(check.passed ? "check" : "x", 15),
      div(
        "",
        span('', check.label),
        check.required && !check.passed ? badge("wajib", "danger") : null
      )
    );
  });

  return [
    div(
      "row",
      strong("Skor struktur"),
      div("grow"),
      badge(`${validation.score}/100`, validation.blocked ? "danger" : validation.score >= 80 ? "valid" : "pending")
    ),
    progress(validation.score, validation.blocked ? "danger" : validation.score >= 80 ? "valid" : "warn"),
    p(validation.message || "Struktur proposal tervalidasi.", validation.blocked ? "small" : "small muted"),
    ...(validation.warnings || []).map((warning) => alertBox(warning, "warning")),
    ...(validation.blocked ? [alertBox("Perbaiki dokumen sebelum mengajukan ke Kemahasiswaan.", "danger")] : []),
    div("checks", ...nodes),
    validation.suggestedBudget
      ? p(`Nominal terbesar terdeteksi di dokumen: ${formatIdr(validation.suggestedBudget)}`, "small muted")
      : null,
    p(`Dianalisis ${validation.wordCount ?? "—"} kata oleh ${validation.engine || "mesin AI KampusLedger"} — seluruh proses di browser, dokumen tidak diunggah ke layanan pihak ketiga.`, "small muted"),
  ];
}

// ---------------------------------------------------------------------------
// Detail kegiatan
// ---------------------------------------------------------------------------

export async function renderUkmDetail(root, ctx, id) {
  root.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memuat kegiatan…")));
  let data;
  try {
    data = await api.activity(id);
  } catch (error) {
    root.replaceChildren(emptyState("Kegiatan tidak ditemukan", error.message, "Kembali", () => ctx.navigate("#/ukm")));
    return;
  }
  const activity = data.activity;
  const record = data.record;

  root.replaceChildren(
    div(
      "row",
      button("Kembali", { variant: "ghost", icon: "refresh", onClick: () => ctx.navigate("#/ukm") }),
      span("muted small", activity.id),
      div("grow"),
      statusBadge(activity.status)
    ),
    h(1, activity.title),
    p(`${activity.ukmName} · diajukan ${formatDateTime(activity.createdAt)}`, "muted small"),
    statusStepper(activity.status),
    statusHint(activity.status)
  );

  const tabHost = div("stack");
  let activeTab = "proposal";
  const tabs = div(
    "segmented",
    ...TABS.map((tab) =>
      el("button", {
        class: `segment${tab.id === activeTab ? " active" : ""}`,
        type: "button",
        text: tab.label,
        onClick: (event) => {
          activeTab = tab.id;
          tabs.querySelectorAll(".segment").forEach((node) => node.classList.remove("active"));
          event.target.classList.add("active");
          renderTab(tabHost, tab.id, activity, record, ctx);
        },
      })
    )
  );

  root.append(tabs, tabHost);
  renderTab(tabHost, activeTab, activity, record, ctx);

  // Aksi utama sesuai status
  const actions = div("row");
  if ([Status.DRAFT, Status.REVISION_REQUESTED].includes(activity.status)) {
    actions.append(
      button("Ajukan ke Kemahasiswaan", {
        icon: "upload",
        disabled: !activity.proposal || activity.proposal.validation?.blocked,
        onClick: () =>
          modal({
            title: "Ajukan proposal ke Kemahasiswaan?",
            body: [
              p("Kemahasiswaan akan dapat meninjau proposal, struktur RAB, dan hasil validasi AI."),
              keyValue([
                ["Judul", activity.title],
                ["Total RAB", formatIdr(activity.rab.total)],
                ["Proposal", activity.proposal?.fileName || "—"],
              ]),
            ],
            confirmLabel: "Ajukan sekarang",
            onConfirm: () =>
              api
                .submitActivity(activity.id)
                .then(() => {
                  toast("Proposal diajukan", "success");
                  ctx.refresh();
                })
                .catch((error) => toast(error.message, "error")),
          }),
      })
    );
    if (!activity.proposal) actions.append(alertBox("Unggah proposal PDF terlebih dahulu.", "warning", "Belum lengkap"));
  }
  if (activity.status === Status.DISBURSED && !activity.lpj) {
    actions.append(span("badge badge-pending", "Unggah LPJ final pada tab LPJ"));
  }
  if (actions.childElementCount) root.append(actions);
}

function renderTab(host, tabId, activity, record, ctx) {
  host.replaceChildren();
  if (tabId === "proposal") renderProposalTab(host, activity, ctx);
  if (tabId === "dana") renderDanaTab(host, activity);
  if (tabId === "nota") renderNotaTab(host, activity, ctx);
  if (tabId === "lpj") renderLpjTab(host, activity, record, ctx);
}

function renderProposalTab(host, activity, ctx) {
  host.append(card("Proposal & validasi template AI"));
  const body = host.lastChild.querySelector(".card-body");

  if (!activity.proposal) {
    body.append(
      emptyState("Proposal belum diunggah", "Unggah PDF proposal untuk menjalankan pemeriksaan struktur dokumen."),
      uploadProposalBlock(activity, ctx)
    );
    return;
  }

  const validation = activity.proposal.validation;
  body.append(
    keyValue([
      ["Berkas", activity.proposal.fileName],
      ["Ukuran", formatBytes(activity.proposal.size)],
      ["Diupload", formatDateTime(activity.proposal.uploadedAt)],
      ["SHA-256 berkas", activity.proposal.sha256, true],
    ]),
    div("row", button("Unduh proposal", { variant: "secondary", icon: "download", onClick: () => window.open(api.fileUrl(activity.proposal.fileId), "_blank") }))
  );

  if (validation) body.append(...renderValidation(validation));

  if (activity.status !== Status.FINALIZED) {
    body.append(div("divider"), uploadProposalBlock(activity, ctx));
  }

  if ((activity.revisions || []).length) {
    body.append(div("divider"), div("section-title", icon("alert", 14), "Catatan revisi Kemahasiswaan"));
    activity.revisions.forEach((revision) =>
      body.append(
        div(
          "alert alert-warning",
          div("", strong(revision.reviewer + " · " + formatDateTime(revision.createdAt)), p(revision.note, "small"))
        )
      )
    );
  }
}

function uploadProposalBlock(activity, ctx) {
  const drop = fileDrop({
    accept: "application/pdf",
    label: activity.proposal ? "Ganti proposal PDF" : "Unggah proposal PDF",
    hint: "Maksimal 25 MB · PDF berbasis teks (bukan hasil pindai)",
    onChange: async (file) => {
      drop.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memindai struktur dokumen…")));
      try {
        const payload = await fileToPayload(file);
        const bytes = new Uint8Array(await readFileBytes(file));
        const validation = validateProposalStructure(await extractPdfText(bytes));
        payload.validation = validation;
        await api.uploadProposal(activity.id, payload);
        toast("Proposal diperbarui", "success");
        ctx.refresh();
      } catch (error) {
        toast(error.message, "error");
      }
    },
  });
  return drop;
}

function renderDanaTab(host, activity) {
  const cardEl = card("Penyaluran dana (bukti transfer bank)");
  host.append(cardEl);
  const body = cardEl.querySelector(".card-body");
  if (!activity.disbursement) {
    body.append(
      alertBox(
        "Belum ada pencatatan dana. Kemahasiswaan akan mencatat nominal & mengunggah bukti transfer setelah proposal disetujui.",
        "info"
      )
    );
    return;
  }
  body.append(
    div(
      "row",
      div("", div("recap-label", "Dana diterima"), span("recap-number", formatIdr(activity.disbursement.amount))),
      div("grow"),
      badge("Nominal terkunci", "valid")
    ),
    keyValue([
      ["Tanggal transfer", activity.disbursement.date || "—"],
      ["Bank", activity.disbursement.bankName || "—"],
      ["Referensi", activity.disbursement.reference || "—"],
      ["Dicatat oleh", activity.disbursement.recordedBy],
      ["Dicatat pada", formatDateTime(activity.disbursement.recordedAt)],
      ["Bukti transfer", activity.disbursement.proofFileName],
      ["SHA-256 bukti", activity.disbursement.proofSha256, true],
      ["Melebihi plafon RAB", activity.disbursement.overrideUsed ? "Ya (dengan konfirmasi admin)" : "Tidak"],
    ]),
    button("Unduh bukti transfer", {
      variant: "secondary",
      icon: "download",
      onClick: () => window.open(api.fileUrl(activity.disbursement.proofFileId), "_blank"),
    }),
    alertBox(
      "Nominal yang disetujui telah dikunci pada parameter sistem. Pengeluaran nota akan direkapitulasi terhadap angka ini.",
      "info"
    )
  );
}

async function renderNotaTab(host, activity, ctx) {
  host.replaceChildren(card("Nota belanja & rekap otomatis"));
  const body = host.querySelector(".card-body");

  const canUpload = [Status.DISBURSED, Status.LPJ_SUBMITTED].includes(activity.status);
  body.append(...renderRecap(activity));

  if (activity.receipts?.length) {
    body.append(
      div("section-title", icon("doc", 14), "Nota terunggah"),
      div(
        "table-wrap",
        dataTable(
          [
            { key: "vendor", label: "Vendor", emphasis: true },
            { key: "date", label: "Tanggal" },
            { key: "total", label: "Total", numeric: true },
            { key: "items", label: "Item" },
            { key: "hash", label: "Hash" },
            { key: "action", label: "" },
          ],
          activity.receipts.map((receipt) => ({
            vendor: receipt.ocr?.vendor || "—",
            date: receipt.ocr?.date || "—",
            total: formatIdr(receipt.ocr?.total || 0),
            items: receipt.ocr?.items?.length || 0,
            hash: receipt.sha256.slice(0, 10) + "…",
            action: "unduh",
          }))
        )
      )
    );
  }

  if (!canUpload) {
    body.append(
      alertBox(
        "Unggah nota belanja dibuka setelah dana dicairkan oleh Kemahasiswaan.",
        "info"
      )
    );
    return;
  }
  if (activity.status === Status.FINALIZED) {
    body.append(alertBox("Dokumen telah disahkan on-chain; nota baru tidak dapat ditambahkan.", "warning"));
    return;
  }
  body.append(div("divider"), div("section-title", icon("image", 14), "Unggah nota baru"));
  body.append(receiptUploadPanel(activity, ctx));
}

function renderRecap(activity) {
  const recap = activity.recap || { disbursed: 0, spent: 0, remaining: 0 };
  const usage = recap.disbursed ? Math.round((recap.spent / recap.disbursed) * 100) : 0;
  return [
    div(
      "row",
      div("", div("recap-label", "Dana cair"), span("recap-number", formatIdr(recap.disbursed))),
      div("", div("recap-label", "Terpakai"), span("recap-number", formatIdr(recap.spent))),
      div("", div("recap-label", "Sisa"), span("recap-number", formatIdr(recap.remaining)))
    ),
    progress(usage, recap.remaining < 0 ? "danger" : usage > 90 ? "warn" : "primary"),
    recap.remaining < 0
      ? alertBox("Pengeluaran melebihi dana cair. Ajukan LPJ hanya bila sesuai kebij organisasi.", "danger", "Melebihi plafon")
      : alertBox(`Rekapitulasi terisi otomatis dari hasil OCR — tidak ada pengetikan manual yang diperlukan.`, "info"),
  ];
}

function receiptUploadPanel(activity, ctx) {
  const host = div("stack");
  const draft = {
    file: null,
    bytes: null,
    analysis: null,
    uploadPayload: null,
    redaction: { redacted: false, types: [] },
  };

  const chooseFromSample = () => {
    makeSampleReceiptBlob().then(async (blob) => {
      const file = new File([blob], "nota-contoh.png", { type: "image/png" });
      result.append(span("muted small", `Contoh: ${file.name} (${formatBytes(file.size)})`));
      await analyze(file);
    });
  };

  const drop = fileDrop({
    accept: "image/png,image/jpeg,image/webp",
    label: "Unggah foto nota",
    hint: "JPG/PNG maksimal 5 MB",
    onChange: async (file) => {
      if (file.size > 5 * 1024 * 1024) {
        toast("Ukuran nota maksimal 5 MB", "error");
        return;
      }
      await analyze(file);
    },
  });

  const result = div("");

  async function analyze(file) {
    draft.file = file;
    draft.bytes = new Uint8Array(await readFileBytes(file));
    result.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Membaca nota…")));
    host.append(result);
    const analysis = await analyzeReceipt(file, (progressInfo) => {
      result.replaceChildren(
        div("spinner-row", span("spinner"), span("muted", `${progressInfo.status} ${progressInfo.percent ? `(${progressInfo.percent}%)` : ""}`))
      );
    });
    draft.analysis = analysis;
    draft.uploadPayload = await fileToPayload(file);
    await renderAnalysis(file, analysis);
  }

  async function renderAnalysis(file, analysis) {
    result.replaceChildren();

    // kualitas gambar (warning state - PRD 5.1)
    if (analysis.quality?.warnings?.length) {
      result.append(
        alertBox(
          analysis.quality.warnings.join(" "),
          analysis.quality.verdict === "bad" ? "danger" : "warning",
          "Kualitas gambar"
        )
      );
    }

    if (!analysis.ocrAvailable) {
      result.append(
        alertBox(
          `${analysis.reason || "Mesin OCR tidak dapat dimuat."} Anda dapat mengisi data nota secara manual — hasil akan ditandai sebagai penyesuaian manual.`,
          "warning",
          "Ekstraksi otomatis tidak tersedia"
        )
      );
    }

    if (!analysis.parsed) {
      result.append(
        el("label", { class: "field" }, [
          "Teks hasil OCR (tempel atau ketik manual bila perlu)",
          el("textarea", {
            class: "code",
            placeholder: "TOKO BUKU MAJU JAYA\n12/03/2026\nKertas HVS A4 2x 14.000 28.000\nTOTAL 28.000",
            oninput: (event) => {
              draft.parsed = parse(event.target.value);
            },
          }),
        ])
      );
      return;
    }

    // penyamaran PII (off-chain, PRD 8.1)
    if (analysis.words?.length) {
      const canvas = document.createElement("canvas");
      const size = await imageSize(file);
      canvas.width = Math.max(1, size.width);
      canvas.height = Math.max(1, size.height);
      const ctx2 = canvas.getContext("2d");
      const bitmap = await createImageBitmap(file);
      ctx2.drawImage(bitmap, 0, 0);
      bitmap.close?.();
      const words = analysis.words.map((word) => word);
      words._imageWidth = size.width;
      words._imageHeight = size.height;
      const redaction = redactPiiOnCanvas(canvas, words);
      draft.redaction = redaction;
      if (redaction.redactedCount > 0) {
        const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
        if (blob) {
          draft.uploadPayload = await fileToPayload(
            new File([blob], "nota-disamarkan.jpg", { type: "image/jpeg" })
          );
        }
        result.append(
          alertBox(
            `${redaction.redactedCount} wilayah data pribadi (${redaction.types.join(", ")}) disamarkan sebelum berkas disimpan.`,
            "warning",
            "Redaksi PII otomatis"
          )
        );
      }
    }

    const parsed = analysis.parsed;
    const vendor = el("input", { type: "text", value: parsed.vendor || "" });
    const date = el("input", { type: "text", value: parsed.date || "" });
    const total = el("input", { type: "text", inputmode: "numeric", value: String(parsed.total ?? "") });

    result.append(
      div(
        "row",
        badge(`Mesin: ${analysis.engine}`, analysis.ocrAvailable ? "neutral" : "pending"),
        badge(`Keyakinan ${Math.round((analysis.confidence ?? parsed.confidence) * 100)}%`, analysis.ocrAvailable ? "ok" : "pending")
      ),
      div(
        "row",
        el("label", { class: "field grow" }, ["Vendor", vendor]),
        el("label", { class: "field grow" }, ["Tanggal", date]),
        el("label", { class: "field grow" }, ["Total (Rp)", total])
      ),
      div(
        "table-wrap",
        dataTable(
          [
            { key: "label", label: "Item", emphasis: true },
            { key: "qty", label: "Qty" },
            { key: "price", label: "Harga" },
            { key: "total", label: "Total" },
          ],
          (parsed.items || []).map((item) => ({
            label: item.label,
            qty: item.qty,
            price: formatIdr(item.price),
            total: formatIdr(item.total),
          }))
        )
      ),
      ...(parsed.warnings || []).map((warning) => alertBox(warning, "warning", "Periksa hasil OCR")),
      div(
        "row",
        button("Gunakan contoh nota", { variant: "ghost", icon: "image", onClick: chooseFromSample }),
        div("grow"),
        button("Simpan nota", {
          icon: "check",
          onClick: async () => {
            try {
              await api.uploadReceipt(activity.id, {
                file: draft.uploadPayload,
                ocr: {
                  vendor: vendor.value,
                  date: date.value,
                  total: Number(String(total.value).replace(/[^\d]/g, "")) || 0,
                  items: parsed.items || [],
                  confidence: analysis.confidence ?? parsed.confidence,
                  warnings: parsed.warnings || [],
                },
                redaction: draft.redaction,
                manualAdjusted: !analysis.ocrAvailable,
              });
              toast("Nota tersimpan & rekapitulasi diperbarui", "success");
              ctx.refresh();
            } catch (error) {
              if (error.code === "DUPLICATE_RECEIPT") {
                modal({
                  title: "Nota ganda terdeteksi (T-02)",
                  tone: "danger",
                  body: p(error.message + " Hash biner berkas identik dengan nota yang sudah tercatat."),
                  confirmLabel: "Mengerti",
                  onConfirm: () => {},
                });
              } else {
                toast(error.message, "error");
              }
            }
          },
        })
      )
    );
  }

  host.append(drop, result);
  return host;

  // parser manual (mengimpor parser bersama agar konsisten dengan mesin AI)
  function parse(text) {
    return parseReceiptText(text);
  }
}

function renderLpjTab(host, activity, record, ctx) {
  host.append(card("Laporan Pertanggungjawaban (LPJ) final"));
  const body = host.querySelector(".card-body");

  if (activity.lpj) {
    body.append(
      div(
        "row",
        div("", div("recap-label", "LPJ"), strong(activity.lpj.fileName)),
        div("grow"),
        badge(`v${activity.lpj.version}`, "neutral")
      ),
      keyValue([
        ["Diajukan", formatDateTime(activity.lpj.submittedAt)],
        ["Ukuran", formatBytes(activity.lpj.size)],
        ["SHA-256", activity.lpj.sha256, true],
        ["IPFS CID", activity.lpj.cid, true],
      ])
    );
  }

  if (activity.status === Status.FINALIZED && record) {
    body.append(div("divider"), ...renderNotarization(activity, record));
    return;
  }

  if (![Status.DISBURSED, Status.LPJ_SUBMITTED].includes(activity.status)) {
    body.append(
      alertBox(
        "LPJ hanya dapat diajukan setelah proposal disetujui dan bukti transfer dicatat (guard F-03).",
        "info"
      )
    );
    return;
  }

  if (activity.status === Status.LPJ_SUBMITTED) {
    body.append(
      alertBox("LPJ sudah diajukan dan menunggu proses rekonsiliasi serta notarisasi oleh Kemahasiswaan.", "info")
    );
    return;
  }

  body.append(
    alertBox(
      "Hash SHA-256 dihitung di browser Anda dari berkas LPJ final. Nilai inilah yang akan dicatat permanen di Solana Devnet.",
      "info",
      "Sebelum mengajukan"
    ),
    fileDrop({
      accept: "application/pdf",
      label: "Unggah LPJ final (PDF)",
      hint: "Maksimal 25 MB",
      onChange: async (file) => {
        const wrapper = body.querySelector(".lpj-preview") || div("lpj-preview stack");
        wrapper.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Menghitung SHA-256 di browser…")));
        body.append(wrapper);
        try {
          const bytes = new Uint8Array(await readFileBytes(file));
          const started = performance.now();
          const digest = await sha256Hex(bytes);
          const elapsed = performance.now() - started;
          const cid = sha256ToCid(digest);
          wrapper.replaceChildren(
            hashChip(digest, { label: "SHA-256 (dihitung di browser)" }),
            hashChip(cid, { label: "IPFS CID" }),
            p(`Waktu hashing: ${elapsed < 1000 ? `${Math.round(elapsed)} ms` : `${(elapsed / 1000).toFixed(2)} s`} · ukuran ${formatBytes(bytes.length)}`, "small muted"),
            button("Ajukan LPJ final", {
              icon: "check",
              onClick: () =>
                modal({
                  title: "Ajukan LPJ final?",
                  body: [
                    p("Pastikan dokumen sudah final. Setelah disahkan oleh Kemahasiswaan, berkas tidak dapat diubah lagi."),
                    hashChip(digest),
                  ],
                  confirmLabel: "Ajukan LPJ",
                  onConfirm: async () => {
                    try {
                      const payload = await fileToPayload(file);
                      await api.submitLpj(activity.id, { file: payload });
                      toast("LPJ final diajukan", "success");
                      ctx.refresh();
                    } catch (error) {
                      toast(error.message, "error");
                    }
                  },
                }),
            })
          );
        } catch (error) {
          toast(error.message, "error");
        }
      },
    })
  );
}

export function renderNotarization(activity, record) {
  const onchain = record || activity.notarization;
  return [
    div("section-title", icon("shield", 14), "Notarisasi on-chain"),
    div(
      "verify verify-valid",
      div("verify-badge", span("verify-icon", icon("check", 22)), div("", div("verify-title", "Dokumen Sah & Terverifikasi On-Chain"), div("verify-sub", activity.id))),
      keyValue([
        ["ID Kegiatan", activity.id],
        ["activity_id (on-chain)", String(activity.activityNumber ?? activity.id)],
        ["doc_hash (SHA-256)", onchain?.docHashHex || activity.lpj?.sha256, true],
        ["metadata CID", onchain?.metadataCid || activity.lpj?.cid, true],
        ["disbursed_amount", formatIdr(onchain?.disbursedAmount || activity.disbursement?.lockedAmount || 0)],
        ["verifier_pubkey", onchain?.signerPubkey || "—", true],
        ["finalized_timestamp", onchain?.finalizedTimestamp ? new Date(onchain.finalizedTimestamp * 1000).toLocaleString("id-ID") : activity.notarization?.finalizedAt ? formatDateTime(activity.notarization.finalizedAt) : "—"],
        ["tx signature", onchain?.txSignature || "—", true],
        ["Mode ledger", onchain?.mode || activity.notarization?.mode || "simulation"],
      ]),
      div(
        "row",
        activity.notarization?.explorerUrl ? ui.linkOut(activity.notarization.explorerUrl, "Lihat di Solana Explorer") : null,
        button("Buka portal audit", { variant: "secondary", icon: "search", onClick: () => (location.hash = `#/audit/${activity.id}`) })
      )
    ),
  ];
}
