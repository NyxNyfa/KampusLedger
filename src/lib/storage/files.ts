import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FileCategory, StoredFile } from "@prisma/client";
import { prisma } from "@/lib/db";

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIMES: Record<FileCategory, string[]> = {
  PROPOSAL_PDF: ["application/pdf"],
  LPJ_PDF: ["application/pdf"],
  RECEIPT_IMAGE: ["image/jpeg", "image/png", "image/webp"],
  TRANSFER_PROOF: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
};

export function getUploadsRoot(): string {
  const dataDir = process.env.DATA_DIR || "server/data";
  const resolved = path.isAbsolute(dataDir)
    ? path.join(dataDir, "uploads")
    : path.join(process.cwd(), dataDir, "uploads");
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

export class FileValidationError extends Error {
  status: number;
  code: string;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function saveUploadedFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  category: FileCategory;
  uploadedById?: string | null;
}): Promise<StoredFile> {
  const { buffer, originalName, mimeType, category, uploadedById } = params;

  if (!buffer || buffer.length === 0) {
    throw new FileValidationError("VALIDATION_ERROR", "Berkas yang diunggah kosong.", 400);
  }

  const normalizedMime = mimeType.toLowerCase().trim();
  const allowed = ALLOWED_MIMES[category];
  if (!allowed.includes(normalizedMime)) {
    throw new FileValidationError(
      "UNSUPPORTED_MEDIA_TYPE",
      `Tipe berkas "${normalizedMime}" tidak didukung untuk ${category}. Diizinkan: ${allowed.join(", ")}.`,
      415
    );
  }

  const maxBytes = normalizedMime === "application/pdf" ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (buffer.length > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new FileValidationError(
      "PAYLOAD_TOO_LARGE",
      `Ukuran berkas melebihi batas maksimum ${limitMb} MB.`,
      413
    );
  }

  // Basic magic byte check for PDF
  if (normalizedMime === "application/pdf") {
    const header = buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
      throw new FileValidationError(
        "VALIDATION_ERROR",
        "Berkas bukan dokumen PDF yang valid (header %PDF- tidak ditemukan).",
        400
      );
    }
  }

  const sha256Hex = crypto.createHash("sha256").update(buffer).digest("hex");
  const prefix = sha256Hex.slice(0, 2);
  const ext =
    normalizedMime === "application/pdf"
      ? ".pdf"
      : normalizedMime === "image/png"
      ? ".png"
      : normalizedMime === "image/webp"
      ? ".webp"
      : ".jpg";

  const relativePath = `${prefix}/${sha256Hex}${ext}`;
  const uploadsRoot = getUploadsRoot();
  const fullDir = path.join(uploadsRoot, prefix);
  if (!fs.existsSync(fullDir)) {
    fs.mkdirSync(fullDir, { recursive: true });
  }
  const fullPath = path.join(uploadsRoot, relativePath);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buffer);
  }

  const cleanName = path.basename(originalName || `file${ext}`).slice(0, 180);

  return prisma.storedFile.create({
    data: {
      originalName: cleanName,
      mimeType: normalizedMime,
      sizeBytes: buffer.length,
      sha256Hex,
      storagePath: relativePath,
      category,
      uploadedById: uploadedById ?? null,
    },
  });
}

export function readStoredFileBuffer(storagePath: string): Buffer | null {
  const uploadsRoot = getUploadsRoot();
  const fullPath = path.resolve(uploadsRoot, storagePath);
  if (!fullPath.startsWith(path.resolve(uploadsRoot))) {
    return null;
  }
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath);
}

export function decodeBase64Payload(dataUrlOrBase64: string): {
  buffer: Buffer;
  detectedMime: string | null;
} {
  const match = dataUrlOrBase64.match(/^data:([\w/+.-]+);base64,(.+)$/);
  if (match) {
    return {
      detectedMime: match[1].toLowerCase(),
      buffer: Buffer.from(match[2], "base64"),
    };
  }
  return {
    detectedMime: null,
    buffer: Buffer.from(dataUrlOrBase64, "base64"),
  };
}
