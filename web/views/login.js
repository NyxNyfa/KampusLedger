/**
 * Halaman masuk: pemilihan peran (UKM / Kemahasiswaan / Auditor).
 */
import { api } from "../lib/api.js";
import * as ui from "../lib/ui.js";
import { div, el, h, p, strong, span, icon, badge, button, card, toast, alertBox } from "../lib/ui.js";

const ROLES = [
  {
    role: "ukm",
    title: "UKM — Bendahara / Ketua",
    icon: "doc",
    points: [
      "Ajukan proposal & unggah nota belanja",
      "Pantau hasil ekstraksi AI & rekap saldo",
      "Kirim dokumen LPJ final untuk disahkan",
    ],
    placeholder: "Bendahara BEM",
  },
  {
    role: "kemahasiswaan",
    title: "Kemahasiswaan — Verifikator",
    icon: "shield",
    points: [
      "Setujui / tolak proposal dengan catatan revisi",
      "Catat bukti transfer & kunci nominal",
      'Klik "Sahkan & Notarisasi" ke Solana Devnet',
    ],
    placeholder: "Staf Kemahasiswaan",
  },
  {
    role: "auditor",
    title: "Auditor / Publik — Musker",
    icon: "search",
    points: [
      "Cari dokumen LPJ berdasarkan ID kegiatan",
      "Unggah PDF untuk verifikasi hash on-chain",
      "Lihat status Valid / Tampered secara mandiri",
    ],
    placeholder: "Auditor Musker",
  },
];

export function renderLogin(root, ctx) {
  let selected = "ukm";

  const nameInput = el("input", {
    type: "text",
    id: "login-name",
    placeholder: ROLES[0].placeholder,
    value: "Bendahara BEM",
    autocomplete: "off",
  });

  const roleCards = ROLES.map((item) => {
    const node = div(
      `role-card${item.role === selected ? " active" : ""}`,
      span("role-icon", icon(item.icon, 20)),
      strong(item.title),
      el("ul", {}, item.points.map((point) => el("li", { text: point, class: "small muted" })))
    );
    node.addEventListener("click", () => {
      selected = item.role;
      roleCards.forEach((other) => other.classList.remove("active"));
      node.classList.add("active");
      nameInput.placeholder = item.placeholder;
      if (!nameInput.value.trim() || ROLES.some((r) => r.placeholder === nameInput.value)) {
        nameInput.value = item.placeholder;
      }
    });
    return node;
  });

  const submit = (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (name.length < 3) {
      toast("Nama tampilan minimal 3 karakter", "error");
      return;
    }
    submitButton.disabled = true;
    api
      .login(selected, name)
      .then(() => {
        toast(`Masuk sebagai ${name}`, "success");
        ctx.navigate(`#/${selected}`);
      })
      .catch((error) => {
        toast(error.message, "error");
        submitButton.disabled = false;
      });
  };

  const submitButton = button("Masuk ke dasbor", { icon: "user", type: "submit" });

  root.append(
    div(
      "landing",
      el("form", { class: "stack-lg", onSubmit: submit }, [
        div(
          "hero",
          badge(
            ctx.state.config?.ledgerMode === "devnet" ? "Terhubung Solana Devnet" : "Mode Simulasi (tanpa biaya on-chain)",
            ctx.state.config?.ledgerMode === "devnet" ? "valid" : "pending"
          ),
          h(1, "Notarasi integritas dokumen LPJ ormawa"),
          p(
            "KampusLedger membantu UKM & Kemahasiswaan memvalidasi proposal, mengekstrak nota belanja, dan mengunci bukti akhir berupa hash kriptografis di Solana Devnet — tanpa perlu dompet kripto di sisi pengurus.",
            "muted"
          ),
          div(
            "badges",
            badge("AI Template & OCR Nota", "neutral"),
            badge("Workflow Bertingkat", "neutral"),
            badge("SHA-256 On-Chain", "neutral"),
            badge("Portal Audit Musker", "neutral")
          )
        ),
        h(2, "Masuk sesuai peran Anda"),
        div("role-grid", ...roleCards),
        card(
          "Identitas tampilan",
          el("label", { class: "field", for: "login-name" }, ["Nama tampilan", nameInput]),
          alertBox(
            "Prototipe akademik memakai data sintetis. Tidak ada private key, rekening bank, atau identitas mahasiswa riil yang disimpan.",
            "info",
            "Catatan"
          ),
          div("row", submitButton, ctx.state.session ? null : span("muted small", "Sesi disimpan hanya di browser ini."))
        ),
        div(
          "row",
          button("Buka portal audit publik", {
            variant: "ghost",
            icon: "search",
            onClick: () => ctx.navigate("#/audit"),
          })
        ),
        p(
          "Panduan: 1) UKM mengajukan proposal → 2) Kemahasiswaan menyetujui & mencatat transfer → 3) UKM mengunggah nota belanja & LPJ → 4) Kemahasiswaan menyahkan on-chain → 5) Auditor memverifikasi hash di portal Musker.",
          "small muted"
        )
      ])
    )
  );
}
