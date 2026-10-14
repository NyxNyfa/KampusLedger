/**
 * Klien HTTP KampusLedger (fetch + JSON base64 untuk unggahan berkas).
 */

const TOKEN_KEY = "kampusledger.session";
let token = sessionStorage.getItem(TOKEN_KEY) || "";
let session = JSON.parse(sessionStorage.getItem("kampusledger.who") || "null");

export function getToken() {
  return token;
}

export function getSession() {
  return session;
}

export function onSessionChange(listener) {
  const handler = () => listener(session);
  window.addEventListener("kampusledger:session", handler);
  return () => window.removeEventListener("kampusledger:session", handler);
}

function persistSession(next) {
  session = next;
  if (next) {
    sessionStorage.setItem("kampusledger.who", JSON.stringify(next));
  } else {
    sessionStorage.removeItem("kampusledger.who");
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

async function request(method, path, body) {
  const headers = {};
  if (token) headers["x-session-token"] = token;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = { ok: false, error: { code: "BAD_RESPONSE", message: `HTTP ${response.status}` } };
  }
  if (response.status === 401 && payload?.error?.code === "NO_SESSION") {
    // sesi server hilang (mis. server dinyalakan ulang) -> minta masuk lagi
    logout();
    if (!location.hash.startsWith("#/masuk")) location.hash = "#/masuk";
    throw new Error("Sesi berakhir, silakan masuk kembali.");
  }
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error?.message || `Permintaan gagal (${response.status})`);
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.details = payload?.error || {};
    throw error;
  }
  return payload;
}

/** Baca File menjadi payload base64 siap unggah. */
export function fileToPayload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Berkas tidak dapat dibaca"));
    reader.onload = () => {
      const base64 = String(reader.result).split(",")[1] || "";
      resolve({ name: file.name, mime: file.type, size: file.size, dataBase64: base64 });
    };
    reader.readAsDataURL(file);
  });
}

export function readFileBytes(file) {
  return file.arrayBuffer().then((buffer) => new Uint8Array(buffer));
}

export const api = {
  login(role, name) {
    return request("POST", "/api/session", { role, name }).then((payload) => {
      token = payload.token;
      sessionStorage.setItem(TOKEN_KEY, token);
      persistSession(payload.session);
      window.dispatchEvent(new CustomEvent("kampusledger:session"));
      return payload.session;
    });
  },

  logout() {
    token = "";
    persistSession(null);
    window.dispatchEvent(new CustomEvent("kampusledger:session"));
  },

  config: () => request("GET", "/api/config"),
  reference: () => request("GET", "/api/reference"),

  activities(params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== "")
    );
    return request("GET", `/api/activities?${query.toString()}`);
  },

  activity: (id) => request("GET", `/api/activities/${encodeURIComponent(id)}`),

  createActivity(payload) {
    return request("POST", "/api/activities", payload);
  },

  uploadProposal(id, payload) {
    return request("POST", `/api/activities/${encodeURIComponent(id)}/proposal`, payload);
  },

  submitActivity: (id) => request("POST", `/api/activities/${encodeURIComponent(id)}/submit`, {}),

  decide(id, action, note) {
    return request("POST", `/api/activities/${encodeURIComponent(id)}/decision`, { action, note });
  },

  recordDisbursement(id, payload) {
    return request("POST", `/api/activities/${encodeURIComponent(id)}/disbursement`, payload);
  },

  uploadReceipt(id, payload) {
    return request("POST", `/api/activities/${encodeURIComponent(id)}/receipts`, payload);
  },

  adjustReceipt(id, receiptId, ocr) {
    return request(
      "PATCH",
      `/api/activities/${encodeURIComponent(id)}/receipts/${encodeURIComponent(receiptId)}`,
      { ocr }
    );
  },

  submitLpj(id, payload) {
    return request("POST", `/api/activities/${encodeURIComponent(id)}/lpj`, payload);
  },

  notarize: (id) =>
    request("POST", `/api/activities/${encodeURIComponent(id)}/notarize`, {}),

  auditRecord: (id) => request("GET", `/api/audit/${encodeURIComponent(id)}`),
  auditRecords: () => request("GET", "/api/audit/records"),
  auditVerify: (activityId, digest) =>
    request("POST", "/api/audit/verify", { activityId, digest }),

  fileUrl: (fileId) => `/api/files/${encodeURIComponent(fileId)}`,
  resetDemo: () => request("POST", "/api/admin/reset", {}),
};

export { request, persistSession };
