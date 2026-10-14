/**
 * Base58 (Bitcoin alphabet) encode/decode - murni, tanpa dependensi.
 * Dipakai untuk menampilkan pubkey Solana dan tanda tangan transaksi.
 */
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE = BigInt(58);
const ZERO = BigInt(0);

function toBigInt(bytes) {
  let value = ZERO;
  for (const byte of bytes) value = value * BigInt(256) + BigInt(byte);
  return value;
}

/** @param {Uint8Array|number[]} bytes @returns {string} */
export function base58Encode(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  if (input.length === 0) return "";
  let value = toBigInt(input);
  let out = "";
  while (value > ZERO) {
    const remainder = Number(value % BASE);
    out = ALPHABET[remainder] + out;
    value = value / BASE;
  }
  // leading zero bytes -> leading '1'
  for (const byte of input) {
    if (byte !== 0) break;
    out = "1" + out;
  }
  return out;
}

/** @param {string} text @returns {Uint8Array} */
export function base58Decode(text) {
  const value = String(text);
  if (value.length === 0) return new Uint8Array(0);
  let acc = ZERO;
  for (const char of value) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error(`karakter base58 tidak valid: ${char}`);
    acc = acc * BASE + BigInt(index);
  }
  const bytes = [];
  while (acc > ZERO) {
    bytes.unshift(Number(acc % BigInt(256)));
    acc = acc / BigInt(256);
  }
  for (const char of value) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

/** Encode 32 byte sebagai string pubkey-style base58. */
export function bytes32ToBase58(bytes) {
  return base58Encode(bytes);
}

/** Decode base58 menjadi 32 byte (dengan validasi panjang). */
export function base58ToBytes32(text) {
  const bytes = base58Decode(text);
  if (bytes.length !== 32) {
    throw new Error(`panjang tidak valid: ${bytes.length} byte (harus 32)`);
  }
  return bytes;
}
