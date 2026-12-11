import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiError } from "../api-contract";

export const SESSION_COOKIE_NAME = "kl_session";
export const NONCE_COOKIE_NAME = "kl_siws_nonce";

export type UserRole = "admin" | "ormawa" | "keuangan" | "kemahasiswaan";

export interface SessionUser {
  sub: string;
  role: UserRole;
  name: string;
  ormawa?: string;
  unit?: string;
  walletPubkey?: string;
  iat: number;
  exp: number;
}

interface NoncePayload {
  nonce: string;
  iat: number;
  exp: number;
}

const SESSION_TTL_SECONDS = 28800; // 8 jam
const NONCE_TTL_SECONDS = 300; // 5 menit

let cachedSecret: string | null = null;

function getSessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    cachedSecret = process.env.SESSION_SECRET.trim();
    return cachedSecret;
  }

  const secretPath = path.resolve(
    process.cwd(),
    process.env.DATA_DIR || "server/data",
    "session-secret.txt"
  );

  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, "utf8").trim();
      if (saved.length >= 32) {
        cachedSecret = saved;
        return cachedSecret;
      }
    }
  } catch {
    // Abaikan jika gagal membaca; lanjut buat baru
  }

  const generated = crypto.randomBytes(32).toString("hex");
  try {
    const dir = path.dirname(secretPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(secretPath, generated, "utf8");
  } catch {
    // Tetap gunakan secret in-memory jika filesystem read-only
  }
  cachedSecret = generated;
  return cachedSecret;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf.toString("base64url");
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

export function signToken<T extends object>(payload: T): string {
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken<T extends { exp?: number }>(token: string): T | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(body).toString("utf8")) as T;
    if (
      typeof parsed.exp === "number" &&
      Math.floor(Date.now() / 1000) > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildSessionPayload(
  input: Omit<SessionUser, "iat" | "exp">
): SessionUser {
  const now = Math.floor(Date.now() / 1000);
  return {
    ...input,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
}

export function setSessionCookie(res: NextResponse, user: SessionUser): void {
  const token = signToken(user);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.COOKIE_SECURE === "true",
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.COOKIE_SECURE === "true",
  });
}

export function setNonceCookie(res: NextResponse, nonce: string): void {
  const now = Math.floor(Date.now() / 1000);
  const token = signToken<NoncePayload>({
    nonce,
    iat: now,
    exp: now + NONCE_TTL_SECONDS,
  });
  res.cookies.set(NONCE_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: NONCE_TTL_SECONDS,
    secure: process.env.COOKIE_SECURE === "true",
  });
}

export function clearNonceCookie(res: NextResponse): void {
  res.cookies.set(NONCE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.COOKIE_SECURE === "true",
  });
}

export function verifyNonceCookie(expectedNonce: string): boolean {
  const raw = cookies().get(NONCE_COOKIE_NAME)?.value;
  if (!raw) return false;
  const parsed = verifyToken<NoncePayload>(raw);
  if (!parsed || typeof parsed.nonce !== "string") return false;

  const a = Buffer.from(parsed.nonce, "utf8");
  const b = Buffer.from(expectedNonce, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getServerSession(): SessionUser | null {
  const raw = cookies().get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const parsed = verifyToken<SessionUser>(raw);
  if (!parsed || !parsed.role || !parsed.sub) return null;
  return parsed;
}

export function requireApiRole(
  allowedRoles: UserRole[]
): { session: SessionUser; errorResponse?: never } | { session?: never; errorResponse: NextResponse } {
  const session = getServerSession();
  if (!session) {
    return {
      errorResponse: apiError(
        "UNAUTHORIZED",
        "Sesi login tidak ditemukan atau telah berakhir. Silakan masuk kembali.",
        401
      ),
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      errorResponse: apiError(
        "FORBIDDEN",
        `Peran "${session.role}" tidak memiliki izin untuk aksi ini.`,
        403
      ),
    };
  }
  return { session };
}
