import crypto from "node:crypto";
import { UserRole as PrismaUserRole } from "@prisma/client";
import { PublicKey } from "@solana/web3.js";
import { prisma } from "@/lib/db";
import type { UserRole } from "@/lib/auth/session";

export type InstitutionalRole = "admin" | "ormawa" | "keuangan";

export interface VerifiedAccount {
  id: string;
  role: InstitutionalRole;
  email: string;
  name: string;
  organization: string;
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = "sha256";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString("hex");
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || !salt || !expectedHex) {
    return false;
  }

  const candidate = crypto.pbkdf2Sync(
    password,
    salt,
    iterations,
    expectedHex.length / 2,
    PBKDF2_DIGEST
  );
  const expected = Buffer.from(expectedHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function mapPrismaRole(role: PrismaUserRole): UserRole {
  switch (role) {
    case PrismaUserRole.ADMIN:
      return "admin";
    case PrismaUserRole.ORMAWA:
      return "ormawa";
    case PrismaUserRole.KEUANGAN:
      return "keuangan";
    case PrismaUserRole.KEMAHASISWAAN:
      return "kemahasiswaan";
  }
}

export function mapRoleToPrisma(role: InstitutionalRole): PrismaUserRole {
  switch (role) {
    case "admin":
      return PrismaUserRole.ADMIN;
    case "ormawa":
      return PrismaUserRole.ORMAWA;
    case "keuangan":
      return PrismaUserRole.KEUANGAN;
  }
}

export async function verifyInstitutionalCredentials(
  email: string,
  password: string,
  expectedRole?: InstitutionalRole
): Promise<VerifiedAccount | null> {
  const normalized = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalized },
  });
  if (!user || !user.isActive) return null;

  const sessionRole = mapPrismaRole(user.role);
  if (sessionRole === "kemahasiswaan") return null;
  if (expectedRole && sessionRole !== expectedRole) return null;

  if (!verifyPassword(password, user.passwordHash)) {
    return null;
  }

  return {
    id: user.id,
    role: sessionRole,
    email: user.email,
    name: user.name,
    organization: user.organization,
  };
}

// SPKI DER prefix untuk kunci publik Ed25519 (RFC 8410)
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function verifySolanaSignature(
  publicKeyBase58: string,
  message: string,
  signatureBase64: string
): boolean {
  try {
    const pubkeyBytes = new PublicKey(publicKeyBase58).toBytes();
    if (pubkeyBytes.length !== 32) return false;

    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(pubkeyBytes)]);
    const keyObject = crypto.createPublicKey({
      key: spkiDer,
      format: "der",
      type: "spki",
    });

    const sigBytes = Buffer.from(signatureBase64, "base64");
    if (sigBytes.length !== 64) return false;

    return crypto.verify(null, Buffer.from(message, "utf8"), keyObject, sigBytes);
  } catch {
    return false;
  }
}
