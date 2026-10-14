/**
 * Kualitas gambar & penyamaran PII (PRD §5.1 & §8.1).
 * Berjalan penuh di browser - gambar tidak pernah dikirim ke pihak ketiga.
 */

/** Muat berkas gambar ke canvas (dengan batas ukuran demi peforma). */
export async function imageToCanvas(file, maxSide = 720) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/**
 * Deteksi bukur (varians Laplacian), resolusi, dan pencahayaan.
 * @returns {Promise<{width:number,height:number,sharpness:number,brightness:number,
 *   verdict:"good"|"warning"|"bad", warnings:string[]}>}
 */
export async function analyzeImageQuality(file) {
  const canvas = await imageToCanvas(file);
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;

  const gray = new Float32Array(width * height);
  let sum = 0;
  for (let i = 0; i < width * height; i += 1) {
    const value = (pixels[i * 4] * 299 + pixels[i * 4 + 1] * 587 + pixels[i * 4 + 2] * 114) / 1000;
    gray[i] = value;
    sum += value;
  }
  const brightness = sum / (width * height);

  // varians Laplacian 4-tetangga sebagai ukuran ketajaman
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const lap =
        4 * gray[index] -
        gray[index - 1] -
        gray[index + 1] -
        gray[index - width] -
        gray[index + width];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }
  const mean = lapSum / Math.max(1, count);
  const sharpness = lapSqSum / Math.max(1, count) - mean * mean;

  const warnings = [];
  let verdict = "good";
  if (sharpness < 40) {
    verdict = "bad";
    warnings.push("Gambar terlalu bukur (fokus tajam tidak terdeteksi). Hasil ekstraksi berisiko keliru.");
  } else if (sharpness < 160) {
    verdict = "warning";
    warnings.push("Gambar sedikit bukur. Periksa hasil ekstraksi sebelum disimpan.");
  }
  if (Math.max(width, height) < 300) {
    warnings.push("Resolusi rendah. Unggah ulang foto dengan pencahayaan lebih baik.");
    if (verdict === "good") verdict = "warning";
  }
  if (brightness < 55) {
    warnings.push("Foto terlalu gelap untuk dibaca mesin.");
    if (verdict === "good") verdict = "warning";
  }
  if (brightness > 240) {
    warnings.push("Foto terlalu terang (overexposed).");
    if (verdict === "good") verdict = "warning";
  }

  return {
    width,
    height,
    sharpness: Math.round(sharpness),
    brightness: Math.round(brightness),
    verdict,
    warnings,
  };
}

const PII_WORD_RULES = [
  { type: "rekening", label: "Nomor rekening", test: /\d{9,}/ },
  { type: "telepon", label: "Nomor telepon", test: /(?:\+?62|0)8\d{7,}/ },
  { type: "nik", label: "NIK/KTP", test: /\d{16}/ },
  { type: "email", label: "Email", test: /[\w.%-]+@[\w.-]+\.[a-z]{2,}/i },
  { type: "nim", label: "NIM", test: /(?:nim|npm|nidn)\D*\d{6,}/i },
];

/**
 * Samarkan kata yang memuat data pribadi dengan kotak hitam.
 * @param {HTMLCanvasElement} canvas kanvas berisi gambar nota (skala asli)
 * @param {Array<{text:string, bbox:{x0:number,y0:number,x1:number,y1:number}}>} words
 * @returns {{redactedCount:number, types:string[]}}
 */
export function redactPiiOnCanvas(canvas, words) {
  const ctx = canvas.getContext("2d");
  const scaleX = canvas.width / (words?._imageWidth || canvas.width);
  const scaleY = canvas.height / (words?._imageHeight || canvas.height);
  const types = new Set();
  let redactedCount = 0;
  for (const word of words || []) {
    if (!word?.text) continue;
    for (const rule of PII_WORD_RULES) {
      if (rule.test.test(word.text)) {
        const { x0, y0, x1, y1 } = word.bbox;
        ctx.fillStyle = "#0b1120";
        ctx.fillRect(
          Math.max(0, x0 * scaleX - 3),
          Math.max(0, y0 * scaleY - 3),
          (x1 - x0) * scaleX + 6,
          (y1 - y0) * scaleY + 6
        );
        redactedCount += 1;
        types.add(rule.type);
        break;
      }
    }
  }
  return { redactedCount, types: [...types] };
}

export function canvasToBlob(canvas, type = "image/jpeg", quality = 0.9) {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

/** Baca dimensi asli sebuah berkas gambar. */
export async function imageSize(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close?.();
    return size;
  } catch {
    return { width: 0, height: 0 };
  }
}
