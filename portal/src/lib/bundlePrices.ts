// Bundle prices — FLAT MODEL (Dec 10, 2026 restructure).
//
// THE ONE CONFIG MAP for all 16 bundles. Rule (founder, Dec 10,
// 2026): a bundle's price = its billable forms x $250, minus an
// approved saving. ONLY the Family Bundle carries an approved
// saving today ($1,250 -> $999); every other bundle is $0 saving
// until the founder approves one. Bundles are PAY IN FULL ONLY —
// no Pay in 3, no Monthly (enforced in lib/checkoutSession.ts).
//
// Counting rules (locked): I-130A counts 0 (free with I-130);
// I-693 counts 0 (prepared with the packet; the doctor is paid
// separately); client-filed forms (DS-260 / DS-160) count 0;
// supplements and worksheets that ride on a parent form count 0;
// conditional forms (only if the case needs them) count 0 in the
// base price. Compositions were extracted from
// src/lib/bundleCheatsheet.ts + src/lib/bundles.ts and verified
// against them in the Dec 10, 2026 restructure.
//
// SELECT-YOUR-FORMS (Dec 11, 2026): every bundle is now sold by
// selection (src/lib/bundleSelection.ts) — the client ticks the
// forms they need; required forms are locked on; the price is
// selected billable forms x $250, recomputed server-side at
// checkout. A bundle's fixed Stripe Price below applies at its
// full default selection (Family: the $999 full set only); a
// smaller selection charges Prepared With You per-form lines.
// Bundle 11's billable set (I-539 / I-539A / I-134 / I-765 — the
// founder's I-539A override) lives in bundleSelection.ts; its def
// below keeps the single-form $250 Price for the map's integrity
// and is never charged through the selector.
//
// STRIPE WIRING STATUS: COMPLETE (Dec 10, 2026 fill-in). Every
// priced bundle below carries its real live Stripe Price ID,
// created Dec 10, 2026 on the immigration account
// acct_1UVh7DPfd9SRUcvh, and the matching entries are wired in
// src/lib/stripePrices.ts LOCKED_STRIPE_PRICES (keys
// bundle_<slug>). Universal Supporting stays $0 with no Price ID,
// by design.

import { WE_FILE_IT_FEE_CENTS } from "./stripePrices";

export interface BundlePathPrice {
  /** Path id within the bundle (Humanitarian only). */
  pathId: string;
  title: string;
  billableForms: string[];
  /** Real Stripe Price ID (wired Dec 10, 2026). */
  priceId: string;
}

export interface BundlePriceDef {
  /** Cheatsheet bundle id (src/lib/bundleCheatsheet.ts). */
  id: string;
  number: number;
  title: string;
  /** Every form in the bundle's composition (code order). */
  forms: string[];
  /** The forms that count at $250 each under the counting rules. */
  billableForms: string[];
  /** billableForms.length x $250, in cents. */
  formsTotalCents: number;
  /** Approved saving, cents. 0 unless the founder approved one. */
  savingCents: number;
  /** formsTotalCents - savingCents — the one bundle price, cents. */
  priceCents: number;
  /** Stripe Price ID. Absent when the bundle is priced per path
   *  (Humanitarian) or free (Universal Supporting). */
  priceId?: string;
  /** Humanitarian only: the client buys ONE path, never all three. */
  paths?: BundlePathPrice[];
  note?: string;
}

function def(
  id: string,
  number: number,
  title: string,
  forms: string[],
  billableForms: string[],
  priceId: string | undefined,
  savingCents = 0,
  note?: string
): BundlePriceDef {
  const formsTotalCents = billableForms.length * WE_FILE_IT_FEE_CENTS;
  return {
    id,
    number,
    title,
    forms,
    billableForms,
    formsTotalCents,
    savingCents,
    priceCents: formsTotalCents - savingCents,
    priceId,
    note,
  };
}

export const BUNDLE_PRICES: BundlePriceDef[] = [
  def(
    "family-adjustment", 1, "Family Adjustment (inside the U.S.)",
    ["I-130", "I-130A", "I-485", "I-864", "I-693", "I-765", "I-131"],
    ["I-130", "I-485", "I-864", "I-765", "I-131"],
    "price_1UfROkPfd9SRUcvhACVlMQdq",
    25100,
    "The one approved saving: $1,250 -> $999. Stripe Price is live (stripePrices key bundle_family). I-864A is conditional — $150 add-on when a household member joins."
  ),
  def(
    "consular-family", 2, "Consular Processing Family",
    ["I-130", "I-130A", "DS-260", "I-864"],
    ["I-130", "I-864"],
    "price_1UlAuaPfd9SRUcvhyPjJGyWd",
    0,
    "DS-260 is filed by the client in CEAC — not counted. I-601A / I-212 are conditional (attorney territory) — not counted."
  ),
  def(
    "k1-fiance", 3, "Fiancé(e) K-1 & Marriage",
    ["I-129F", "DS-160", "I-134", "I-485", "I-864", "I-693", "I-765", "I-131"],
    ["I-129F", "I-134", "I-485", "I-864", "I-765", "I-131"],
    "price_1UlAvBPfd9SRUcvhML3o7m5U"
  ),
  def(
    "remove-conditions", 4, "Remove Conditions (I-751)",
    ["I-751"],
    ["I-751"],
    "price_1UlAvbPfd9SRUcvhMAh2oqDP",
    0,
    "One billable form — the bundle price equals the $250 single-form price; no saving approved."
  ),
  def(
    "citizenship", 5, "Citizenship (N-400)",
    ["N-400"],
    ["N-400"],
    "price_1UlAw4Pfd9SRUcvhHt3SHokw",
    0,
    "One billable form — $250, no saving approved. I-912 / N-648 / N-600 are conditional — not counted."
  ),
  def(
    "green-card-renewal", 6, "Green Card Renewal / Replacement (I-90)",
    ["I-90"],
    ["I-90"],
    "price_1UlAwQPfd9SRUcvhssbomCB7",
    0,
    "One billable form — $250, no saving approved. I-912 is conditional — not counted."
  ),
  def(
    "tps", 7, "TPS Bundle",
    ["I-821", "I-765", "I-131"],
    ["I-821", "I-765", "I-131"],
    "price_1UlAwsPfd9SRUcvhT5cUyqua",
    0,
    "I-601 is conditional — not counted."
  ),
  {
    // Humanitarian is priced PER PATH — the client picks one path,
    // never all three. Each path gets its own Stripe Price.
    id: "humanitarian",
    number: 8,
    title: "Humanitarian",
    forms: ["I-589", "I-918", "I-360", "I-485", "I-131", "I-765"],
    billableForms: [],
    formsTotalCents: 0,
    savingCents: 0,
    priceCents: 0,
    paths: [
      { pathId: "asylum", title: "Asylum (I-589)", billableForms: ["I-589"], priceId: "price_1UlXmQPfd9SRUcvhv061SIxR" },
      { pathId: "u-visa", title: "U Visa (I-918)", billableForms: ["I-918"], priceId: "price_1UlAxePfd9SRUcvhBpDu3WXD" },
      { pathId: "vawa", title: "VAWA Self-Petition (I-360 + I-485)", billableForms: ["I-360", "I-485", "I-131"], priceId: "price_1UlAy2Pfd9SRUcvh4mUYd2Tl" },
    ],
    note: "Per-path, by selection (Dec 11, 2026): Asylum Stage 1 $850 all-in (I-589 form preparation + personal statement report) with Stage 2 forms at $250 each; U Visa core (I-918) $250 with Stage 2 forms at $250 each; VAWA core (I-360) $250 with Stage 2 forms at $250 each — no flat VAWA price (the old $750 path Price stays in the locked map but the selector charges per selection). Attorney / DOJ recommended on all three paths; preparer help is clerical only.",
  },
  def(
    "daca-renewal", 9, "DACA Renewal",
    ["I-821D", "I-765", "I-765WS"],
    ["I-821D", "I-765"],
    "price_1UlAybPfd9SRUcvh0Ct2saIl",
    0,
    "I-765WS rides with the I-765 — not counted."
  ),
  def(
    "universal-supporting", 10, "Universal Supporting (added to any bundle)",
    ["G-1450", "G-1650", "G-1145", "G-639", "AR-11", "G-28"],
    [],
    undefined,
    0,
    "$0 — included with any bundle, no separate prep fee (locked rule). No Stripe Price is needed or wanted; priceId intentionally absent."
  ),
  def(
    "extend-change-status", 11, "Extend / Change Nonimmigrant Status (I-539)",
    ["I-539"],
    ["I-539"],
    "price_1UlAz0Pfd9SRUcvhlSJoCXzi",
    0,
    "SELECT-YOUR-FORMS (founder, Dec 11, 2026): I-539, I-539A, I-134 and I-765 each count $250 in this bundle — the client ticks the forms they need and pays selected x $250 ($250-$1,000). FOUNDER OVERRIDE: I-539A counts here, this bundle only. The $250 Price above is the single-form case and is never charged through the selector — selections charge per-form lines (see bundleSelection.ts)."
  ),
  def(
    "cuban-adjustment", 12, "Cuban Adjustment Act (CAA)",
    ["I-485", "I-693", "I-765", "I-131"],
    ["I-485", "I-765", "I-131"],
    "price_1UlAzPPfd9SRUcvhXpbzaX2h",
    0,
    "I-864 is generally not required for CAA — conditional, not counted."
  ),
  def(
    "humanitarian-parole", 13, "Humanitarian Parole & Re-Parole",
    ["I-131", "I-134", "I-765"],
    ["I-131", "I-134"],
    "price_1UlAzlPfd9SRUcvh1ChuWI5f",
    0,
    "I-765 is filed separately once paroled — conditional, not counted."
  ),
  def(
    "t-visa", 14, "T Nonimmigrant Status (I-914)",
    ["I-914"],
    ["I-914"],
    "price_1UlB0CPfd9SRUcvhHa6FbkCG",
    0,
    "One billable form — $250, no saving approved. Supplement A, I-765 and I-192 are conditional — not counted."
  ),
  def(
    "inadmissibility-waivers", 15, "Inadmissibility Waivers",
    ["I-601A", "I-601", "I-212"],
    ["I-601A"],
    "price_1UlB0aPfd9SRUcvh8RfyDGqb",
    0,
    "One billable form — $250, no saving approved. Attorney / DOJ path (preparers: clerical help only). I-601 / I-212 are conditional — not counted."
  ),
  def(
    "employment-based", 16, "Employment-Based Green Card",
    ["I-140", "I-485", "I-485 Supplement J", "I-693", "I-765", "I-131"],
    ["I-140", "I-485", "I-765", "I-131"],
    "price_1UlB11Pfd9SRUcvhkPYObXY3",
    0,
    "I-485 Supplement J rides with the I-485 — not counted. I-129 / I-907 are conditional — not counted."
  ),
];

export const BUNDLE_PRICE_BY_ID: Record<string, BundlePriceDef> =
  Object.fromEntries(BUNDLE_PRICES.map((b) => [b.id, b]));

export function getBundlePrice(id: string): BundlePriceDef | undefined {
  return BUNDLE_PRICE_BY_ID[id];
}

/** True when a bundle's Stripe Price ID is a placeholder — the
 *  bundle may be displayed at its computed total but must NOT be
 *  sold until the real Price ID replaces the placeholder. */
export function bundlePriceIdIsPlaceholder(bundle: BundlePriceDef): boolean {
  if (bundle.paths) return bundle.paths.some((p) => p.priceId.startsWith("TODO_"));
  return bundle.priceId !== undefined && bundle.priceId.startsWith("TODO_");
}

/** Every placeholder key awaiting a real Stripe Price ID, in
 *  bundle order — the fill-in list for the price-creation step. */
export function pendingBundlePriceIds(): { bundleId: string; pathId?: string; placeholder: string; amountCents: number }[] {
  const out: { bundleId: string; pathId?: string; placeholder: string; amountCents: number }[] = [];
  for (const b of BUNDLE_PRICES) {
    if (b.paths) {
      for (const p of b.paths) {
        if (p.priceId.startsWith("TODO_")) {
          out.push({ bundleId: b.id, pathId: p.pathId, placeholder: p.priceId, amountCents: p.billableForms.length * WE_FILE_IT_FEE_CENTS });
        }
      }
    } else if (b.priceId && b.priceId.startsWith("TODO_")) {
      out.push({ bundleId: b.id, placeholder: b.priceId, amountCents: b.priceCents });
    }
  }
  return out;
}
