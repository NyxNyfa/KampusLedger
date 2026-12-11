import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/api-contract";
import { requireApiRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  decodeBase64Payload,
  FileValidationError,
  saveUploadedFile,
} from "@/lib/storage/files";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = requireApiRole(["ormawa", "kemahasiswaan"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    const { imageBase64, filename, activityId } = body || {};

    if (!activityId || typeof activityId !== "string") {
      return apiError("VALIDATION_ERROR", "activityId wajib disertakan.", 400);
    }

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return apiError(
        "VALIDATION_ERROR",
        "Berkas foto nota (imageBase64) wajib disertakan.",
        400
      );
    }

    const activity = await prisma.activity.findUnique({
      where: { id: activityId },
    });
    if (!activity) {
      return apiError("NOT_FOUND", "Kegiatan tidak ditemukan.", 404);
    }
    if (
      auth.session.role === "ormawa" &&
      activity.createdById !== auth.session.sub
    ) {
      return apiError(
        "FORBIDDEN",
        "Anda hanya dapat mengunggah nota untuk kegiatan milik organisasi Anda.",
        403
      );
    }
    if (activity.status === "FINALIZED") {
      return apiError(
        "CONFLICT",
        "Kegiatan sudah berstatus FINALIZED dan tidak dapat menerima nota baru.",
        409
      );
    }

    const { buffer: imgBuffer, detectedMime } = decodeBase64Payload(imageBase64);
    if (imgBuffer.length === 0) {
      return apiError("VALIDATION_ERROR", "Gambar nota kosong.", 400);
    }

    const mimeType = detectedMime || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return apiError(
        "UNSUPPORTED_MEDIA_TYPE",
        `Format gambar nota "${mimeType}" tidak didukung. Gunakan JPG, PNG, atau WebP.`,
        415
      );
    }

    // Anti-Replay T-02: cek duplikat hash SHA-256 lintas seluruh PostgreSQL
    const imageHash = crypto
      .createHash("sha256")
      .update(imgBuffer)
      .digest("hex");

    const existingReceipt = await prisma.receipt.findUnique({
      where: { imageHash },
      include: { activity: { select: { title: true, activityIdNumber: true } } },
    });

    if (existingReceipt) {
      return apiError(
        "DUPLICATE_RECEIPT",
        `Nota belanja ini sudah pernah digunakan pada kegiatan #${existingReceipt.activity.activityIdNumber} (${existingReceipt.activity.title}). Duplikasi ditolak (Anti-Replay T-02).`,
        409,
        {
          imageHash,
          existingActivityId: existingReceipt.activityId,
          existingActivityTitle: existingReceipt.activity.title,
        }
      );
    }

    const OCR_PROMPT =
      'Ekstrak informasi nota belanja Indonesia ini menjadi JSON murni tanpa markdown: { "vendor": string, "date": "YYYY-MM-DD", "items": [{"name": string, "qty": number, "price": number}], "total": number, "confidence": number (0.0-1.0) }. Pastikan total berupa angka bulat rupiah.';

    const cleanB64 = imgBuffer.toString("base64");
    const llmApiUrlRaw = process.env.LLM_API_URL?.trim();
    const llmApiKey = process.env.LLM_API_KEY?.trim();
    const llmModel = process.env.LLM_MODEL?.trim() || "google/gemini-2.5-flash";
    const geminiKey = process.env.GEMINI_API_KEY?.trim();

    let rawText = "";
    let model = llmModel;

    // Mode 1 (Utama): OpenRouter / 9Router / Endpoint OpenAI-Compatible Vision via LLM_API_URL
    if (llmApiUrlRaw) {
      const normalizedBase = llmApiUrlRaw.replace(/\/+$/, "");
      const endpoint = normalizedBase.endsWith("/chat/completions")
        ? normalizedBase
        : `${normalizedBase}/chat/completions`;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
        "X-Title": "KampusLedger",
      };
      if (llmApiKey) {
        headers["Authorization"] = `Bearer ${llmApiKey}`;
      }

      let llmRes: Response;
      try {
        llmRes = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: llmModel,
            temperature: 0,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: OCR_PROMPT },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${mimeType};base64,${cleanB64}`,
                    },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(45_000),
        });
      } catch (err: any) {
        return apiError(
          "SERVICE_UNAVAILABLE",
          `Gagal terhubung ke endpoint LLM (${endpoint}): ${err?.message || "timeout"}`,
          503
        );
      }

      if (!llmRes.ok) {
        const errBody = await llmRes.text().catch(() => "");
        return apiError(
          "SERVICE_UNAVAILABLE",
          `Endpoint LLM (${llmModel}) mengembalikan HTTP ${llmRes.status}: ${errBody.slice(0, 240)}`,
          503
        );
      }

      const llmData = await llmRes.json();
      const content = llmData?.choices?.[0]?.message?.content;
      if (typeof content === "string") {
        rawText = content;
      } else if (Array.isArray(content)) {
        rawText = content
          .map((part: any) => (typeof part?.text === "string" ? part.text : ""))
          .join("\n");
      }
      model = llmData?.model || llmModel;
    } else if (geminiKey) {
      // Mode 2 (Opsional): Google Gemini API langsung bila LLM_API_URL tidak diisi
      const candidateModels = process.env.GEMINI_MODEL?.trim()
        ? [process.env.GEMINI_MODEL.trim()]
        : [
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite",
            "gemini-3.6-flash",
            "gemini-3.1-flash-lite",
            "gemini-2.5-flash-lite",
          ];

      const buildRequestBody = () =>
        JSON.stringify({
          contents: [
            {
              parts: [
                { text: OCR_PROMPT },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: cleanB64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
          },
        });

      let geminiRes: Response | null = null;
      let lastErrBody = "";

      for (const candidate of candidateModels) {
        model = candidate;
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${candidate}:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: buildRequestBody(),
              signal: AbortSignal.timeout(30_000),
            }
          );
          if (res.ok) {
            geminiRes = res;
            break;
          }
          lastErrBody = await res.text().catch(() => "");
          if (res.status !== 404) {
            return apiError(
              "SERVICE_UNAVAILABLE",
              `Google Gemini Vision API (${candidate}) mengembalikan HTTP ${res.status}: ${lastErrBody.slice(0, 200)}`,
              503
            );
          }
        } catch (err: any) {
          return apiError(
            "SERVICE_UNAVAILABLE",
            `Gagal terhubung ke Google Gemini Vision API: ${err?.message || "timeout"}`,
            503
          );
        }
      }

      if (!geminiRes) {
        return apiError(
          "SERVICE_UNAVAILABLE",
          `Tidak ada model Gemini Vision yang tersedia (${candidateModels.join(", ")}). Respons terakhir: ${lastErrBody.slice(0, 200)}`,
          503
        );
      }

      const geminiData = await geminiRes.json();
      rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    } else {
      return apiError(
        "SERVICE_UNAVAILABLE",
        "Layanan AI OCR belum dikonfigurasi. Isi LLM_API_URL, LLM_API_KEY, dan LLM_MODEL (OpenRouter / 9Router) di .env.local.",
        503
      );
    }

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return apiError(
        "SERVICE_UNAVAILABLE",
        `Model AI (${model}) tidak mengembalikan JSON ekstraksi nota yang valid.`,
        503
      );
    }

    let parsed: any;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return apiError(
        "SERVICE_UNAVAILABLE",
        `Gagal mem-parse respons JSON dari model AI (${model}).`,
        503
      );
    }

    const totalAmount = Math.round(Number(parsed.total));
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return apiError(
        "VALIDATION_ERROR",
        "Model AI tidak berhasil membaca nominal total nota yang valid (> 0). Pastikan foto nota tajam dan nominal terlihat jelas.",
        422
      );
    }

    const vendor =
      typeof parsed.vendor === "string" && parsed.vendor.trim()
        ? parsed.vendor.trim()
        : "Vendor Tidak Terbaca";
    const receiptDate =
      typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
        ? parsed.date
        : new Date().toISOString().split("T")[0];
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    const confidence =
      typeof parsed.confidence === "number" &&
      parsed.confidence >= 0 &&
      parsed.confidence <= 1
        ? parsed.confidence
        : 0.9;

    const storedImage = await saveUploadedFile({
      buffer: imgBuffer,
      originalName:
        typeof filename === "string" && filename.trim()
          ? filename.trim()
          : `nota-${imageHash.slice(0, 8)}.jpg`,
      mimeType,
      category: "RECEIPT_IMAGE",
      uploadedById: auth.session.role === "ormawa" ? auth.session.sub : null,
    });

    const createdReceipt = await prisma.receipt.create({
      data: {
        activityId: activity.id,
        fileId: storedImage.id,
        imageHash,
        vendor,
        receiptDate,
        totalAmount: BigInt(totalAmount),
        itemsJson: JSON.stringify(items),
        confidence,
        ocrModel: model,
        uploadedById:
          auth.session.role === "ormawa"
            ? auth.session.sub
            : activity.createdById,
      },
    });

    await recordAuditLog({
      actorId: auth.session.role === "ormawa" ? auth.session.sub : null,
      actorEmail: auth.session.name,
      actorRole: auth.session.role,
      action: "RECEIPT_SCANNED_GEMINI",
      entityType: "Receipt",
      entityId: createdReceipt.id,
      details: {
        activityId: activity.id,
        vendor,
        totalAmount,
        ocrModel: model,
        imageHash,
      },
    });

    return apiOk(
      {
        receipt: {
          id: createdReceipt.id,
          activityId: createdReceipt.activityId,
          fileId: createdReceipt.fileId,
          imageHash: createdReceipt.imageHash,
          vendor: createdReceipt.vendor,
          receiptDate: createdReceipt.receiptDate,
          totalAmount: Number(createdReceipt.totalAmount),
          items,
          confidence: createdReceipt.confidence,
          ocrModel: createdReceipt.ocrModel,
          createdAt: createdReceipt.createdAt.toISOString(),
        },
      },
      201
    );
  } catch (error: any) {
    if (error instanceof FileValidationError) {
      return apiError(error.code as any, error.message, error.status);
    }
    console.error("[API /api/ocr/receipt] Error:", error);
    return apiError(
      "INTERNAL_ERROR",
      error?.message || "Gagal memproses foto nota belanja.",
      500
    );
  }
}
