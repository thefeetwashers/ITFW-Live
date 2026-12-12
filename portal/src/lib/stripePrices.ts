// Locked Stripe Prices — Immigration with NIPTEI.
//
// FLAT-MODEL RESTRUCTURE (Dec 10, 2026). The Basic / Standard /
// Premium tier model is GONE. The current model is:
//   * Prepared With You — $250 FLAT per form, ONE shared Stripe Price
//     for every form (the form code travels in the Checkout metadata /
//     description, never in a per-form Price). METHOD LADDER
//     (Dec 11, 2026): this Price was "We File It" until Dec 11, 2026 —
//     it is now Prepared With You, a LIVE SESSION (phone / Zoom) where
//     the CLIENT fills the form in their own account while we teach
//     live. Their hands, our voice. The video course is NOT included
//     (that is Guided DIY, separate).
//   * Prepared For You — $450 FLAT per form, ONE shared Stripe Price
//     for every form: WE fill the form for the client on Zoom inside
//     their own account; they answer questions. Our hands, start to
//     finish. First hour included; overage +$75 per additional half
//     hour (display copy only for now — charged manually, never
//     automated here). Dec 11, 2026 ~3:24 PM founder decision: the
//     $450 INCLUDES the Guided DIY video course for that form as an
//     entitlement (delivered at no extra charge the day that form's
//     course opens; no course exists yet) — no price change, no
//     separate Prepared With You session stacked on top.
//   * AR-11 — $19.70 (the one per-form exception).
//   * DIY $25/form · Review $150/form, Review Bundle $499 ·
//     Membership $10/mo or $100/yr · Rush +$199 · 24-Hour Express
//     +$499 · RFE Response $50 / $150 / $250 · Certified Translation
//     $60/page · Letter $120.
//   * Bundles — ONE price each (see src/lib/bundlePrices.ts). Only
//     the Family Bundle has an approved saving ($1,250 -> $999);
//     every other bundle is billable forms x $250, $0 saving. All
//     bundle Prices were created live Dec 10, 2026 and are wired
//     below (keys bundle_*).
//     Bundles are PAY IN FULL ONLY — no Pay in 3, no Monthly.
//   * Professional rent (preparer $49/mo, attorney $99/mo, DOJ,
//     law student, employer) is unchanged — it was never a tier.
//
// Price IDs: the Dec 10, 2026 simplified price book, created live on
// the immigration account acct_1UVh7DPfd9SRUcvh ("IMMIGRATION WITH
// THE FEET WASHERS") — see ~/workspace/itfw-stripe-price-book-2026-12-10.md.
// Older Prices (the 132 of Nov 24, 2026: per-form tiers, bundle
// tiers, Monthly 6/12, Member $9.80/$98, Review $99/$399, Human
// Review $199, RFE $399/$799/$1,499, Translation $45, Speed $399)
// are RETIRED FROM SALE: removed from this map so Checkout rejects
// them. They are never deleted or archived in Stripe.
//
// Rules (unchanged):
//   * Never accept a Price ID from a client unless it is in this map
//     (see getLockedPriceById / isLockedPriceId). An unknown Price
//     ID is rejected by /api/checkout with 400.
//   * Never invent a Price ID. If a price is missing from this map,
//     stop and report it — do not guess.
//   * Amounts are integer cents and match the locked site prices.
//   * Pay in 3 has NO Stripe Price: it is the one-time Price paid in
//     3 instalments (first instalment at checkout, see
//     /api/checkout). It is NEVER offered on bundle Prices (bundles
//     are Pay in Full only — enforced in lib/checkoutSession.ts).
//   * A Price with `offered: false` is wired but NOT sold on the
//     Price's own say-so (Checkout rejects it). Guided DIY $75 is
//     the one such Price — since Dec 12, 2026 its sale is decided
//     PER FORM by the gate below (GUIDED_DIY_AVAILABLE_FORM_CODES):
//     a form's Guided DIY opens only when that form's teaching
//     video actually exists. The gate list is EMPTY today, so
//     Guided DIY cannot be bought for any form.

export type StripePriceKind = "one_time" | "recurring_monthly" | "recurring_yearly";

export interface LockedStripePrice {
  /** Stable key used by portal code, e.g. "we_file_it_form". */
  key: string;
  /** Stripe Price ID, e.g. "price_1Ul9khPfd9SRUcvhFq9MLk9V". */
  priceId: string;
  /** Human label shown at checkout. */
  label: string;
  /** Amount in integer cents. */
  amountCents: number;
  kind: StripePriceKind;
  /** USCIS form code, for Prices tied to one form (e.g. "AR-11"). */
  formCode?: string;
  /** True for bundle Prices — Pay in Full only, never Pay in 3. */
  bundle?: boolean;
  /** False = wired in the map but NOT offered for sale on this
   *  Price's own say-so (Checkout rejects it). Absent = offered.
   *  For guided_diy_form the flag stays false FOREVER: that Price
   *  is sold only per form, through the Guided DIY gate below
   *  (isGuidedDiyAvailableForForm) — never flip this flag to open
   *  it, or Guided DIY would open for every form at once. */
  offered?: boolean;
  /** Optional truthful Checkout refusal for an `offered: false`
   *  Price, used INSTEAD of the generic "<label> is not offered
   *  yet" sentence when that sentence would misstate reality —
   *  e.g. VAWA, where the service IS offered (by selection) and
   *  only this one retired flat Price is not. The override is the
   *  complete client-facing refusal, including the closing
   *  no-session / nothing-charged truth. */
  notOfferedMessage?: string;
}

export const LOCKED_STRIPE_PRICES: LockedStripePrice[] = [
  // --- Prepared With You — ONE shared $250 Price for every form --------
  // The form code is recorded in the Checkout metadata (form_code)
  // and the client receipt reads "Prepared With You — Form <code>".
  // Key stays "we_file_it_form" (stable internal key; only the label
  // and definition changed on Dec 11, 2026).
  { key: "we_file_it_form", priceId: "price_1Ul9khPfd9SRUcvhFq9MLk9V", label: "Prepared With You — Per Form", amountCents: 25000, kind: "one_time" },

  // --- Prepared For You — ONE shared $450 Price for every form ---------
  // Created live Dec 11, 2026 on the immigration account, on the SAME
  // Stripe product as the $250 Price (prod_VmjD9IDJbPfimF). $450 flat
  // for EVERY form; first hour included; overage +$75 per additional
  // half hour is display copy only — no meter or billing automation.
  { key: "prepared_for_you_form", priceId: "price_1UlYQgPfd9SRUcvh458C6RyH", label: "Prepared For You — Per Form", amountCents: 45000, kind: "one_time" },

  // --- AR-11 — the one per-form exception ($19.70) ----------------------
  { key: "ar11", priceId: "price_1UlA9wPfd9SRUcvhECbQ1Yk0", label: "AR-11 Change of Address", amountCents: 1970, kind: "one_time", formCode: "AR-11" },

  // --- DIY + Review ladder, one-time ------------------------------------
  { key: "diy_form", priceId: "price_1UfS5APfd9SRUcvh47Ks9Lw0", label: "DIY — per form", amountCents: 2500, kind: "one_time" },
  { key: "diy_bundle", priceId: "price_1UfS5iPfd9SRUcvhKEQxf0pj", label: "DIY Bundle", amountCents: 9900, kind: "one_time", bundle: true },
  { key: "review_form", priceId: "price_1Ul9mWPfd9SRUcvh6MoDHVvf", label: "Document Review — per form", amountCents: 15000, kind: "one_time" },
  { key: "review_bundle", priceId: "price_1Ul9mWPfd9SRUcvhVfM3fWcw", label: "Document Review — Bundle", amountCents: 49900, kind: "one_time", bundle: true },

  // --- Guided DIY — wired, sold PER FORM through the gate below ---------
  // The $75 Price exists (price book #11). `offered: false` here is
  // PERMANENT: it means "never sold on the Price's own say-so".
  // Since Dec 12, 2026 the sale decision is per form — see
  // GUIDED_DIY_AVAILABLE_FORM_CODES below. A form not on that list
  // cannot buy this Price (its teaching video does not exist yet);
  // a form on the list buys it at exactly this Price.
  { key: "guided_diy_form", priceId: "price_1Ul9yQPfd9SRUcvhTbcJ7vlf", label: "Guided DIY — per form", amountCents: 7500, kind: "one_time", offered: false },

  // --- Family Bundle — the one bundle with an approved saving -----------
  // 5 billable forms x $250 = $1,250 -> $999 (save $251). Stripe
  // Price created earlier (as the old "bundle_basic"); the key is
  // renamed to bundle_family — the Price ID is unchanged.
  { key: "bundle_family", priceId: "price_1UfROkPfd9SRUcvhACVlMQdq", label: "Family Bundle — $999", amountCents: 99900, kind: "one_time", bundle: true },
  // The other bundles — Prices created live Dec 10, 2026 on the
  // immigration account and filled in the same day. Amounts are the
  // bundlePrices.ts computed totals (billable forms x $250, $0
  // saving — only Family carries an approved saving). Humanitarian
  // is priced per path: the client buys ONE path, never all three.
  { key: "bundle_consular_family", priceId: "price_1UlAuaPfd9SRUcvhyPjJGyWd", label: "Bundle — Consular Family", amountCents: 50000, kind: "one_time", bundle: true },
  { key: "bundle_k1_fiance", priceId: "price_1UlAvBPfd9SRUcvhML3o7m5U", label: "Bundle — K-1 Fiancé", amountCents: 150000, kind: "one_time", bundle: true },
  { key: "bundle_remove_conditions", priceId: "price_1UlAvbPfd9SRUcvhMAh2oqDP", label: "Bundle — Remove Conditions", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_citizenship", priceId: "price_1UlAw4Pfd9SRUcvhHt3SHokw", label: "Bundle — Citizenship", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_green_card_renewal", priceId: "price_1UlAwQPfd9SRUcvhssbomCB7", label: "Bundle — Green Card Renewal", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_tps", priceId: "price_1UlAwsPfd9SRUcvhT5cUyqua", label: "Bundle — TPS", amountCents: 75000, kind: "one_time", bundle: true },
  { key: "bundle_humanitarian_asylum", priceId: "price_1UlXmQPfd9SRUcvhv061SIxR", label: "Bundle — Humanitarian Asylum", amountCents: 85000, kind: "one_time", bundle: true },
  { key: "bundle_humanitarian_u_visa", priceId: "price_1UlAxePfd9SRUcvhBpDu3WXD", label: "Bundle — Humanitarian U Visa", amountCents: 25000, kind: "one_time", bundle: true },
  // VAWA is priced BY SELECTION ONLY (founder, Dec 11, 2026 —
  // bundleSelection.ts: I-360 core $250 + Stage 2 forms $250 each).
  // This legacy flat $750 Price is NEVER sold: `offered: false`
  // makes Checkout refuse it in every shape (priceKey, Price ID,
  // or riding inside an items[] cart). Do NOT remove the entry —
  // the locked map and the Command Center catalog resolve this
  // Price ID for display — and do NOT flip the flag: there is no
  // flat VAWA price. The refusal wording is overridden on the
  // entry itself: the generic "<label> is not offered yet" would
  // be FALSE here — VAWA is offered, priced by selection from
  // $250 — so Checkout returns the entry's own truthful refusal.
  { key: "bundle_humanitarian_vawa", priceId: "price_1UlAy2Pfd9SRUcvh4mUYd2Tl", label: "Bundle — Humanitarian VAWA", amountCents: 75000, kind: "one_time", bundle: true, offered: false, notOfferedMessage: "There is no flat VAWA price — VAWA is priced by the forms you select, starting at $250. Start from the VAWA bundle page: /app/bundles/humanitarian-vawa. No checkout session was created and nothing was charged." },
  { key: "bundle_daca_renewal", priceId: "price_1UlAybPfd9SRUcvh0Ct2saIl", label: "Bundle — DACA Renewal", amountCents: 50000, kind: "one_time", bundle: true },
  { key: "bundle_extend_change_status", priceId: "price_1UlAz0Pfd9SRUcvhlSJoCXzi", label: "Bundle — Extend / Change Status", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_cuban_adjustment", priceId: "price_1UlAzPPfd9SRUcvhXpbzaX2h", label: "Bundle — Cuban Adjustment", amountCents: 75000, kind: "one_time", bundle: true },
  { key: "bundle_humanitarian_parole", priceId: "price_1UlAzlPfd9SRUcvh1ChuWI5f", label: "Bundle — Humanitarian Parole", amountCents: 50000, kind: "one_time", bundle: true },
  { key: "bundle_t_visa", priceId: "price_1UlB0CPfd9SRUcvhHa6FbkCG", label: "Bundle — T Visa", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_inadmissibility_waivers", priceId: "price_1UlB0aPfd9SRUcvh8RfyDGqb", label: "Bundle — Inadmissibility Waivers", amountCents: 25000, kind: "one_time", bundle: true },
  { key: "bundle_employment_based", priceId: "price_1UlB11Pfd9SRUcvhkPYObXY3", label: "Bundle — Employment-Based", amountCents: 100000, kind: "one_time", bundle: true },

  // --- Membership (recurring, open-ended) --------------------------------
  { key: "member_monthly", priceId: "price_1Ul9pgPfd9SRUcvhA0pC7v0z", label: "Member — $10/mo", amountCents: 1000, kind: "recurring_monthly" },
  { key: "member_yearly", priceId: "price_1Ul9pgPfd9SRUcvh07eAdlsc", label: "Member — $100/yr", amountCents: 10000, kind: "recurring_yearly" },

  // --- Professional rent (recurring — unchanged, never a tier) -----------
  { key: "subscription_preparer", priceId: "price_1UfRQoPfd9SRUcvhJCKYrmoX", label: "Document Preparer — $49/mo", amountCents: 4900, kind: "recurring_monthly" },
  { key: "subscription_attorney", priceId: "price_1UfRRDPfd9SRUcvht0rw2pqX", label: "Licensed Attorney — $99/mo", amountCents: 9900, kind: "recurring_monthly" },
  { key: "subscription_doj_standard", priceId: "price_1UfRRfPfd9SRUcvhWLMUae83", label: "DOJ Nonprofit — Standard $24.50/mo", amountCents: 2450, kind: "recurring_monthly" },
  { key: "subscription_doj_full", priceId: "price_1UfRRuPfd9SRUcvhni5Povvs", label: "DOJ Nonprofit — Full $49.50/mo", amountCents: 4950, kind: "recurring_monthly" },
  { key: "subscription_law_student", priceId: "price_1UfRSVPfd9SRUcvhcC89fIoB", label: "Law Student — $35/mo", amountCents: 3500, kind: "recurring_monthly" },
  { key: "subscription_employer", priceId: "price_1UfRT7Pfd9SRUcvhLo1yrnrx", label: "Employer — $49/mo", amountCents: 4900, kind: "recurring_monthly" },

  // --- Flat single services kept from the Nov 24 book --------------------
  // I-730 is NOT here: founder decision (Dec 10, 2026) flattened it
  // to the shared $250 Prepared With You Price — its old $299 Price is
  // retired from sale.
  { key: "i-140g_flat", priceId: "price_1UfS2YPfd9SRUcvh8vpV4LMS", label: "I-140G — flat", amountCents: 149900, kind: "one_time", formCode: "I-140G" },

  // --- RFE Response — the Dec 10 ladder ($50 / $150 / $250) --------------
  { key: "rfe_simple", priceId: "price_1Ul9vwPfd9SRUcvh5e2hgO9f", label: "RFE Response — Simple", amountCents: 5000, kind: "one_time" },
  { key: "rfe_mid", priceId: "price_1Ul9vwPfd9SRUcvh8tSolnmC", label: "RFE Response — Mid", amountCents: 15000, kind: "one_time" },
  { key: "rfe_complex", priceId: "price_1Ul9vwPfd9SRUcvhAvW9WbKj", label: "RFE Response — Complex", amountCents: 25000, kind: "one_time" },

  // --- Add-ons, one-time ---------------------------------------------------
  { key: "addon_packet_rescue", priceId: "price_1UfS8YPfd9SRUcvhDBkEUJW2", label: "Packet Rescue", amountCents: 19900, kind: "one_time" },
  { key: "addon_consultation", priceId: "price_1UfS95Pfd9SRUcvhDN18s6S4", label: "Consultation — 30 min", amountCents: 9900, kind: "one_time" },
  { key: "addon_fbi_prep", priceId: "price_1UfSBNPfd9SRUcvhVIm1woPd", label: "FBI Rap Sheet Preparation", amountCents: 14900, kind: "one_time" },
  { key: "addon_foia_prep", priceId: "price_1UfSBvPfd9SRUcvhVUgJesrz", label: "FOIA Request Preparation", amountCents: 14900, kind: "one_time" },
  { key: "addon_disposition_basic", priceId: "price_1UlC68Pfd9SRUcvhuVYg6Q8z", label: "Disposition Retrieval — Basic", amountCents: 19900, kind: "one_time" },
  { key: "addon_disposition_complex", priceId: "price_1UfSD2Pfd9SRUcvhklP6GAvD", label: "Disposition Retrieval — Complex", amountCents: 59900, kind: "one_time" },
  { key: "addon_disposition_deep", priceId: "price_1UfSDfPfd9SRUcvhNQSMLDXV", label: "Disposition Retrieval — Deep Search and Archival", amountCents: 105000, kind: "one_time" },
  { key: "addon_police_clearance", priceId: "price_1UfSEHPfd9SRUcvhSOyyTb8Q", label: "Foreign Police Clearance", amountCents: 17900, kind: "one_time" },
  { key: "addon_mock_interview", priceId: "price_1UfSExPfd9SRUcvh9AjOo2bV", label: "Mock Interview", amountCents: 19900, kind: "one_time" },
  { key: "addon_i864a", priceId: "price_1UfSFVPfd9SRUcvhSHuNjxLm", label: "I-864A Add-on", amountCents: 15000, kind: "one_time" },
  { key: "addon_household_member", priceId: "price_1UfSG0Pfd9SRUcvh6w7IvdTh", label: "I-864 Household Member Add-on", amountCents: 35000, kind: "one_time" },
  { key: "addon_letter", priceId: "price_1UfSGRPfd9SRUcvhVF7yDK3c", label: "Letter Writing — per letter", amountCents: 12000, kind: "one_time" },
  { key: "addon_translation_page", priceId: "price_1UlABHPfd9SRUcvhoirBqxzC", label: "Certified Translation — per page", amountCents: 6000, kind: "one_time" },
  // Approved Dec 10 add-ons (price book #12–#18):
  { key: "addon_expedite_package", priceId: "price_1Ul9zpPfd9SRUcvhW0UoXwWi", label: "Expedite Package", amountCents: 15000, kind: "one_time" },
  { key: "addon_stuck_case", priceId: "price_1UlA19Pfd9SRUcvhnUQUQs7e", label: "Stuck-Case Package", amountCents: 9900, kind: "one_time" },
  { key: "addon_notice_explainer", priceId: "price_1UlA2VPfd9SRUcvhiMAmaR1K", label: "Notice Explainer", amountCents: 3900, kind: "one_time" },
  { key: "addon_rfe_decoder", priceId: "price_1UlA3pPfd9SRUcvhvPKJQJ3n", label: "RFE Decoder", amountCents: 3900, kind: "one_time" },
  { key: "addon_sponsor_handling", priceId: "price_1UlA5FPfd9SRUcvhEJws3r9v", label: "Sponsor Handling — Do It For Me", amountCents: 7500, kind: "one_time" },
  { key: "addon_post_filing_upload", priceId: "price_1UlA6fPfd9SRUcvhR502cXFk", label: "Post-Filing Upload Handling", amountCents: 4900, kind: "one_time" },
  { key: "addon_extra_copy", priceId: "price_1UlA8DPfd9SRUcvhNEe2gocz", label: "Extra Printed Packet Copy", amountCents: 3500, kind: "one_time" },

  // --- Speed fees, one-time (on top of the form price) --------------------
  // Standard +$0 has NO Price (never create a $0 Price).
  // Rush wires the NEW Dec 10 Price — NOT the older Nov 24
  // "Speed — Rush" Price (retired from sale with the tier book).
  { key: "speed_rush", priceId: "price_1Ul9tRPfd9SRUcvh1Kn9INMT", label: "Rush Processing (7 days)", amountCents: 19900, kind: "one_time" },
  { key: "speed_express", priceId: "price_1Ul9rtPfd9SRUcvhybySD2ri", label: "24-Hour Express", amountCents: 49900, kind: "one_time" },
];

// NOT created, by design (do not add them here): I-130A (free with
// I-130), I-526E / I-526 / I-829 (quoted individually), the I-956
// series and the standalone G-series requests G-845 / G-884 /
// G-1566 / G-1041 / G-1041A (quoted individually — Dec 12, 2026),
// I-693 (free booking; doctor $250–500 paid to the doctor), any
// $0 price.

/** Total locked Prices in the flat-model map. */
export const LOCKED_STRIPE_PRICE_COUNT = LOCKED_STRIPE_PRICES.length;

export const LOCKED_PRICE_BY_ID: Record<string, LockedStripePrice> =
  Object.fromEntries(LOCKED_STRIPE_PRICES.map((p) => [p.priceId, p]));

export const LOCKED_PRICE_BY_KEY: Record<string, LockedStripePrice> =
  Object.fromEntries(LOCKED_STRIPE_PRICES.map((p) => [p.key, p]));

/** Look up a locked Price by its Stripe Price ID. Returns undefined for
 *  any ID that is not in the locked map — callers must reject it. */
export function getLockedPriceById(priceId: string): LockedStripePrice | undefined {
  return LOCKED_PRICE_BY_ID[priceId];
}

export function getLockedPriceByKey(key: string): LockedStripePrice | undefined {
  return LOCKED_PRICE_BY_KEY[key];
}

export function isLockedPriceId(priceId: string): boolean {
  return priceId in LOCKED_PRICE_BY_ID;
}

/** True when a locked Price may be sold today. Prices wired with
 *  `offered: false` (Guided DIY) are in the map so their ID is
 *  recognised, but Checkout must refuse them until the flag flips. */
export function isOfferedPrice(price: LockedStripePrice): boolean {
  return price.offered !== false;
}

// ---------------------------------------------------------------------------
// Guided DIY — the PER-FORM gate (Dec 12, 2026)
// ---------------------------------------------------------------------------
// Guided DIY is the video course ALONE ($75, the guided_diy_form
// Price above). The locked rule is PER FORM: a form's Guided DIY
// opens only when THAT form's teaching video actually exists —
// recorded, published on the form's page, and verified playing
// end-to-end (the flip checklist lives in
// portal/docs/practice-studio-video-pack-i90-i765.md).
//
// This list is the single source of truth for that rule. It ships
// EMPTY: no form's video exists yet, so no form's Guided DIY can
// be bought — every surface shows the honest "not yet available"
// state and Checkout refuses the Price, exactly as before this
// gate existed. Every surface that renders or validates Guided
// DIY availability (formPages.ts method ladder, the pricing page,
// the Command Center catalog, lib/checkoutSession.ts) reads THIS
// list through the helpers below — there is no second switch.
//
// THE FLIP — one form, three steps, no other code change:
//   (a) the form's teaching video is recorded and verified
//       (Practice Studio pack checklist, items 1–4);
//   (b) add the form's code to the list below — one line;
//   (c) push. The form's page then offers Guided DIY at the locked
//       $75 Price and Checkout accepts it for that form only;
//       every other form stays closed.
// NEVER flip `offered` on the guided_diy_form Price itself: that
// flag is the Price-level lock and opening it would offer Guided
// DIY for all 112 forms at once, video or no video.
export const GUIDED_DIY_AVAILABLE_FORM_CODES: readonly string[] = [
  // No form's teaching video exists yet — this list is empty on
  // purpose. Add one form code per line when its video verifies.
];

/** True only when THIS form's Guided DIY may be sold today —
 *  i.e. the form is on the verified-video list above. A missing
 *  or unknown form code is never available (fail closed). */
export function isGuidedDiyAvailableForForm(
  formCode?: string | null
): boolean {
  return (
    typeof formCode === "string" &&
    GUIDED_DIY_AVAILABLE_FORM_CODES.includes(formCode)
  );
}

/** The offered check Checkout and the surfaces use: every Price
 *  answers for itself EXCEPT guided_diy_form, which answers per
 *  form through the gate above. */
export function isOfferedPriceForForm(
  price: LockedStripePrice,
  formCode?: string | null
): boolean {
  if (price.key === "guided_diy_form") {
    return isGuidedDiyAvailableForForm(formCode);
  }
  return isOfferedPrice(price);
}

/** The shared Prepared With You Price key — every form is prepared
 *  at this one Price; the form code travels in the Checkout metadata.
 *  Kept as a function (replacing the retired per-form tier key
 *  builder) so callers state the form they mean and get the one flat
 *  Price. (Function name kept from the "We File It" era — internal
 *  only; the client-facing name is Prepared With You.) */
export function weFileItPriceKey(_formCode: string): string {
  return "we_file_it_form";
}

/** Flat Prepared With You prep fee, cents — the same for every form. */
export const WE_FILE_IT_FEE_CENTS = 25000;

/** The shared Prepared For You Price key — one flat $450 Price for
 *  every form (first hour included; overage is manual, see header). */
export function preparedForYouPriceKey(_formCode: string): string {
  return "prepared_for_you_form";
}

/** Flat Prepared For You fee, cents — the same for every form. */
export const PREPARED_FOR_YOU_FEE_CENTS = 45000;

/** AR-11 prep fee, cents — the one per-form exception. */
export const AR11_FEE_CENTS = 1970;
