/**
 * Generator PNG (tanpa dependensi, jalan di browser & Node).
 * Dipakai untuk membuat foto nota sintetis pada data demo/uji.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  const mod = 65521;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % mod;
    b = (b + a) % mod;
  }
  return ((b << 16) | a) >>> 0;
}

function u32be(value) {
  return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

function chunk(type, data) {
  const typeBytes = new TextEncoder().encode(type);
  const body = new Uint8Array(typeBytes.length + data.length);
  body.set(typeBytes, 0);
  body.set(data, typeBytes.length);
  const crc = crc32(body);
  return new Uint8Array([...u32be(data.length), ...body, ...u32be(crc)]);
}

/** zlib stream "stored" (tanpa kompresi) - cukup untuk PNG kecil. */
function zlibStore(raw) {
  const header = new Uint8Array([0x78, 0x01]);
  const trailer = u32be(adler32(raw));
  const blocks = [];
  const maxBlock = 0xffff;
  for (let offset = 0; offset < raw.length; offset += maxBlock) {
    const slice = raw.subarray(offset, offset + maxBlock);
    const isLast = offset + maxBlock >= raw.length;
    const blockHeader = new Uint8Array(5);
    blockHeader[0] = isLast ? 1 : 0;
    blockHeader[1] = slice.length & 0xff;
    blockHeader[2] = (slice.length >> 8) & 0xff;
    blockHeader[3] = ~blockHeader[1] & 0xff;
    blockHeader[4] = ~blockHeader[2] & 0xff;
    blocks.push(blockHeader, slice);
  }
  return new Uint8Array([
    ...header,
    ...blocks.flatMap((b) => [...b]),
    ...trailer,
  ]);
}

/**
 * @param {number} width @param {number} height
 * @param {(x: number, y: number) => [number, number, number]} paint
 * @returns {Uint8Array} berkas PNG
 */
export function makePng(width, height, paint) {
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = new Uint8Array(1 + width * 3);
    row[0] = 0; // filter: none
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      row[1 + x * 3] = r & 0xff;
      row[2 + x * 3] = g & 0xff;
      row[3 + x * 3] = b & 0xff;
    }
    rows.push(row);
  }
  const raw = new Uint8Array(rows.reduce((sum, row) => sum + row.length, 0));
  let offset = 0;
  for (const row of rows) {
    raw.set(row, offset);
    offset += row.length;
  }

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor
  return new Uint8Array([
    ...signature,
    ...chunk("IHDR", ihdr),
    ...chunk("IDAT", zlibStore(raw)),
    ...chunk("IEND", new Uint8Array(0)),
  ]);
}

/** Nota sintetis sederhana: latar kertas, header, serta baris item gelap. */
export function makeReceiptPng({ width = 520, height = 760, rows = 9 } = {}) {
  return makePng(width, height, (x, y) => {
    const insideCard = x > 30 && x < width - 30 && y > 20 && y < height - 20;
    if (!insideCard) return [232, 234, 240];
    // header
    if (y > 40 && y < 96) return [32, 46, 84];
    if (y > 120 && y < 140) return [221, 226, 238];
    if (y > 150 && y < 168) return [221, 226, 238];
    // baris item
    for (let i = 0; i < rows; i += 1) {
      const top = 190 + i * 46;
      if (y > top && y < top + 26 && x > 60) return [46, 52, 68];
    }
    return [255, 255, 255];
  });
}
