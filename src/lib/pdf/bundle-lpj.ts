import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface ReceiptAttachmentInput {
  vendor: string;
  receiptDate: string;
  totalAmount: number;
  imageHash: string;
  ocrModel: string;
  mimeType: string;
  imageBuffer: Buffer | null;
}

export interface BundleLpjInput {
  lpjPdfBuffer: Buffer;
  activityIdNumber: number;
  title: string;
  organization: string;
  fiscalYear: number;
  budgetApproved: number;
  disbursedTotalAmount: number;
  receipts: ReceiptAttachmentInput[];
}

function sanitizeWinAnsi(text: string): string {
  // Standard PDF fonts (Helvetica/Courier) support WinAnsi (Latin-1 printable)
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function formatIdr(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

export async function buildBundledLpjPdf(
  input: BundleLpjInput
): Promise<{ buffer: Buffer; pageCount: number; attachedReceiptCount: number }> {
  const merged = await PDFDocument.create();
  merged.setTitle(
    sanitizeWinAnsi(`LPJ Final #${input.activityIdNumber} - ${input.title}`)
  );
  merged.setAuthor(sanitizeWinAnsi(input.organization));
  merged.setCreator("KampusLedger Full LPJ PDF Bundler");
  merged.setProducer("KampusLedger (Solana + IPFS)");
  merged.setCreationDate(new Date());

  // 1. Copy semua halaman dari berkas LPJ PDF yang diunggah Ormawa
  const sourceLpj = await PDFDocument.load(input.lpjPdfBuffer, {
    ignoreEncryption: true,
  });
  const sourceIndices = sourceLpj.getPageIndices();
  const copiedPages = await merged.copyPages(sourceLpj, sourceIndices);
  for (const page of copiedPages) {
    merged.addPage(page);
  }

  const fontRegular = await merged.embedFont(StandardFonts.Helvetica);
  const fontBold = await merged.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await merged.embedFont(StandardFonts.Courier);

  const navy = rgb(27 / 255, 54 / 255, 93 / 255); // #1B365D
  const ocean = rgb(0 / 255, 90 / 255, 156 / 255); // #005A9C
  const muted = rgb(82 / 255, 106 / 255, 133 / 255); // #526A85
  const line = rgb(210 / 255, 222 / 255, 232 / 255);

  const A4_WIDTH = 595.28;
  const A4_HEIGHT = 841.89;
  const MARGIN = 48;

  // 2. Halaman Ringkasan Rekapitulasi Nota Belanja
  let summaryPage = merged.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - MARGIN;

  const drawSummaryHeader = (page: typeof summaryPage, continued = false) => {
    let cursor = A4_HEIGHT - MARGIN;
    page.drawText(
      sanitizeWinAnsi(
        continued
          ? "KAMPUSLEDGER · LAMPIRAN REKAPITULASI NOTA (LANJUTAN)"
          : "KAMPUSLEDGER · BUNDEL LPJ FINAL & LAMPIRAN NOTA BELANJA"
      ),
      { x: MARGIN, y: cursor, size: 9, font: fontMono, color: ocean }
    );
    cursor -= 22;

    if (!continued) {
      page.drawText(
        sanitizeWinAnsi(`#${input.activityIdNumber} - ${input.title}`).slice(
          0,
          75
        ),
        { x: MARGIN, y: cursor, size: 15, font: fontBold, color: navy }
      );
      cursor -= 18;
      page.drawText(
        sanitizeWinAnsi(
          `${input.organization} | Tahun Anggaran ${input.fiscalYear} | Dibundel: ${new Date().toISOString()}`
        ),
        { x: MARGIN, y: cursor, size: 9.5, font: fontRegular, color: muted }
      );
      cursor -= 20;

      const totalReceipts = input.receipts.reduce(
        (sum, r) => sum + r.totalAmount,
        0
      );
      page.drawText(
        sanitizeWinAnsi(
          `Plafon RAB: ${formatIdr(input.budgetApproved)}   |   Dana Cair: ${formatIdr(input.disbursedTotalAmount)}   |   Total Nota (${input.receipts.length}): ${formatIdr(totalReceipts)}`
        ),
        { x: MARGIN, y: cursor, size: 9.5, font: fontBold, color: navy }
      );
      cursor -= 14;
    }

    page.drawLine({
      start: { x: MARGIN, y: cursor },
      end: { x: A4_WIDTH - MARGIN, y: cursor },
      thickness: 1,
      color: line,
    });
    cursor -= 18;

    // Table headers
    page.drawText("NO", { x: MARGIN, y: cursor, size: 8.5, font: fontBold, color: muted });
    page.drawText("TANGGAL", { x: MARGIN + 26, y: cursor, size: 8.5, font: fontBold, color: muted });
    page.drawText("VENDOR / TOKO", { x: MARGIN + 95, y: cursor, size: 8.5, font: fontBold, color: muted });
    page.drawText("NOMINAL", { x: MARGIN + 305, y: cursor, size: 8.5, font: fontBold, color: muted });
    page.drawText("SHA-256 NOTA", { x: MARGIN + 400, y: cursor, size: 8.5, font: fontBold, color: muted });
    cursor -= 10;
    page.drawLine({
      start: { x: MARGIN, y: cursor },
      end: { x: A4_WIDTH - MARGIN, y: cursor },
      thickness: 0.75,
      color: line,
    });
    return cursor - 14;
  };

  y = drawSummaryHeader(summaryPage, false);

  if (input.receipts.length === 0) {
    summaryPage.drawText(
      "Tidak ada lampiran nota belanja terpindai yang disertakan pada kegiatan ini.",
      { x: MARGIN, y, size: 10, font: fontRegular, color: muted }
    );
  } else {
    for (let idx = 0; idx < input.receipts.length; idx++) {
      if (y < MARGIN + 40) {
        summaryPage = merged.addPage([A4_WIDTH, A4_HEIGHT]);
        y = drawSummaryHeader(summaryPage, true);
      }
      const r = input.receipts[idx];
      summaryPage.drawText(String(idx + 1), {
        x: MARGIN,
        y,
        size: 9,
        font: fontMono,
        color: navy,
      });
      summaryPage.drawText(sanitizeWinAnsi(r.receiptDate).slice(0, 12), {
        x: MARGIN + 26,
        y,
        size: 9,
        font: fontMono,
        color: navy,
      });
      summaryPage.drawText(sanitizeWinAnsi(r.vendor).slice(0, 34), {
        x: MARGIN + 95,
        y,
        size: 9,
        font: fontRegular,
        color: navy,
      });
      summaryPage.drawText(sanitizeWinAnsi(formatIdr(r.totalAmount)), {
        x: MARGIN + 305,
        y,
        size: 9,
        font: fontMono,
        color: navy,
      });
      summaryPage.drawText(sanitizeWinAnsi(r.imageHash.slice(0, 16)), {
        x: MARGIN + 400,
        y,
        size: 8.5,
        font: fontMono,
        color: muted,
      });
      y -= 18;
    }
  }

  // 3. Halaman Lampiran Foto Nota Belanja (1 halaman per nota)
  let attachedReceiptCount = 0;
  for (let idx = 0; idx < input.receipts.length; idx++) {
    const r = input.receipts[idx];
    const page = merged.addPage([A4_WIDTH, A4_HEIGHT]);
    let cy = A4_HEIGHT - MARGIN;

    page.drawText(
      sanitizeWinAnsi(
        `LAMPIRAN NOTA #${idx + 1} · KEGIATAN #${input.activityIdNumber}`
      ),
      { x: MARGIN, y: cy, size: 9, font: fontMono, color: ocean }
    );
    cy -= 20;

    page.drawText(
      sanitizeWinAnsi(`${r.vendor} — ${formatIdr(r.totalAmount)}`).slice(0, 72),
      { x: MARGIN, y: cy, size: 13, font: fontBold, color: navy }
    );
    cy -= 16;

    page.drawText(
      sanitizeWinAnsi(`Tanggal: ${r.receiptDate}`),
      { x: MARGIN, y: cy, size: 9, font: fontRegular, color: muted }
    );
    cy -= 13;

    page.drawText(sanitizeWinAnsi(`SHA-256: ${r.imageHash}`), {
      x: MARGIN,
      y: cy,
      size: 8,
      font: fontMono,
      color: muted,
    });
    cy -= 12;

    page.drawLine({
      start: { x: MARGIN, y: cy },
      end: { x: A4_WIDTH - MARGIN, y: cy },
      thickness: 0.75,
      color: line,
    });
    cy -= 18;

    if (r.imageBuffer) {
      try {
        const mime = r.mimeType.toLowerCase();
        let embeddedImg = null;
        if (mime === "image/png") {
          embeddedImg = await merged.embedPng(r.imageBuffer);
        } else if (mime === "image/jpeg" || mime === "image/jpg") {
          embeddedImg = await merged.embedJpg(r.imageBuffer);
        }

        if (embeddedImg) {
          const maxW = A4_WIDTH - MARGIN * 2;
          const maxH = cy - MARGIN;
          const dims = embeddedImg.scale(1);
          const scale = Math.min(maxW / dims.width, maxH / dims.height, 1);
          const drawW = dims.width * scale;
          const drawH = dims.height * scale;
          const drawX = MARGIN + (maxW - drawW) / 2;
          const drawY = cy - drawH;

          page.drawImage(embeddedImg, {
            x: drawX,
            y: drawY,
            width: drawW,
            height: drawH,
          });
          attachedReceiptCount += 1;
        } else {
          page.drawText(
            sanitizeWinAnsi(
              `Format gambar (${r.mimeType}) tidak dapat disematkan langsung ke PDF; gunakan tautan arsip asli berdasarkan SHA-256 di atas.`
            ),
            { x: MARGIN, y: cy - 20, size: 9.5, font: fontRegular, color: muted }
          );
        }
      } catch {
        page.drawText(
          "Gagal menyematkan pratinjau gambar nota ini; hash SHA-256 tetap tercatat untuk audit.",
          { x: MARGIN, y: cy - 20, size: 9.5, font: fontRegular, color: muted }
        );
      }
    }
  }

  const pdfBytes = await merged.save();
  return {
    buffer: Buffer.from(pdfBytes),
    pageCount: merged.getPageCount(),
    attachedReceiptCount,
  };
}
