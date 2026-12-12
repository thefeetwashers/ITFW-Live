// Server-only receipt PDF renderer (Dec 12, 2026, Expert Additions #6).
// House pattern: pdf-lib, US Letter, Helvetica — the same approach
// as src/lib/serviceAgreementPdf.ts. The receipt is generated on
// the fly from the client's own PAID invoice row; no receipt PDF is
// stored anywhere (invoices.receipt_pdf_path exists in migration
// 0001 but no code writes it, so nothing is claimed to be on file).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { receiptPdfLines, type VaultReceiptItem } from "./keepYourCopyVault";

function sanitize(line: string): string {
  return line
    .replace(/[—–]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, "-")
    .replace(/[^\x00-\xFF]/g, "");
}

export async function renderReceiptPdf(receipt: VaultReceiptItem): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const margin = 48;
  const width = 612;
  const height = 792;
  const page = doc.addPage([width, height]);
  let y = height - margin;
  receiptPdfLines(receipt).forEach((raw, i) => {
    const line = sanitize(raw);
    if (line === "") { y -= 8; return; }
    const isTitle = i === 0;
    const isFeeLine = /^(Our service fee|USCIS government fee|Total paid):/.test(line);
    page.drawText(line, {
      x: margin, y,
      size: isTitle ? 15 : 11,
      font: isTitle || isFeeLine ? bold : font,
      color: rgb(0, 0, 0),
    });
    y -= isTitle ? 22 : 16;
  });
  page.drawText(`Receipt - invoice ${sanitize(receipt.id)} - generated from your paid invoice record`, {
    x: margin, y: 28, size: 8, font, color: rgb(0.35, 0.35, 0.35),
  });
  return doc.save();
}
