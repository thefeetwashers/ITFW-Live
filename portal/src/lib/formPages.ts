// Every Form, Full Page — the page model for /forms/<code>
// (Dec 11, 2026, Part 1).
//
// Until now /forms/<code> existed only for the 25 BUNDLE_TEMPLATES
// entries in src/lib/bundles.ts. This module extends the page to the
// FULL catalog: every code in CATALOG_FORM_CODES (105 standalone
// forms) PLUS the existing template codes (including combo codes
// like "I-130+NVC", whose pages keep working).
//
// Founder rules (bind, do not weaken):
//   * No invented fees, prices, or checklist items — every figure
//     and item below resolves from an existing locked data source
//     (uscisFilingGuides, formChecklists, bundles, bundlePrices,
//     stripePrices, quotedForms). A form with no checklist data
//     anywhere says so plainly (source "none") — items are never
//     made up.
//   * Display = charge: the buy box prices come from
//     LOCKED_PRICE_BY_KEY in src/lib/stripePrices.ts only.
//   * Our fee and the USCIS fee are always on separate lines; a
//     government-fee subtotal / total is shown ONLY when every
//     government figure is one confirmed summable amount (the
//     bundlePages.ts pattern: a single clean "$X" figure is
//     summable; multi-option or "+" figures are shown verbatim,
//     never summed).
//   * Crisis / safety information is never gated — nothing in this
//     model gates guide facts, warnings, or the unlock notes.

import { CATALOG_FORM_CODES } from "./catalogAudit";
import { BUNDLE_TEMPLATES, type BundleTemplate } from "./bundles";
import {
  getFilingGuide,
  type FilingGuide,
} from "./uscisFilingGuides";
import {
  FORM_CHECKLIST_TEMPLATES,
  getTemplate,
} from "./formChecklists";
import { diyTemplateIdForForm } from "./diyFees";
import {
  GUIDED_DIY_AVAILABLE_FORM_CODES,
  LOCKED_PRICE_BY_KEY,
  isGuidedDiyAvailableForForm,
} from "./stripePrices";
import { PREPARED_FOR_YOU_COURSE_LINE } from "./tierDescriptions";
import { unpricedForm, type UnpricedForm } from "./quotedForms";
import { BUNDLE_PRICES } from "./bundlePrices";
import {
  BUNDLE_PAGES,
  resolveBundlePage,
  FEE_FALLBACK_TEXT,
} from "./bundlePages";
import { formLanding, type FormLanding, type SeoFaq } from "./seo";

export { FEE_FALLBACK_TEXT };

// ---------------------------------------------------------------------------
// Codes with a page
// ---------------------------------------------------------------------------

/** Every code that gets a /forms/<code> page: the 105 catalog codes
 *  plus the existing BUNDLE_TEMPLATES codes (deduplicated). */
export function allFormPageCodes(): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const code of [
    ...CATALOG_FORM_CODES,
    ...BUNDLE_TEMPLATES.map((t) => t.formCode),
  ]) {
    if (!seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }
  return codes;
}

const FORM_PAGE_CODE_SET: ReadonlySet<string> = new Set(allFormPageCodes());

// ---------------------------------------------------------------------------
// Rotation navigation (Dec 11, 2026, Part 5) — Prev / Next through the
// catalog in allFormPageCodes() order, wrapping at both ends, so a
// client can walk the forms one by one and add each to the cart as
// they go. DS-260 / DS-160 have no page here (Department of State
// forms), so they are never in the rotation.
// ---------------------------------------------------------------------------

export interface FormRotation {
  /** 1-based position of this form in the catalog order. */
  position: number;
  /** Total number of form pages in the rotation. */
  total: number;
  prevCode: string;
  nextCode: string;
}

export function formRotation(code: string): FormRotation | null {
  const codes = allFormPageCodes();
  const idx = codes.indexOf(code);
  if (idx < 0) return null;
  const total = codes.length;
  return {
    position: idx + 1,
    total,
    prevCode: codes[(idx - 1 + total) % total],
    nextCode: codes[(idx + 1) % total],
  };
}

/** True when /forms/<code> exists — used to link form names on
 *  other surfaces without ever fabricating a link (DS-260 / DS-160
 *  are Department of State forms with no page here). */
export function formPageExists(code: string): boolean {
  return FORM_PAGE_CODE_SET.has(code);
}

// ---------------------------------------------------------------------------
// Fee-line pattern (copied from src/lib/bundlePages.ts)
// ---------------------------------------------------------------------------

/** Only a single clean "$X" figure is summable; multi-option or
 *  "+" figures are shown verbatim, never summed. */
export function summableCents(raw: string): number | null {
  if (raw.includes("/") || raw.includes("+")) return null;
  const m = raw
    .trim()
    .replace(/\.$/, "")
    .match(/^\$([\d,]+)(\s*[—–-].*)?$/);
  if (!m) return null;
  return parseInt(m[1].replace(/,/g, ""), 10) * 100;
}

/** Supporting forms carry no USCIS fee (same set as bundlePages). */
const NO_FEE_CODES: ReadonlySet<string> = new Set([
  "G-1450",
  "G-1650",
  "G-1145",
  "G-639",
  "AR-11",
  "G-28",
]);

export function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(cents / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

// ---------------------------------------------------------------------------
// Checklist resolution — items ONLY from template / bundles data
// ---------------------------------------------------------------------------

export interface FormChecklistModel {
  /** First items, shown free (up to 2). */
  freeItems: string[];
  /** Total real items known for this form in the source data. */
  totalItems: number;
  /** Items beyond the free preview. */
  hiddenCount: number;
  source: "template" | "bundles" | "none";
  /** The checklist template the items came from, when source is
   *  "template". */
  templateName: string | null;
  /** True when the template is shared with other forms — labelled
   *  on the page, as diyFees.ts labels its shared templates. */
  sharedTemplate: boolean;
}

/** Per-form checklist items from FORM_CHECKLIST_TEMPLATES, grouped
 *  by item formCode; the richest list wins (the bundlePages.ts
 *  pattern). */
const TEMPLATE_ITEMS_BY_FORM: Map<
  string,
  { items: string[]; templateName: string }
> = (() => {
  const map = new Map<string, { items: string[]; templateName: string }>();
  for (const t of FORM_CHECKLIST_TEMPLATES) {
    const byForm = new Map<string, string[]>();
    for (const item of t.checklist) {
      const text = item.condition
        ? `${item.title} (${item.condition})`
        : item.title;
      const list = byForm.get(item.formCode) ?? [];
      list.push(text);
      byForm.set(item.formCode, list);
    }
    byForm.forEach((items, code) => {
      if (items.length > (map.get(code)?.items.length ?? 0)) {
        map.set(code, { items, templateName: t.name });
      }
    });
  }
  return map;
})();

const FREE_CHECKLIST_ITEMS = 2;

function resolveChecklist(
  code: string,
  template: BundleTemplate | null
): FormChecklistModel {
  const finish = (
    items: string[],
    source: FormChecklistModel["source"],
    templateName: string | null,
    sharedTemplate: boolean
  ): FormChecklistModel => ({
    freeItems: items.slice(0, FREE_CHECKLIST_ITEMS),
    totalItems: items.length,
    hiddenCount: Math.max(0, items.length - FREE_CHECKLIST_ITEMS),
    source,
    templateName,
    sharedTemplate,
  });

  // 1. The bundles.ts checklist for the 25 template forms.
  if (template) {
    return finish(
      template.checklist.map((c) => c.label),
      "bundles",
      null,
      false
    );
  }

  // 2. The form's checklist template, via the diyFees.ts mapping
  //    (which labels its shared templates).
  const templateId = diyTemplateIdForForm(code);
  if (templateId) {
    const tpl = getTemplate(templateId);
    if (tpl) {
      const own = tpl.checklist.filter((i) => i.formCode === code);
      const items = (own.length > 0 ? own : tpl.checklist).map((i) =>
        i.condition ? `${i.title} (${i.condition})` : i.title
      );
      if (items.length > 0) {
        return finish(
          items,
          "template",
          tpl.name,
          tpl.formsIncluded[0] !== code
        );
      }
    }
  }

  // 3. Any checklist template that carries items for this form.
  const grouped = TEMPLATE_ITEMS_BY_FORM.get(code);
  if (grouped && grouped.items.length > 0) {
    return finish(grouped.items, "template", grouped.templateName, true);
  }

  // 4. No checklist data anywhere — the page says so honestly.
  return finish([], "none", null, false);
}

// ---------------------------------------------------------------------------
// Government fee lines — verbatim from the data, never invented
// ---------------------------------------------------------------------------

export interface FormGovFeeLine {
  label: string;
  /** The verified fee string from the data, or FEE_FALLBACK_TEXT. */
  feeText: string;
  /** Summable single-amount fee in cents, or null when the data
   *  does not state one confirmed figure. */
  feeCents: number | null;
  note?: string;
}

function resolveGovFeeLines(
  code: string,
  template: BundleTemplate | null,
  guide: FilingGuide | null
): FormGovFeeLine[] {
  // Verified nuances the existing data states (never re-typed
  // figures — each line below is carried by the cited source).
  if (code === "I-765") {
    // Standalone figures: formChecklists.ts notes + bundlePages.ts
    // FEE_TEXT_OVERRIDES commentary ("not the standalone $470 online
    // / $520 paper"); the $260 line is the bundlePages override text
    // itself; the $570 line is the I-821+I-765 template's H.R. 1
    // figure in bundles.ts.
    return [
      {
        label: "USCIS fee — I-765 (standalone)",
        feeText:
          "$470 online / $520 paper — standalone (confirm at uscis.gov/fees before paying)",
        feeCents: null,
      },
      {
        label: "USCIS fee — I-765 (with a pending fee-paid I-485)",
        feeText:
          "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
        feeCents: null,
      },
      {
        label: "USCIS fee — I-765 (initial TPS)",
        feeText:
          "$570 — H.R. 1 fee for an initial TPS-based I-765 (statutory portion only — the regular I-765 fee is additional; non-waivable)",
        feeCents: null,
      },
    ];
  }
  if (code === "I-589") {
    // The $100 filing fee is the H.R. 1 I-589 fee. An annual asylum
    // fee also applies while the case is pending, but its yearly
    // amount is NOT yet confirmed on the official fee schedule
    // (Dec 12, 2026 audit, item S-14) — never present it as locked.
    return [
      { label: "USCIS fee — I-589", feeText: "$100", feeCents: 10000 },
      {
        label: "Annual asylum fee — I-589",
        feeText:
          "Annual asylum fee while the case is pending (H.R. 1) — the yearly amount is not yet confirmed; check the current amount on Form G-1055 before you file",
        feeCents: null,
      },
    ];
  }
  if (code === "I-693") {
    return [
      {
        label: "USCIS fee — I-693",
        feeText: "No USCIS fee — the medical exam fee is paid to the doctor",
        feeCents: 0,
        note: "Paid to the doctor, never to us",
      },
    ];
  }

  if (template?.feeBreakdown) {
    const lines: FormGovFeeLine[] = [];
    for (const line of template.feeBreakdown) {
      if (/prep fee/i.test(line.label)) continue; // our fee — separate
      if (/TO BE CONFIRMED/i.test(line.amount)) {
        lines.push({
          label: line.label,
          feeText: FEE_FALLBACK_TEXT,
          feeCents: null,
          note: line.note,
        });
        continue;
      }
      let feeCents: number | null = null;
      if (/^No (separate )?USCIS fee/i.test(line.amount)) {
        feeCents = 0;
      } else if (line.locked && !/DOS fee/i.test(line.label)) {
        // DOS lines are per-case / per-applicant — shown verbatim,
        // never summed (the bundlePages.ts pattern).
        feeCents = summableCents(line.amount);
      }
      lines.push({
        label: line.label,
        feeText: line.amount,
        feeCents,
        note: line.note,
      });
    }
    if (code === "I-131") {
      // The I-131+PAROLE template in bundles.ts states the parole
      // fee: "$1,050 under H.R. 1 (Oct 16, 2026)".
      lines.push({
        label: "USCIS fee — I-131 (parole)",
        feeText: "$1,050 — H.R. 1 parole fee (non-waivable)",
        feeCents: null,
        note: "For parole requests — confirm at uscis.gov/fees before paying.",
      });
    }
    if (lines.length > 0) return lines;
  }

  if (NO_FEE_CODES.has(code)) {
    return [
      {
        label: `USCIS fee — ${code}`,
        feeText: "No USCIS fee",
        feeCents: 0,
      },
    ];
  }
  if (guide?.feeNote) {
    return [
      {
        label: `USCIS fee — ${code}`,
        feeText: guide.feeNote,
        feeCents: summableCents(guide.feeNote),
      },
    ];
  }
  return [
    {
      label: `USCIS fee — ${code}`,
      feeText: FEE_FALLBACK_TEXT,
      feeCents: null,
    },
  ];
}

// ---------------------------------------------------------------------------
// Method ladder — prices ONLY from LOCKED_PRICE_BY_KEY
// ---------------------------------------------------------------------------

export type FormMethodKey =
  | "diy"
  | "guided_diy"
  | "review"
  | "with_you"
  | "for_you";

export interface FormMethodOption {
  key: FormMethodKey;
  label: string;
  /** Locked Stripe price key (src/lib/stripePrices.ts). */
  priceKey: string;
  /** The method value /api/checkout expects, or null. */
  method: string | null;
  cents: number;
  /** False = wired but NOT offered for THIS form (Guided DIY —
   *  offered per form through the gate in stripePrices.ts: only
   *  when this form's teaching video exists; it cannot be
   *  selected while false). */
  offered: boolean;
  note?: string;
}

const PREPARED_FOR_YOU_NOTE_BASE =
  "First hour included, +$75 per extra half hour — we tell you at 45 minutes where we stand. " +
  PREPARED_FOR_YOU_COURSE_LINE;

/** The For You note base for Form I-589 (asylum): asylum is
 *  EXEMPT from the extra half-hour charge (founder lock, Dec 11,
 *  2026) — the note must never tell an asylum client the +$75
 *  meter applies to them. Same course line, same gate tail. */
const PREPARED_FOR_YOU_ASYLUM_NOTE_BASE =
  "First hour included — and asylum is exempt from the extra half-hour charge: if we go past the hour together, you pay nothing more. " +
  PREPARED_FOR_YOU_COURSE_LINE;

/** The For You note with today's course tail (no course exists for
 *  any form yet). resolveMethods swaps the tail per form through
 *  the Guided DIY gate, so the day one form's course opens, this
 *  note stops claiming none exists — with no copy edit here. */
export const PREPARED_FOR_YOU_NOTE =
  PREPARED_FOR_YOU_NOTE_BASE + " No course exists for any form yet.";

export const GUIDED_DIY_NOT_OFFERED_NOTE =
  "Not yet available: the video course for this form is not ready yet";

export const GUIDED_DIY_AVAILABLE_NOTE =
  "The video course for this form is ready — section by section, at your pace";

function resolveMethods(code: string): FormMethodOption[] {
  const p = LOCKED_PRICE_BY_KEY;
  // Guided DIY is gated PER FORM (stripePrices.ts —
  // GUIDED_DIY_AVAILABLE_FORM_CODES): offered only for a form
  // whose teaching video exists. The list is empty today, so
  // every form resolves exactly as before this gate existed.
  const guidedOffered = isGuidedDiyAvailableForForm(code);
  const forYouNoteBase =
    code === "I-589"
      ? PREPARED_FOR_YOU_ASYLUM_NOTE_BASE
      : PREPARED_FOR_YOU_NOTE_BASE;
  const forYouNote = guidedOffered
    ? forYouNoteBase + " This form's course is ready now."
    : GUIDED_DIY_AVAILABLE_FORM_CODES.length > 0
      ? forYouNoteBase +
        " This form's course is not ready yet — yours the day it opens."
      : code === "I-589"
        ? PREPARED_FOR_YOU_ASYLUM_NOTE_BASE +
          " No course exists for any form yet."
        : PREPARED_FOR_YOU_NOTE;
  return [
    {
      key: "diy",
      label: "DIY",
      priceKey: "diy_form",
      method: "diy",
      cents: p.diy_form.amountCents,
      offered: p.diy_form.offered !== false,
    },
    {
      key: "guided_diy",
      label: "Guided DIY",
      priceKey: "guided_diy_form",
      // Sends its method only when this form's gate is open — a
      // closed form's Guided DIY can never be selected or sent.
      method: guidedOffered ? "guided_diy" : null,
      cents: p.guided_diy_form.amountCents,
      offered: guidedOffered,
      note: guidedOffered
        ? GUIDED_DIY_AVAILABLE_NOTE
        : GUIDED_DIY_NOT_OFFERED_NOTE,
    },
    {
      key: "review",
      label: "Review",
      priceKey: "review_form",
      method: "review",
      cents: p.review_form.amountCents,
      offered: p.review_form.offered !== false,
    },
    {
      key: "with_you",
      label: "Prepared With You",
      priceKey: "we_file_it_form",
      method: "with_you",
      cents: p.we_file_it_form.amountCents,
      offered: p.we_file_it_form.offered !== false,
    },
    {
      key: "for_you",
      label: "Prepared For You",
      priceKey: "prepared_for_you_form",
      method: "for_you",
      cents: p.prepared_for_you_form.amountCents,
      offered: p.prepared_for_you_form.offered !== false,
      note: forYouNote,
    },
  ];
}

// ---------------------------------------------------------------------------
// Buy kind — the exceptions to the standard ladder
// ---------------------------------------------------------------------------

export type FormBuyKind =
  | "ladder" // the standard flat method ladder
  | "ar11" // single locked price $19.70, no method, no ladder
  | "flat" // I-140G — its locked flat price, no method
  | "quoted" // UNPRICED_FORMS quoted individually — no buy box
  | "medical" // I-693 — the civil surgeon completes it — no buy box
  | "attorney_only" // G-28 / G-28I — attorney / DOJ only — no buy box
  | "included" // $0 supporting form, included with any case
  | "reference" // free USCIS reference — never sold, no buy box
  | "bundle_template"; // combo template codes (e.g. "I-130+NVC")

// Free USCIS references (Dec 12, 2026, founder-approved parity fix):
// the fee schedule and the poverty-guidelines tables are USCIS's own
// reference documents — nobody files them and there is nothing to
// prepare or sell. The static directory never sold them either.
// Their pages stay live as free references; they carry no buy box
// and no method ladder.
const FREE_REFERENCE_CODES: ReadonlySet<string> = new Set([
  "G-1055", // the USCIS fee schedule itself
  "I-864P", // the poverty-guidelines table for the Affidavit of Support
  "I-912P", // the poverty-guidelines table for fee-waiver requests
]);

// $0 rider forms (Dec 12, 2026, same fix): documents that only ever
// ride inside another filing or its interview — a payment
// authorization (G-1650 / G-1651, the G-1450 class), the
// e-notification sheet (G-1145), the biographic sheet filed with an
// I-765 (G-325A), the interpreter's declaration signed at the
// interview (G-1256) — plus I-130A, which is free with Form I-130
// and never sold alone. Same "included" state G-1450 reaches
// through its bundle template below; the static directory sells
// none of them.
const INCLUDED_RIDER_CODES: ReadonlySet<string> = new Set([
  "I-130A",
  "G-1650",
  "G-1651",
  "G-1145",
  "G-325A",
  "G-1256",
]);

/** What each free reference IS — the page's price section and its
 *  FAQ answer both speak from this one line, so they cannot drift. */
export const FREE_REFERENCE_WHAT: Record<string, string> = {
  "G-1055": "USCIS's own fee schedule",
  "I-864P":
    "the official poverty-guidelines table used with the Affidavit of Support",
  "I-912P":
    "the official poverty-guidelines table for fee-waiver requests",
};

function resolveBuyKind(
  code: string,
  template: BundleTemplate | null
): { buyKind: FormBuyKind; buyPriceKey: string | null; buyPriceCents: number | null } {
  if (code === "AR-11") {
    const price = LOCKED_PRICE_BY_KEY.ar11;
    return { buyKind: "ar11", buyPriceKey: price.key, buyPriceCents: price.amountCents };
  }
  if (code === "I-140G") {
    const price = LOCKED_PRICE_BY_KEY["i-140g_flat"];
    return { buyKind: "flat", buyPriceKey: price.key, buyPriceCents: price.amountCents };
  }
  if (code === "G-28" || code === "G-28I") {
    return { buyKind: "attorney_only", buyPriceKey: null, buyPriceCents: null };
  }
  if (FREE_REFERENCE_CODES.has(code)) {
    return { buyKind: "reference", buyPriceKey: null, buyPriceCents: null };
  }
  if (INCLUDED_RIDER_CODES.has(code)) {
    return { buyKind: "included", buyPriceKey: null, buyPriceCents: null };
  }
  const unpriced = unpricedForm(code);
  if (unpriced) {
    return {
      buyKind: code === "I-693" ? "medical" : "quoted",
      buyPriceKey: null,
      buyPriceCents: null,
    };
  }
  if (code.includes("+")) {
    return { buyKind: "bundle_template", buyPriceKey: null, buyPriceCents: null };
  }
  // A template whose own fee breakdown prices preparation at $0
  // (the universal supporting forms) is included, never sold.
  const prepLine = template?.feeBreakdown?.find((l) => /prep fee/i.test(l.label));
  if (prepLine && prepLine.amount.trim().startsWith("$0")) {
    return { buyKind: "included", buyPriceKey: null, buyPriceCents: null };
  }
  return { buyKind: "ladder", buyPriceKey: null, buyPriceCents: null };
}

// ---------------------------------------------------------------------------
// "Usually filed with" — bundle membership from bundlePrices.ts
// ---------------------------------------------------------------------------

export interface FormBundleRef {
  slug: string;
  title: string;
  /** The bundle's one price, cents — from the locked Stripe map
   *  via resolveBundlePage (0 = included with any case). */
  priceCents: number;
  /** How the price is stated (Dec 11, 2026 — select-your-forms
   *  bundles): a selectable bundle never shows a bare fixed price
   *  a client's selection could contradict. */
  priceText: string;
  bundleId: string;
}

function resolveUsuallyFiledWith(code: string): FormBundleRef[] {
  const refs: FormBundleRef[] = [];
  const seen = new Set<string>();
  for (const def of BUNDLE_PRICES) {
    if (!def.forms.includes(code)) continue;
    for (const page of BUNDLE_PAGES) {
      if (page.bundleId !== def.id || seen.has(page.slug)) continue;
      seen.add(page.slug);
      const priceCents = resolveBundlePage(page).priceCents;
      const priceText =
        def.id === "universal-supporting"
          ? "Included — $0"
          : page.pathId === "asylum"
            ? "$850 all-in"
            : def.id === "family-adjustment"
              ? "$999 for the full set of 5 forms"
              : "$250 per form — build your bundle";
      refs.push({
        slug: page.slug,
        title: page.title,
        priceCents,
        priceText,
        bundleId: def.id,
      });
    }
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Deadline chip — ONLY a rule an existing lib states, extracted
// verbatim from that source. No new legal claims.
// ---------------------------------------------------------------------------

const DEADLINE_PATTERNS: Record<string, RegExp> = {
  "I-751": /90-day window/i,
  "I-589": /within 1 year/i,
  "N-400": /file up to 90 days before/i,
  "I-90": /card does|expired card can/i,
};

function resolveDeadlineChip(
  code: string,
  template: BundleTemplate | null,
  guide: FilingGuide | null
): string | null {
  const pattern = DEADLINE_PATTERNS[code];
  if (!pattern) return null;
  const corpus: string[] = [];
  if (guide) {
    corpus.push(...guide.warnings);
    for (const q of guide.questions) {
      if (q.text) corpus.push(q.text);
      if (q.help) corpus.push(q.help);
      if (q.warning) corpus.push(q.warning);
      for (const o of q.options ?? []) corpus.push(o);
    }
  }
  if (template) {
    corpus.push(template.uscisFeeNote);
    if (template.note) corpus.push(template.note);
  }
  const templateId = diyTemplateIdForForm(code);
  const tpl = templateId ? getTemplate(templateId) : null;
  if (tpl) corpus.push(tpl.summary, tpl.stage4Note);
  // Single-form bundles state the rule in their locked why-copy
  // (e.g. Green Card Renewal: "your card does [expire]").
  for (const def of BUNDLE_PRICES) {
    if (def.forms.length === 1 && def.forms[0] === code) {
      for (const page of BUNDLE_PAGES) {
        if (page.bundleId === def.id) corpus.push(page.why);
      }
    }
  }
  for (const text of corpus) {
    for (const sentence of text.split(/(?<=[.!])\s+/)) {
      const s = sentence.trim();
      if (s && pattern.test(s)) return s;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// The resolved page model
// ---------------------------------------------------------------------------

export interface FormPageModel {
  code: string;
  name: string;
  isCatalogForm: boolean;
  isTemplateForm: boolean;
  /** The locked seo.ts landing for the 25 template forms. */
  landing: FormLanding | null;
  /** The USCIS filing guide (all 105 catalog codes), or null for
   *  combo template codes. */
  guide: FilingGuide | null;
  checklist: FormChecklistModel;
  methods: FormMethodOption[];
  buyKind: FormBuyKind;
  /** For buyKind "ar11" / "flat": the locked price key + cents. */
  buyPriceKey: string | null;
  buyPriceCents: number | null;
  /** For buyKind "quoted" / "medical": the locked quoted state. */
  unpriced: UnpricedForm | null;
  govFeeLines: FormGovFeeLine[];
  /** Sum of the government lines whose amounts the data states as
   *  one confirmed figure, cents. */
  uscisKnownCents: number;
  /** True when EVERY government line carries a confirmed figure,
   *  so an exact government subtotal and full total can be shown. */
  uscisComplete: boolean;
  usuallyFiledWith: FormBundleRef[];
  deadlineChip: string | null;
}

/**
 * Page-specific FAQs for one form page (Dec 11, 2026, "Nothing
 * Missing" pass) — every answer is built ONLY from this page's own
 * resolved model (real checklist items or the honest none-line,
 * verbatim government fee lines, locked method prices, real bundle
 * membership, real deadline chip). The page renders these visibly
 * AND emits them as FAQPage JSON-LD, so the schema can never claim
 * content the page does not show. No fee, item, or deadline is
 * invented here — an absent fact produces an honest answer or no
 * question at all.
 */
export function formPageFaqs(page: FormPageModel): SeoFaq[] {
  const faqs: SeoFaq[] = [];
  const source = "This page's own data (formPages.ts) — checklist templates / bundles catalog / locked prices";
  faqs.push({
    question: `What documents do I need for Form ${page.code}?`,
    answer:
      page.checklist.source === "none"
        ? `The documents you need for Form ${page.code} open with your personal checklist when you start, built from the official USCIS instructions for Form ${page.code}. No checklist items are published for this form yet, and none are invented.`
        : `The first documents on the Form ${page.code} checklist are: ${page.checklist.freeItems.join("; ")}.` +
          (page.checklist.hiddenCount > 0
            ? ` The full checklist has ${page.checklist.totalItems} items — it opens with membership, or free for the forms in your purchased case.`
            : ""),
    source,
  });
  faqs.push({
    question: `What is the USCIS fee for Form ${page.code}?`,
    answer:
      page.govFeeLines.map((l) => `${l.label}: ${l.feeText}`).join(" ") +
      (page.uscisComplete
        ? ""
        : " Where the fee data states more than one option, the exact amount is confirmed from the current USCIS fee schedule before you pay."),
    source,
  });
  if (page.buyKind === "ladder") {
    const offered = page.methods.filter((m) => m.offered);
    faqs.push({
      question: `How much does help preparing Form ${page.code} cost?`,
      answer:
        `You choose the method: ${offered.map((m) => `${m.label} ${formatCents(m.cents)}`).join(" · ")}. ` +
        PREPARED_FOR_YOU_COURSE_LINE +
        ` No course exists for any form yet. Our fee and the USCIS fee are always on separate lines.`,
      source,
    });
  } else if (page.buyKind === "ar11" || page.buyKind === "flat") {
    faqs.push({
      question: `How much does help preparing Form ${page.code} cost?`,
      answer: `Form ${page.code} carries its own locked flat preparation price: ${page.buyPriceCents !== null ? formatCents(page.buyPriceCents) : "TO BE CONFIRMED"}. Our fee and the USCIS fee are always on separate lines.`,
      source,
    });
  } else if (page.buyKind === "included") {
    faqs.push({
      question: `How much does help preparing Form ${page.code} cost?`,
      answer: `Form ${page.code} is a supporting form — it carries no preparation fee and no USCIS fee. It is included at $0 with any case, and the form itself is always free from USCIS.`,
      source,
    });
  } else if (page.buyKind === "reference") {
    faqs.push({
      question: `How much does help preparing Form ${page.code} cost?`,
      answer: `Form ${page.code} is a free USCIS reference — ${FREE_REFERENCE_WHAT[page.code] ?? "an official USCIS reference"}. It is not a form we prepare or sell, and it is always free from USCIS. We only ever charge for our work on a real filing.`,
      source,
    });
  }
  if (page.deadlineChip) {
    faqs.push({
      question: `Is there a deadline for Form ${page.code}?`,
      answer: page.deadlineChip,
      source,
    });
  }
  if (page.usuallyFiledWith.length > 0) {
    faqs.push({
      question: `What is Form ${page.code} usually filed with?`,
      answer: `Form ${page.code} is often filed in: ${page.usuallyFiledWith.map((b) => `${b.title} (${b.priceText})`).join("; ")}. A bundle is a suggestion, never an automatic switch — you choose.`,
      source,
    });
  }
  return faqs;
}

export function resolveFormPage(code: string): FormPageModel | null {
  if (!FORM_PAGE_CODE_SET.has(code)) return null;
  const template =
    BUNDLE_TEMPLATES.find((t) => t.formCode === code) ?? null;
  const guide = getFilingGuide(code);
  const landing = formLanding(code);
  const govFeeLines = resolveGovFeeLines(code, template, guide);
  const { buyKind, buyPriceKey, buyPriceCents } = resolveBuyKind(
    code,
    template
  );
  return {
    code,
    name: template?.name ?? guide?.title ?? code,
    isCatalogForm: CATALOG_FORM_CODES.includes(code),
    isTemplateForm: template !== null,
    landing,
    guide,
    checklist: resolveChecklist(code, template),
    methods: resolveMethods(code),
    buyKind,
    buyPriceKey,
    buyPriceCents,
    unpriced: unpricedForm(code),
    govFeeLines,
    uscisKnownCents: govFeeLines.reduce(
      (sum, l) => sum + (l.feeCents ?? 0),
      0
    ),
    uscisComplete:
      govFeeLines.length > 0 && govFeeLines.every((l) => l.feeCents !== null),
    usuallyFiledWith: resolveUsuallyFiledWith(code),
    deadlineChip: resolveDeadlineChip(code, template, guide),
  };
}
