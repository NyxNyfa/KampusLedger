/**
 * Generator PDF minimal (tanpa dependensi) untuk contoh dokumen demo.
 * Konten memakai stream TIDAK terkompresi sehingga teks dapat diekstrak
 * kembali oleh shared/pdf-text.js di browser maupun Node.
 *
 * @param {{lines: string[], title?: string}} options
 * @returns {Uint8Array}
 */
export function buildPdf({ lines = [], title = "Dokumen" }) {
  const pageWidth = 595;
  const pageHeight = 842;
  const fontSize = 11;
  const leading = 16;
  const marginLeft = 56;
  const marginTop = 120;
  const usableHeight = pageHeight - marginTop - 72;
  const perPage = Math.max(1, Math.floor(usableHeight / leading));

  const pages = [];
  for (let i = 0; i < Math.max(1, lines.length); i += perPage) {
    pages.push(lines.slice(i, i + perPage));
  }
  if (pages.length === 0) pages.push([]);

  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length; // nomor obj (1-based)
  };

  const pageFont = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageRefs = [];
  const contentRefs = [];

  for (const pageLines of pages) {
    const escaped = pageLines.map(escapePdfText);
    const content =
      "BT\n" +
      `/F1 ${fontSize} Tf\n` +
      `${marginLeft} ${pageHeight - marginTop} Td\n` +
      `${leading} TL\n` +
      escaped.map((line) => `(${line}) Tj\nT*\n`).join("") +
      "ET\n";
    const contentRef = addObject(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    contentRefs.push(contentRef);

    const pageRef = addObject(
      `<< /Type /Page /Parent 0 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
        `/Resources << /Font << /F1 ${pageFont} 0 R >> >> /Contents ${contentRef} 0 R >>`
    );
    pageRefs.push(pageRef);
  }

  const pagesRef = addObject(
    `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`
  );
  // Patch parent reference
  pageRefs.forEach((ref, index) => {
    objects[ref - 1] = objects[ref - 1].replace("/Parent 0 0 R", `/Parent ${pagesRef} 0 R`);
  });

  const infoRef = addObject(
    `<< /Title (${escapePdfText(title)}) /Producer (KampusLedger PDF generator) >>`
  );
  const catalogRef = addObject(`<< /Type /Catalog /Pages ${pagesRef} 0 R >>`);

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = out.length;
  out += `xref\n0 ${objects.length + 1}\n`;
  out += "0000000000 65535 f \n";
  for (const offset of offsets) {
    out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogRef} 0 R /Info ${infoRef} 0 R >>\n`;
  out += `startxref\n${xrefOffset}\n%%EOF\n`;

  return textEncoder().encode(out);
}

function escapePdfText(text) {
  return String(text)
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function textEncoder() {
  return new TextEncoder();
}

export const PDF_PRODUCER = "KampusLedger";
