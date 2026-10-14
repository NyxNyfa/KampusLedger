/**
 * Ekstraksi teks dari PDF (browser & Node, tanpa dependensi).
 *
 * Menangani:
 *  - stream terkompresi /FlateDecode (di-inflate via DecompressionStream)
 *  - stream tidak terkompresi
 *  - operator teks Tj, TJ, ', "
 *
 * Hasilnya memberi tahu bila PDF tampak hasil pindai (tanpa teks),
 * sehingga UI dapat meminta pengguna mengunggah PDF berbasis teks.
 */

async function inflate(bytes) {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

function toLatin1(bytes) {
  let out = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return out;
}

/** Temukan semua `stream ... endstream` beserta header objeknya. */
function findStreams(latin1) {
  const streams = [];
  // tempered token: jangan pernah melewati "endobj" agar dict milik objek
  // yang benar (mis. font) tidak ikut tersangkut pada stream konten.
  const pattern = /(\d+)\s+0\s+obj((?:(?!endobj)[\s\S])*?)stream\r?\n?/g;
  let match;
  while ((match = pattern.exec(latin1)) !== null) {
    const dictStart = match.index + match[0].length;
    const endIndex = latin1.indexOf("endstream", dictStart);
    if (endIndex === -1) continue;
    let rawEnd = endIndex;
    const before = latin1.slice(0, endIndex);
    const lastNewline = before.lastIndexOf("\n", endIndex - 1);
    if (lastNewline !== -1) rawEnd = latin1[lastNewline] === "\r" ? lastNewline - 1 : lastNewline;
    streams.push({ dict: match[2], start: dictStart, end: rawEnd, objectNumber: Number(match[1]) });
  }
  return streams;
}

function isDeflate(dict) {
  return /\/Filter\s*(\[[^\]]*\]|\/\w+)/.test(dict) && /FlateDecode/.test(dict);
}

function decodePdfString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const char = raw[i];
    if (char !== "\\") {
      out += char;
      continue;
    }
    const next = raw[i + 1];
    const map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
    if (next in map) {
      out += map[next];
      i += 1;
    } else if (next >= "0" && next <= "7") {
      let octal = next;
      let j = i + 2;
      while (raw[j] >= "0" && raw[j] <= "7" && octal.length < 3) {
        octal += raw[j];
        j += 1;
      }
      out += String.fromCharCode(Number.parseInt(octal, 8));
      i = j - 1;
    } else if (next === "\n") {
      i += 1;
    } else if (next === "\r") {
      i += 2;
    } else {
      out += next;
      i += 1;
    }
  }
  return out;
}

/**
 * Ekstrak teks yang ditampilkan dari sebuah content stream.
 *
 * Pemindai kecil yang sadar konteks string PDF:
 *  - "(teks) Tj" / "[ (...) ] TJ" / "'" / '"' menghasilkan teks
 *  - T*, Td, TD, ET, BT menjadi pemisah baris
 */
function textFromContent(content) {
  let out = "";
  let pendingBreak = false;
  let i = 0;
  const isSpace = (c) => c === " " || c === "\n" || c === "\r" || c === "\t";

  const readString = (start) => {
    let j = start + 1;
    let depth = 1;
    let raw = "";
    while (j < content.length) {
      const c = content[j];
      if (c === "\\") {
        raw += c + (content[j + 1] ?? "");
        j += 2;
        continue;
      }
      if (c === "(") {
        depth += 1;
        raw += c;
        j += 1;
        continue;
      }
      if (c === ")") {
        depth -= 1;
        if (depth === 0) return { raw, end: j + 1 };
        raw += c;
        j += 1;
        continue;
      }
      raw += c;
      j += 1;
    }
    return { raw, end: j };
  };

  while (i < content.length) {
    const ch = content[i];

    if (ch === "(") {
      const { raw, end } = readString(i);
      let k = end;
      while (k < content.length && isSpace(content[k])) k += 1;
      let op = "";
      for (const candidate of ["TJ", "Tj", "'", '"']) {
        if (content.startsWith(candidate, k)) {
          op = candidate;
          break;
        }
      }
      if (op) {
        if (pendingBreak) {
          out += "\n";
          pendingBreak = false;
        }
        out += decodePdfString(raw);
        if (op === "'" || op === '"') out += "\n";
        i = k + op.length;
        continue;
      }
      i = end;
      continue;
    }

    if (ch === "T" && (content[i + 1] === "*" || content[i + 1] === "d" || content[i + 1] === "D")) {
      pendingBreak = true;
      i += 2;
      continue;
    }
    if (ch === "E" && content[i + 1] === "T") {
      pendingBreak = true;
      i += 2;
      continue;
    }
    if (ch === "B" && content[i + 1] === "T") {
      pendingBreak = false;
      i += 2;
      continue;
    }
    i += 1;
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * @param {Uint8Array|ArrayBuffer} pdfBytes
 * @returns {Promise<{text: string, pageMarkers: number, bytes: number,
 *   compressedStreams: number, rawStreams: number, encrypted: boolean}>}
 */
export async function extractPdfText(pdfBytes) {
  const bytes = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const latin1 = toLatin1(bytes);
  const encrypted = /\/Encrypt\b/.test(latin1);
  const streams = findStreams(latin1);
  let compressed = 0;
  let raw = 0;
  const chunks = [];

  for (const stream of streams) {
    const slice = bytes.subarray(stream.start, stream.end);
    if (slice.length === 0) continue;
    if (isDeflate(stream.dict)) {
      const inflated = await inflate(slice);
      if (inflated) {
        compressed += 1;
        chunks.push(textFromContent(toLatin1(inflated)));
        continue;
      }
      raw += 1;
      continue;
    }
    if (/\/Subtype\s*\/(Image|Type1C|TrueType|CIDFontType0C|Type1)/.test(stream.dict)) continue;
    const text = toLatin1(slice);
    if (/BT[\s\S]*ET/.test(text)) {
      raw += 1;
      chunks.push(textFromContent(text));
    }
  }

  const text = chunks.join("\n");
  return {
    text,
    pageMarkers: (latin1.match(/\/Type\s*\/Page[^s]/g) || []).length,
    bytes: bytes.length,
    compressedStreams: compressed,
    rawStreams: raw,
    encrypted,
  };
}
