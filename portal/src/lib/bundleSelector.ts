// Form & Bundle Selector — data, edition alerts, validation, price
// summary (Dec 3, 2026 — professional dashboards).
//
// Pure functions + locked data only — no Supabase, no secrets — so
// the smoke test can prove them without a database. The page
// (/portal/bundles) renders this; the save route
// (POST /api/cases/[id]/bundle-selection) re-validates the same way
// server-side and never trusts the client's claim.
//
// SOURCES — every price and edition below is locked, never invented:
//   * The 16 bundles + their forms/stages: BUNDLES_CHEATSHEET
//     (src/lib/bundleCheatsheet.ts).
//   * FLAT MODEL (Dec 10, 2026): there are no Basic / Standard /
//     Premium tiers. Prepared With You is ONE flat price — $250 per form,
//     the shared we_file_it_form Stripe Price
//     (src/lib/stripePrices.ts); AR-11 is the one exception at
//     $19.70. Bundle totals come from src/lib/bundlePrices.ts
//     (billable forms x $250 minus an approved saving — only the
//     Family Bundle has one: $1,250 -> $999, Pay in Full only).
//     Every bundle's Stripe Price was created live on Dec 10,
//     2026 and is wired in src/lib/bundlePrices.ts +
//     src/lib/stripePrices.ts, so the computed totals are the
//     charged prices.
//
// HARD RULES enforced here (founder-locked):
//   * Form I-942 is ELIMINATED — it is never listed (no locked price
//     exists for it; the N-400 reduced fee is built into N-400 Part
//     10). Any selection containing I-942 is rejected.
//   * Form I-914 edition 09/14/26 is UNVERIFIED — the alert says
//     "verify the current edition at uscis.gov", never "mandatory".
//   * Forms G-1450 / G-1650 are PAYMENT forms, not orderable forms —
//     they never appear in the orderable list and any selection
//     containing them is rejected. They belong in the payment
//     section only.
//   * Form G-28 is attorney / DOJ ONLY, no exception. It is never in
//     the orderable list. The server adds it to a saved selection
//     only when the verified caller role is attorney or nonprofit.
//     A client, preparer or student sending G-28 is rejected.
//   * Only the family bundle has a live combined Stripe Price
//     ($999). Every other bundle shows its computed flat total
//     from bundlePrices.ts as display-only (placeholder Price ID —
//     not sold online yet) or its forms' flat $250 prices. No
//     combined price is ever invented beyond that locked arithmetic.

import {
  BUNDLES_CHEATSHEET,
  type CheatsheetBundle,
} from "./bundleCheatsheet";
import {
  LOCKED_STRIPE_PRICES,
  getLockedPriceByKey,
  AR11_FEE_CENTS,
  WE_FILE_IT_FEE_CENTS,
} from "./stripePrices";
import { BUNDLE_TEMPLATES } from "./bundles";
import { getBundlePrice, bundlePriceIdIsPlaceholder } from "./bundlePrices";
import { isUnpricedForm } from "./quotedForms";

/** @deprecated Legacy tier type — the flat model has no tiers.
 *  Kept only so older callers that still pass a `tier` field
 *  compile; the value is accepted and IGNORED, never priced. */
export type SelectorTier = string;

/** The Prepared With You level, in plain words (lib/tierDescriptions
 *  LEVEL_MEANING.we_file_it carries the same promise). Constant name
 *  kept from the "We File It" era — internal only. */
export const WE_FILE_IT_MEANING =
  "Prepared With You — $250 flat per form: a live session — you fill in the form in your own account while your preparer teaches you live, step by step. USCIS government fees are separate.";

/** 2026 mandatory-edition alerts — verified facts only. Shown only
 *  for the forms actually selected. */
export interface EditionAlert {
  formCode: string;
  text: string;
}

export const EDITION_ALERTS: readonly EditionAlert[] = [
  {
    formCode: "I-864",
    text: "Form I-864 must use the 08/24/26 edition (mandatory since Oct 1, 2026).",
  },
  {
    formCode: "I-131",
    text: "Form I-131 must use the 04/22/26 edition (mandatory from Dec 21, 2026 — earlier editions are rejected if submitted or postmarked on or after that date).",
  },
  {
    formCode: "I-485",
    text: "Form I-485 is paper only, USCIS fee $1,440, mandatory 09/18/26 edition.",
  },
  {
    formCode: "I-693",
    text: "Form I-693 is valid only while the I-485 it supports is pending (the no-expiry rule changed June 11, 2025).",
  },
  {
    formCode: "I-589",
    text: "Asylum (Form I-589) generally must be filed within 1 year of last U.S. arrival.",
  },
  {
    formCode: "I-914",
    text: "Verify the current Form I-914 edition at uscis.gov before filing.",
  },
];

export function editionAlertsForForms(formCodes: readonly string[]): EditionAlert[] {
  const wanted = new Set(formCodes.map((c) => c.toUpperCase()));
  return EDITION_ALERTS.filter((a) => wanted.has(a.formCode.toUpperCase()));
}

/** Payment-form codes: never orderable, payment section only. */
export const PAYMENT_FORM_CODES: readonly string[] = ["G-1450", "G-1650"];

/** G-28: attorney / DOJ only, never orderable by a client. */
export const REPRESENTATION_FORM_CODE = "G-28";

/** I-942: eliminated. Never listed, never accepted. */
export const ELIMINATED_FORM_CODE = "I-942";

/** The family bundle is the ONLY bundle with a locked combined
 *  price. Its cheatsheet id is "family-adjustment". */
export const FAMILY_BUNDLE_ID = "family-adjustment";

export function familyBundlePriceKey(): string {
  return "bundle_family";
}

export function familyBundlePriceCents(): number | null {
  const entry = getLockedPriceByKey(familyBundlePriceKey());
  return entry ? entry.amountCents : null;
}

/** All 16 bundles, in order, from the locked cheatsheet. */
export function selectorBundles(): CheatsheetBundle[] {
  return BUNDLES_CHEATSHEET;
}

export function bundleById(bundleId: string): CheatsheetBundle | undefined {
  return BUNDLES_CHEATSHEET.find((b) => b.id === bundleId);
}

/** The cheatsheet's `code` is a DISPLAY code — not every entry is an
 *  orderable USCIS form. Display-only entries ("Civil documents",
 *  "Joint evidence", "Waiver evidence", "I-864 exemption",
 *  "I-485 Supplement J", "I-914 Supplement A", "N-400 Part 10")
 *  are checklist lines, not forms, and are never saved to a case.
 *  Payment forms (G-1450 / G-1650) and G-28 are real form codes
 *  but are never orderable — see the hard rules above. */
const ORDERABLE_FORM_CODE_RE = /^(I|N|G|AR|DS)-\d+[A-Z]{0,2}$/;

export function isOrderableFormCode(code: string): boolean {
  if (!ORDERABLE_FORM_CODE_RE.test(code)) return false;
  if ((PAYMENT_FORM_CODES as readonly string[]).includes(code)) return false;
  if (code === REPRESENTATION_FORM_CODE) return false;
  if (code === ELIMINATED_FORM_CODE) return false;
  return true;
}

/** Every form code in a bundle (all stages), split by requirement —
 *  required / conditional / optional — deduplicated, in stage order.
 *  Only ORDERABLE codes are returned: display-only entries, payment
 *  forms and G-28 are shown in the UI from the cheatsheet directly
 *  but are never part of a saved selection. */
export function bundleFormCodes(bundle: CheatsheetBundle): {
  required: string[];
  conditional: string[];
  optional: string[];
} {
  const required: string[] = [];
  const conditional: string[] = [];
  const optional: string[] = [];
  for (const stage of bundle.stages) {
    for (const f of stage.forms) {
      if (!isOrderableFormCode(f.code)) continue;
      const target =
        f.requirement === "required"
          ? required
          : f.requirement === "conditional"
            ? conditional
            : optional;
      if (!target.includes(f.code)) target.push(f.code);
    }
  }
  return { required, conditional, optional };
}

/** Single-form catalogue: every form orderable on its own in the
 *  FLAT MODEL. Built from BUNDLE_TEMPLATES (each plain form code
 *  carries the flat $250 Prepared With You price) plus the locked
 *  per-form Stripe Prices that still exist (AR-11 $19.70, I-140G
 *  — their locked flat Prices win over $250). Payment forms,
 *  G-28, I-942 and quoted forms (lib/quotedForms) are excluded. */
export interface SingleFormOption {
  code: string;
  name: string;
  /** Locked flat price in cents (Prepared With You $250, or the form's
   *  own locked flat Price). */
  flatCents: number | null;
  /** Locked USCIS-fee note when the bundle templates carry one. */
  uscisFeeNote: string | null;
}

const PLAIN_FORM_CODE_RE = /^[A-Z]+-\d+[A-Z]?$/;

export function singleFormOptions(): SingleFormOption[] {
  const byCode = new Map<string, SingleFormOption>();
  for (const t of BUNDLE_TEMPLATES) {
    if (!PLAIN_FORM_CODE_RE.test(t.formCode)) continue;
    if ((PAYMENT_FORM_CODES as readonly string[]).includes(t.formCode)) continue;
    if (t.formCode === REPRESENTATION_FORM_CODE) continue;
    if (t.formCode === ELIMINATED_FORM_CODE) continue;
    if (isUnpricedForm(t.formCode)) continue;
    byCode.set(t.formCode, {
      code: t.formCode,
      name: t.name,
      flatCents: Math.round((t.serviceFee?.flat ?? WE_FILE_IT_FEE_CENTS / 100) * 100),
      uscisFeeNote: t.uscisFeeNote,
    });
  }
  // Locked per-form Prices (AR-11, I-140G) override the flat.
  for (const price of LOCKED_STRIPE_PRICES) {
    if (price.kind !== "one_time" || !price.formCode) continue;
    if ((PAYMENT_FORM_CODES as readonly string[]).includes(price.formCode)) continue;
    if (price.formCode === REPRESENTATION_FORM_CODE) continue;
    if (price.formCode === ELIMINATED_FORM_CODE) continue;
    const existing = byCode.get(price.formCode);
    byCode.set(price.formCode, {
      code: price.formCode,
      name: existing ? existing.name : price.label,
      flatCents: price.amountCents,
      uscisFeeNote: existing ? existing.uscisFeeNote : null,
    });
  }
  return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code));
}

/** Flat Prepared With You price (cents) for one form code, or null when
 *  the form has no locked price (quoted — never invented). */
export function flatPriceCentsForForm(code: string): number | null {
  if (code === "AR-11") return AR11_FEE_CENTS;
  const opt = singleFormOptions().find((o) => o.code === code);
  return opt ? opt.flatCents : null;
}

/** Every form code the selector will ever accept in single mode. */
export function singleFormCodes(): string[] {
  return singleFormOptions().map((o) => o.code);
}

/** Price summary for a selection — flat locked prices only. For
 *  a bundle whose billable forms are ALL selected, the bundle's
 *  one price from bundlePrices.ts is shown (the Family Bundle's
 *  $999 is a live Stripe Price; the other bundles' totals are
 *  computed display-only — placeholder Price IDs, not sold yet).
 *  A partial bundle selection is priced form by form at the flat
 *  $250 (non-billable forms like I-130A / I-693 carry no prep
 *  fee). For single forms the total is the sum of the flat prices
 *  — a cart total, not a bundle price. */
export interface PriceSummary {
  lines: { label: string; amountCents: number | null; note: string | null }[];
  /** Locked total in cents, or null when a selected form has no
   *  locked price. */
  totalCents: number | null;
  combinedPriceNote: string | null;
}

export function priceSummaryForSelection(args: {
  mode: "bundle" | "single";
  bundleId?: string;
  formCodes: string[];
  /** @deprecated Legacy tier field — accepted and ignored. */
  tier?: unknown;
}): PriceSummary {
  if (args.mode === "bundle" && args.bundleId) {
    const def = getBundlePrice(args.bundleId);
    if (def && !def.paths) {
      const selected = new Set(args.formCodes);
      const allBillable = def.billableForms.every((c) => selected.has(c));
      if (allBillable && def.billableForms.length > 0) {
        const placeholder = bundlePriceIdIsPlaceholder(def);
        return {
          lines: [
            {
              label: `${def.title} — bundle (Prepared With You, flat)`,
              amountCents: def.priceCents,
              note: placeholder
                ? "Computed bundle total (billable forms x $250) — display only; this bundle is not sold online yet."
                : "Locked combined price. Pay in Full only.",
            },
          ],
          totalCents: def.priceCents,
          combinedPriceNote: placeholder
            ? "This bundle has no live Stripe Price yet — the total above is the locked flat arithmetic, shown for display only."
            : null,
        };
      }
      if (def.billableForms.length === 0) {
        return {
          lines: [
            {
              label: `${def.title} — bundle`,
              amountCents: 0,
              note: "Included with any bundle — no separate prep fee.",
            },
          ],
          totalCents: 0,
          combinedPriceNote: null,
        };
      }
      // Partial bundle: fall through to per-form flat pricing, with
      // the bundle note attached below.
      const partial = perFormSummary(args.formCodes);
      return {
        ...partial,
        combinedPriceNote:
          partial.combinedPriceNote ??
          `Partial bundle — priced form by form at the flat $250. The full bundle (all billable forms) is ${def.title} at $${(def.priceCents / 100).toLocaleString("en-US")}.`,
      };
    }
  }
  return perFormSummary(args.formCodes);
}

function perFormSummary(formCodes: string[]): PriceSummary {
  const lines: PriceSummary["lines"] = [];
  for (const code of formCodes) {
    if (code === REPRESENTATION_FORM_CODE) {
      lines.push({
        label: "Form G-28 — Notice of Entry of Appearance",
        amountCents: null,
        note: "No separate prep fee — included with attorney / DOJ representation.",
      });
      continue;
    }
    const flat = flatPriceCentsForForm(code);
    if (flat !== null) {
      lines.push({
        label: `${code} — Prepared With You (flat)`,
        amountCents: flat,
        note: null,
      });
      continue;
    }
    lines.push({
      label: code,
      amountCents: null,
      note: "Price not set — quoted. Confirm before checkout.",
    });
  }
  const priced = lines.filter((l) => l.amountCents !== null);
  // G-28 has no separate fee by design (it rides with the attorney /
  // DOJ representation) — its null-amount line is not an unpriced
  // form and must not void the cart total.
  const unpriced = lines.filter(
    (l) => l.amountCents === null && !l.label.startsWith("Form G-28")
  );
  return {
    lines,
    totalCents:
      unpriced.length === 0
        ? priced.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
        : null,
    combinedPriceNote:
      unpriced.length > 0
        ? "One or more selected forms have no locked price yet — quoted. Confirm before checkout."
        : null,
  };
}

/** Validate a selection before it is saved to a case. Returns the
 *  normalised form list (G-28 added server-side for attorney/DOJ
 *  only) or the first error. */
export function validateSelection(args: {
  mode: unknown;
  bundleId: unknown;
  formCodes: unknown;
  /** @deprecated Legacy tier field — accepted and ignored (flat model). */
  tier?: unknown;
  callerRole: string;
}): { ok: true; formCodes: string[] } | { ok: false; error: string } {
  if (args.mode !== "bundle" && args.mode !== "single") {
    return { ok: false, error: "mode must be 'bundle' or 'single'." };
  }
  if (!Array.isArray(args.formCodes) || args.formCodes.length === 0) {
    return { ok: false, error: "Select at least one form." };
  }
  const codes = args.formCodes.filter(
    (c): c is string => typeof c === "string" && c.trim().length > 0
  );
  if (codes.length !== args.formCodes.length) {
    return { ok: false, error: "Form codes must be non-empty strings." };
  }
  if (codes.length > 40) {
    return { ok: false, error: "Too many forms in one selection (max 40)." };
  }
  for (const code of codes) {
    if (code === ELIMINATED_FORM_CODE) {
      return {
        ok: false,
        error:
          "Form I-942 no longer exists — the N-400 reduced fee is built into N-400 Part 10.",
      };
    }
    if ((PAYMENT_FORM_CODES as readonly string[]).includes(code)) {
      return {
        ok: false,
        error: `Form ${code} is a payment form, not an orderable form — USCIS fees are paid separately via G-1450 (card) or G-1650 (ACH).`,
      };
    }
    if (code === REPRESENTATION_FORM_CODE) {
      return {
        ok: false,
        error:
          "Form G-28 is added by the platform for attorneys and DOJ representatives only — it is never ordered directly.",
      };
    }
  }
  if (args.mode === "bundle") {
    if (typeof args.bundleId !== "string" || !bundleById(args.bundleId)) {
      return { ok: false, error: "Unknown bundle id." };
    }
    const bundle = bundleById(args.bundleId) as CheatsheetBundle;
    const { required, conditional, optional } = bundleFormCodes(bundle);
    const allowed = new Set([...required, ...conditional, ...optional]);
    for (const code of codes) {
      if (!allowed.has(code)) {
        return {
          ok: false,
          error: `Form ${code} is not part of bundle "${bundle.title}".`,
        };
      }
    }
    // A bundle save must carry its REQUIRED forms — conditional
    // forms (I-130A only if spouse, I-864A only if a household
    // member joins) and optional forms may be added or left out.
    for (const code of required) {
      if (!codes.includes(code)) {
        return {
          ok: false,
          error: `Bundle "${bundle.title}" requires ${code} — it is part of the bundle's required forms.`,
        };
      }
    }
  } else {
    const allowed = new Set(singleFormCodes());
    for (const code of codes) {
      if (!allowed.has(code)) {
        return {
          ok: false,
          error: `Form ${code} has no locked single-form price and cannot be ordered here.`,
        };
      }
    }
  }
  // G-28 is added server-side, from the VERIFIED caller role — never
  // from the request. Attorney / DOJ only, no exception.
  const withRepresentation =
    args.callerRole === "attorney" || args.callerRole === "nonprofit"
      ? [...codes, REPRESENTATION_FORM_CODE]
      : codes;
  return { ok: true, formCodes: withRepresentation };
}
