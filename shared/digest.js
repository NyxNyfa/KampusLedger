/**
 * SHA-256 universal (browser & Node) - memakai WebCrypto bila tersedia.
 * PRD §6: hashing dokumen di browser < 1 detik untuk berkas <= 25 MB.
 */

const encoder = new TextEncoder();

export async function sha256Bytes(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : encoder.encode(String(bytes));
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", view);
    return new Uint8Array(digest);
  }
  const node = await import("node:crypto");
  return new Uint8Array(node.createHash("sha256").update(Buffer.from(view)).digest());
}

/** @returns {Promise<string>} hex lowercase 64 karakter */
export async function sha256Hex(bytes) {
  const digest = await sha256Bytes(bytes);
  let out = "";
  for (const byte of digest) out += byte.toString(16).padStart(2, "0");
  return out;
}

export function hexFromBytes(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}
