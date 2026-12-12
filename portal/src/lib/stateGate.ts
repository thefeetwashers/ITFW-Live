// State geo-gate for paid PREPARER services (Dec 12, 2026 —
// Final Sweep B, item 1).
//
// WHY THIS EXISTS: who may charge a fee to prepare immigration
// forms is regulated state by state, and the rule that controls
// is the CLIENT's state (founder posture, Dec 10, 2026 — see
// ~/workspace/itfw-state-preparer-rules-research-2026-12-10.md,
// the sourced research this gate's tiers are taken from, and the
// state-riders addendum in the agreements folder). The research
// sorts the researched states into three tiers:
//
//   Tier 1 — FL, TX, NC: no preparer-specific registration/bond
//     regime found; standard UPL + title discipline only. Paid
//     preparer checkout proceeds.
//   Tier 2 — GA, NV, UT, MD, MN, NJ, CO, MI: registration/bond
//     regimes (GA, NV, UT, MI) or mandatory contract/signage
//     regimes (MD, MN, NJ, CO). Checkout PROCEEDS, the client's
//     state is logged with the order, and the state-rider step is
//     surfaced as PENDING-SIGNATURE honesty: the riders addendum
//     is DRAFTED, not adopted, so nothing here presents an
//     unsigned rider as a binding contract term. Where the
//     research verified a state's own notice text (MD, MN), that
//     text is shown verbatim.
//   Tier 3 — OR, IL, CA, NY, WA, AZ: paid non-attorney
//     preparation is prohibited (OR — ORS 9.280; WA — post-2011
//     transcription-only; AZ — "nominal fee" carve-out only),
//     fee-capped below the platform's flat prices (IL — 815 ILCS
//     505/2AA caps a non-attorney at $75 per complete
//     application), or gated behind a six-figure bond +
//     prescribed contract the platform has not adopted (CA, NY).
//     Paid PREPARER checkout is refused and the client is routed
//     to the attorney/DOJ door with a plain explanation.
//   Unresearched — every other state/territory: the Dec 10
//     research covered 15 states; the rest were NOT researched.
//     Checkout proceeds (the founder's launch posture opens FL
//     first and grows state by state), the state is LOGGED with
//     the order, and the Owner state-coverage report
//     (/api/owner-panels) shows real traffic by state against
//     this tier map so the map completes itself.
//
// THE UNLOCK RULE (founder, Dec 3, 2026) STANDS ABOVE THE GATE:
// a client can ALWAYS file their own forms. The gate touches
// PAID PREPARER services only — a method where we or a tenant
// preparer prepares (Prepared With You, Prepared For You,
// Review, bundle preparation, and the preparation-priced
// services in PREPARER_PRICE_KEYS below). DIY ($25), Guided DIY,
// membership, professional rent, free tools, safety information
// and every information page stay OPEN in every state, Tier 3
// included. Nothing in this file may be used to gate them.
//
// The client's state is the client's OWN stated state — asked
// once at checkout for service orders, never inferred from an
// IP address or accused from geolocation. It travels with the
// order in the Checkout Session metadata (client_state /
// geo_tier / state_rider_status) and in the best-effort state
// log (migration 0064, public.checkout_state_log — the gate
// works whether or not that migration has run; the log and the
// Owner coverage report light up when it has).
//
// This module is pure data + functions (no server-only imports)
// so the buy-box UI and the server gate read the SAME rules —
// the client sees the Tier 2 notice / Tier 3 explanation before
// paying, and the server enforces them whether or not the UI
// cooperated.

export type StateTier = 1 | 2 | 3 | "unresearched";

export interface UsState {
  code: string;
  name: string;
}

/** All 50 states + DC + the five inhabited territories. The
 *  territories were not in the Dec 10 research — they resolve
 *  to "unresearched", like every state the research did not
 *  cover. */
export const US_STATES: UsState[] = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
  { code: "PR", name: "Puerto Rico" },
  { code: "GU", name: "Guam" },
  { code: "VI", name: "U.S. Virgin Islands" },
  { code: "AS", name: "American Samoa" },
  { code: "MP", name: "Northern Mariana Islands" },
];

const STATE_CODES = new Set(US_STATES.map((s) => s.code));

/** Tier 1 — open first (research §4). */
export const TIER_1_STATES: readonly string[] = ["FL", "TX", "NC"];

/** Tier 2 — comply-before-client (research §4). */
export const TIER_2_STATES: readonly string[] = [
  "GA",
  "NV",
  "UT",
  "MD",
  "MN",
  "NJ",
  "CO",
  "MI",
];

/** Tier 3 — attorney/DOJ-only for the preparer model (research §4). */
export const TIER_3_STATES: readonly string[] = [
  "OR",
  "IL",
  "CA",
  "NY",
  "WA",
  "AZ",
];

/** Normalise a client-stated state to its code, or null when the
 *  value is not a state/territory this gate recognises. Accepts
 *  the code in any case ("fl", " FL ") — never a full name, never
 *  a guess. */
export function normalizeStateCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return STATE_CODES.has(code) ? code : null;
}

export function stateName(code: string): string {
  return US_STATES.find((s) => s.code === code)?.name ?? code;
}

/** The research tier for a normalised state code. */
export function stateTier(code: string): StateTier {
  if (TIER_3_STATES.includes(code)) return 3;
  if (TIER_2_STATES.includes(code)) return 2;
  if (TIER_1_STATES.includes(code)) return 1;
  return "unresearched";
}

// ---------------------------------------------------------------------------
// What counts as a paid PREPARER service
// ---------------------------------------------------------------------------

/** Methods where a preparer does the work with or for the client.
 *  DIY and Guided DIY are the client's own hands — never gated. */
export const PREPARER_METHODS: readonly string[] = [
  "review",
  "with_you",
  "for_you",
];

/** Locked Price keys that ARE paid preparation, whatever method
 *  label a request carries: the two per-form preparation Prices,
 *  the Review Prices, every bundle Price (bundles are Prepared
 *  With You by the Dec 11 lock), the RFE Response ladder (we
 *  prepare the response), Packet Rescue (we rebuild the packet),
 *  the Letter price (we draft the letter to USCIS), the I-864
 *  add-ons (they ride on an I-864 preparation), Sponsor Handling
 *  ("Do It For Me" — we handle the sponsor's I-864 paperwork for
 *  the case), and the I-140G flat preparation price. NOT here,
 *  deliberately: diy_form /
 *  diy_bundle / guided_diy_form (the client's own filing — the
 *  unlock rule), ar11 (a $19.70 address-card service the client
 *  can also file free — not a preparation method), membership and
 *  professional rent (not a client's case service), translation
 *  (a standalone service every researched regime treats
 *  separately — WA's permitted list names translation expressly),
 *  and the information/explainer/decoder prices (explanation, not
 *  preparation). Consultation is likewise NOT gated here — it is
 *  a conversation, and the founder's human rule keeps talking
 *  free of service gates; both exclusions are named in the build
 *  report for the founder's eye. */
export const PREPARER_PRICE_KEYS: readonly string[] = [
  "we_file_it_form",
  "prepared_for_you_form",
  "review_form",
  "review_bundle",
  "rfe_simple",
  "rfe_mid",
  "rfe_complex",
  "addon_packet_rescue",
  "addon_letter",
  "addon_i864a",
  "addon_household_member",
  "addon_sponsor_handling",
  "i-140g_flat",
];

export function isPreparerPriceKey(key: string): boolean {
  return key.startsWith("bundle_") || PREPARER_PRICE_KEYS.includes(key);
}

export type CheckoutServiceClass = "preparer" | "open";

/** Classify a checkout from what the SERVER resolved — the
 *  method the client named, the locked Price keys being charged,
 *  a bundle form selection (bundle preparation, always With
 *  You), or professional custom items (a tenant professional's
 *  own prices are always for that professional's hands-on form
 *  services — professionalPricing.ts prices a form, not a tier).
 *  Anything else is "open": the gate never touches it. */
export function classifyCheckoutService(input: {
  method?: string | null;
  priceKeys: readonly string[];
  bundleSelection?: boolean;
  customItemCount?: number;
}): CheckoutServiceClass {
  if (input.bundleSelection) return "preparer";
  if (input.method && PREPARER_METHODS.includes(input.method))
    return "preparer";
  if (input.priceKeys.some((k) => isPreparerPriceKey(k)))
    return "preparer";
  if ((input.customItemCount ?? 0) > 0) return "preparer";
  return "open";
}

// ---------------------------------------------------------------------------
// Client-facing words
// ---------------------------------------------------------------------------

/** The Tier 3 explanation — the founder's sentence, with the
 *  attorney/DOJ door named. Used by the server refusal AND the
 *  buy-box UI, so a client hears one wording everywhere. */
export function tier3BlockMessage(stateCode: string): string {
  return (
    `In your state (${stateName(stateCode)}), a non-attorney preparer may not prepare your forms for a fee. ` +
    "You may still file your own forms free here, or work with a verified attorney or DOJ-accredited representative. " +
    "No checkout session was created and nothing was charged."
  );
}

/** Illinois carries its own reason (research §2, IL): the fee
 *  caps in 815 ILCS 505/2AA make the platform's flat preparation
 *  fees unlawful for a non-attorney there, whatever the client
 *  asks for. */
export function illinoisBlockMessage(): string {
  return (
    "Illinois law (815 ILCS 505/2AA) caps what a non-attorney may charge for immigration form help at $75 for one complete application, " +
    "so our flat preparation fees cannot lawfully be charged in Illinois. " +
    "You may still file your own forms free here, or work with a verified attorney or DOJ-accredited representative. " +
    "No checkout session was created and nothing was charged."
  );
}

export function blockMessageForState(stateCode: string): string {
  return stateCode === "IL"
    ? illinoisBlockMessage()
    : tier3BlockMessage(stateCode);
}

/** Asked when a preparer-service checkout arrives with no state:
 *  the buy surfaces ask the question first; this is the server's
 *  plain version of the same ask. */
export const MISSING_STATE_MESSAGE =
  "Before we prepare forms for you, we need the state you live in — state law decides who may prepare immigration forms for a fee. " +
  "Tell us your state and try again. You can always file your own forms free here. Nothing was charged.";

export const INVALID_STATE_MESSAGE =
  "That state could not be read — pick your state from the list and try again. Nothing was charged.";

/** The Tier 2 rider step, as PENDING-SIGNATURE honesty: the
 *  rider exists as a draft, is NOT adopted, and is never
 *  presented as a binding term. The state-specific verified
 *  notice (below) rides after this paragraph where one exists. */
export function tier2RiderNotice(stateCode: string): string {
  const specific = TIER_2_STATE_NOTICES[stateCode];
  return (
    `${stateName(stateCode)} has its own rules for paid immigration document preparers, including a written state addendum (a rider) to our Client Agreement. ` +
    "That rider is drafted but not yet adopted, so it is not part of your contract today and nothing in this checkout presents it as one. " +
    "We record your state with your order, and your agreement is the national Client Agreement you sign with us." +
    (specific ? `\n\n${specific}` : "")
  );
}

/** State notice texts the Dec 10 research VERIFIED against
 *  official sources — quoted, not paraphrased. States not listed
 *  here have no verified client notice in the research, so the
 *  gate shows the generic Tier 2 paragraph only; inventing a
 *  notice would be worse than showing none.
 *   - MD: Md. Commercial Law § 14-3305's required sign text.
 *   - MN: Minn. Stat. § 325E.031 subd. 2's two required
 *     statements. */
export const TIER_2_STATE_NOTICES: Record<string, string> = {
  MD: "Maryland's required notice: \u201CI am not an attorney licensed to practice law in Maryland, and may not provide legal forms, provide legal advice, or provide legal services.\u201D",
  MN: "Minnesota's required notices: \u201CI AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE.\u201D \u201CI AM NOT ACCREDITED TO REPRESENT YOU BEFORE THE UNITED STATES CITIZENSHIP AND IMMIGRATION SERVICES AND THE IMMIGRATION BOARD OF APPEALS.\u201D",
};

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

export interface GeoGateDecision {
  serviceClass: CheckoutServiceClass;
  /** The normalised client state, or null when none was stated. */
  state: string | null;
  tier: StateTier | null;
  action: "proceed" | "block" | "ask_state";
  /** For "block" / "ask_state": the plain refusal to return. */
  message?: string;
  /** For a Tier 2 proceed: the rider notice to surface. */
  notice?: string;
}

/** The one decision function — the server enforces exactly what
 *  this returns, and the buy UI mirrors it. An OPEN service
 *  proceeds in every state, with or without a stated state (the
 *  unlock rule). A PREPARER service needs the state: Tier 3
 *  blocks, Tier 2 proceeds with the rider notice, Tier 1 and
 *  unresearched proceed (the state is logged either way). */
export function geoGateDecision(input: {
  serviceClass: CheckoutServiceClass;
  clientState?: unknown;
}): GeoGateDecision {
  const state = normalizeStateCode(input.clientState);
  if (input.serviceClass === "open") {
    return {
      serviceClass: "open",
      state,
      tier: state ? stateTier(state) : null,
      action: "proceed",
    };
  }
  if (input.clientState != null && String(input.clientState).trim() !== "" && !state) {
    return {
      serviceClass: "preparer",
      state: null,
      tier: null,
      action: "ask_state",
      message: INVALID_STATE_MESSAGE,
    };
  }
  if (!state) {
    return {
      serviceClass: "preparer",
      state: null,
      tier: null,
      action: "ask_state",
      message: MISSING_STATE_MESSAGE,
    };
  }
  const tier = stateTier(state);
  if (tier === 3) {
    return {
      serviceClass: "preparer",
      state,
      tier,
      action: "block",
      message: blockMessageForState(state),
    };
  }
  if (tier === 2) {
    return {
      serviceClass: "preparer",
      state,
      tier,
      action: "proceed",
      notice: tier2RiderNotice(state),
    };
  }
  return { serviceClass: "preparer", state, tier, action: "proceed" };
}
