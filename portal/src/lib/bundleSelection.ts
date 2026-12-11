// Bundle form selection — SELECT-YOUR-FORMS model (founder, Dec 11,
// 2026: Bundle 11 repriced ~3:47 PM EST, then generalized to every
// bundle ~3:51 PM EST — "the system can allow client to click on the
// form number that they want so that it can add the math for the
// bundle because some are optional they may not need them").
//
// THE MODEL (expert design, founder-delegated — "do it your way"):
//   * Every bundle page carries a selector over the bundle's own
//     forms (the page's cheatsheet stages — nothing invented here).
//   * REQUIRED billable forms are pre-ticked and LOCKED ON — the
//     bundle cannot work without them.
//   * OPTIONAL billable forms are tickable at $250 each (the locked
//     Prepared With You per-form price, src/lib/stripePrices.ts).
//   * $0-count forms under the locked counting rules (I-130A free
//     with I-130; I-693 prepared-not-counted; I-907 counts $0;
//     supplements and client-filed forms not counted) render as
//     "$0 — included" lines and never add to the total.
//   * Price = selected billable forms x $250, recomputed live on
//     the page and RECOMPUTED HERE, server-side, at checkout from
//     the submitted form codes. A client-supplied total is never
//     trusted — it is only checked against this computation.
//   * FAMILY RULE: the $999 price / "save $251" applies ONLY when
//     the selection is the full default set of the Family bundle's
//     5 billable forms. Any smaller selection prices at selected
//     x $250 with NO saving claimed.
//   * FULL-SET RULE (every other bundle): at the full default
//     selection the bundle's own locked Stripe Price is charged
//     (its amount equals billable x $250 — verified in the smoke);
//     a smaller selection charges per-form Prepared With You lines.
//   * HUMANITARIAN TRACKS (founder correction, Dec 11, 2026
//     ~4:12 PM EST — "you missed this bundle"): Bundle 8 is NOT
//     left out. Each humanitarian page carries the selector in
//     track shape: the page's own Stage 1 form is the
//     required/locked core, and the Stage 2 forms are optional
//     ticks at $250 each, starting unticked. Track bases: Asylum
//     Stage 1 stays the $850 all-in package (I-589 + personal
//     statement — the founder's lock; Stage 2 ticks add $250 each
//     ON TOP, and the $850 base is priced here server-side, never
//     client-supplied); U Visa core (I-918) is $250; VAWA core
//     (I-360) is $250 and prices purely by selection — there is
//     NO flat $750 VAWA price anymore (the old $750 was I-360 +
//     I-485 + I-765 ticked). One track per case. The protected
//     lane is senior to the selector: safety information stays
//     free and ungated, preparer help is clerical only, and the
//     attorney / DOJ door stays prominent on all three pages.
//   * BUNDLE 11 OVERRIDE (founder, Dec 11, 2026): in Extend /
//     Change Status ONLY, I-539A counts at $250 like any other
//     form, superseding the supplements-not-counted rule for this
//     bundle alone. Its four forms are all genuinely as-needed, so
//     none is locked — and (founder amendment, ~4:08 PM EST) none
//     starts ticked either, like every optional form everywhere.
//     Its old flat $250 Stripe Price is never charged through the
//     selector — every Bundle 11 selection charges per-form lines.
//   * Universal Supporting is $0 and included with any case — no
//     selector, nothing to charge.
//   * Bundles stay PAY IN FULL ONLY (enforced in checkoutSession).
//
// This module is the single source both sides read: the bundle page
// renders the model, and lib/checkoutSession.ts validates and
// prices every bundle-selection checkout through
// validateBundleSelection(). No amount is hard-coded here beyond
// the locked per-form price constant it imports.

import {
  bundlePageDef,
  resolveBundlePage,
  type BundleFeeLine,
  type BundlePageDef,
} from "./bundlePages";
import { getBundlePrice } from "./bundlePrices";
import {
  WE_FILE_IT_FEE_CENTS,
  getLockedPriceById,
  getLockedPriceByKey,
} from "./stripePrices";

/** Founder override, Bundle 11 only (Dec 11, 2026): these four
 *  forms each count $250 in Extend / Change Status — I-539A
 *  included, against the general supplements rule. */
export const BUNDLE_11_SELECTABLE_CODES = [
  "I-539",
  "I-539A",
  "I-134",
  "I-765",
] as const;

/** Humanitarian track shape (founder correction, Dec 11, 2026):
 *  the Stage 1 core form per path — required and locked. */
export const HUMANITARIAN_CORE_CODES: Record<string, string[]> = {
  asylum: ["I-589"],
  "u-visa": ["I-918"],
  vawa: ["I-360"],
};

/** The Stage 2 forms per humanitarian path — optional ticks at
 *  $250 each, starting unticked (founder correction, Dec 11,
 *  2026). Only forms in the page's own stages can be ticked; the
 *  VAWA stage carries I-192 as a conditional form for this. */
export const HUMANITARIAN_STAGE2_CODES: Record<string, string[]> = {
  asylum: ["I-765"],
  "u-visa": ["I-192", "I-765"],
  vawa: ["I-765", "I-192", "I-485", "I-131"],
};

export type BundleSelectionEntryKind = "required" | "optional" | "included";

export interface BundleSelectionEntry {
  /** Base form code ("I-693"), used for selection + validation. */
  code: string;
  /** Display code as the page shows it ("I-693 (Part 1)"). */
  displayCode: string;
  label: string;
  kind: BundleSelectionEntryKind;
  /** Our preparation price for this line: $250 or $0. */
  priceCents: number;
  /** "Required" / "Optional" / "Only if it applies". */
  requirementLabel: string;
  condition?: string;
  /** The verified government-fee line for this form. */
  feeText: string;
  feeCents: number | null;
  paidToNote: string;
  /** Ticked when the page first renders. */
  defaultSelected: boolean;
}

export interface BundleSelectionModel {
  slug: string;
  bundleId: string;
  title: string;
  entries: BundleSelectionEntry[];
  /** Government-fee lines that are not selectable forms (e.g. the
   *  consular stage's DS review fee) — always shown. */
  extraFeeLines: BundleFeeLine[];
  /** Billable forms that cannot be unticked. */
  requiredCodes: string[];
  /** Every billable form (required + optional), in page order. */
  billableCodes: string[];
  /** Billable forms ticked when the page first renders. */
  defaultSelectedCodes: string[];
  /** The bundle's own locked Stripe Price, charged at the full
   *  default selection. Null for Bundle 11 (per-form lines always). */
  fixedPriceId: string | null;
  fixedPriceCents: number | null;
  /** Humanitarian track page (Bundle 8): the core is the track
   *  base and Stage 2 forms are per-form ticks — no full-set
   *  fixed Price is ever charged through the selector. */
  isTrack: boolean;
  /** The fixed Stage 1 base (Asylum only: $850 all-in, charged
   *  via basePriceId). 0 on every other page. */
  basePriceCents: number;
  basePriceId: string | null;
  /** True only for the Family bundle (the one approved saving). */
  isFamily: boolean;
  /** The approved saving at the full Family selection ($251). */
  familySavingCents: number;
  perFormCents: number;
}

/** Display codes may carry suffixes ("I-693 (Part 1)") — selection
 *  always works on the base code. */
function baseCode(displayCode: string): string {
  return displayCode.replace(/ \(Part 1\)$/, "");
}

function isSelectableDef(def: BundlePageDef): boolean {
  if (def.bundleId === "universal-supporting") return false; // $0
  return true;
}

/** Build the selection model for a bundle page, or null when the
 *  page carries no selector (Asylum fixed package, Universal
 *  Supporting $0). All figures resolve from the locked libs. */
export function buildBundleSelectionModel(
  def: BundlePageDef
): BundleSelectionModel | null {
  if (!isSelectableDef(def)) return null;
  const price = getBundlePrice(def.bundleId);
  if (!price) return null;
  const resolved = resolveBundlePage(def);

  // The billable set: core + Stage 2 ticks for a Humanitarian
  // track page, the founder override for Bundle 11, else the
  // bundle's locked billable forms.
  let billable: string[];
  let fixedPriceId: string | null;
  let isTrack = false;
  let basePriceId: string | null = null;
  let basePriceCents = 0;
  let coreSet = new Set<string>();
  if (def.slug === "extend-change-status") {
    billable = [...BUNDLE_11_SELECTABLE_CODES];
    fixedPriceId = null; // per-form lines for every selection
  } else if (def.pathId) {
    const path = price.paths?.find((p) => p.pathId === def.pathId);
    if (!path) return null;
    isTrack = true;
    const coreCodes = HUMANITARIAN_CORE_CODES[def.pathId] ?? [];
    coreSet = new Set(coreCodes);
    billable = [
      ...coreCodes,
      ...(HUMANITARIAN_STAGE2_CODES[def.pathId] ?? []),
    ];
    fixedPriceId = null; // tracks never charge a full-set Price
    if (def.pathId === "asylum") {
      // The $850 all-in Stage 1 base rides its own locked Price;
      // Stage 2 ticks add per-form lines on top.
      basePriceId = path.priceId;
      basePriceCents = getLockedPriceById(path.priceId)?.amountCents ?? 0;
    }
  } else {
    billable = [...price.billableForms];
    fixedPriceId = price.priceId ?? null;
  }
  const billableSet = new Set(billable);
  const fixedPriceCents = fixedPriceId
    ? (getLockedPriceById(fixedPriceId)?.amountCents ?? null)
    : null;

  const feeByCode = new Map<string, BundleFeeLine>();
  for (const line of resolved.feeLines) {
    const code = baseCode(line.code);
    if (!feeByCode.has(code)) feeByCode.set(code, line);
  }

  const seen = new Set<string>();
  const entries: BundleSelectionEntry[] = [];
  for (const stage of resolved.stages) {
    for (const form of stage.forms) {
      const code = baseCode(form.code);
      if (seen.has(code)) continue;
      seen.add(code);
      const fee = feeByCode.get(code);
      const isBillable = billableSet.has(code);
      // Track pages (Bundle 8): the Stage 1 core is locked, the
      // Stage 2 forms are ticks — the sheet's own required /
      // conditional flags do not decide on a track page (the
      // VAWA I-485 is a Stage 2 tick, not a locked form).
      // Bundle 11 exception (founder, Dec 11, 2026): all four of
      // its forms are genuinely as-needed, so NONE is locked —
      // not even the I-539 the cheatsheet marks "required".
      const kind: BundleSelectionEntryKind = !isBillable
        ? "included"
        : isTrack
          ? coreSet.has(code)
            ? "required"
            : "optional"
          : def.slug !== "extend-change-status" &&
              (form.requirement === "required" || form.locked)
            ? "required"
            : "optional";
      entries.push({
        code,
        displayCode: form.code,
        label: form.label,
        kind,
        // The Asylum core carries the $850 all-in Stage 1 base;
        // every other billable form is the $250 per-form price.
        priceCents: !isBillable
          ? 0
          : basePriceCents > 0 && coreSet.has(code)
            ? basePriceCents
            : WE_FILE_IT_FEE_CENTS,
        requirementLabel: fee?.requirementLabel ?? "Required",
        condition: form.condition ?? fee?.condition,
        feeText: fee?.feeText ?? "Confirmed before you pay",
        feeCents: fee?.feeCents ?? null,
        paidToNote: fee?.paidToNote ?? "Paid to the government, never to us",
        defaultSelected: false, // set below, once kinds are known
      });
    }
  }

  const entryCodes = new Set(entries.map((e) => e.code));
  const extraFeeLines = resolved.feeLines.filter(
    (line) => !entryCodes.has(baseCode(line.code))
  );

  const billableCodes = entries
    .filter((e) => e.kind !== "included")
    .map((e) => e.code);
  const requiredCodes = entries
    .filter((e) => e.kind === "required")
    .map((e) => e.code);

  // Defaults (founder amendment, Dec 11, 2026 ~4:08 PM EST):
  // ONLY the required forms start ticked — every optional form
  // starts UNSELECTED in every bundle, Bundle 11 included (it has
  // no required forms, so it opens with nothing ticked). The page
  // opens at the required-core price and the total grows as the
  // client ticks what their case needs. For the Family bundle
  // that means it opens at $750 (I-130 + I-485 + I-864); ticking
  // both optionals completes the full set and the $999 Family
  // price + the $251 saving appear at that moment.
  const defaultSelectedCodes = [...requiredCodes];
  const defaultSet = new Set(defaultSelectedCodes);
  for (const entry of entries) {
    entry.defaultSelected =
      entry.kind === "required" ||
      (entry.kind === "optional" && defaultSet.has(entry.code));
  }

  const isFamily = def.bundleId === "family-adjustment";
  return {
    slug: def.slug,
    bundleId: def.bundleId,
    title: def.title,
    entries,
    extraFeeLines,
    requiredCodes,
    billableCodes,
    defaultSelectedCodes,
    fixedPriceId,
    fixedPriceCents,
    isTrack,
    basePriceCents,
    basePriceId,
    isFamily,
    familySavingCents: isFamily ? price.savingCents : 0,
    perFormCents: WE_FILE_IT_FEE_CENTS,
  };
}

export type BundleSelectionValidation =
  | {
      ok: true;
      slug: string;
      /** The billable forms selected, in page order. */
      billableCodes: string[];
      totalCents: number;
      /** "fixed" charges the bundle's own locked Price (full
       *  default selection); "per_form" charges Prepared With You
       *  per-form lines; "track" charges a humanitarian track —
       *  the Stage 1 base line (Asylum) plus per-form Stage 2
       *  lines. The charge itself is `lines`, never this label. */
      mode: "fixed" | "per_form" | "track";
      /** The exact locked Prices to charge, in order. */
      lines: { priceId: string; quantity: number }[];
      isFullSet: boolean;
      /** > 0 only for the Family bundle at its full selection. */
      savingCents: number;
    }
  | { ok: false; error: string };

/** Server-side validation + pricing for a bundle selection. The
 *  total is recomputed from the submitted form codes against the
 *  locked libs — a client-supplied total is never trusted (the
 *  checkout layer compares it and rejects a mismatch). */
export function validateBundleSelection(
  slug: string,
  submittedCodes: unknown
): BundleSelectionValidation {
  const def = bundlePageDef(typeof slug === "string" ? slug.trim() : "");
  if (!def) {
    return { ok: false, error: `Unknown bundle "${slug}". Nothing was charged.` };
  }
  if (def.bundleId === "universal-supporting") {
    return {
      ok: false,
      error:
        "The Universal Supporting forms are included at $0 with any case — there is nothing to buy. Nothing was charged.",
    };
  }
  const model = buildBundleSelectionModel(def);
  if (!model) {
    return { ok: false, error: `Bundle "${slug}" cannot be priced. Nothing was charged.` };
  }
  if (!Array.isArray(submittedCodes) || submittedCodes.length === 0) {
    return {
      ok: false,
      error: "Choose at least one form for this bundle. Nothing was charged.",
    };
  }
  const universe = new Set(model.entries.map((e) => e.code));
  const submitted = new Set<string>();
  for (const raw of submittedCodes) {
    const code = typeof raw === "string" ? raw.trim() : "";
    if (!code || !universe.has(code)) {
      return {
        ok: false,
        error: `Form "${typeof raw === "string" ? raw : ""}" is not part of the ${model.title} bundle. Nothing was charged.`,
      };
    }
    submitted.add(code);
  }
  const billableCodes = model.billableCodes.filter((c) => submitted.has(c));
  const missingRequired = model.requiredCodes.filter((c) => !submitted.has(c));
  if (missingRequired.length > 0) {
    return {
      ok: false,
      error: `Form ${missingRequired.join(", ")} is required in this bundle and cannot be left out — the bundle cannot work without it. Nothing was charged.`,
    };
  }
  if (billableCodes.length === 0) {
    return {
      ok: false,
      error: "Choose at least one form for this bundle. Nothing was charged.",
    };
  }
  const isFullSet =
    billableCodes.length === model.billableCodes.length &&
    model.billableCodes.every((c) => submitted.has(c));

  const perForm = getLockedPriceByKey("we_file_it_form");
  if (!perForm) {
    return { ok: false, error: "The per-form Price is not configured. Nothing was charged." };
  }

  // Humanitarian tracks: the charge is the Stage 1 base line
  // (Asylum's $850 all-in Price — priced HERE from the locked
  // map, never client-supplied) plus one per-form line per
  // ticked Stage 2 form. U Visa / VAWA cores are ordinary $250
  // per-form lines. No track ever charges a full-set Price and
  // no track claims a saving.
  if (model.isTrack) {
    const lines: { priceId: string; quantity: number }[] = [];
    let totalCents = 0;
    let perFormCount = 0;
    for (const entry of model.entries) {
      if (!submitted.has(entry.code) || entry.kind === "included") continue;
      totalCents += entry.priceCents;
      if (model.basePriceId && entry.priceCents === model.basePriceCents) {
        lines.push({ priceId: model.basePriceId, quantity: 1 });
      } else {
        perFormCount += 1;
      }
    }
    if (perFormCount > 0) {
      lines.push({ priceId: perForm.priceId, quantity: perFormCount });
    }
    return {
      ok: true,
      slug: def.slug,
      billableCodes,
      totalCents,
      mode: "track",
      lines,
      isFullSet,
      savingCents: 0,
    };
  }

  // Full default selection → the bundle's own locked Price, but
  // ONLY when that Price's amount is exactly what the selection
  // math says (billable x $250, or the Family $999). If the locked
  // amount ever disagreed, per-form lines keep the charge honest.
  if (isFullSet && model.fixedPriceId && model.fixedPriceCents !== null) {
    const expectedFixedCents = model.isFamily
      ? model.billableCodes.length * model.perFormCents - model.familySavingCents
      : model.billableCodes.length * model.perFormCents;
    if (model.fixedPriceCents === expectedFixedCents) {
      return {
        ok: true,
        slug: def.slug,
        billableCodes,
        totalCents: model.fixedPriceCents,
        mode: "fixed",
        lines: [{ priceId: model.fixedPriceId, quantity: 1 }],
        isFullSet,
        savingCents: model.isFamily ? model.familySavingCents : 0,
      };
    }
  }

  return {
    ok: true,
    slug: def.slug,
    billableCodes,
    totalCents: billableCodes.length * model.perFormCents,
    mode: "per_form",
    lines: [{ priceId: perForm.priceId, quantity: billableCodes.length }],
    isFullSet,
    savingCents: 0,
  };
}
