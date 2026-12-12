// USCIS Fee & Edition Drift Watch (Dec 12, 2026, founder approved —
// Expert Additions Bundle, Item 2).
//
// WHAT THIS IS: a read-only checker. For every form page code in the
// platform (allFormPageCodes — the 105 catalog codes plus the 7 combo
// bundle codes), it compares the platform's STORED USCIS facts — the
// filing guide's verified fee note, edition date, official USCIS link
// and "checked against USCIS" date (src/lib/uscisFilingGuides.ts,
// surfaced on form pages by src/lib/formPages.ts) — against the LIVE
// official USCIS pages, and reports where they differ.
//
// THE STANDING RULE (do not weaken): drift is REPORTED, never
// auto-applied. This module contains NO write path to formPages,
// uscisFilingGuides, stripePrices, bundle logic, or any price/fee
// store. It never changes a fee, an edition, or a price anywhere.
// The founder decides what to do with a drift report.
//
// SOURCES (official USCIS only — a value that cannot be read from an
// official page is "unverified", never guessed):
//   * Edition dates: the form's own USCIS page (the stored official
//     link). USCIS form pages carry an "Edition Date" block.
//   * Fees: USCIS form pages defer fees to the Fee Schedule, so the
//     live fee comes from Form G-1055 itself — the official fee
//     schedule PDF linked from https://www.uscis.gov/g-1055
//     (https://www.uscis.gov/sites/default/files/document/forms/g-1055.pdf).
//     The G-1055 web page renders its fee table with JavaScript only;
//     the PDF is the same schedule in a readable official document.
//
// SERVER-SIDE ONLY: this module fetches uscis.gov and inflates PDF
// streams (node:zlib). It runs from the weekly cron route
// (/api/cron/uscis-drift-watch) and from the dev run script — never
// in the browser.

import { inflateSync } from "node:zlib";

import { allFormPageCodes } from "./formPages";
import { getFilingGuide } from "./uscisFilingGuides";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DriftField = "fee" | "edition";
export type DriftVerdict = "match" | "drift" | "unverified";

export interface DriftEntry {
  code: string;
  field: DriftField;
  /** The platform's stored value (verbatim), or null when the
   *  platform stores no verified value for this field. */
  stored: string | null;
  /** The live value read from the official USCIS source, or null
   *  when it could not be read. For fees this is the sorted set of
   *  dollar amounts found in the form's G-1055 section, rendered
   *  like "$710, $760". */
  live: string | null;
  /** The official page the live value came from. */
  sourceUrl: string;
  verdict: DriftVerdict;
  note: string;
}

export interface StoredDriftInput {
  code: string;
  /** Stored verified fee note (free text) or null. */
  uscisFee: string | null;
  /** Stored edition date (mm/dd/yy) or null. */
  editionDate: string | null;
  /** Stored official USCIS page for the form. */
  officialUrl: string;
  /** Stored "Checked against USCIS" date (YYYY-MM-DD) or null. */
  checkedDate: string | null;
}

export interface DriftRunSummary {
  ranAt: string;
  totalForms: number;
  /** Field-level checks performed (2 per form: fee + edition). */
  totalChecks: number;
  match: number;
  drift: number;
  unverified: number;
  /** Codes with at least one drifted field. */
  driftedCodes: string[];
}

// ---------------------------------------------------------------------------
// Stored truth
// ---------------------------------------------------------------------------

/** The stored truth for the watch: one row per form page code, read
 *  from the filing-guide registry (the same data formPages.ts shows
 *  on /forms/<code>). Combo bundle codes (e.g. "I-130+NVC") have no
 *  filing guide and no single USCIS page — they come back with null
 *  stored values and the platform root as their link, and the watch
 *  reports them unverified with the reason. */
export function storedDriftInputs(): StoredDriftInput[] {
  return allFormPageCodes().map((code) => {
    const guide = getFilingGuide(code);
    return {
      code,
      uscisFee: guide?.feeNote ?? null,
      editionDate: guide?.edition ?? null,
      officialUrl: guide?.uscisUrl ?? "https://www.uscis.gov",
      checkedDate: guide?.verifiedDate ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Official sources
// ---------------------------------------------------------------------------

export const G1055_PAGE_URL = "https://www.uscis.gov/g-1055";
export const G1055_PDF_URL =
  "https://www.uscis.gov/sites/default/files/document/forms/g-1055.pdf";

// ---------------------------------------------------------------------------
// Pure parsers (fixture-testable — no I/O)
// ---------------------------------------------------------------------------

/** Strip HTML to plain text: drop script/style blocks and tags,
 *  decode the common entities, collapse whitespace. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalize an edition date to mm/dd/yy (accepts mm/dd/yyyy). */
export function normalizeEditionDate(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const [, mm, dd, y] = m;
  const yy = y.length === 4 ? y.slice(2) : y;
  return `${mm.padStart(2, "0")}/${dd.padStart(2, "0")}/${yy}`;
}

/** Extract the live edition date from a USCIS form page's text.
 *  USCIS form pages carry an "Edition Date" block whose first date
 *  is the current edition ("09/18/26. You can find the edition date
 *  at the bottom of the page on the form and instructions.").
 *  Returns mm/dd/yy or null when no edition block is found. */
export function extractEditionDate(pageText: string): string | null {
  // The date must follow the words "Edition Date" directly: form
  // pages also mention the "Edition Date section" in body prose
  // (no date attached), and alerts mention editions in sentences —
  // neither may be mistaken for the block's date.
  const m = pageText.match(/edition date[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (!m) return null;
  return normalizeEditionDate(m[1]);
}

/** All dollar amounts in a text, as numbers, deduplicated, sorted.
 *  "$1,440" -> 1440; "$0" -> 0. */
export function extractDollarAmounts(text: string): number[] {
  const found = new Set<number>();
  for (const m of Array.from(text.matchAll(/\$\s?(\d[\d,]*)/g))) {
    found.add(Number(m[1].replace(/,/g, "")));
  }
  return Array.from(found).sort((a, b) => a - b);
}

/** The dollar amounts a stored fee note commits to. The stored notes
 *  are free text ("$760 paper / $710 online / $380 reduced fee / $0
 *  with an approved fee waiver", "$415–$465 depending on how you
 *  file"). A note that states there is NO USCIS filing fee (Form
 *  N-648) commits to exactly {0}. Returns null only when the note
 *  itself is null. */
export function feeAmountsFromFeeNote(feeNote: string | null): number[] | null {
  if (feeNote === null) return null;
  const amounts = extractDollarAmounts(feeNote);
  if (amounts.length > 0) return amounts;
  if (/no (uscis )?filing fee/i.test(feeNote)) return [0];
  return [];
}

/** A line that is exactly a form code starts a new G-1055 section. */
const FORM_CODE_LINE_RE =
  /^([A-Z]{1,2}-\d{2,4}[A-Z]?|AR-11|EOIR-\d{2}|G-1055|DS-\d{3})$/;

/** Split fee-schedule text into per-form sections. In the G-1055
 *  schedule the form code stands on its own line, followed by the
 *  title, the (uscis.gov/<slug>) line, then the filing-category rows
 *  with their fees; the next form's code line ends the section. A
 *  repeated code line for the SAME form (the schedule repeats the
 *  code for additional-fee blocks) continues its section. */
export function parseFeeScheduleSections(
  scheduleText: string,
): Map<string, { amounts: number[]; text: string }> {
  const sections = new Map<string, string[]>();
  let current: string | null = null;
  for (const rawLine of scheduleText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const codeMatch = line.match(FORM_CODE_LINE_RE);
    if (codeMatch) {
      const code = codeMatch[1];
      if (code !== current) {
        current = code;
        if (!sections.has(code)) sections.set(code, []);
      }
      continue;
    }
    if (current) sections.get(current)!.push(rawLine);
  }
  const out = new Map<string, { amounts: number[]; text: string }>();
  for (const [code, lines] of Array.from(sections)) {
    const text = lines.join("\n");
    out.set(code, { amounts: extractDollarAmounts(text), text });
  }
  return out;
}

/** Render an amount set the way report rows show it: "$710, $760". */
export function formatAmounts(amounts: number[]): string {
  return amounts.map((n) => `$${n.toLocaleString("en-US")}`).join(", ");
}

// ---------------------------------------------------------------------------
// PDF text extraction (the G-1055 schedule ships as a PDF)
// ---------------------------------------------------------------------------

function unescapePdfString(s: string): string {
  return s
    .replace(/\\n/g, " ")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\([()\\])/g, "$1");
}

/** Minimal read-only PDF text extractor: inflates FlateDecode
 *  content streams and pulls the literal strings out of Tj / TJ
 *  text-showing operators, one shown string per line. Good enough
 *  for USCIS-generated PDFs (the G-1055 schedule included); returns
 *  "" when nothing readable is found, and the caller treats that as
 *  unverified — never as a fee. */
export function extractPdfText(bytes: Uint8Array): string {
  const latin = Buffer.from(bytes).toString("latin1");
  const lines: string[] = [];
  let idx = 0;
  for (;;) {
    const s = latin.indexOf("stream", idx);
    if (s < 0) break;
    let start = s + "stream".length;
    if (latin[start] === "\r") start += 1;
    if (latin[start] === "\n") start += 1;
    const e = latin.indexOf("endstream", start);
    if (e < 0) break;
    idx = e + "endstream".length;
    let data: Buffer;
    try {
      data = inflateSync(Buffer.from(bytes.subarray(start, e)));
    } catch {
      continue;
    }
    const content = data.toString("latin1");
    if (!content.includes("Tj") && !content.includes("TJ")) continue;
    const re = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|\[(?:\\.|[^\]])*\]\s*TJ/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const strings = Array.from(m[0].matchAll(/\((?:\\.|[^\\()])*\)/g)).map((x) =>
        unescapePdfString(x[0].slice(1, -1)),
      );
      lines.push(strings.join(""));
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Verdicts (pure)
// ---------------------------------------------------------------------------

export function judgeEdition(args: {
  code: string;
  stored: string | null;
  live: string | null;
  sourceUrl: string;
  fetchError: string | null;
}): DriftEntry {
  const base = { code: args.code, field: "edition" as const, sourceUrl: args.sourceUrl };
  if (args.stored === null) {
    return {
      ...base,
      stored: null,
      live: args.live,
      verdict: "unverified",
      note: "No stored verified edition date for this form — nothing to compare.",
    };
  }
  if (args.live === null) {
    return {
      ...base,
      stored: args.stored,
      live: null,
      verdict: "unverified",
      note: args.fetchError
        ? `Could not read the official page: ${args.fetchError}`
        : "The official page was read but no edition date could be extracted from it.",
    };
  }
  const storedNorm = normalizeEditionDate(args.stored) ?? args.stored;
  return storedNorm === args.live
    ? {
        ...base,
        stored: args.stored,
        live: args.live,
        verdict: "match",
        note: "Stored edition date matches the live USCIS page.",
      }
    : {
        ...base,
        stored: args.stored,
        live: args.live,
        verdict: "drift",
        note: "Stored edition date differs from the live USCIS page.",
      };
}

export function judgeFee(args: {
  code: string;
  storedFeeNote: string | null;
  liveAmounts: number[] | null;
  scheduleError: string | null;
}): DriftEntry {
  const base = { code: args.code, field: "fee" as const, sourceUrl: G1055_PAGE_URL };
  if (args.storedFeeNote === null) {
    return {
      ...base,
      stored: null,
      live: args.liveAmounts ? formatAmounts(args.liveAmounts) : null,
      verdict: "unverified",
      note: "No stored verified fee for this form — the guide tells filers to confirm on the Fee Schedule (G-1055), so there is no stored figure to drift.",
    };
  }
  if (args.liveAmounts === null) {
    return {
      ...base,
      stored: args.storedFeeNote,
      live: null,
      verdict: "unverified",
      note: args.scheduleError
        ? `Could not read the official Fee Schedule (G-1055): ${args.scheduleError}`
        : "The form has no readable section in the Fee Schedule (G-1055) text extracted.",
    };
  }
  const storedAmounts = feeAmountsFromFeeNote(args.storedFeeNote) ?? [];
  const liveSet = new Set(args.liveAmounts);
  const missing = storedAmounts.filter((n) => !liveSet.has(n));
  const live = formatAmounts(args.liveAmounts);
  if (storedAmounts.length === 0) {
    return {
      ...base,
      stored: args.storedFeeNote,
      live,
      verdict: "unverified",
      note: "The stored fee note states no dollar amount, so no numeric comparison is possible.",
    };
  }
  return missing.length === 0
    ? {
        ...base,
        stored: args.storedFeeNote,
        live,
        verdict: "match",
        note: "Every dollar amount in the stored fee note appears in the form's live G-1055 fee-schedule section.",
      }
    : {
        ...base,
        stored: args.storedFeeNote,
        live,
        verdict: "drift",
        note: `Stored amount(s) ${formatAmounts(missing)} not found in the form's live G-1055 fee-schedule section.`,
      };
}

// ---------------------------------------------------------------------------
// The watch run (server-side fetch only)
// ---------------------------------------------------------------------------

export interface DriftWatchFetchers {
  /** Fetch a URL and return its body as text. Throws on failure. */
  fetchText?: (url: string) => Promise<string>;
  /** Fetch a URL and return its body as bytes. Throws on failure. */
  fetchBytes?: (url: string) => Promise<Uint8Array>;
}

async function defaultFetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; ITFW-DriftWatch/1.0)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function defaultFetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; ITFW-DriftWatch/1.0)" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Run the watch over the given stored inputs (default: the full
 *  platform catalog). Fetches the G-1055 schedule PDF once, then
 *  each form's official page (bounded concurrency). A page that
 *  cannot be fetched or parsed yields "unverified" entries with the
 *  reason — never a guessed value. */
export async function runDriftWatch(
  inputs: StoredDriftInput[] = storedDriftInputs(),
  fetchers: DriftWatchFetchers = {},
): Promise<DriftEntry[]> {
  const fetchText = fetchers.fetchText ?? defaultFetchText;
  const fetchBytes = fetchers.fetchBytes ?? defaultFetchBytes;

  // --- The fee schedule (one fetch for every form's fee) ----------
  let sections: Map<string, { amounts: number[]; text: string }> | null = null;
  let scheduleError: string | null = null;
  try {
    const pdfBytes = await fetchBytes(G1055_PDF_URL);
    const scheduleText = extractPdfText(pdfBytes);
    if (!scheduleText) {
      scheduleError = "the G-1055 PDF was fetched but no text could be extracted from it";
    } else {
      sections = parseFeeScheduleSections(scheduleText);
      if (sections.size === 0) {
        scheduleError = "the G-1055 PDF text yielded no per-form fee sections";
        sections = null;
      }
    }
  } catch (err) {
    scheduleError = errorText(err);
  }

  // --- Per-form pages (edition dates), bounded concurrency --------
  const entries: DriftEntry[] = new Array(inputs.length * 2);
  let cursor = 0;
  const CONCURRENCY = 6;
  async function worker(): Promise<void> {
    for (;;) {
      const i = cursor;
      cursor += 1;
      if (i >= inputs.length) return;
      const input = inputs[i];

      const section = sections?.get(input.code) ?? null;
      const isComboCode = input.code.includes("+");
      const feeEntry = judgeFee({
        code: input.code,
        storedFeeNote: input.uscisFee,
        liveAmounts: section ? section.amounts : null,
        scheduleError,
      });
      entries[i * 2] = isComboCode
        ? {
            ...feeEntry,
            note: "Combo bundle code — it has no single USCIS form and no stored guide values; its parts are checked under their own codes.",
          }
        : feeEntry;

      let liveEdition: string | null = null;
      let fetchError: string | null = null;
      if (isComboCode) {
        fetchError =
          "combo bundle code — it has no single USCIS form page; its parts are checked under their own codes";
      } else {
        try {
          const html = await fetchText(input.officialUrl);
          liveEdition = extractEditionDate(htmlToText(html));
          if (liveEdition === null) {
            fetchError = "no edition date block could be extracted from the page";
          }
        } catch (err) {
          fetchError = errorText(err);
        }
      }
      const editionEntry = judgeEdition({
        code: input.code,
        stored: input.editionDate,
        live: liveEdition,
        sourceUrl: input.officialUrl,
        fetchError,
      });
      entries[i * 2 + 1] = isComboCode
        ? {
            ...editionEntry,
            note: "Combo bundle code — it has no single USCIS form page and no stored guide values; its parts are checked under their own codes.",
          }
        : editionEntry;
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, inputs.length) }, () => worker()),
  );
  return entries;
}

/** Roll entries up to the run summary (the audit-log line + the
 *  owner panel read these counts — nothing more). */
export function summarizeDrift(entries: DriftEntry[], ranAt: string): DriftRunSummary {
  const drifted = new Set<string>();
  let match = 0;
  let drift = 0;
  let unverified = 0;
  for (const e of entries) {
    if (e.verdict === "match") match += 1;
    else if (e.verdict === "drift") {
      drift += 1;
      drifted.add(e.code);
    } else unverified += 1;
  }
  return {
    ranAt,
    totalForms: new Set(entries.map((e) => e.code)).size,
    totalChecks: entries.length,
    match,
    drift,
    unverified,
    driftedCodes: Array.from(drifted).sort(),
  };
}

/** The fixed audit_log entity id for drift-watch runs (audit_log.
 *  entity_id is NOT NULL; a scheduled run has no case or user row,
 *  so the run logs against this constant id with entity_type
 *  "uscis_drift_watch"). */
export const DRIFT_WATCH_AUDIT_ENTITY_ID = "00000000-0000-4000-8000-00000000d121";

/** The audit detail for one run: counts + drifted codes ONLY (the
 *  audit log's own rules bar amounts — no fee values ever land in
 *  the log body). Keys avoid the audit scrubber's sensitive-key
 *  patterns on purpose. */
export function driftWatchAuditDetail(
  summary: DriftRunSummary,
): Record<string, string | number | boolean | null> {
  return {
    ran_at: summary.ranAt,
    forms_covered: summary.totalForms,
    checks: summary.totalChecks,
    match_count: summary.match,
    drift_count: summary.drift,
    unverified_count: summary.unverified,
    drifted_codes: summary.driftedCodes.join(", ") || null,
  };
}
