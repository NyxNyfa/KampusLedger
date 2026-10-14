/**
 * Kerangka aplikasi: sesi, router hash, shell (topbar + tabbar), dan
 * pemuatan view per peran.
 */
import { api, getSession } from "./lib/api.js";
import * as ui from "./lib/ui.js";
import { el, div, h, p, icon, span, badge, button, toast } from "./lib/ui.js";
import { renderLogin } from "./views/login.js";
import { renderUkmList, renderUkmDetail } from "./views/ukm.js";
import { renderKemaList, renderKemaDetail } from "./views/kemas.js";
import { renderAudit, renderAuditDetail } from "./views/audit.js";

const app = document.getElementById("app");

const state = {
  session: getSession(),
  config: null,
  activities: [],
  nav: [],
};

const NAV = {
  ukm: [
    { href: "#/ukm", label: "Kegiatan Saya", icon: "doc" },
    { href: "#/ukm?tab=draf", label: "Draf & Ajuan", icon: "upload" },
  ],
  kemahasiswaan: [
    { href: "#/kemahasiswaan", label: "Kotak Masuk", icon: "shield" },
    { href: "#/kemahasiswaan?tab=arsip", label: "Arsip Notarisasi", icon: "audit" },
  ],
  auditor: [
    { href: "#/audit", label: "Portal Audit", icon: "search" },
    { href: "#/audit/arsip", label: "Arsip Publik", icon: "link" },
  ],
};

function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [path, queryString] = hash.split("?");
  const parts = path.split("/").filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(queryString || ""));
  return { parts, query };
}

async function loadConfig() {
  if (!state.config) {
    try {
      state.config = (await api.config()).config;
    } catch {
      state.config = null;
    }
  }
  return state.config;
}

function modeBadge() {
  const mode = state.config?.ledgerMode;
  if (mode === "devnet") {
    return span("mode-pill mode-devnet", icon("link", 12), "Solana Devnet");
  }
  return span("mode-pill mode-simulation", icon("shield", 12), "Ledger Simulasi");
}

function renderShell() {
  app.replaceChildren();

  const topbar = el("header", { class: "topbar" }, [
    el(
      "a",
      { class: "brand", href: "#/" },
      [
        span("brand-mark", icon("shield", 18)),
        div("", span("", "KampusLedger"), span("small muted", "Notarasi LPJ ormawa · Solana Devnet")),
      ]
    ),
    div("grow"),
    modeBadge(),
    state.session
      ? button("Keluar", {
          variant: "ghost",
          onClick: () => {
            api.logout();
            state.session = null;
            toast("Anda keluar dari sesi", "info");
            render();
          },
        })
      : button("Masuk", { variant: "secondary", onClick: () => (location.hash = "#/masuk") }),
  ]);

  const tabs = state.session ? NAV[state.session.role] || [] : [{ href: "#/audit", label: "Portal Audit", icon: "search" }];
  const activeHref = tabs.find((tab) => location.hash.startsWith(tab.href.split("?")[0]))?.href;
  const tabbar = el(
    "nav",
    { class: "tabbar" },
    tabs.map((tab) =>
      el(
        "a",
        {
          class: `tab${tab.href === activeHref ? " active" : ""}`,
          href: tab.href,
        },
        [icon(tab.icon, 20), span("tab-label", tab.label)]
      )
    )
  );

  app.append(div("app-shell", topbar, tabbar, el("main", { id: "view" })));
}

function redirect(hash) {
  if (location.hash === hash) {
    render();
  } else {
    location.hash = hash;
  }
}

async function render() {
  await loadConfig();
  const { parts, query } = parseRoute();
  const role = state.session?.role;

  // Guard peran
  if ((parts[0] === "ukm" || parts[0] === "kemahasiswaan") && role !== parts[0]) {
    renderShell();
    const guard = document.getElementById("view");
    guard.append(ui.card("Peran tidak sesuai", p("Silakan masuk dengan peran yang benar untuk melanjutkan.", "muted"), button("Ke halaman masuk", { onClick: () => (location.hash = "#/masuk") })));
    return;
  }
  if (!role && parts[0] !== "audit" && parts[0] !== "masuk") {
    renderShell();
    location.hash = "#/audit";
    return;
  }

  renderShell();
  const view = document.getElementById("view");
  view.className = "view";

  const ctx = { state, navigate: redirect, refresh: render, query };

  try {
    switch (parts[0]) {
      case "masuk":
        renderLogin(view, ctx);
        break;
      case "ukm":
        if (parts[1]) await renderUkmDetail(view, ctx, parts[1]);
        else renderUkmList(view, ctx);
        break;
      case "kemahasiswaan":
        if (parts[1]) await renderKemaDetail(view, ctx, parts[1]);
        else renderKemaList(view, ctx);
        break;
      case "audit":
        if (parts[1]) await renderAuditDetail(view, ctx, parts[1]);
        else renderAudit(view, ctx);
        break;
      default:
        if (!role) redirect("#/audit");
        else redirect(`#/${role === "ukm" ? "ukm" : role === "kemahasiswaan" ? "kemahasiswaan" : "audit"}`);
    }
  } catch (error) {
    console.error(error);
    view.append(ui.alertBox(error.message || "Terjadi kesalahan tak terduga", "danger"));
  }
}

// Halaman tentang (ringkas, dipakai dari footer)
export function renderAbout(target) {
  target.replaceChildren(
    ui.card(
      "Tentang KampusLedger (MVP Modul 1)",
      p(
        "Platform notarasi integritas dokumen LPJ ormawa. Berkas & data pribadi disimpan off-chain; hanya hash SHA-256, CID, nominal, dan penanggung jawab yang dicatat di Solana Devnet.",
        "muted small"
      ),
      h(4, "Peran"),
      ...Object.entries({
        "UKM (Bendahara/Ketua)": "Mengajukan proposal, mengunggah nota belanja, mengirim LPJ final.",
        Kemahasiswaan: "Menyetujui/menolak, mencatat bukti transfer, menandatangani notarisasi on-chain.",
        "Auditor / Publik": "Mencari dokumen LPJ & memverifikasi integritas hash secara independen.",
      }).map(([title, desc]) => div("check", [icon("user", 16), div("", strong(title), p(desc, "small muted"))])),
      h(4, "Catatan prototipe"),
      p(
        "Data demo sintetis, tanpa identitas atau rekening riil. Hashing dokumen berjalan 100% di browser; program Solana tersedia di folder contracts/ untuk dideploy ke Devnet.",
        "small muted"
      ),
      div("row-end", button("Tutup", { variant: "ghost", onClick: () => history.back() }))
    )
  );
}

window.addEventListener("hashchange", () => {
  // Tutup semua modal saat berpindah halaman.
  for (const overlay of document.querySelectorAll(".modal-overlay")) overlay.remove();
  render();
});

// Sinkronkan sesi aplikasi ketika modul API mengubahnya (login/logout).
window.addEventListener("kampusledger:session", () => {
  state.session = getSession();
  if (state.session && ["ukm", "kemahasiswaan", "auditor"].includes(state.session.role)) {
    const home = `#/${state.session.role}`;
    if (!location.hash.startsWith(home)) redirect(home);
  } else {
    redirect("#/audit");
  }
});

window.addEventListener("DOMContentLoaded", () => {
  if (!location.hash) location.hash = getSession() ? `#/${getSession().role}` : "#/audit";
  render();
});

if (document.readyState !== "loading") {
  if (!location.hash) location.hash = getSession() ? `#/${getSession().role}` : "#/audit";
  render();
}

// expose untuk debug/pengujian
window.__kampusledger = { state, render, api, ui };
