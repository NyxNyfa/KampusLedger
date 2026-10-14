/**
 * Helper DOM & komponen UI ringan (tanpa framework).
 */
import {
  ellipsizeMiddle,
  formatBytes,
  formatDate,
  formatDateTime,
  formatIdr,
  formatNumber,
} from "../shared/money.js";
import {
  STATUS_HINT,
  STATUS_LABEL,
  STATUS_ORDER,
  statusTone,
  stepIndex,
} from "../shared/workflow.js";

export {
  ellipsizeMiddle,
  formatBytes,
  formatDate,
  formatDateTime,
  formatIdr,
  formatNumber,
};

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "value") node.value = value;
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const div = (cls = "", ...children) => el("div", { class: cls }, children);
export const span = (cls = "", ...children) => el("span", { class: cls }, children);
export const section = (cls = "", ...children) => el("section", { class: cls }, children);
export const h = (level, text, cls = "") =>
  el(`h${level}`, { class: cls, text: String(text ?? "") });
export const p = (text, cls = "") => el("p", { class: cls, text: String(text ?? "") });
export const strong = (text, cls = "") => el("strong", { class: cls, text: String(text ?? "") });

export function icon(name, size = 18) {
  const paths = {
    check: "M20 6 9 17l-5-5",
    x: "M18 6 6 18M6 6l12 12",
    clock: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    upload: "M12 16V4m0 0L8 8m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
    search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.3-4.3",
    link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
    shield: "M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3z",
    doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
    wallet: "M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm3-4h12v4",
    ai: "M12 3v3m0 12v3M3 12h3m12 0h3M6.3 6.3l2.1 2.1m7.2 7.2 2.1 2.1m0-11.4-2.1 2.1M8.4 15.6l-2.1 2.1",
    audit: "M9 12l2 2 4-4M4 5h16v14H4z",
    refresh: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5",
    copy: "M9 9h10v10H9zM5 15V5h10",
    alert: "M12 9v4m0 4h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    image: "M3 5h18v14H3zm4 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm14 8-6-6-5 5-2-2-3 3",
    coins: "M8 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10m8 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8a8 8 0 0 1 16 0",
    download: "M12 4v12m0 0 4-4m-4 4-4-4M4 20h16",
  };
  const path = paths[name] || paths.doc;
  const svg = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    path.startsWith("<") ? path : `<path d="${path}"/>`
  }</svg>`;
  return el("span", { class: "icon", html: svg });
}

export function card(title, ...children) {
  return div(
    "card",
    title ? el("header", { class: "card-head" }, [h(3, title, "card-title")]) : null,
    div("card-body", ...children)
  );
}

export function button(label, options = {}) {
  const node = el(
    "button",
    {
      class: `btn btn-${options.variant || "primary"}`,
      type: options.type || "button",
      disabled: options.disabled,
    },
    [options.icon ? icon(options.icon, 16) : null, span('', label)]
  );
  if (options.onClick) node.addEventListener("click", options.onClick);
  node.disabled = Boolean(options.disabled);
  return node;
}

export function badge(text, tone = "neutral") {
  return span(`badge badge-${tone}`, text);
}

export function statusBadge(status) {
  return badge(STATUS_LABEL[status] || status, statusTone(status));
}

export function statusStepper(status) {
  const active = stepIndex(status);
  const steps = [
    { key: STATUS_ORDER[0], label: "Draf" },
    { key: STATUS_ORDER[1], label: "Diajukan" },
    { key: STATUS_ORDER[2], label: "Disetujui" },
    { key: STATUS_ORDER[3], label: "Dana Cair" },
    { key: STATUS_ORDER[4], label: "LPJ" },
    { key: STATUS_ORDER[5], label: "Sah On-Chain" },
  ];
  const rejected = status === "REVISION_REQUESTED";
  return div(
    "stepper",
    ...steps.map((step, index) => {
      const state = index < active ? "done" : index === active ? "current" : "todo";
      return div(
        `step step-${state}${rejected && index === 1 ? " step-warn" : ""}`,
        span("step-dot", index < active ? icon("check", 12) : String(index + 1)),
        span("", step.label)
      );
    })
  );
}

export function statusHint(status) {
  return p(STATUS_HINT[status] || "", "muted small");
}

export function progress(value, tone = "primary") {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  return div(
    "progress",
    el("div", { class: `progress-bar progress-${tone}`, style: `width:${percent}%` })
  );
}

/** Kartu daftar yang dapat diklik; navigasi ditangani listener kontainer. */
export function navCard(href, ...children) {
  const node = div("activity-item", ...children);
  node.dataset.href = href;
  return node;
}

/** Pasang delegasi klik: setiap .activity-item[data-href] memicu onNavigate. */
export function delegateNav(container, onNavigate) {
  container.addEventListener("click", (event) => {
    const item = event.target.closest(".activity-item");
    const href = item?.dataset?.href;
    if (href) onNavigate(href);
  });
}

export function dataTable(columns, rows) {
  const body = rows.length
    ? rows.map((row) =>
        el(
          "tr",
          {},
          columns.map((column) =>
            el("td", { class: column.numeric ? "table-num" : "" }, [
              column.emphasis && row.emphasis !== false ? strong(String(row[column.key] ?? "n/a")) : String(row[column.key] ?? "n/a"),
            ])
          )
        )
      )
    : [el("tr", {}, [el("td", { class: "muted", colspan: String(columns.length), text: "Belum ada data." })])];
  return el(
    "table",
    { class: "table" },
    [
      el(
        "thead",
        {},
        [
          el(
            "tr",
            {},
            columns.map((column) => el("th", { text: column.label, class: column.numeric ? "table-num" : "" }))
          ),
        ]
      ),
      el("tbody", {}, body),
    ]
  );
}

export function keyValue(rows) {
  return div(
    "kv",
    ...rows.map(([label, value, mono]) =>
      div(
        "kv-row",
        span("kv-key", label),
        span(mono ? "kv-value mono" : "kv-value", value === null || value === undefined || value === "" ? "—" : String(value))
      )
    )
  );
}

export function toast(message, tone = "info", timeout = 4000) {
  let container = document.querySelector(".toasts");
  if (!container) {
    container = div("toasts");
    document.body.append(container);
  }
  const node = div(
    `toast toast-${tone}`,
    icon(tone === "error" ? "alert" : tone === "success" ? "check" : "doc", 16),
    span('', String(message))
  );
  container.append(node);
  setTimeout(() => {
    node.classList.add("toast-out");
    setTimeout(() => node.remove(), 300);
  }, timeout);
  return node;
}

export function alertBox(message, tone = "info", title) {
  return div(
    `alert alert-${tone}`,
    icon(tone === "danger" || tone === "error" ? "alert" : tone === "success" ? "check" : "doc", 18),
    div("", title ? strong(`${title} `) : null, span("", String(message)))
  );
}

export function emptyState(title, message, actionLabel, onAction) {
  return div(
    "empty",
    icon("search", 28),
    h(3, title),
    p(message, "muted"),
    actionLabel ? button(actionLabel, { variant: "secondary", onClick: onAction }) : null
  );
}

export function fileDrop({ accept = "", label = "Pilih berkas", hint = "", onChange }) {
  const input = el("input", {
    type: "file",
    accept,
    class: "file-input",
    style: "display:none",
  });
  const name = span("muted small drop-filename", hint);
  const zone = div(
    "drop",
    icon("upload", 22),
    div("drop-text", span("drop-title", "Klik atau tarik berkas ke sini"), name),
    button(label, {
      variant: "secondary",
      onClick: (event) => {
        event.stopPropagation();
        input.click();
      },
    })
  );
  zone.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) {
      name.textContent = `${file.name} · ${formatBytes(file.size)}`;
      onChange?.(file);
    }
  });
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("drop-active");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("drop-active"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("drop-active");
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      name.textContent = `${file.name} · ${formatBytes(file.size)}`;
      onChange?.(file);
    }
  });
  zone.append(input);
  return zone;
}

export function modal({ title, body, confirmLabel = "Lanjutkan", cancelLabel = "Batal", tone = "primary", onConfirm, onCancel }) {
  const overlay = div("modal-overlay");
  const confirmButton = button(confirmLabel, {
    variant: tone,
    onClick: () => {
      overlay.remove();
      onConfirm?.();
    },
  });
  const bodyChildren = Array.isArray(body) ? body : [body];
  const dialog = div(
    "modal",
    el("header", { class: "modal-head" }, [h(3, title)]),
    div("modal-body", ...bodyChildren),
    div(
      "modal-foot",
      button(cancelLabel, {
        variant: "ghost",
        onClick: () => {
          overlay.remove();
          onCancel?.();
        },
      }),
      confirmButton
    )
  );
  overlay.append(dialog);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      overlay.remove();
      onCancel?.();
    }
  });
  document.body.append(overlay);
  return { overlay, dialog, confirmButton };
}

export function copyable(text, label = "Salin") {
  return button(`${label}`, {
    variant: "ghost",
    icon: "copy",
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast("Tersalin ke clipboard", "success", 2000);
      } catch {
        toast("Clipboard tidak tersedia di browser ini", "error");
      }
    },
  });
}

export function linkOut(href, label) {
  const node = el("a", { class: "btn btn-ghost", href, target: "_blank", rel: "noreferrer noopener" }, [
    icon("link", 16),
    span("", label),
  ]);
  return node;
}

export function hashChip(hash, { label = "SHA-256", copy = true } = {}) {
  return div(
    "hash-chip",
    span("hash-label", label),
    span("mono small", ellipsizeMiddle(hash, 14, 10)),
    copy ? copyable(hash) : null
  );}

export function spinner(text = "Memproses…") {
  return div("spinner-row", span("spinner"), span("muted", text));
}

export function requireNumber(node, fallback = 0) {
  const value = Number(node?.value ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}
