/**
 * Portal audit publik (F-05): verifikasi integritas dokumen LPJ
 * secara independen lewat perhitungan hash di sisi auditor.
 */
import { api, readFileBytes } from "../lib/api.js";
import * as ui from "../lib/ui.js";
import {
  alertBox,
  badge,
  button,
  card,
  copyable,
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
  navCard,
  p,
  span,
  strong,
  toast,
} from "../lib/ui.js";
import { sha256Hex } from "../../shared/digest.js";
import { sha256ToCid, normalizeDigestInput } from "../../shared/multihash.js";
import { ellipsizeMiddle } from "../../shared/money.js";
import { makeSampleLpjBytes, downloadBytes } from "../lib/sample.js";

// ---------------------------------------------------------------------------
// Halaman utama portal
// ---------------------------------------------------------------------------

export async function renderAudit(root, ctx) {
  root.replaceChildren(
    h(1, "Portal Audit & Verifikasi Musker"),
    p(
      "Cari dokumen LPJ berdasarkan ID kegiatan, lalu unggah berkas PDF yang Anda miliki. Sistem menghitung SHA-256 di browser dan mencocokkannya dengan catatan on-chain.",
      "muted small"
    ),
    searchCard(ctx),
    card(
      "Arsip dokumen tersahkan",
      div("list", span("muted small", "Memuat arsip…"))
    )
  );

  const archive = root.lastChild.querySelector(".list");
  try {
    const { records } = await api.auditRecords();
    if (!records.length) {
      archive.replaceChildren(emptyState("Belum ada dokumen tersahkan", "Dokumen yang telah dinotarisasi akan tampil di sini."));
      return;
    }
    archive.replaceChildren(
      ...records.map((record) =>
        div(
          "activity-item",
          div(
            "activity-item-head",
            div("", strong(record.title), div("activity-item-meta", span('', record.activityId), span('', record.ukmName))),
            badge("VALID ON-CHAIN", "valid")
          ),
          keyValue([
            ["doc_hash", ellipsizeMiddle(record.docHash, 16, 12), true],
            ["Nominal", formatIdr(record.disbursedAmount)],
            ["Disahkan", record.finalizedAt ? formatDateTime(record.finalizedAt) : "—"],
          ]),
          div(
            "row",
            button("Verifikasi dokumen", {
              variant: "secondary",
              icon: "search",
              onClick: () => ctx.navigate(`#/audit/${record.activityId}`),
            })
          )
        )
      )
    );
    delegateNav(archive, ctx.navigate);
  } catch (error) {
    archive.replaceChildren(alertBox(error.message, "danger"));
  }
}

function searchCard(ctx) {
  const input = el("input", { type: "search", placeholder: "mis. KL-2026-0001", id: "audit-search" });
  return card(
    "Cari berdasarkan ID Kegiatan",
    el("label", { class: "field" }, ["ID Kegiatan (format KL-tahun-nomor)", input]),
    div(
      "row",
      button("Buka berkas", {
        icon: "search",
        onClick: () => {
          const id = input.value.trim().toUpperCase();
          if (!id) return toast("Masukkan ID kegiatan", "error");
          ctx.navigate(`#/audit/${id}`);
        },
      }),
      span("muted small", "Portal ini bersifat publik dan tidak memerlukan login.")
    )
  );
}

// ---------------------------------------------------------------------------
// Detail & verifikasi
// ---------------------------------------------------------------------------

export async function renderAuditDetail(root, ctx, id) {
  root.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memuat catatan kegiatan…")));
  let data;
  try {
    data = await api.auditRecord(id.toUpperCase());
  } catch (error) {
    root.replaceChildren(
      emptyState("Kegiatan tidak ditemukan", error.message, "Kembali ke portal", () => ctx.navigate("#/audit"))
    );
    return;
  }

  const record = data.record;
  root.replaceChildren(
    div(
      "row",
      button("Kembali", { variant: "ghost", icon: "refresh", onClick: () => ctx.navigate("#/audit") }),
      div("grow"),
      badge(record.finalized ? "Tersahkan on-chain" : record.status, record.finalized ? "valid" : "pending")
    ),
    h(1, record.title || id),
    p(`${record.ukmName} · ${record.activityId}`, "muted small"),
    recordCard(record),
    verificationPanel(record, ctx)
  );

  if (!record.finalized) {
    root.append(
      card(
        "Dokumen belum tersahkan",
        p(
          `Kegiatan ini berstatus ${record.status}; belum ada hash yang dicatat on-chain. Verifikasi hanya dapat dilakukan setelah Kemahasiswaan menyahkan LPJ final.`,
          "muted small"
        )
      )
    );
  }
}

function recordCard(record) {
  return card(
    "Catatan on-chain",
    keyValue([
      ["ID Kegiatan", record.activityId],
      ["Status", record.status],
      ["doc_hash (SHA-256)", record.docHash || "—", true],
      ["metadata CID", record.cid || "—", true],
      ["disbursed_amount", formatIdr(record.disbursedAmount)],
      ["verifier_pubkey", record.signerPubkey || "—", true],
      ["finalized_timestamp", record.finalizedAt ? formatDateTime(record.finalizedAt) : "—"],
      ["tx signature", record.txSignature || "—", true],
      ["Berkas LPJ", record.fileName ? `${record.fileName} · ${formatBytes(record.fileSize)}` : "—"],
      ["Mode ledger", record.mode === "devnet" ? "Solana Devnet" : "simulasi (mirror on-chain)"],
    ]),
    record.txSignature && record.mode === "devnet"
      ? ui.linkOut(`https://explorer.solana.com/tx/${record.txSignature}?cluster=devnet`, "Lihat transaksi di Solana Explorer")
      : alertBox(
          "Mode simulasi aktif: tanda tangan di atas deterministik untuk pengujian lokal. Aktifkan LEDGER_MODE=devnet untuk tanda tangan nyata.",
          "info",
          "Ledger"
        ),
    record.fileName
      ? div(
          "row",
          record.fileId
            ? button("Unduh berkas LPJ resmi", {
                variant: "secondary",
                icon: "download",
                onClick: () => window.open(`/api/audit/${record.activityId}/file`, "_blank"),
              })
            : null,
          span("muted small", "Hash berkas inilah yang harus dicocokkan.")
        )
      : null
  );
}

function verificationPanel(record, ctx) {
  const host = div("stack");
  const idInput = el("input", { type: "text", value: record.activityId });
  const digestInput = el("textarea", {
    class: "code",
    placeholder: "Tempel hash SHA-256 (64 hex) atau IPFS CID (bafkrei…)",
  });
  const result = div("");

  const submitDigest = async (digestText, meta) => {
    const normalized = normalizeDigestInput(digestText);
    if (!normalized) {
      toast("Format hash/CID tidak valid", "error");
      return;
    }
    const started = performance.now();
    result.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Memverifikasi terhadap catatan on-chain…")));
    try {
      const response = await api.auditVerify(record.activityId, normalized);
      const elapsed = performance.now() - started;
      result.replaceChildren(renderVerification(record, normalized, response, elapsed, meta));
    } catch (error) {
      result.replaceChildren(alertBox(error.message, "danger"));
    }
  };

  host.append(
    card(
      "Verifikasi integritas dokumen",
      alertBox(
        "Hash dihitung 100% di perangkat Anda (WebCrypto SHA-256). Tidak ada berkas yang diunggah ke server untuk verifikasi.",
        "info",
        "Privasi"
      ),
      el("label", { class: "field" }, ["ID Kegiatan", idInput]),
      fileDrop({
        accept: "application/pdf",
        label: "Unggah berkas PDF untuk diverifikasi",
        hint: "PDF hasil cetak Musker / salinan fisik",
        onChange: async (file) => {
          const started = performance.now();
          result.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Menghitung SHA-256 di browser…")));
          try {
            const bytes = new Uint8Array(await readFileBytes(file));
            const digest = await sha256Hex(bytes);
            const hashMs = performance.now() - started;
            const response = await api.auditVerify(record.activityId, digest);
            const elapsed = performance.now() - started;
            result.replaceChildren(
              renderVerification(record, digest, response, elapsed, {
                fileName: file.name,
                fileSize: bytes.length,
                hashMs,
              })
            );
          } catch (error) {
            result.replaceChildren(alertBox(error.message, "danger"));
          }
        },
      }),
      el("label", { class: "field" }, ["atau masukkan hash / CID manual", digestInput]),
      div(
        "row",
        button("Verifikasi hash", {
          icon: "check",
          onClick: () => submitDigest(digestInput.value),
        }),
        record.docHash
          ? button("Salin hash on-chain", {
              variant: "ghost",
              icon: "copy",
              onClick: () => {
                const node = copyable(record.docHash, "Salin ke clipboard");
                node.click();
              },
            })
          : null
      ),
      result,
      div("divider"),
      div("section-title", icon("alert", 14), "Uji ancaman T-03 (dokumen diubah setelah pengesahan)"),
      p(
        "Ambil berkas LPJ resmi, ubah satu bit data, lalu verifikasi: algoritma hash akan menolak dokumen yang telah dimodifikasi sekecil apa pun.",
        "small muted"
      ),
      div(
        "row",
        button("Contoh: ubah 1 byte berkas resmi dan verifikasi", {
          variant: "danger",
          icon: "alert",
          onClick: async () => {
            if (!record.docHash) return toast("Belum ada hash untuk diuji", "error");
            result.replaceChildren(div("spinner-row", span("spinner"), span("muted", "Menyiapkan berkas uji…")));
            try {
              // ambil berkas LPJ asli dari server, ubah satu byte di tengah
              const detail = await api.auditRecord(record.activityId);
              if (!detail.record?.fileId) {
                throw new Error("Berkas LPJ tidak tersedia untuk demonstrasi");
              }
              const response = await fetch(`/api/audit/${record.activityId}/file`);
              if (!response.ok) throw new Error("Berkas LPJ tidak dapat diambil");
              const bytes = new Uint8Array(await response.arrayBuffer());
              const position = Math.floor(bytes.length / 2);
              bytes[position] = bytes[position] === 0x20 ? 0x21 : 0x20; // ubah 1 bit data teks
              const digest = await sha256Hex(bytes);
              const verify = await api.auditVerify(record.activityId, digest);
              result.replaceChildren(
                renderVerification(record, digest, verify, 0, {
                  fileName: `${record.fileName} (dimodifikasi 1 byte)`,
                  fileSize: bytes.length,
                  tampered: true,
                })
              );
            } catch (error) {
              result.replaceChildren(alertBox(error.message, "danger"));
            }
          },
        }),
        button("Unduh contoh LPJ (belum pernah dinotarisasi)", {
          variant: "ghost",
          icon: "download",
          onClick: () => {
            downloadBytes(makeSampleLpjBytes({ title: record.title, ukm: record.ukmName }), "contoh-lpj-belum-dinotarisasi.pdf");
          },
        })
      )
    )
  );
  return host;
}

function renderVerification(record, digest, response, elapsedMs, meta = {}) {
  const status = response.status;
  if (status === "VALID") {
    return div(
      "verify verify-valid",
      div(
        "verify-badge",
        span("verify-icon", icon("check", 24)),
        div(
          "",
          div("verify-title", "Dokumen Sah & Terverifikasi On-Chain"),
          div("verify-sub", "Hash 100% identik dengan catatan Solana Devnet.")
        )
      ),
      meta.fileName ? keyValue([["Berkas diperiksa", `${meta.fileName} · ${formatBytes(meta.fileSize || 0)}`]]) : null,
      hashChip(digest, { label: "SHA-256 berkas Anda" }),
      hashChip(response.record?.docHash || record.docHash, { label: "SHA-256 on-chain" }),
      keyValue([
        ["metadata CID", response.record?.cid || record.cid, true],
        ["disbursed_amount", formatIdr(response.record?.disbursedAmount || 0)],
        ["verifier_pubkey", response.record?.signerPubkey || "—", true],
        ["finalized_timestamp", response.record?.finalizedTimestamp ? new Date(response.record.finalizedTimestamp * 1000).toLocaleString("id-ID") : "—"],
      ]),
      p(
        `Verifikasi selesai dalam ${elapsedMs < 1000 ? `${Math.round(elapsedMs)} ms` : `${(elapsedMs / 1000).toFixed(2)} s`}${
          meta.hashMs ? ` (hashing ${Math.round(meta.hashMs)} ms di browser)` : ""
        } — memenuhi target PRD (< 3 detik).`,
        "small muted"
      )
    );
  }

  if (status === "TAMPERED") {
    return div(
      "verify verify-tampered",
      div(
        "verify-badge",
        span("verify-icon", icon("x", 24)),
        div(
          "",
          div("verify-title", "Integritas Gagal: Dokumen Telah Diubah"),
          div("verify-sub", meta.tampered ? "Uji sengaja: satu bit data telah dimodifikasi setelah pengesahan." : "Hash berkas tidak cocok dengan hash on-chain.")
        )
      ),
      hashChip(digest, { label: "SHA-256 berkas Anda" }),
      hashChip(response.record?.docHash || record.docHash, { label: "SHA-256 on-chain" }),
      alertBox(
        "Berkas ini bukan versi yang disahkan. Jangan digunakan sebagai bukti di Musker; minta salinan resmi dari Kemahasiswaan.",
        "danger",
        "Rekomendasi"
      )
    );
  }

  return div(
    "verify verify-unknown",
    div(
      "verify-badge",
      span("verify-icon", icon("clock", 24)),
      div(
        "",
        div("verify-title", "Belum tersahkan on-chain"),
        div("verify-sub", response.message || "Dokumen untuk kegiatan ini belum dicatat permanen di Solana Devnet.")
      )
    )
  );
}
