/**
 * View Kemahasiswaan (verifikator): review, pencatatan dana, notarisasi.
 */
import { api, fileToPayload } from "../lib/api.js";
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
  icon,
  keyValue,
  modal,
  navCard,
  p,
  span,
  delegateNav,
  statusBadge,
  statusStepper,
  statusHint,
  strong,
  toast,
} from "../lib/ui.js";
import { Status } from "../../shared/workflow.js";
import { renderNotarization, renderValidation } from "./ukm.js";

const QUEUES = [
  { key: "SUBMITTED", label: "Perlu review", status: Status.SUBMITTED },
  { key: "APPROVED", label: "Perlu pencairan", status: Status.APPROVED },
  { key: "LPJ", label: "Perlu notarisasi", status: Status.LPJ_SUBMITTED },
  { key: "FINALIZED", label: "Arsip tersahkan", status: Status.FINALIZED },
];

export async function renderKemaList(root, ctx) {
  root.replaceChildren(h(1, "Kotak masuk verifikator"), p("Tinjau proposal, catat dana, dan sahkan LPJ ke Solana Devnet.", "muted small"));

  const tab = ctx.query.tab || "SUBMITTED";
  const listEl = div("list grid-activities");
  root.append(
    div(
      "segmented",
      ...QUEUES.map((queue) =>
        el("button", {
          class: `segment${tab === queue.key ? " active" : ""}`,
          type: "button",
          text: queue.label,
          onClick: () => ctx.navigate(`#/kemahasiswaan?tab=${queue.key}`),
        })
      )
    ),
    listEl
  );

  listEl.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memuat antrian…")));
  try {
    const { activities, backend } = await api.activities();
    if (tab === "arsip") {
      const { records } = await api.auditRecords();
      if (!records.length) {
        listEl.replaceChildren(emptyState("Belum ada dokumen tersahkan", "Dokumen yang telah dinotarisasi akan muncul di sini."));
      } else {
        listEl.replaceChildren(
          ...records.map((record) =>
            div(
              "activity-item",
              div(
                "activity-item-head",
                div("", strong(record.title), div("activity-item-meta", span('', record.activityId), span('', record.ukmName))),
                badge("FINALIZED", "valid")
              ),
              keyValue([
                ["doc_hash", record.docHash, true],
                ["disbursed", formatIdr(record.disbursedAmount)],
                ["disahkan", record.finalizedAt ? formatDateTime(record.finalizedAt) : "—"],
              ])
            )
          )
        );
        delegateNav(listEl, ctx.navigate);
      }
      return;
    }
    const target = QUEUES.find((queue) => queue.key === tab)?.status;
    const filtered = activities.filter((activity) =>
      tab === "APPROVED"
        ? activity.status === Status.APPROVED
        : tab === "SUBMITTED"
          ? activity.status === Status.SUBMITTED || activity.status === Status.REVISION_REQUESTED
          : activity.status === target
    );
    if (!filtered.length) {
      listEl.replaceChildren(emptyState("Antrian kosong", "Tidak ada kegiatan dengan status ini."));
      return;
    }
    listEl.replaceChildren(
      ...filtered.map((activity) =>
        div(
          "activity-item",
          div(
            "activity-item-head",
            div("", strong(activity.title), div("activity-item-meta", span("", activity.id), span("", activity.ukmName), span("", "oleh " + activity.ownerName))),
            statusBadge(activity.status)
          ),
          statusStepper(activity.status)
        )
      )
    );
    delegateNav(listEl, ctx.navigate);
    if (backend) window.__kampusledger.state.config = { ...window.__kampusledger.state.config, ledgerMode: backend.mode };
  } catch (error) {
    listEl.replaceChildren(alertBox(error.message, "danger"));
  }
}

export async function renderKemaDetail(root, ctx, id) {
  root.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memuat kegiatan…")));
  let data;
  try {
    data = await api.activity(id);
  } catch (error) {
    root.replaceChildren(emptyState("Kegiatan tidak ditemukan", error.message, "Kembali", () => ctx.navigate("#/kemahasiswaan")));
    return;
  }
  const activity = data.activity;
  const record = data.record;

  root.replaceChildren(
    div(
      "row",
      button("Kembali", { variant: "ghost", icon: "refresh", onClick: () => ctx.navigate("#/kemahasiswaan") }),
      span("muted small", activity.id),
      div("grow"),
      statusBadge(activity.status)
    ),
    h(1, activity.title),
    p(`${activity.ukmName} · pengaju ${activity.ownerName} · ${formatDateTime(activity.createdAt)}`, "muted small"),
    statusStepper(activity.status),
    statusHint(activity.status)
  );

  if (activity.status === Status.SUBMITTED || activity.status === Status.REVISION_REQUESTED) {
    root.append(reviewCard(activity, ctx));
  }
  if (activity.status === Status.APPROVED) root.append(disbursementCard(activity, ctx));
  if ([Status.DISBURSED, Status.LPJ_SUBMITTED, Status.FINALIZED].includes(activity.status)) {
    root.append(reconciliationCard(activity, ctx));
  }
  if (activity.status === Status.LPJ_SUBMITTED) root.append(notarizeCard(activity, ctx));
  if (activity.status === Status.FINALIZED) root.append(card("Notarisasi", ...renderNotarization(activity, record)));
  if (activity.proposal) {
    root.append(
      card(
        "Dokumen proposal",
        keyValue([
          ["Berkas", activity.proposal.fileName],
          ["Ukuran", formatBytes(activity.proposal.size)],
          ["SHA-256", activity.proposal.sha256, true],
        ]),
        div(
          "row",
          button("Unduh proposal", { variant: "secondary", icon: "download", onClick: () => window.open(api.fileUrl(activity.proposal.fileId), "_blank") })
        ),
        ...(activity.proposal.validation ? renderValidation(activity.proposal.validation) : [])
      )
    );
  }
}

function reviewCard(activity, ctx) {
  const note = el("textarea", { placeholder: "Catatan revisi (wajib bila menolak), mis. RAB belum memuat biaya transport." });
  const host = card(
    "Review proposal",
    keyValue([
      ["Judul", activity.title],
      ["Unit", activity.ukmName],
      ["Total RAB", formatIdr(activity.rab.total)],
      ["Status", activity.status],
    ]),
    div(
      "table-wrap",
      dataTable(
        [
          { key: "label", label: "Pos RAB", emphasis: true },
          { key: "amount", label: "Nominal", numeric: true },
        ],
        activity.rab.items.map((item) => ({ label: item.label, amount: formatIdr(item.amount) }))
      )
    ),
    (activity.revisions || []).length
      ? alertBox(`Kegiatan ini sudah direvisi ${activity.revisions.length} kali.`, "info")
      : null,
    el("label", { class: "field" }, ["Catatan", note]),
    div(
      "row",
      button("Setujui proposal", {
        icon: "check",
        onClick: () =>
          modal({
            title: "Setujui proposal?",
            body: p("Status berubah menjadi APPROVED dan kegiatan siap untuk pencatatan penyaluran dana."),
            confirmLabel: "Setujui",
            onConfirm: () =>
              api
                .decide(activity.id, "approve", note.value.trim())
                .then(() => {
                  toast("Proposal disetujui", "success");
                  ctx.refresh();
                })
                .catch((error) => toast(error.message, "error")),
          }),
      }),
      button("Tolak dengan catatan revisi", {
        variant: "danger",
        icon: "x",
        onClick: () => {
          if (note.value.trim().length < 10) {
            toast("Catatan revisi minimal 10 karakter", "error");
            return;
          }
          modal({
            title: "Tolak dan minta revisi?",
            tone: "danger",
            body: [p("Catatan akan dikirim ke pengaju UKM."), strong(note.value.trim())],
            confirmLabel: "Tolak",
            onConfirm: () =>
              api
                .decide(activity.id, "reject", note.value.trim())
                .then(() => {
                  toast("Proposal ditolak dengan catatan revisi", "success");
                  ctx.refresh();
                })
                .catch((error) => toast(error.message, "error")),
          });
        },
      })
    )
  );
  return host;
}

function disbursementCard(activity, ctx) {
  const state = { proof: null, override: false };
  const amount = el("input", { type: "text", inputmode: "numeric", value: String(activity.rab.total) });
  const date = el("input", { type: "date" });
  const bank = el("input", { type: "text", value: "" });
  const reference = el("input", { type: "text", value: "" });
  const overrideWrap = el("label", { class: "field", style: "flex-direction:row; align-items:center; gap:8px" }, [
    el("input", {
      type: "checkbox",
      style: "width:auto; min-height:auto",
      onchange: (event) => {
        state.override = event.target.checked;
        warningBox.style.display = state.override ? "" : "none";
      },
    }),
    span("Nominal melebihi plafon RAB — saya mengonfirmasi persetujuan admin", "small"),
  ]);
  const warningBox = alertBox(
    `Nominal akan dicatat melebihi plafon anggaran proposal (${formatIdr(activity.rab.total)}). Pastikan persetujuan pimpinan telah ada.`,
    "warning",
    "Konfirmasi admin diperlukan"
  );
  warningBox.style.display = "none";

  const proofDrop = fileDrop({
    accept: "application/pdf,image/jpeg,image/png",
    label: "Unggah bukti transfer bank",
    hint: "PDF/JPG/PNG",
    onChange: async (file) => {
      state.proof = await fileToPayload(file);
    },
  });

  const plafon = activity.rab.total;
  const submitButton = button("Catat penyaluran dana", {
    icon: "coins",
    onClick: () => {
      const numeric = Number(String(amount.value).replace(/[^\d]/g, ""));
      if (!Number.isFinite(numeric) || numeric <= 0) {
        toast("Nominal tidak valid", "error");
        return;
      }
      if (!date.value) {
        toast("Tanggal transfer wajib diisi", "error");
        return;
      }
      if (!state.proof) {
        toast("Bukti transfer wajib diunggah", "error");
        return;
      }
      if (numeric > plafon && !state.override) {
        modal({
          title: "Nominal melebihi plafon RAB",
          tone: "danger",
          body: [
            p(`Nominal ${formatIdr(numeric)} melebihi plafon ${formatIdr(plafon)}.`),
            p("Centang konfirmasi persetujuan admin untuk melanjutkan.", "small muted"),
          ],
          confirmLabel: "Mengerti",
          onConfirm: () => {},
        });
        return;
      }
      submitButton.disabled = true;
      api
        .recordDisbursement(activity.id, {
          amount: numeric,
          date: date.value,
          bankName: bank.value.trim(),
          reference: reference.value.trim(),
          overrideApproved: numeric > plafon,
          proof: state.proof,
        })
        .then(() => {
          toast("Dana tercatat & nominal dikunci", "success");
          ctx.refresh();
        })
        .catch((error) => {
          toast(error.message, "error");
          submitButton.disabled = false;
        });
    },
  });

  return card(
    "Catat penyaluran dana (F-02)",
    alertBox(
      "Nominal yang tercatat akan dikunci menjadi plafon pertanggungjawaban. Bukti transfer hanya tersimpan off-chain.",
      "info"
    ),
    div(
      "form-grid cols-2",
      el("label", { class: "field" }, ["Nominal (Rp)", amount]),
      el("label", { class: "field" }, ["Tanggal transfer", date]),
      el("label", { class: "field" }, ["Bank", bank]),
      el("label", { class: "field" }, ["No. referensi", reference])
    ),
    p(`Plafon RAB yang disetujui: ${formatIdr(plafon)}`, "small muted"),
    overrideWrap,
    warningBox,
    proofDrop,
    div("row-end", submitButton)
  );
}

function reconciliationCard(activity, ctx) {
  const recap = activity.recap || { disbursed: 0, spent: 0, remaining: 0 };
  const usage = recap.disbursed ? Math.round((recap.spent / recap.disbursed) * 100) : 0;
  return card(
    "Rekonsiliasi pengeluaran",
    div(
      "row",
      div("", div("recap-label", "Dana cair"), span("recap-number", formatIdr(recap.disbursed))),
      div("", div("recap-label", "Terpakai"), span("recap-number", formatIdr(recap.spent))),
      div("", div("recap-label", "Sisa"), span("recap-number", formatIdr(recap.remaining)))
    ),
    ui.progress(usage, recap.remaining < 0 ? "danger" : usage > 90 ? "warn" : "primary"),
    recap.remaining < 0
      ? alertBox("Pengeluaran melebihi dana cair — periksa nota sebelum menyahkan.", "danger", "Selisih")
      : alertBox(`Selisih ${formatIdr(recap.remaining)} sesuai dengan rekapitulasi nota.`, "success", "Rekonsiliasi"),
    activity.receipts?.length
      ? div(
          "table-wrap",
          dataTable(
            [
              { key: "vendor", label: "Vendor", emphasis: true },
              { key: "date", label: "Tanggal" },
              { key: "total", label: "Total", numeric: true },
              { key: "pii", label: "PII disamarkan" },
            ],
            activity.receipts.map((receipt) => ({
              vendor: receipt.ocr?.vendor || "—",
              date: receipt.ocr?.date || "—",
              total: formatIdr(receipt.ocr?.total || 0),
              pii: receipt.redaction?.redacted ? `${receipt.redaction.types.join(", ")}` : "tidak ada",
            }))
          )
        )
      : p("Belum ada nota belanja yang diunggah.", "muted small")
  );
}

function notarizeCard(activity, ctx) {
  const digest = activity.lpj?.sha256;
  return card(
    "Sahkan & Notarisasi LPJ (F-04)",
    alertBox(
      "Hash SHA-256 berkas LPJ final akan dicatat permanen di Solana Devnet bersama ID kegiatan, nominal, waktu pengesahan, dan public key penanggung jawab. Aksi ini tidak dapat dibatalkan.",
      "info",
      "Siap dicatat on-chain"
    ),
    keyValue([
      ["activity_id", String(activity.activityNumber ?? activity.id)],
      ["doc_hash (SHA-256)", digest, true],
      ["metadata CID", activity.lpj?.cid, true],
      ["disbursed_amount", formatIdr(activity.disbursement?.lockedAmount || 0)],
      ["verifier_pubkey", "akun otoritas Kemahasiswaan (server)"],
    ]),
    div(
      "row",
      button("Unduh LPJ final", { variant: "secondary", icon: "download", onClick: () => window.open(api.fileUrl(activity.lpj.fileId), "_blank") }),
      div("grow"),
      button("Sahkan & Notarisasi", {
        icon: "shield",
        onClick: () =>
          modal({
            title: "Sahkan & notarisasi ke Solana Devnet?",
            body: [
              p("Dokumen akan dikunci: status FINALIZED tidak dapat dikembalikan ke draf."),
              keyValue([
                ["ID kegiatan", activity.id],
                ["doc_hash", digest, true],
                ["Nominal", formatIdr(activity.disbursement?.lockedAmount || 0)],
                ["Jaringan", window.__kampusledger?.state?.config?.ledgerMode === "devnet" ? "Solana Devnet" : "ledger simulasi (mirror akun on-chain)"],
              ]),
            ],
            confirmLabel: "Sahkan sekarang",
            onConfirm: async () => {
              const confirmed = modal({
                title: "Menghubungi jaringan…",
                body: div("spinner-row", span("spinner"), span("muted", "Mengirim instruksi notarisasi")),
                confirmLabel: "…",
                cancelLabel: "Tutup",
                onCancel: () => {},
              });
              confirmed.confirmButton.disabled = true;
              try {
                const result = await api.notarize(activity.id);
                confirmed.overlay.remove();
                toast("Dokumen tersahkan on-chain", "success");
                modal({
                  title: "Notarisasi berhasil",
                  tone: "primary",
                  body: [
                    p("Hash dokumen kini tercatat permanen dan dapat diverifikasi siapa pun."),
                    keyValue([
                      ["doc_hash", digest, true],
                      ["tx signature", result.record?.txSignature || "—", true],
                      ["Waktu", formatDateTime(result.record?.finalizedAt)],
                    ]),
                  ],
                  confirmLabel: "Tutup",
                  onConfirm: () => ctx.refresh(),
                });
                ctx.refresh();
              } catch (error) {
                confirmed.overlay.remove();
                toast(error.message, "error");
              }
            },
          }),
      })
    )
  );
}
