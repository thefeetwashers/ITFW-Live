// Human document titles (Addendum 2, item A — Dec 10, 2026).
//
// Founder law: every document, everywhere, shows a clear human TITLE
// — what it is + whose it is + when it was uploaded — never a raw
// filename as the primary label. The raw filename stays available as
// secondary text (it is still useful for matching a file on disk),
// but it is never the headline a person has to decode.
//
// Pure functions — no I/O, no secrets — so smoke tests can prove the
// formatting without a database.
//
// Example:
//   humanDocumentTitle({
//     fileName: "birth_certificate.pdf",
//     clientName: "Maria Santos",
//     date: "2026-03-04",
//   })
//   // → "Birth Certificate — Maria Santos — uploaded Mar 4, 2026"

export interface HumanDocumentTitleInput {
  /** Explicit document type, e.g. "Birth Certificate" or a slot/type
   *  code like "birth_certificate". Preferred when present. */
  docType?: string | null;
  /** Raw uploaded file name, e.g. "IMG_2041_birth-cert_scan.PDF".
   *  Used to derive the type label when no type is given, and kept
   *  available to callers as secondary text — never the title itself. */
  fileName?: string | null;
  /** Slot name the document was uploaded into, e.g. "passport_photo".
   *  Used to derive the type label when no explicit type is given. */
  slotName?: string | null;
  /** Whose document it is. Omitted from the title when unknown —
   *  never guessed. */
  clientName?: string | null;
  /** Upload date: ISO string or Date. Omitted when unknown. */
  date?: string | Date | null;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "Mar 4, 2026" for an ISO date / Date; null when unparseable.
 *  Formatted in UTC so a date-only ISO string never shifts a day. */
export function formatDocumentDate(date: string | Date): string | null {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Turn a slug / file stem into a plain label: strip the extension,
 *  split on separators, drop pure-noise tokens (scan/img/photo file
 *  prefixes are kept only when they are the whole name), title-case.
 *  "birth_certificate" → "Birth Certificate"; "i-130_receipt" →
 *  "I-130 Receipt". Returns "Document" when nothing usable remains. */
export function deriveDocTypeLabel(raw: string | null | undefined): string {
  if (!raw) return "Document";
  const base = raw.split(/[\\/]/).pop() ?? "";
  const stem = base.replace(/\.[a-z0-9]{1,8}$/i, "");
  const words = stem
    .split(/[-_\s.]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    // A leading timestamp / camera prefix carries no meaning.
    .filter((w, i, arr) => !(i === 0 && arr.length > 1 && /^\d{6,}$/.test(w)));
  if (words.length === 0) return "Document";
  // A name made only of camera/noise tokens and numbers ("IMG_2041")
  // says nothing about what the document is — say "Document".
  const NOISE = new Set(["img", "scan", "scanned", "file", "doc", "document", "upload"]);
  if (words.every((w) => /^\d+$/.test(w) || NOISE.has(w.toLowerCase()))) {
    return "Document";
  }
  const ACRONYMS = new Set(["uscis", "nvc", "rfe", "ssn", "dob", "id", "irs", "doj"]);
  return words
    .map((w) => {
      if (ACRONYMS.has(w.toLowerCase())) return w.toUpperCase();
      // Keep form codes recognisable: i-130 style stems arrive split
      // as "i" + "130"; single letters and digit groups are upper-cased.
      if (/^\d+$/.test(w)) return w;
      if (w.length === 1) return w.toUpperCase();
      if (/^[a-z]\d+$/i.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ")
    // Re-join a split form code: "I 130" → "I-130".
    .replace(/^([A-Za-z]) (\d)/, "$1-$2");
}

/** The primary label for a document, everywhere it is listed:
 *  "<Type> — <Client> — uploaded <Date>", with the client and date
 *  parts included only when they are actually known. */
export function humanDocumentTitle(input: HumanDocumentTitleInput): string {
  const typeLabel = deriveDocTypeLabel(
    input.docType ?? input.slotName ?? input.fileName ?? null
  );
  const parts: string[] = [typeLabel];
  const client = input.clientName?.trim();
  if (client) parts.push(client);
  if (input.date) {
    const formatted = formatDocumentDate(input.date);
    if (formatted) parts.push(`uploaded ${formatted}`);
  }
  return parts.join(" — ");
}
