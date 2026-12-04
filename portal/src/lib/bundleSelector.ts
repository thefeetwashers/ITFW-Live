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
//     (src/lib/bundleCheatsheet.ts). The bundle's own priceNote says
//     whether a combined price is locked (bundle 1 only) or not set.
//   * Single-form tier prices: LOCKED_STRIPE_PRICES
//     (src/lib/stripePrices.ts) — 132 locked prices; formTierPriceKey
//     maps (form code, tier) -> price key.
//   * Tier meanings (founder, Dec 3, 2026): Basic = we provide the
//     document list, the client gathers. Standard = we file + verbal
//     instructions. Premium = the preparer handles everything —
//     submits online on the client's behalf, or gathers + mails the
//     paper package.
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
//   * Only the family bundle has a locked combined price
//     ($999 / $1,799 / $2,799). Every other bundle shows its forms'
//     locked single-form prices and the flag "Combined bundle price
//     not set — needs founder decision". No combined price is ever
//     invented, and no summed "bundle total" is shown for those.

import {
  BUNDLES_CHEATSHEET,
  type CheatsheetBundle,
} from "./bundleCheatsheet";
import {
  LOCKED_STRIPE_PRICES,
  getLockedPriceByKey,
  formTierPriceKey,
} from "./stripePrices";
import { BUNDLE_TEMPLATES } from "./bundles";

export type SelectorTier = "basic" | "standard" | "premium";
export const SELECTOR_TIERS: readonly SelectorTier[] = [
  "basic",
  "standard",
  "premium",
];

export const TIER_MEANINGS: Record<SelectorTier, string> = {
  basic:
    "Basic — we provide the document list, the client gathers the documents.",
  standard: "Standard — we file + verbal instructions.",
  premium:
    "Premium — the preparer handles everything: submits online on the client's behalf, or gathers + mails the paper package.",
};

export function isSelectorTier(value: unknown): value is SelectorTier {
  return (
    typeof value === "string" &&
    (SELECTOR_TIERS as readonly string[]).includes(value)
  );
}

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

export function familyBundleTierPriceKey(tier: SelectorTier): string {
  return `bundle_${tier}`;
}

export function familyBundleTierPriceCents(tier: SelectorTier): number | null {
  const entry = getLockedPriceByKey(familyBundleTierPriceKey(tier));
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

/** Single-form catalogue: every form with a locked tier or flat
 *  price in Stripe. Built from LOCKED_STRIPE_PRICES at runtime, so
 *  the list can never drift from the locked prices. Payment forms,
 *  G-28 and I-942 are excluded by construction (they have no locked
 *  tier price — and the validator rejects them anyway). */
export interface SingleFormOption {
  code: string;
  name: string;
  /** Locked tier prices in cents, when the form is tier-priced. */
  tiers: Partial<Record<SelectorTier, number>>;
  /** Locked flat price in cents, when the form is flat-priced. */
  flatCents: number | null;
  /** Locked USCIS-fee note when the bundle templates carry one. */
  uscisFeeNote: string | null;
}

export function singleFormOptions(): SingleFormOption[] {
  const byCode = new Map<string, SingleFormOption>();
  for (const p of LOCKED_STRIPE_PRICES) {
    if (p.kind !== "one_time" || !p.formCode) continue;
    if (PAYMENT_FORM_CODES.includes(p.formCode)) continue;
    if (p.formCode === REPRESENTATION_FORM_CODE) continue;
    if (p.formCode === ELIMINATED_FORM_CODE) continue;
    let opt = byCode.get(p.formCode);
    if (!opt) {
      const template = BUNDLE_TEMPLATES.find(
        (t) => t.formCode === p.formCode
      );
      opt = {
        code: p.formCode,
        name: template ? template.name : p.formCode,
        tiers: {},
        flatCents: null,
        uscisFeeNote: template ? template.uscisFeeNote : null,
      };
      byCode.set(p.formCode, opt);
    }
    if (p.tier) opt.tiers[p.tier] = p.amountCents;
    else opt.flatCents = p.amountCents;
  }
  return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code));
}

/** Every form code the selector will ever accept in single mode. */
export function singleFormCodes(): string[] {
  return singleFormOptions().map((o) => o.code);
}

/** Price summary for a selection — locked prices only. For the
 *  family bundle the locked combined tier price is shown. For every
 *  other bundle the per-form locked prices are listed and the
 *  combined price is flagged as NOT SET (never invented, never
 *  summed into a bundle total). For single forms the total is the
 *  sum of the individually priced items the caller chose — a cart
 *  total, not a bundle price. */
export interface PriceSummary {
  lines: { label: string; amountCents: number | null; note: string | null }[];
  /** Locked combined total in cents, or null when no locked
   *  combined price exists for this selection. */
  totalCents: number | null;
  combinedPriceNote: string | null;
}

export function priceSummaryForSelection(args: {
  mode: "bundle" | "single";
  bundleId?: string;
  formCodes: string[];
  tier: SelectorTier;
}): PriceSummary {
  if (args.mode === "bundle" && args.bundleId === FAMILY_BUNDLE_ID) {
    const total = familyBundleTierPriceCents(args.tier);
    return {
      lines: [
        {
          label: `Family Adjustment Bundle — ${args.tier}`,
          amountCents: total,
          note: "Locked combined price.",
        },
      ],
      totalCents: total,
      combinedPriceNote: null,
    };
  }
  const lines: PriceSummary["lines"] = [];
  for (const code of args.formCodes) {
    if (code === REPRESENTATION_FORM_CODE) {
      lines.push({
        label: "Form G-28 — Notice of Entry of Appearance",
        amountCents: null,
        note: "No separate prep fee — included with attorney / DOJ representation.",
      });
      continue;
    }
    const key = formTierPriceKey(code, args.tier);
    const entry = getLockedPriceByKey(key);
    if (entry) {
      lines.push({
        label: `${code} — ${args.tier}`,
        amountCents: entry.amountCents,
        note: null,
      });
      continue;
    }
    const flat = LOCKED_STRIPE_PRICES.find(
      (p) => p.formCode === code && p.kind === "one_time" && !p.tier
    );
    if (flat) {
      lines.push({
        label: `${code} — flat`,
        amountCents: flat.amountCents,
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
  if (args.mode === "bundle") {
    return {
      lines,
      totalCents: null,
      combinedPriceNote:
        "Combined bundle price not set — needs founder decision. The locked single-form prices above are what each form costs.",
    };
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
        ? priced.reduce((s, l) => s + (l.amountCents ?? 0), 0)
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
  tier: unknown;
  callerRole: string;
}): { ok: true; formCodes: string[] } | { ok: false; error: string } {
  if (args.mode !== "bundle" && args.mode !== "single") {
    return { ok: false, error: "mode must be 'bundle' or 'single'." };
  }
  if (!isSelectorTier(args.tier)) {
    return { ok: false, error: "tier must be basic, standard or premium." };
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
