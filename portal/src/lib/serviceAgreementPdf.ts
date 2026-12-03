// Server-only PDF renderer for the signed Service Agreement.
// Renders the canonical agreement text (serviceAgreement.ts) to a
// US Letter PDF with pdf-lib — the same library generate-packet
// uses. PDF, not HTML, because the documents table CHECK allows
// only mime types image/jpeg, image/png, application/pdf
// (migration 0001), so an HTML file could not be filed as a
// documents row. The signed copy is therefore a PDF in the vault.
//
// NO draft wording anywhere in the rendered copy (founder
// correction, Dec 3, 2026 — this is the live contract).
// The DOB appears ONLY inside this signed document, never in a
// log or an email.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { buildAgreementText, type AgreementSubmission, type ResolvedAgreementFee } from "./serviceAgreement";

/** Map characters outside WinAnsi (pdf-lib standard fonts) to ASCII. */
function sanitize(line: string): string {
  return line
    .replace(/[—–]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/•/g, "-")
    .replace(/[^\x00-\xFF]/g, "");
}

export async function renderSignedAgreementPdf(args: {
  submission: AgreementSubmission;
  fee: ResolvedAgreementFee;
  signedAtIso: string;
}): Promise<Uint8Array> {
  const text = buildAgreementText(args.submission, args.fee, args.signedAtIso);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const margin = 48;
  const width = 612;
  const height = 792;
  const contentWidth = width - margin * 2;

  const wrap = (line: string, size: number, f: typeof font): string[] => {
    const words = sanitize(line).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > contentWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines.length > 0 ? lines : [""];
  };

  let page = doc.addPage([width, height]);
  let y = height - margin;
  const drawWrapped = (line: string, size: number, useBold: boolean, gap: number) => {
    const f = useBold ? bold : font;
    for (const part of wrap(line, size, f)) {
      if (y < margin + 14) {
        page = doc.addPage([width, height]);
        y = height - margin;
      }
      page.drawText(part, { x: margin, y, size, font: f, color: rgb(0, 0, 0) });
      y -= gap;
    }
  };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    if (line === "") {
      y -= 6;
      continue;
    }
    const isHeading = /^[1-9]\. /.test(line) || line === "Signatures" || line === "Firmas" || line === "Siyati";
    const isTitle = line.includes("Service Agreement & Non-Attorney") || line.includes("Acuerdo de Servicio") || line.includes("Akò Sèvis");
    if (isTitle) drawWrapped(line, 15, true, 20);
    else if (isHeading) {
      y -= 4;
      drawWrapped(line, 11, true, 15);
    } else if (line.startsWith("IMPORTANT") || line.startsWith("ENPÒTAN")) {
      drawWrapped(line, 10, true, 14);
    } else {
      drawWrapped(line, 10, false, 13);
    }
  }

  // Footer on every page: signed timestamp + page number.
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(
      `Service Agreement — signed ${args.signedAtIso} — page ${i + 1} of ${pages.length}`,
      { x: margin, y: 28, size: 8, font, color: rgb(0.35, 0.35, 0.35) }
    );
  });
  return doc.save();
}
