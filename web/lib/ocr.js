/**
 * Mesin OCR: memakai Tesseract.js bila tersedia (dimuat dari CDN saat
 * dibutuhkan), gagal dengan laputam bila offline sehingga UI jatuh ke
 * mode penyesuaian manual - sesuai acceptance criteria PRD §5.1.
 */
import { parseReceiptText } from "../../shared/receipt-parse.js";
import { analyzeImageQuality } from "./image.js";

const CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
let tesseract = null;
let loadError = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (window.Tesseract) return resolve();
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("gagal memuat OCR")));
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Gagal memuat perpustakaan OCR dari CDN"));
    document.head.append(script);
  });
}

/** Muat Tesseract.js secara lazy; mengembalikan null bila tidak tersedia. */
export async function getOcrEngine() {
  if (tesseract) return tesseract;
  if (loadError) return null;
  try {
    if (!window.Tesseract) await loadScript(CDN);
    tesseract = window.Tesseract || null;
  } catch (error) {
    loadError = error.message;
    tesseract = null;
  }
  return tesseract;
}

export function ocrUnavailableReason() {
  return loadError;
}

/**
 * Analisis lengkap sebuah berkas nota: kualitas gambar -> OCR -> parsing.
 * @param {File} file
 * @param {(progress: {status: string, percent: number}) => void} [onProgress]
 */
export async function analyzeReceipt(file, onProgress) {
  const quality = await analyzeImageQuality(file);
  const engine = await getOcrEngine();

  if (!engine) {
    return {
      engine: "manual",
      ocrAvailable: false,
      reason: loadError || "Mesin OCR tidak tersedia",
      quality,
      text: "",
      words: [],
      parsed: null,
    };
  }

  try {
    onProgress?.({ status: "Menyiapkan mesin OCR", percent: 5 });
    const worker = await engine.createWorker("eng", 1, {
      logger: (message) => {
        if (message.status) {
          onProgress?.({ status: message.status, percent: Math.round(message.progress * 100) });
        }
      },
    });
    onProgress?.({ status: "Membaca nota", percent: 40 });
    const result = await worker.recognize(file);
    const text = result?.data?.text || "";
    const words = (result?.data?.words || []).map((word) => ({
      text: word.text,
      bbox: { x0: word.bbox.x0, y0: word.bbox.y0, x1: word.bbox.x1, y1: word.bbox.y1 },
    }));
    const confidence = Number((result?.data?.confidence ?? 0)) / 100;
    await worker.terminate();
    onProgress?.({ status: "Merekap item", percent: 90 });
    return {
      engine: "tesseract.js@5 (browser, offline-capable)",
      ocrAvailable: true,
      quality,
      text,
      words,
      confidence,
      parsed: parseReceiptText(text),
    };
  } catch (error) {
    return {
      engine: "manual",
      ocrAvailable: false,
      reason: error.message || "OCR gagal dijalankan",
      quality,
      text: "",
      words: [],
      parsed: null,
    };
  }
}
