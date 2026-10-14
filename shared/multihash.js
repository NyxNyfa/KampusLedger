/**
 * Multihash / IPFS CID helpers.
 *
 * CIDv1, codec "raw" (0x55), multihash sha2-256 (0x12, 32 byte),
 * base32 lowercase tanpa padding -> contoh: bafkrei...
 *
 * Bentuk ini deterministik sehingga hash yang dihitung ulang di browser
 * (portal audit Musker) identik dengan yang disimpan di server.
 */

const B32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

/** @param {Uint8Array} bytes @returns {string} base32 lowercase tanpa padding */
export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** @param {string} text base32 lowercase tanpa padding @returns {Uint8Array} */
export function base32Decode(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of String(text).toLowerCase()) {
    const index = B32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error(`karakter base32 tidak valid: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** @param {string} hex @returns {Uint8Array} */
export function hexToBytes(hex) {
  const clean = String(hex).replace(/^0x/, "").toLowerCase();
  if (clean.length % 2 !== 0) throw new Error("hex dengan panjang ganjil");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** @param {Uint8Array} bytes @returns {string} */
export function bytesToHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

// CIDv1: varint(version=1) + varint(codec=raw 0x55) + multihash(sha2-256, 32B)
const CIDV1_VERSION = 0x01;
const RAW_CODEC = 0x55;
const SHA2_256_CODE = 0x12;
const DIGEST_LENGTH = 0x20;

/**
 * Bangun CIDv1 raw dari 32 byte SHA-256.
 * @param {Uint8Array|string} digest 32 byte hash atau hex string
 * @returns {string} contoh "bafkrei..."
 */
export function sha256ToCid(digest) {
  const bytes = typeof digest === "string" ? hexToBytes(digest) : digest;
  if (bytes.length !== 32) {
    throw new Error(`sha256 harus 32 byte, diterima ${bytes.length}`);
  }
  const prefix = Uint8Array.from([CIDV1_VERSION, RAW_CODEC, SHA2_256_CODE, DIGEST_LENGTH]);
  const full = new Uint8Array(prefix.length + 32);
  full.set(prefix, 0);
  full.set(bytes, prefix.length);
  return `b${base32Encode(full)}`;
}

/**
 * Validasi string CID dan ekstrak ulang digest-nya.
 * @param {string} cid
 * @returns {{digestHex: string, codec: number, hashCode: number}}
 */
export function cidToSha256(cid) {
  const text = String(cid).trim();
  if (!/^b[a-z2-7]{40,}$/i.test(text)) {
    throw new Error("CID harus string base32 dengan awalan multibase 'b'");
  }
  const bytes = base32Decode(text.slice(1));
  if (bytes.length < 5) throw new Error("CID terlalu pendek");
  const [version, codec, hashCode, length] = bytes;
  if (version !== CIDV1_VERSION) throw new Error("hanya CIDv1 yang didukung");
  if (codec !== RAW_CODEC) throw new Error("hanya codec raw (0x55) yang didukung");
  if (hashCode !== SHA2_256_CODE || length !== 32) {
    throw new Error("CID harus berisi multihash sha2-256 32 byte");
  }
  if (bytes.length !== 36) throw new Error("panjang CID tidak sesuai");
  return { digestHex: bytesToHex(bytes.slice(4)), codec, hashCode };
}

/** Normalisasi masukan pengguna: terima CID, hex, atau base58. */
export function normalizeDigestInput(text) {
  const clean = String(text).trim();
  if (!clean) return null;
  if (/^b[a-z2-7]{20,}$/i.test(clean)) {
    try {
      return cidToSha256(clean).digestHex;
    } catch {
      return null;
    }
  }
  if (/^[0-9a-f]{64}$/i.test(clean)) return clean.toLowerCase();
  if (/^[1-9A-HJ-NP-Za-km-z]{40,}$/.test(clean)) {
    // base58 (mis. pubkey) bukan digest dokumen
    return null;
  }
  return null;
}
