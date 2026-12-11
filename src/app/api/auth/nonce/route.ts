import crypto from "node:crypto";
import { apiOk } from "@/lib/api-contract";
import { setNonceCookie } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  const nonce = crypto.randomBytes(16).toString("hex");
  const issuedAt = new Date().toISOString();
  const message = `KampusLedger — Masuk Verifikator Kemahasiswaan\nNonce: ${nonce}\nIssued At: ${issuedAt}`;

  const res = apiOk({ nonce, message });
  setNonceCookie(res, nonce);
  return res;
}
