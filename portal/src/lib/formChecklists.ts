// Master Form & Checklist Templates — Immigration with NIPTEI
// ---------------------------------------------------------------------------
// Templates for the 7 requested services (+ the locked Family Adjustment
// Bundle as a composite 8th template). Adapted to the locked prices and
// to the existing src/lib/bundles.ts — this file REUSES bundles.ts, it
// does NOT create a competing bundle catalog. Where bundles.ts and this
// file differ, the difference is flagged in the notes below, never
// silently resolved.
//
// PRICE RULES (do not weaken these):
// - Prep fee = the LOCKED single-form / bundle price only, Basic /
//   Standard / Premium, in integer cents in storage. The paste's
//   defaultPrepFee figures ($1,200 / $1,100 / $350 / $350 / $650 / $200)
//   were EXAMPLE prices, NOT locked — they are NOT used anywhere here.
//   Locked tiers used here (per the founder's locked price list):
//     I-130      $299 / $499 / $750      I-485      $750 / $1,200 / $1,500
//     I-821      $189 / $295 / $400      I-765      $129 / $249 / $350
//     N-400      $199 / $400 / $600      I-589      $900 / $1,050 / $1,200
//     I-90       $129 / $240 / $350      I-864      $99 / $175 / $250
//     Family Adjustment Bundle           $999 (one price)
//     I-131      $250 / $325 / $400      I-751      $139 / $295 / $449
//     I-539      $250 / $375 / $500      I-129F     $750 / $925 / $1,095
//   Speed fees (same for the four expanded forms, LOCKED): Standard
//   tier + $0, Rush tier + $199, Express tier + $399. Speed is packet
//   preparation time, NOT USCIS processing time. The paste's example
//   tiers (I-131 $250/$350/$475, I-751 $550/$725/$900, I-539
//   $350/$475/$625, I-129F $750/$975/$1,200) are NOT used anywhere.
//   See src/lib/dynamicIntakeSchemas.ts for the locked source.
//   FLAG — bundles.ts still marks the I-765 standalone, I-90 and I-864
//   service fees as TO BE CONFIRMED (no locked serviceFee on those
//   BundleTemplate entries). The tier prices above come from the locked
//   price list given for this build; bundles.ts should be reconciled
//   by its owner before it is quoted from. This file does NOT edit
//   bundles.ts. The Choose-a-Form catalog's premium values corroborate
//   the top tier (I-130 $750, I-765 $350, I-864 $250, N-400 $599~$600,
//   I-90 $349~$350) but its USCIS figures are NOT treated as locked.
// - Gov fees are ALWAYS a separate line, never combined with the prep
//   fee. A gov fee that is not in the locked list is TO BE CONFIRMED
//   (amountCents null), never presented as verified:
//     LOCKED:  I-485 $1,440 (paper) · I-821 TPS $520 · I-589 $100 + $105/yr
//              NVC AOS $120 + IV $325 (CEAC, separate) · USCIS Immigrant
//              Fee $235 · I-864 $0 (no separate USCIS fee).
//     TO BE CONFIRMED: I-130 $675 · I-765 $260 concurrent with I-485 ·
//              I-765 $520 paper / $470 online · TPS biometrics $30 ·
//              N-400 $710 online / $760 paper / $380 reduced ·
//              I-90 $415 online / $465 paper · I-131 $580 online /
//              $630 paper ($575 Refugee Travel Document) ·
//              I-539 $420 online / $470 paper (+$1,965 I-907 premium
//              processing, eligible F/J/M only) · I-129F $675 USCIS +
//              $265 K-1 visa fee at the embassy.
//     LOCKED (expanded forms): I-751 $750 paper only.
//   The sponsor-qualifier file lists some of those TBC figures as if
//   known (e.g. I-130 $675 paper / $625 online); they stay TO BE
//   CONFIRMED here because the locked fee list does not verify them.
// - I-130 + NVC total: $675 (TBC) + $120 + $325 + $235 = $1,355 ONLY
//   if $675 is confirmed. Otherwise the total is TO BE CONFIRMED.
//   The paste's $1,355 double-counted / confused the lines; it is NOT
//   repeated here as a verified total.
// - I-589 "$0 USCIS Filing Fee" in the paste was WRONG. Locked I-589
//   fee is $100 + $105/year.
// - I-864 was requested but NOT in the paste — it is BUILT here
//   (I-864 + I-864A, 125% 2026 figures from the locked sponsor
//   qualifier, joint-sponsor flow).
// - I-589 is CLERICAL PREP ONLY. Nothing here is legal advice and
//   nothing guarantees an approval.
//
// WHERE CHECKLIST ROWS GO (correction to the integration brief):
// - Checklist rows are inserted into public.inbox_items
//   (type 'missing_document', status 'missing') — that IS the designed
//   checklist table (migration 0001) — plus public.packet_audit_items
//   (migration 0005) for the packet audit. They are NOT inserted into
//   public.documents: a documents row is a real uploaded FILE
//   (file_name, mime_type from a whitelist, storage_path UNIQUE,
//   storage_bucket = 'vault' per 0001/0003). Inventing placeholder
//   file rows would break those constraints. When the file is actually
//   uploaded, inbox_items.document_id links to the documents row.
// - Money on service_orders: total_service_fee_cents = prep fee ONLY;
//   estimated_uscis_gov_fee_cents = LOCKED gov fees only (TBC gov fees
//   are excluded and named in govFeeNote). See serviceOrderDraftForTemplate.
// - Lifecycle: every template targets Stage 4 — Active Client (Docs &
//   Drafting). See src/lib/lifecycle.ts LIFECYCLE_STAGES.
// - Packet audit: auditItemsForTemplate() builds src/lib/audit.ts
//   AuditItem rows; readinessForTemplate() runs computePacketReadiness.
//   Filing is ready only at 100% with every blocking item cleared.
//
// INTEGRATION POINT (Lead Sheet / Back-Office Case Creator):
// - Do NOT edit LeadSheet.tsx (CSV bulk importer) or LeadLifecycle.tsx
//   (the "Convert Lead to Active Case" UI, owned by another builder).
//   From the convert handler, once the case exists in Supabase, call:
//     insertChecklistRows(supabase, { caseId, clientId, requestedBy,
//       providerId, templateId: templateIdForService(lead.serviceRequested),
//       tier: lead.serviceTier })
//   and serviceOrderDraftForTemplate(templateId, tier, plan) for the
//   service_orders row. Both helpers live in this file. Nothing here
//   runs live: Supabase is not connected in this build (getSupabase()
//   returns null without env vars) and migrations 0009–0011 are written
//   only, not run live. See portal DEPLOY.md §8.

import type { SupabaseClient } from "@supabase/supabase-js";
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { computePacketReadiness, type AuditItem } from "./audit";
import type { PaymentPlanType } from "./order";
import type { ServiceRequested, ServiceTier } from "./lifecycle";
import { USCIS_FEE_SCHEDULE_URL } from "./fees";

export { USCIS_FEE_SCHEDULE_URL };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ChecklistAssignee =
  | "Primary Client"
  | "Spouse-Beneficiary"
  | "Joint Sponsor";

/** Vault categories are the migration 0001 vault_category enum. */
export type ChecklistVaultCategory =
  | "Identity"
  | "Relationship Proof"
  | "Financial/Tax"
  | "Medical/Police"
  | "USCIS Notices";

export interface FormChecklistItem {
  id: string;
  title: string;
  assignedTo: ChecklistAssignee;
  /** True when a certified English translation is required (foreign doc). */
  translationRequired: boolean;
  vaultCategory: ChecklistVaultCategory;
  formCode: string;
  /** e.g. "Consular case only" / "Only if filing concurrently". */
  condition?: string;
  /** Packet-audit rule this item maps to (src/lib/audit.ts). */
  auditRule: AuditItem["rule"];
  blocking: boolean;
}

export interface GovFeeLine {
  label: string;
  /** Integer cents. Null = TO BE CONFIRMED — never present as verified. */
  amountCents: number | null;
  locked: boolean;
  /** True for a recurring fee (e.g. I-589 $105/yr): shown as its own
   *  line, never folded into a one-off gov total or estimate. */
  recurring?: boolean;
  /** Set when a fee applies only in some cases (e.g. "Consular cases
   *  only"): shown as its own line, excluded from the one-off estimate. */
  appliesOnly?: string;
  note?: string;
}

/** Flat prep fee, dollars (Dec 10, 2026 flat model): Prepared With You is
 *  $250 per form for every form (AR-11 is the one exception at
 *  $19.70). Null prepFeeUsd = no locked fee. The old per-form
 *  Basic / Standard / Premium TierPrices are retired. */
export type TierPrices = number;

export interface FormChecklistTemplate {
  id: string;
  name: string;
  formsIncluded: string[];
  summary: string;
  /** Flat prep fee in dollars, or null when no locked fee exists. */
  prepFeeUsd: number | null;
  /** Explains the prep fee (the flat price, what is TBC). */
  prepFeeNote: string;
  govFees: GovFeeLine[];
  /** Why there is no single combined total (or the conditional total). */
  govTotalNote: string;
  checklist: FormChecklistItem[];
  /** Lifecycle stage this checklist belongs to: Stage 4, Active Client. */
  lifecycleStage: "active_client";
  stage4Note: string;
  /** True for I-589: clerical prep only, never legal advice. */
  clericalOnly?: boolean;
}

// ---------------------------------------------------------------------------
// Locked gov-fee helpers
// ---------------------------------------------------------------------------

/** Sum of LOCKED, one-off, always-applicable gov fees only, integer
 *  cents. TBC lines, recurring lines (e.g. $105/yr) and conditional
 *  lines (e.g. consular-only $120 AOS) are excluded. */
export function lockedGovFeeCents(template: FormChecklistTemplate): number {
  return template.govFees.reduce(
    (sum, line) =>
      line.locked && !line.recurring && !line.appliesOnly && line.amountCents !== null
        ? sum + line.amountCents
        : sum,
    0
  );
}

/** Flat prep fee for a template, integer cents, or null if not
 *  locked. (Replaces prepFeeCentsForTier — there are no tiers in
 *  the flat model.) */
export function prepFeeCents(template: FormChecklistTemplate): number | null {
  if (template.prepFeeUsd === null) return null;
  return Math.round(template.prepFeeUsd * 100);
}

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

// ---------------------------------------------------------------------------
// 2026 I-864P sponsor qualifier — 125% / 100% active-duty military
// Source: workspace/your_files/itfw-sponsor-qualifier/
// itfw-2026-sponsor-qualifier-and-fees.md ("LOCKED IN: 2026 USCIS Form
// I-864P, effective March 1, 2026"). Household sizes 2–8 + per-extra.
// Hawaii uses the EXACT table values, not the rounded formula: the
// formula 31,113 + 8,163 = 39,276, but the official table says HH3
// Hawaii $39,275 — so this is a lookup table, never a formula.
// The file itself says "Estimate only — verify against current Form
// I-864P and uscis.gov/fees." Nothing here is legal advice.
// ---------------------------------------------------------------------------

export type SponsorRegion = "contiguous" | "alaska" | "hawaii";

export const SPONSOR_125_2026: Record<
  SponsorRegion,
  { household: Record<number, [number, number]>; extra: [number, number] }
> = {
  contiguous: {
    household: {
      2: [27050, 21640],
      3: [34150, 27320],
      4: [41250, 33000],
      5: [48350, 38680],
      6: [55450, 44360],
      7: [62550, 50040],
      8: [69650, 55720],
    },
    extra: [7100, 5680],
  },
  alaska: {
    household: {
      2: [33813, 27050],
      3: [42688, 34150],
      4: [51563, 41250],
      5: [60438, 48350],
      6: [69313, 55450],
      7: [78188, 62550],
      8: [87063, 69650],
    },
    extra: [8875, 7100],
  },
  hawaii: {
    household: {
      2: [31113, 24890],
      3: [39275, 31420],
      4: [47438, 37950],
      5: [55600, 44480],
      6: [63763, 51010],
      7: [71925, 57540],
      8: [80088, 64070],
    },
    extra: [8163, 6530],
  },
};

/**
 * Required sponsor income for a household size + region, 2026 I-864P.
 * military = true uses the 100% active-duty column, otherwise 125%.
 * Exact table lookup (HH2–8); beyond 8 adds the per-extra amount.
 */
export function requiredSponsorIncome(
  householdSize: number,
  region: SponsorRegion,
  military: boolean
): number {
  const table = SPONSOR_125_2026[region];
  const idx = military ? 1 : 0;
  const size = Math.max(2, Math.floor(householdSize));
  if (size <= 8) return table.household[size][idx];
  return table.household[8][idx] + (size - 8) * table.extra[idx];
}

// ---------------------------------------------------------------------------
// 2026 Federal Poverty Guidelines — 100% / 125% / 150% / 400% (Dec 3, 2026).
// VERIFIED in portal/docs/uscis-phase0-verification-2026-12-03.md §12
// against the HHS 2026 guidelines (effective Jan 13, 2026; Federal
// Register Vol 91 No 10, Jan 15, 2026) and the USCIS Poverty Guidelines
// page's fee-waiver (150%) / reduced-fee (400%) tables
// (https://www.uscis.gov/forms/filing-fees/poverty-guidelines).
//   * 100% = HHS base (contiguous HH1 $15,960; Alaska $19,950; Hawaii
//     $18,360), HH1–8 + per-extra person.
//   * 125% for HH2–8 is the LOCKED I-864P table above, reused exactly
//     (never recomputed — the official table rounds, e.g. Hawaii HH3
//     $39,275, not the formula's $39,276). HH1 125% is the HHS base
//     × 1.25 rounded (19,950 / 24,938 / 22,950).
//   * 150% / 400% are exact multiples of the 100% base and match the
//     USCIS fee-waiver / reduced-fee tables cell for cell.
//   * The USCIS page's FIRST table (150% HH1 $21,870) is a stale
//     prior-year table and is NOT used here.
// Uses: N-400 fee-waiver (150%) and reduced-fee (400%) lines, and the
// scanner (src/lib/scanner.ts). Household sizes above 8 add the
// per-extra amount; sizes below 1 are treated as 1.
// ---------------------------------------------------------------------------

export type FpgPercent = 100 | 125 | 150 | 400;

export interface FpgRow {
  p100: number;
  p125: number;
  p150: number;
  p400: number;
}

export const FPG_2026: Record<
  SponsorRegion,
  { household: Record<number, FpgRow>; extra: FpgRow }
> = {
  contiguous: {
    household: {
      1: { p100: 15960, p125: 19950, p150: 23940, p400: 63840 },
      2: { p100: 21640, p125: 27050, p150: 32460, p400: 86560 },
      3: { p100: 27320, p125: 34150, p150: 40980, p400: 109280 },
      4: { p100: 33000, p125: 41250, p150: 49500, p400: 132000 },
      5: { p100: 38680, p125: 48350, p150: 58020, p400: 154720 },
      6: { p100: 44360, p125: 55450, p150: 66540, p400: 177440 },
      7: { p100: 50040, p125: 62550, p150: 75060, p400: 200160 },
      8: { p100: 55720, p125: 69650, p150: 83580, p400: 222880 },
    },
    extra: { p100: 5680, p125: 7100, p150: 8520, p400: 22720 },
  },
  alaska: {
    household: {
      1: { p100: 19950, p125: 24938, p150: 29925, p400: 79800 },
      2: { p100: 27050, p125: 33813, p150: 40575, p400: 108200 },
      3: { p100: 34150, p125: 42688, p150: 51225, p400: 136600 },
      4: { p100: 41250, p125: 51563, p150: 61875, p400: 165000 },
      5: { p100: 48350, p125: 60438, p150: 72525, p400: 193400 },
      6: { p100: 55450, p125: 69313, p150: 83175, p400: 221800 },
      7: { p100: 62550, p125: 78188, p150: 93825, p400: 250200 },
      8: { p100: 69650, p125: 87063, p150: 104475, p400: 278600 },
    },
    extra: { p100: 7100, p125: 8875, p150: 10650, p400: 28400 },
  },
  hawaii: {
    household: {
      1: { p100: 18360, p125: 22950, p150: 27540, p400: 73440 },
      2: { p100: 24890, p125: 31113, p150: 37335, p400: 99560 },
      3: { p100: 31420, p125: 39275, p150: 47130, p400: 125680 },
      4: { p100: 37950, p125: 47438, p150: 56925, p400: 151800 },
      5: { p100: 44480, p125: 55600, p150: 66720, p400: 177920 },
      6: { p100: 51010, p125: 63763, p150: 76515, p400: 204040 },
      7: { p100: 57540, p125: 71925, p150: 86310, p400: 230160 },
      8: { p100: 64070, p125: 80088, p150: 96105, p400: 256280 },
    },
    extra: { p100: 6530, p125: 8163, p150: 9795, p400: 26120 },
  },
};

/** 2026 Federal Poverty Guideline for a household size + region + percent. */
export function fpgThreshold(
  householdSize: number,
  region: SponsorRegion,
  percent: FpgPercent
): number {
  const table = FPG_2026[region];
  const key = percent === 100 ? "p100" : percent === 125 ? "p125" : percent === 150 ? "p150" : "p400";
  const size = Math.max(1, Math.floor(householdSize));
  if (size <= 8) return table.household[size][key];
  return table.household[8][key] + (size - 8) * table.extra[key];
}

/**
 * Sponsor math from the qualifier: shortfall, assets needed at 3x
 * (spouse or child (age 18+) of a U.S. citizen) or 5x (most other cases).
 */
export function sponsorShortfallCheck(args: {
  householdSize: number;
  region: SponsorRegion;
  military: boolean;
  income: number;
  assets: number;
  isSpouseOrMinorChildOfUSC: boolean;
}): {
  required: number;
  shortfall: number;
  multiplier: number;
  assetsNeeded: number;
  qualified: boolean;
  nextStep: string;
} {
  const required = requiredSponsorIncome(args.householdSize, args.region, args.military);
  const shortfall = Math.max(0, required - args.income);
  const multiplier = args.isSpouseOrMinorChildOfUSC ? 3 : 5;
  const assetsNeeded = shortfall * multiplier;
  const qualified = shortfall === 0 || args.assets >= assetsNeeded;
  return {
    required,
    shortfall,
    multiplier,
    assetsNeeded,
    qualified,
    nextStep: qualified
      ? "PASS on income / assets — proceed with the I-864."
      : "NOT YET QUALIFIED — invite a Joint Sponsor (separate I-864, meets 125% on their own household) or add a household member on Form I-864A.",
  };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const I130_NVC_TEMPLATE: FormChecklistTemplate = {
  id: "i130-nvc",
  name: "I-130 + NVC Consular",
  formsIncluded: ["I-130", "DS-260", "I-864", "I-864A"],
  summary:
    "Petition for Alien Relative for a spouse / relative outside the United States, then NVC consular processing (CEAC fees, DS-260, civil documents, interview).",
  // Locked I-130 single-form fee. There is NO locked combined fee for
  // the I-130 + NVC bundle (bundles.ts I-130+NVC has no serviceFee) —
  // the NVC consular-guidance portion is TO BE CONFIRMED, never added
  // to this price by assumption.
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). The Consular Family bundle (I-130 + I-864) is $500 — see src/lib/bundlePrices.ts.",
  govFees: [
    {
      label: "USCIS fee — I-130",
      amountCents: null,
      locked: false,
      note: "$675 TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "DOS fee — AOS (CEAC)",
      amountCents: 12000,
      locked: true,
      note: "$120 per case, paid in CEAC, separate from the prep fee.",
    },
    {
      label: "DOS fee — IV (CEAC)",
      amountCents: 32500,
      locked: true,
      note: "$325 per applicant, paid in CEAC, separate from the prep fee.",
    },
    {
      label: "USCIS Immigrant Fee",
      amountCents: 23500,
      locked: true,
      note: "$235, paid at my.uscis.gov BEFORE flying, separate from the prep fee.",
    },
  ],
  govTotalNote:
    "No single verified gov total: $675 (TO BE CONFIRMED) + $120 + $325 + $235 = $1,355 ONLY if $675 is confirmed — otherwise the total is TO BE CONFIRMED. Locked gov fees in this template sum to $680 ($120 + $325 + $235). Never present $1,355 as verified.",
  checklist: [
    { id: "i130-pet-passport", title: "Petitioner passport / ID", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-130", auditRule: "missing_document", blocking: true },
    { id: "i130-ben-passport", title: "Beneficiary passport / ID", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-130", auditRule: "missing_document", blocking: true },
    { id: "i130-relationship", title: "Proof of relationship (birth / marriage certificate)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-130", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i130-history-5y", title: "5-year address & work history (petitioner + beneficiary)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-130", auditRule: "incomplete_form_section", blocking: true },
    { id: "i130-photos", title: "Passport photos (2x2)", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-130", auditRule: "missing_document", blocking: true },
    { id: "i130-i130a", title: "Form I-130A — Supplemental Information for Spouse Beneficiary (included with I-130 at no extra charge)", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-130A", auditRule: "incomplete_form_section", blocking: true },
    { id: "i130-nvc-numbers", title: "NVC case number + Invoice ID (CEAC)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "DS-260", condition: "Consular case only", auditRule: "missing_document", blocking: true },
    { id: "i130-ds260", title: "DS-260 confirmation page", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "DS-260", condition: "Consular case only", auditRule: "missing_document", blocking: true },
    { id: "i130-i864", title: "I-864 + IRS transcripts (petitioner)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "missing_document", blocking: true },
    { id: "i130-joint-sponsor", title: "Joint sponsor I-864 + I-864A (only if below 125% HHS Poverty Guidelines)", assignedTo: "Joint Sponsor", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", condition: "Only if the petitioner's household income is below 125% — see the I-864 template for the 2026 table", auditRule: "missing_document", blocking: true },
    { id: "i130-ceac-civil", title: "Civil documents uploaded to CEAC (birth / marriage certificates)", assignedTo: "Spouse-Beneficiary", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "DS-260", condition: "Consular case only", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i130-police", title: "Police clearance certificate(s)", assignedTo: "Spouse-Beneficiary", translationRequired: true, vaultCategory: "Medical/Police", formCode: "DS-260", condition: "Consular case only", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i130-interview", title: "Embassy interview + medical exam readiness", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Medical/Police", formCode: "DS-260", condition: "Consular case only", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the forms, then e-sign once the balance is paid.",
};

const I485_TEMPLATE: FormChecklistTemplate = {
  id: "i485",
  name: "I-485 Adjustment of Status",
  formsIncluded: ["I-485", "I-864", "I-765", "I-131", "I-693"],
  summary:
    "Application to Register Permanent Residence / Adjust Status for a person already in the United States. Paper filing only, mandatory 09/18/26 edition.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-485 (paper)",
      amountCents: 144000,
      locked: true,
      note: "$1,440 — paper only, mandatory 09/18/26 edition.",
    },
    {
      label: "USCIS fee — I-765 (EAD, concurrent with I-485)",
      amountCents: null,
      locked: false,
      note: "$260 concurrent-filing fee is UNVERIFIED — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "USCIS fee — I-131 (Travel Document, if filing concurrently)",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED — not in the locked fee list. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "Sealed Form I-693 medical exam — paid to the doctor",
      amountCents: null,
      locked: false,
      note: "Third-party cost, NOT a USCIS fee: $250–$500 to the doctor (free booking). Shown as a range, not a single price.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $1,440 (I-485 paper). The I-765 concurrent fee, the I-131 fee and the I-693 doctor cost are TO BE CONFIRMED / third-party, so no single gov total is quoted.",
  checklist: [
    { id: "i485-i130-receipt", title: "I-130 receipt / approval (if filing together, the I-130 checklist applies)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-485", auditRule: "missing_document", blocking: true },
    { id: "i485-birth", title: "Birth certificate + certified translation if foreign", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-485", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i485-passport", title: "Passport bio page + photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-485", auditRule: "missing_document", blocking: true },
    { id: "i485-history-5y", title: "5-year address, work & travel history", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-485", auditRule: "incomplete_form_section", blocking: true },
    { id: "i485-i693", title: "I-693 sealed medical exam (from the doctor)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-693", auditRule: "missing_document", blocking: true },
    { id: "i485-i864", title: "I-864 Affidavit of Support + sponsor tax returns", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "missing_document", blocking: true },
    { id: "i485-employment", title: "Employment / tax history", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-485", auditRule: "incomplete_form_section", blocking: true },
    { id: "i485-i765", title: "I-765 eligibility category + prior EAD (if renewing)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", condition: "Only if filing I-765 concurrently", auditRule: "incomplete_form_section", blocking: false },
    { id: "i485-i131", title: "I-131 purpose of travel + travel dates", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131", condition: "Only if filing I-131 concurrently", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the forms, then e-sign once the balance is paid. Family Adjustment Bundle alternative: 7 forms (I-130, I-485, I-130A, I-864, I-765, I-131, I-693) at $999 — one price, Pay in Full only — see the family-adjustment template.",
};

const I821_I765_TEMPLATE: FormChecklistTemplate = {
  id: "i821-i765",
  name: "I-821 TPS + I-765 EAD",
  formsIncluded: ["I-821", "I-765"],
  summary:
    "Application for Temporary Protected Status with Employment Authorization. Each family member files their own I-821 + I-765.",
  // No locked COMBINED service fee (bundles.ts I-821+I-765). The two
  // single-form locked fees are named in the note; they are NOT added
  // into an invented bundle price.
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $250 flat per form (Prepared With You). The TPS bundle (I-821 + I-765 + I-131) is $750 — see src/lib/bundlePrices.ts.",
  govFees: [
    {
      label: "USCIS fee — I-821 (TPS)",
      amountCents: 52000,
      locked: true,
      note: "$520 — locked I-821 TPS fee.",
    },
    {
      label: "USCIS fee — I-765 (EAD)",
      amountCents: null,
      locked: false,
      note: "$520 paper / $470 online is UNVERIFIED — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "Biometrics fee",
      amountCents: null,
      locked: false,
      note: "$30 is UNVERIFIED — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $520 (I-821 TPS). The I-765 fee and the $30 biometrics fee are TO BE CONFIRMED, so no single gov total is quoted.",
  checklist: [
    { id: "i821-identity-passport", title: "A copy of your passport showing your identity and nationality", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-birth-certificate-photo-id", title: "A copy of your birth certificate accompanied by a photo identification document", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-821", condition: "Only if you do not file a passport copy as your identity evidence", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i821-national-id-document", title: "A copy of a national identity document from your country bearing your photograph and/or fingerprint", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-821", condition: "Only if you do not file a passport copy or a birth certificate with photo identification", auditRule: "missing_document", blocking: true },
    { id: "i821-date-of-entry-evidence", title: "Evidence of your date of entry into the United States, such as a passport entry stamp, Form I-94, or travel records showing when you entered", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-continuous-residence-evidence", title: "Evidence that you have continuously resided in the United States since the date required for your country's TPS designation, such as rent receipts, utility bills, school records, employment records, or bank records covering the period", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-continuous-physical-presence-evidence", title: "Evidence that you have been continuously physically present in the United States since the date required for your country's TPS designation, accounting for any absences", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-court-dispositions", title: "Certified court dispositions for each arrest, charge, or conviction", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-821", condition: "Only if you have ever been arrested, charged, or convicted", auditRule: "missing_document", blocking: true },
    { id: "i821-part7-explanations", title: "The explanations and any supporting documents for your answers in Part 7 of Form I-821, covering the eligibility questions the form asks", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821", condition: "Only if any Part 7 answer requires an explanation", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821-late-initial-family-information", title: "The information Form I-821 asks about your spouse and children, including their names, dates of birth, and immigration status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-821", condition: "Only if you are filing an initial TPS application after the initial registration period (late initial filing)", auditRule: "incomplete_form_section", blocking: false },
    { id: "i821-reregistration-anumber", title: "Your A-Number, entered on Form I-821 for re-registration", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821", condition: "Only if you are re-registering for TPS", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821-reregistration-prior-tps-document", title: "A copy of your prior TPS approval notice or Employment Authorization Document", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821", condition: "Only if you are re-registering for TPS", auditRule: "missing_document", blocking: false },
    { id: "i821-i765-filed-with", title: "Form I-765, Application for Employment Authorization, filed together with Form I-821", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821", condition: "Only if you are requesting an Employment Authorization Document with your TPS filing", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821-foreign-language-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i821-i765-category", title: "The eligibility category you are filing under, entered in Part 2 of Form I-765, with the evidence that category requires", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821-photos", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-765, meeting the photograph requirements in the instructions", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-i94", title: "A copy of your Form I-94, Arrival-Departure Record (front and back), or a printout of your electronic I-94, or a copy of your passport or other travel document showing your admission", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are not filing under the (c)(9) adjustment of status category", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-last-ead", title: "A copy of your last Employment Authorization Document (front and back)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are renewing or replacing an EAD and were previously issued one", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-identity-document", title: "A copy of a government-issued identity document, such as a passport or other official document bearing your photograph, name, and date of birth", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you were not previously issued an EAD", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-g28", title: "Form G-28, Notice of Entry of Appearance as Attorney or Accredited Representative, signed by you and your representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if an attorney or accredited representative represents you", auditRule: "missing_document", blocking: false },
    { id: "i821-i765-tps-identity", title: "Evidence of your identity and nationality, such as a passport, birth certificate with photo identification, or national identity document, as the TPS category requires", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i821-i765-tps-entry", title: "Evidence of your date of entry into the United States, such as a passport entry stamp or Form I-94", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-tps-residence", title: "Evidence of your continuous residence in the United States since the date required for your country's TPS designation, such as leases, utility bills, school or employment records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "missing_document", blocking: true },
    { id: "i821-renewal-window", title: "180-day EAD / TPS renewal window check (see Deadline Radar)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the forms, then e-sign once the balance is paid.",
};

const I765_TEMPLATE: FormChecklistTemplate = {
  id: "i765",
  name: "I-765 Employment Authorization (standalone)",
  formsIncluded: ["I-765"],
  summary:
    "Application for Employment Authorization, filed on its own — not with a TPS or DACA renewal. Each person files their own I-765.",
  // Checklist deepened in Tranche 2 (Dec 12, 2026) from the current
  // Form I-765 Instructions — general evidence plus the category-
  // specific evidence the instructions split out, rendered as
  // "(Only if …)" conditions, never as flat demands.
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-765 (EAD)",
      amountCents: null,
      locked: false,
      note: "$520 paper / $470 online is UNVERIFIED — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total: the I-765 fee is TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
  checklist: [
    { id: "i765-eligibility-category", title: "The eligibility category you are filing under, entered in Part 2 of Form I-765, with the evidence that category requires", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "incomplete_form_section", blocking: true },
    { id: "i765-photo", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-765, meeting the photograph requirements in the instructions", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "missing_document", blocking: true },
    { id: "i765-i94-travel-document", title: "A copy of your Form I-94, Arrival-Departure Record (front and back), or a printout of your electronic I-94, or a copy of your passport or other travel document showing your admission", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are not filing under the (c)(9) adjustment of status category", auditRule: "missing_document", blocking: true },
    { id: "i765-last-ead-copy", title: "A copy of your last Employment Authorization Document (front and back)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are renewing or replacing an EAD and were previously issued one", auditRule: "missing_document", blocking: true },
    { id: "i765-government-identity-document", title: "A copy of a government-issued identity document, such as a passport or other official document bearing your photograph, name, and date of birth", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you were not previously issued an EAD", auditRule: "missing_document", blocking: true },
    { id: "i765-g28", title: "Form G-28, Notice of Entry of Appearance as Attorney or Accredited Representative, signed by you and your representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if an attorney or accredited representative represents you", auditRule: "missing_document", blocking: false },
    { id: "i765-c8-asylum-pending-evidence", title: "Evidence that your Form I-589 has been pending for the period the (c)(8) category requires, such as your I-589 receipt notice showing the filing date", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are filing under category (c)(8) as an asylum applicant", auditRule: "missing_document", blocking: true },
    { id: "i765-c8-recommended-approval", title: "A copy of the asylum office's recommended approval of your asylum application", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if an asylum office recommended approval of your application", auditRule: "missing_document", blocking: false },
    { id: "i765-c8-court-dispositions", title: "Certified dispositions for each arrest, charge, or conviction, which the instructions require (c)(8) applicants to submit", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-765", condition: "Only if you are filing under category (c)(8) and have ever been arrested, charged, or convicted", auditRule: "missing_document", blocking: true },
    { id: "i765-c9-i485-receipt", title: "A copy of the receipt notice for your pending Form I-485, Application to Register Permanent Residence or Adjust Status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are filing under category (c)(9) with a pending Form I-485", auditRule: "missing_document", blocking: true },
    { id: "i765-c3-i20-dso-recommendation", title: "A copy of Form I-20, Certificate of Eligibility for Nonimmigrant Student Status, bearing the designated school official's recommendation for employment authorization", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are filing under a category (c)(3) student category", auditRule: "missing_document", blocking: true },
    { id: "i765-c26-h4-evidence", title: "Evidence supporting the H-4 category: a copy of your spouse's H-1B approval documentation and evidence of your marriage to the H-1B nonimmigrant", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-765", condition: "Only if you are filing under category (c)(26) as an H-4 spouse", auditRule: "missing_document", blocking: true },
    { id: "i765-tps-identity-nationality", title: "Evidence of your identity and nationality, such as a passport, birth certificate with photo identification, or national identity document, as the TPS category requires", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i765-tps-date-of-entry", title: "Evidence of your date of entry into the United States, such as a passport entry stamp or Form I-94", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "missing_document", blocking: true },
    { id: "i765-tps-residence-evidence", title: "Evidence of your continuous residence in the United States since the date required for your country's TPS designation, such as leases, utility bills, school or employment records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765", condition: "Only if you are filing under category (a)(12) or (c)(19) as a TPS applicant or beneficiary", auditRule: "missing_document", blocking: true },
    { id: "i765-c33-i821d-i765ws", title: "Your filed Form I-821D and Form I-765WS, Worksheet, which the (c)(33) DACA category requires to accompany Form I-765", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-765", condition: "Only if you are filing under category (c)(33) as a DACA requestor", auditRule: "incomplete_form_section", blocking: true },
    { id: "i765-c35-compelling-circumstances", title: "The documentation of the compelling circumstances supporting the (c)(35) category, such as evidence of serious illness, disability, or another qualifying circumstance and of your approved immigrant petition", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-765", condition: "Only if you are filing under category (c)(35) based on compelling circumstances", auditRule: "missing_document", blocking: true },
    { id: "i765-c36-relationship-principal-evidence", title: "Evidence of your relationship to the principal (c)(35) applicant and of the principal's compelling-circumstances approval", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-765", condition: "Only if you are filing under category (c)(36) as the spouse or unmarried child of a (c)(35) applicant", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const N400_TEMPLATE: FormChecklistTemplate = {
  id: "n400",
  name: "N-400 Citizenship",
  formsIncluded: ["N-400"],
  summary:
    "Application for Naturalization. Individual application — one applicant per filing.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-400",
      amountCents: null,
      locked: false,
      note: "VERIFIED Dec 3, 2026 (Phase 0, uscis.gov/n-400): $710 online / $760 paper / $380 reduced (N-400 Part 10) / $0 waiver (Form I-912). Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No single gov total: the fee depends on how you file — $710 online / $760 paper / $380 reduced (N-400 Part 10) / $0 with an approved I-912 waiver (verified Dec 3, 2026, Phase 0, uscis.gov/n-400). Confirm at uscis.gov/fees before paying.",
  checklist: [
    { id: "n400-greencard", title: "Green card (front and back)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-400", auditRule: "missing_document", blocking: true },
    { id: "n400-history-5y", title: "5-year address, work & travel history", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-400", auditRule: "incomplete_form_section", blocking: true },
    { id: "n400-taxes", title: "Tax returns", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "N-400", auditRule: "missing_document", blocking: true },
    { id: "n400-marriage", title: "Marriage / divorce certificates if applicable", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-400", condition: "Only if applicable", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n400-disclosure", title: "Disclose any arrests, citations, or removals (if any apply)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-400", condition: "Only if any apply — answer honestly; do not hide anything", auditRule: "incomplete_form_section", blocking: true },
    { id: "n400-photos", title: "Passport photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-400", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I589_TEMPLATE: FormChecklistTemplate = {
  id: "i589",
  name: "I-589 Asylum — Clerical Prep Only",
  formsIncluded: ["I-589"],
  summary:
    "Application for Asylum and for Withholding of Removal. CLERICAL PREP ONLY — we prepare the forms from the client's own words and documents; this is not legal advice and not a guarantee of any outcome.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). Asylum stays clerical-help-only for preparers; attorney / DOJ recommended.",
  govFees: [
    {
      label: "USCIS fee — I-589",
      amountCents: 10000,
      locked: true,
      note: "$100 filing fee. The paste's \"$0 USCIS Filing Fee\" was WRONG.",
    },
    {
      label: "USCIS fee — I-589 annual fee",
      amountCents: 10500,
      locked: false,
      recurring: true,
      note: "An annual asylum fee applies in addition to the $100 filing fee (H.R. 1). The yearly amount is not yet confirmed on the official fee schedule — $105/year is the widely published figure; check Form G-1055. Shown as its own line so it is never hidden inside a total.",
    },
  ],
  govTotalNote:
    "Gov fees: $100 filing + an annual asylum fee (yearly amount not yet confirmed — check Form G-1055). The annual fee is shown as its own line and NOT folded into a one-off total.",
  checklist: [
    { id: "i589-passport", title: "Passport / identity documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-589", auditRule: "missing_document", blocking: true },
    { id: "i589-statement", title: "Detailed asylum statement (plain-language questionnaire)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-589", auditRule: "incomplete_form_section", blocking: true },
    { id: "i589-evidence", title: "Supporting evidence — country conditions, witness statements", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-589", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i589-deadline", title: "One-year filing deadline check", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-589", auditRule: "incomplete_form_section", blocking: true },
    { id: "i589-derivatives", title: "Derivatives listed (spouse / unmarried children — confirm eligibility)", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-589", condition: "Only if derivatives are included", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid. Clerical help only — no legal advice, no approval guarantee.",
  clericalOnly: true,
};

const I864_TEMPLATE: FormChecklistTemplate = {
  id: "i864",
  name: "I-864 Affidavit of Support (+ I-864A)",
  formsIncluded: ["I-864", "I-864A"],
  summary:
    "Affidavit of Support, built from the locked 2026 sponsor qualifier (2026 USCIS Form I-864P, effective March 1, 2026; Form I-864 edition 08/24/26 mandatory since Oct 1, 2026). Sponsor income is checked at 125% of the 2026 guidelines (100% for active-duty military); joint sponsor or household-member (I-864A) flow when the petitioner is below the line. This template was requested but was NOT in the paste — it is built here.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-864",
      amountCents: 0,
      locked: true,
      note: "No separate USCIS fee — the I-864 is filed with the underlying petition / submitted to NVC.",
    },
    {
      label: "DOS fee — AOS (CEAC, consular cases only)",
      amountCents: 12000,
      locked: true,
      appliesOnly: "Consular cases only",
      note: "$120 per case, paid in CEAC, separate from the prep fee. Consular cases only — not charged on in-U.S. filings.",
    },
  ],
  govTotalNote:
    "No separate USCIS fee for the I-864 itself ($0, locked). The $120 AOS fee applies to consular cases only, so it is NOT included in a one-off gov total for this template.",
  checklist: [
    { id: "i864-edition", title: "Correct Form I-864 edition 08/24/26 — verify the edition date at the bottom of every page (mandatory since Oct 1, 2026)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-864", auditRule: "incomplete_form_section", blocking: true },
    { id: "i864-status", title: "Proof of U.S. citizen / LPR status + U.S. domicile (passport, birth certificate, Certificate of Naturalization, or green card front/back; driver's license, lease, or utility bill)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-864", auditRule: "missing_document", blocking: true },
    { id: "i864-transcripts", title: "IRS tax transcripts — most recent year (complete Form 1040 + all W-2s and 1099s if no transcript); past 3 years recommended if income recently increased", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "missing_document", blocking: true },
    { id: "i864-employment", title: "Current employment proof — most recent 6 months of pay stubs + employment verification letter (job title and annual salary)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "missing_document", blocking: true },
    { id: "i864-household-125", title: "Household size + 125% 2026 threshold check (e.g. household of 4, 48 states: $41,250 required; 100% military $33,000) — see SPONSOR_125_2026 in this file", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "incomplete_form_section", blocking: true },
    { id: "i864-credit-freeze", title: "Temporarily lift credit freezes at Equifax, Experian, and TransUnion before filing (the 08/24/26 edition authorizes a consumer credit/reporting check; a freeze can delay verification)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", auditRule: "incomplete_form_section", blocking: false },
    { id: "i864-joint-sponsor", title: "Joint Sponsor's own Form I-864 (separate person; meets 125% on THEIR OWN household size, by themself — incomes are not combined)", assignedTo: "Joint Sponsor", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864", condition: "Only if the petitioner is below 125% — invite via the Sponsor / Family Door", auditRule: "missing_document", blocking: true },
    { id: "i864a-household", title: "Form I-864A — household member adds income/assets (relative living at the sponsor's address, signs I-864A)", assignedTo: "Joint Sponsor", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864A", condition: "Only if a household member's income/assets are needed", auditRule: "missing_document", blocking: true },
    { id: "i864-assets", title: "Asset proof if using assets to close an income gap (3x shortfall for spouse or child (age 18+) of a U.S. citizen, 5x most other cases; net value, convertible to cash within 12 months)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-864", condition: "Only if assets are used — bank/brokerage statements, deeds, appraisals (within 12 months), mortgage/lien statements", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the forms, then e-sign once the balance is paid. If the sponsor is NOT YET QUALIFIED, the next step is a Joint Sponsor invite — never file an I-864 that does not meet the threshold.",
};

const I90_TEMPLATE: FormChecklistTemplate = {
  id: "i90",
  name: "I-90 Green Card Renewal",
  formsIncluded: ["I-90"],
  summary:
    "Application to Replace Permanent Resident Card (lost / stolen / expired / damaged). Individual application — one applicant per filing.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-90",
      amountCents: null,
      locked: false,
      note: "$415 online / $465 paper are UNVERIFIED — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total: the $415 online / $465 paper figures are UNVERIFIED. The total is TO BE CONFIRMED.",
  checklist: [
    { id: "i90-greencard", title: "Current green card (front and back) or proof of LPR status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-90", auditRule: "missing_document", blocking: true },
    { id: "i90-id", title: "Passport / government-issued ID", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-90", auditRule: "missing_document", blocking: true },
    { id: "i90-reason", title: "Reason for replacement (lost / stolen / expired / damaged)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-90", auditRule: "incomplete_form_section", blocking: true },
    { id: "i90-photos", title: "Passport photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-90", auditRule: "missing_document", blocking: true },
    { id: "i90-police", title: "Police report (if card was stolen)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-90", condition: "Only if the card was stolen", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

// ---------------------------------------------------------------------------
// EXPANDED FORMS (2026-11-19): I-131, I-751, I-539, I-129F.
// Prep tiers are the LOCKED tiers in src/lib/dynamicIntakeSchemas.ts
// (the paste's example tiers are NOT used). Gov fees are labelled
// LOCKED or TO BE CONFIRMED per that file. Assignees follow the
// existing convention in this file — Primary Client for the applicant's
// own items, Spouse-Beneficiary for the spouse / fiancé(e) items — and
// translationRequired is true only for a foreign-language document.
// The paste itself was not supplied with the task, so no assignment or
// translation flag is claimed to come from it; each row below says
// what it is on its own terms.
// ---------------------------------------------------------------------------

const I131_TEMPLATE: FormChecklistTemplate = {
  id: "i131",
  name: "I-131 Travel Document / Advance Parole",
  formsIncluded: ["I-131"],
  summary:
    "Application for Travel Document — Advance Parole (pending I-485 / TPS), Reentry Permit, Refugee Travel Document, or Emergency Advance Parole. Applicant only — each traveller files their own I-131.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). Speed fee: Standard +$0, Rush +$199, 24-Hour Express +$499 (packet preparation time, NOT USCIS processing time).",
  govFees: [
    {
      label: "USCIS fee — I-131 (online)",
      amountCents: null,
      locked: false,
      note: "$580 online — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "USCIS fee — I-131 (paper)",
      amountCents: null,
      locked: false,
      note: "$630 paper — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "USCIS fee — I-131 Refugee Travel Document",
      amountCents: null,
      locked: false,
      appliesOnly: "Refugee Travel Document only",
      note: "$575 — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No single verified gov total: $580 online / $630 paper (and $575 Refugee Travel Document) are all TO BE CONFIRMED. The total is TO BE CONFIRMED.",
  checklist: [
    { id: "i131-passport", title: "Passport bio page", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131", auditRule: "missing_document", blocking: true },
    { id: "i131-greencard-receipt", title: "Green card / receipt notice (front and back)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131", auditRule: "missing_document", blocking: true },
    { id: "i131-trip-purpose", title: "Purpose of travel + travel dates (intended departure date, trip length, countries, purpose)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131", auditRule: "incomplete_form_section", blocking: true },
    { id: "i131-photos", title: "Passport photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131", auditRule: "missing_document", blocking: true },
    { id: "i131-prior-travel-document", title: "Prior travel document (if re-applying)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-131", condition: "Only if re-applying for a travel document", auditRule: "missing_document", blocking: false },
    { id: "i131-emergency-proof", title: "Emergency proof (Emergency Advance Parole only)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-131", condition: "Only for Emergency Advance Parole", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I751_TEMPLATE: FormChecklistTemplate = {
  id: "i751",
  name: "I-751 Remove Conditions on Residence",
  formsIncluded: ["I-751"],
  summary:
    "Petition to Remove Conditions on Residence for a 2-year conditional green card. File within the 90-day window before the conditional card expires — jointly with the petitioning spouse, or alone on a waiver (divorce, battery/cruelty, or hardship).",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). Speed fee: Standard +$0, Rush +$199, 24-Hour Express +$499 (packet preparation time, NOT USCIS processing time).",
  govFees: [
    {
      label: "USCIS fee — I-751 (paper)",
      amountCents: 75000,
      locked: true,
      note: "$750 — LOCKED. I-751 paper only $750. Paid to U.S. Department of Homeland Security, separate from the prep fee.",
    },
  ],
  govTotalNote:
    "Locked gov fee: $750 (I-751 paper only). The prep fee is separate — never combine them into one total without showing both lines.",
  checklist: [
    { id: "i751-greencard", title: "Conditional green card (front and back) + expiry date", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-751", auditRule: "missing_document", blocking: true },
    { id: "i751-marriage-certificate", title: "Marriage certificate (+ certified translation if foreign)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-751", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i751-shared-addresses", title: "Shared addresses timeline (with dates)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-751", auditRule: "incomplete_form_section", blocking: true },
    { id: "i751-joint-evidence", title: "Joint evidence — joint bank statements, lease, tax returns, photos, children's birth certificates", assignedTo: "Spouse-Beneficiary", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-751", condition: "Joint filing only", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i751-waiver-evidence", title: "Waiver evidence — divorce decree, police/medical records, or hardship evidence", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-751", condition: "Waiver filing only (divorce / battery-cruelty / hardship)", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i751-photos", title: "Passport photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-751", auditRule: "missing_document", blocking: true },
    { id: "i751-spouse-id", title: "Petitioning spouse ID / status proof", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-751", condition: "Joint filing only", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid. Do not file before the 90-day window opens or after the card expires — see the I-751 timeline validator in src/lib/dynamicIntakeSchemas.ts.",
};

const I539_TEMPLATE: FormChecklistTemplate = {
  id: "i539",
  name: "I-539 Extend / Change Nonimmigrant Status",
  formsIncluded: ["I-539", "I-539A"],
  summary:
    "Application to Extend / Change Nonimmigrant Status, or to request reinstatement. Must be filed BEFORE the current I-94 expires. Co-applicants file on Form I-539A.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). Speed fee: Standard +$0, Rush +$199, 24-Hour Express +$499 (packet preparation time, NOT USCIS processing time).",
  govFees: [
    {
      label: "USCIS fee — I-539 (online)",
      amountCents: null,
      locked: false,
      note: "$420 online — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "USCIS fee — I-539 (paper)",
      amountCents: null,
      locked: false,
      note: "$470 paper — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "Premium Processing — Form I-907 (eligible F/J/M categories only)",
      amountCents: null,
      locked: false,
      appliesOnly: "Eligible F/J/M categories only",
      note: "+$1,965 — TO BE CONFIRMED, eligible categories only. Do not add this fee unless the category is eligible.",
    },
  ],
  govTotalNote:
    "No single verified gov total: $420 online / $470 paper are TO BE CONFIRMED, and the +$1,965 I-907 premium-processing fee applies to eligible F/J/M categories only (also TO BE CONFIRMED). The total is TO BE CONFIRMED.",
  checklist: [
    { id: "i539-passport", title: "Passport bio page + all pages with visas / stamps", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-539", auditRule: "missing_document", blocking: true },
    { id: "i539-i94", title: "Current I-94 (record + expiry date)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-539", auditRule: "incomplete_form_section", blocking: true },
    { id: "i539-status-evidence", title: "Evidence of current status (visa, prior approval notices, school / employer letter if applicable)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-539", auditRule: "missing_document", blocking: true },
    { id: "i539-financial-support", title: "Financial support evidence (bank statements / sponsor support)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-539", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i539-coapplicants", title: "Form I-539A for each co-applicant + their passports / I-94s", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-539A", condition: "Only if co-applicants are included", auditRule: "missing_document", blocking: true },
    { id: "i539-photos", title: "Passport photos (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-539", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid. File BEFORE the I-94 expiry date — see the I-539 timeline validator in src/lib/dynamicIntakeSchemas.ts.",
};

const I129F_TEMPLATE: FormChecklistTemplate = {
  id: "i129f",
  name: "I-129F Fiancé(e) — K-1",
  formsIncluded: ["I-129F"],
  summary:
    "Petition for Alien Fiancé(e) (K-1). The U.S. citizen petitioner and the fiancé(e) abroad must have met in person within 2 years before filing. After USCIS approval the case transfers to NVC, then to the embassy for the K-1 interview — tracked with the same NVC engine as I-130 consular (src/lib/nvc.ts).",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form). Speed fee: Standard +$0, Rush +$199, 24-Hour Express +$499 (packet preparation time, NOT USCIS processing time).",
  govFees: [
    {
      label: "USCIS fee — I-129F",
      amountCents: null,
      locked: false,
      note: "$675 USCIS — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
    {
      label: "K-1 Visa Fee at Embassy",
      amountCents: null,
      locked: false,
      note: "$265 K-1 visa fee, paid at the embassy — TO BE CONFIRMED. Separate from the USCIS fee and from the prep fee.",
    },
  ],
  govTotalNote:
    "No single verified gov total: $675 USCIS + $265 K-1 visa fee at the embassy are both TO BE CONFIRMED. The $265 is paid at the embassy, not to USCIS. The total is TO BE CONFIRMED.",
  checklist: [
    { id: "i129f-petitioner-citizenship", title: "Petitioner proof of U.S. citizenship (birth certificate, passport, or naturalization certificate)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129F", auditRule: "missing_document", blocking: true },
    { id: "i129f-fiance-passport", title: "Fiancé(e) passport bio page", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-129F", auditRule: "missing_document", blocking: true },
    { id: "i129f-meeting-evidence", title: "Proof you met in person within 2 years (photos together, travel stamps, boarding passes, hotel receipts)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-129F", auditRule: "missing_document", blocking: true },
    { id: "i129f-intent-to-marry", title: "Statements of intent to marry within 90 days of entry (petitioner + fiancé(e))", assignedTo: "Spouse-Beneficiary", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-129F", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i129f-photos", title: "Passport photos (2x2) — petitioner + fiancé(e)", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-129F", auditRule: "missing_document", blocking: true },
    { id: "i129f-nvc-case", title: "NVC case number + Invoice ID (after USCIS approval and transfer to NVC)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129F", condition: "After USCIS approval — K-1 NVC tracking, same NVC engine as I-130 consular", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid. After USCIS approval, log the NVC case number + Invoice ID in the K-1 NVC tracker so the petitioner and the fiancé(e) abroad can track the embassy interview + medical exam.",
};

// Family Adjustment Bundle composite — built from the two templates
// above (consular-only rows excluded: this bundle is in-U.S.
// adjustment), de-duplicated by title. Prices and form list come
// straight from FAMILY_ADJUSTMENT_BUNDLE in bundles.ts.
function buildFamilyAdjustmentTemplate(): FormChecklistTemplate {
  const seen = new Set<string>();
  const checklist: FormChecklistItem[] = [];
  for (const item of [...I130_NVC_TEMPLATE.checklist, ...I485_TEMPLATE.checklist]) {
    if (item.condition === "Consular case only") continue;
    const key = item.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    checklist.push({ ...item, id: `fam-${item.id}` });
  }
  return {
    id: "family-adjustment",
    name: "Family Adjustment Bundle",
    formsIncluded: [...FAMILY_ADJUSTMENT_BUNDLE.forms],
    summary:
      "Marriage / Family Green Card inside the U.S.: I-130, I-485, I-130A, I-864, I-765, I-131, I-693. I-130A included free with I-130.",
    prepFeeUsd: FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100,
    prepFeeNote: `Family Adjustment Bundle prep fee — one price, $${(FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100).toLocaleString("en-US")} (5 billable forms x $250 = $1,250, minus the approved $251 bundle saving). Pay in Full only.`,
    govFees: [
      {
        label: "USCIS fee — I-485 (paper)",
        amountCents: 144000,
        locked: true,
        note: "$1,440 — paper only, mandatory 09/18/26 edition.",
      },
      {
        label: "USCIS fee — I-130",
        amountCents: null,
        locked: false,
        note: "$675 TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
      },
      {
        label: "USCIS fee — I-765 (EAD, concurrent with I-485)",
        amountCents: null,
        locked: false,
        note: "$260 concurrent-filing fee is UNVERIFIED — TO BE CONFIRMED.",
      },
      {
        label: "USCIS fee — I-131 (Travel Document, if filing concurrently)",
        amountCents: null,
        locked: false,
        note: "TO BE CONFIRMED — not in the locked fee list.",
      },
      {
        label: "Sealed Form I-693 medical exam — paid to the doctor",
        amountCents: null,
        locked: false,
        note: "Third-party cost, NOT a USCIS fee: $250–$500 to the doctor (free booking).",
      },
    ],
    govTotalNote:
      "Locked gov fee in this bundle: $1,440 (I-485 paper). The I-130 fee, I-765 concurrent fee, I-131 fee and I-693 doctor cost are TO BE CONFIRMED / third-party, so no single gov total is quoted.",
    checklist,
    lifecycleStage: "active_client",
    stage4Note:
      "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the forms, then e-sign once the balance is paid.",
  };
}

// ---------------------------------------------------------------------------
// CHECKLIST TRANCHE 1 (2026-12-12): 15 forms that previously had NO
// checklist data anywhere (the form pages showed the honest thin line).
// SOURCE DISCIPLINE: every item below comes from that form's OFFICIAL
// USCIS instructions or official USCIS form page, read during this
// build (uscis.gov; the instructions PDFs as published by USCIS):
//   I-912  — USCIS "Additional Information on Filing a Fee Waiver" page
//            + Form I-912 Instructions (documentation sections).
//   N-600  — Form N-600 Instructions, "What Evidence Must You Submit".
//   I-134  — Form I-134 Instructions, evidence of income and resources.
//   I-192  — Form I-192 Instructions (01/20/25), "What Evidence Must
//            You Submit" §1 A–D + §2 (CBP filings).
//   G-639  — Form G-639 Instructions (verification of identity,
//            consent, parent/guardian and deceased-subject proof).
//   N-648  — Form N-648 Instructions (who may certify, in-person exam,
//            file with the N-400, optional supporting medical records).
//   N-565  — Form N-565 Instructions, Initial Evidence Requirements.
//   I-907  — Form I-907 Instructions (filed with or after the petition;
//            G-28/G-28I; separate premium-processing fee payment).
//   I-730  — USCIS Form I-730 page checklist ("Did you provide the
//            following?") + Form I-730 Instructions.
//   I-824  — Form I-824 Instructions ("You will need to give us: a
//            completed and signed Form I-824, a copy of the original
//            approval notice, filing fee").
//   I-102  — Form I-102 Instructions (12/02/21), "What Evidence Must
//            You Submit" §2 A–D + government-issued ID requirement.
//   I-290B — Form I-290B Instructions, General Requirements / Evidence
//            (motions: new facts/evidence or legal citations with the
//            filing; appeals: brief/evidence with the filing or within
//            30 days to the AAO; G-28 if represented).
//   I-864EZ— Form I-864EZ Instructions (three conditions for using the
//            EZ form; most recent federal tax return or IRS transcript,
//            with W-2s/1099s when a copy of the return is submitted).
//   I-612  — Form I-612 Instructions (copies of all DS-2019s and I-94;
//            statement for the waiver ground; hardship / persecution
//            evidence; qualifying-relative proof).
//   N-336  — Form N-336 Instructions, Document Submission (copy of the
//            denial notice required; brief/statement and evidence
//            optional, at filing or at the hearing; G-28 if
//            represented).
// Conditional evidence is carried in the item `condition` field — the
// page renders it as "(if this applies to you)" wording, never as a
// flat demand. Gov fees follow this file's rule: TO BE CONFIRMED
// unless the official instructions themselves state the figure
// (I-912: the instructions state there is no filing fee).
// ES/HT: this file's templates have never carried per-item ES/HT
// strings (the locked translations live in the agreement, the Florida
// notice, the qualifier and the free-tools checklists). These items
// ship in English; the ES/HT gap is reported, not machine-filled.
// ---------------------------------------------------------------------------

const I912_TEMPLATE: FormChecklistTemplate = {
  id: "i912",
  name: "I-912 Fee Waiver",
  formsIncluded: ["I-912"],
  summary:
    "Request for Fee Waiver — filed together with the application or petition whose fee you are asking USCIS to waive. You qualify through ONE door only: a means-tested benefit, household income at or below 150% of the Federal Poverty Guidelines, or extreme financial hardship.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-912",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-912 Instructions state there is no filing fee for Form I-912.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (Form I-912 itself has no filing fee). The fee of the application or petition you file it with is separate and is waived only if USCIS approves this request.",
  checklist: [
    { id: "i912-underlying", title: "The application or petition you are asking to file without a fee (filed together with this Form I-912)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-912", auditRule: "missing_document", blocking: true },
    { id: "i912-benefit-letter", title: "Agency letter or notice proving a means-tested benefit is being received now — it must name the person receiving it, the agency, the type of benefit, and show it is current", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912", condition: "Only if you qualify through a means-tested benefit (for example SNAP, Medicaid, or SSI)", auditRule: "missing_document", blocking: true },
    { id: "i912-benefit-relationship", title: "Proof of your relationship to the family member receiving the benefit, and proof you live together (for example a marriage or birth certificate)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-912", condition: "Only if the means-tested benefit is received by your spouse, child, or parent instead of you", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i912-income", title: "Income proof for every household member — most recent tax return or IRS transcript, W-2s, and recent pay stubs", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912", condition: "Only if you qualify through household income at or below 150% of the Federal Poverty Guidelines", auditRule: "missing_document", blocking: true },
    { id: "i912-expenses", title: "Your monthly expenses and bills (rent, utilities, and other regular costs)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912", condition: "Only if you qualify through household income or financial hardship", auditRule: "missing_document", blocking: true },
    { id: "i912-hardship", title: "Written explanation of the extreme financial hardship, with documents (for example unexpected medical bills or emergency costs)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912", condition: "Only if you qualify through extreme financial hardship", auditRule: "missing_document", blocking: true },
    { id: "i912-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-912", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const N600_TEMPLATE: FormChecklistTemplate = {
  id: "n600",
  name: "N-600 Certificate of Citizenship",
  formsIncluded: ["N-600"],
  summary:
    "Application for Certificate of Citizenship — proof that you already became a U.S. citizen through a parent. The evidence must prove every link: your birth, your parent's citizenship, and the facts the law for your case requires.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-600",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "n600-photos", title: "Two passport-style photographs (2x2)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600", condition: "If you live outside the United States — USCIS takes your photo at your appointment if you live in the U.S.", auditRule: "missing_document", blocking: true },
    { id: "n600-birth", title: "Your birth certificate, issued and certified by the civil authority in your birth country", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-parent-birth", title: "Your U.S. citizen parent's birth certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-parent-citizenship", title: "Proof of your parent's U.S. citizenship (U.S. birth certificate, Certificate of Naturalization, Certificate of Citizenship, Consular Report of Birth Abroad, or valid U.S. passport)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600", auditRule: "missing_document", blocking: true },
    { id: "n600-parents-marriage", title: "Your parents' marriage certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", condition: "If your parents were married", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-marriage-end", title: "Proof every earlier marriage ended (divorce decree or death certificate)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", condition: "If either of your parents was married before", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-presence", title: "Proof of your citizen parent's residence or physical presence in the United States (for example school, work, or tax records)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600", condition: "If you are claiming citizenship from a parent at birth abroad", auditRule: "missing_document", blocking: true },
    { id: "n600-lpr", title: "Your green card — proof of lawful permanent resident status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600", condition: "If you became a citizen through a parent after birth, while living in the U.S. as a permanent resident", auditRule: "missing_document", blocking: true },
    { id: "n600-custody", title: "Proof you live (or lived) in the legal and physical custody of your U.S. citizen parent (for example court orders or school records)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "N-600", condition: "If you became a citizen through a parent after birth, or your parents are divorced or separated", auditRule: "missing_document", blocking: true },
    { id: "n600-adoption", title: "Your final adoption decree", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", condition: "If you were adopted", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-legitimation", title: "Proof of legitimation", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600", condition: "If you were born out of wedlock and claim citizenship through your father", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600-name-change", title: "Legal name change documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600", condition: "If your name or your parent's name changed", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I134_TEMPLATE: FormChecklistTemplate = {
  id: "i134",
  name: "I-134 Declaration of Financial Support",
  formsIncluded: ["I-134"],
  summary:
    "Declaration of Financial Support — the person signing shows they have enough income and resources to support the beneficiary for the whole stay in the United States. The evidence below is the list the Form I-134 Instructions name.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-134",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i134-bank", title: "Letter from an officer of your bank or financial institution stating the date the account was opened, the total amount deposited in the past year, and the present balance", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134", auditRule: "missing_document", blocking: true },
    { id: "i134-employer", title: "Letter from your employer on business stationery stating the date and nature of your employment, your salary, and whether the job is temporary or permanent", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134", auditRule: "missing_document", blocking: true },
    { id: "i134-selfemployed", title: "Copy of your last income tax return filed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134", condition: "Only if you are self-employed", auditRule: "missing_document", blocking: true },
    { id: "i134-assets", title: "List of the assets you are counting on (for example savings bonds or stocks), with their values", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134", condition: "Only if you are counting assets as part of your financial resources", auditRule: "missing_document", blocking: false },
    { id: "i134-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-134", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I192_TEMPLATE: FormChecklistTemplate = {
  id: "i192",
  name: "I-192 Advance Permission to Enter as a Nonimmigrant",
  formsIncluded: ["I-192"],
  summary:
    "Application for Advance Permission to Enter as a Nonimmigrant — a waiver of inadmissibility, filed with USCIS by T and U status applicants/petitioners and with CBP in other cases. You must fully disclose every ground of inadmissibility that applies to you: an approval covers only the grounds you listed. Clerical prep only — the waiver statement is a legal argument; an attorney or DOJ representative is strongly recommended.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-192",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i192-grounds-statement", title: "Your statement, signed under penalty of perjury, naming every ground of inadmissibility that applies to you, the facts behind each one, and why you should be granted the waiver", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-192", auditRule: "missing_document", blocking: true },
    { id: "i192-crime-statement", title: "Your signed statement listing each crime separately: the crime and statute, the country, the dates and places of the crime and of the conviction, the court, and the sentence or judgment", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-192", condition: "Only if any ground comes from a criminal conviction, anywhere in the world", auditRule: "missing_document", blocking: true },
    { id: "i192-court-records", title: "The official record of each conviction and all court dispositions, plus any documents about commutation, parole, probation, or pardon (or an official letter from the court explaining why a record is not available)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-192", condition: "Only if any ground comes from a criminal conviction", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i192-health", title: "A detailed description of the health-related ground — and, if you are entering for medical treatment, your written statement that treatment cannot be obtained outside the U.S., the treatment arrangements made, how treatment will be paid for, and that a bond will be available if required", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-192", condition: "Only if any ground is health-related", auditRule: "missing_document", blocking: true },
    { id: "i192-security", title: "Your signed statement explaining in detail why you are inadmissible and why you believe you should be admitted", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-192", condition: "Only if any ground is a foreign-policy or national-security ground under INA 212(a)(3)", auditRule: "missing_document", blocking: true },
    { id: "i192-cbp-id", title: "Proof of citizenship and identity (for example a passport, citizenship card with photograph, naturalization certificate, or birth certificate)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-192", condition: "Only if you file with CBP instead of USCIS", auditRule: "missing_document", blocking: true },
    { id: "i192-cbp-police", title: "Your official police record — or proof that no record exists — from your country of residence or nationality, issued within the last 15 months", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-192", condition: "Only if you file with CBP instead of USCIS", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i192-cbp-name", title: "Evidence of any legal name changes (for example a marriage certificate or divorce decree)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-192", condition: "Only if you file with CBP and have used another name", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i192-rehab", title: "Evidence of rehabilitation and character reformation, and a copy of any earlier Form I-192 decision (approved or denied)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-192", condition: "Recommended supporting documents — USCIS/CBP list them as recommended, not required", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
  clericalOnly: true,
};

const G639_TEMPLATE: FormChecklistTemplate = {
  id: "g639",
  name: "G-639 FOIA / Privacy Act Request",
  formsIncluded: ["G-639"],
  summary:
    "Freedom of Information/Privacy Act Request — ask USCIS for copies of your own immigration records (your file). Your file is yours: this request is how you get it.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — G-639",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "g639-identity", title: "Your verification of identity: your full name, current address, and date and place of birth, with your signature made under penalty of perjury or notarized (Part 4 of the form does this)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-639", auditRule: "missing_document", blocking: true },
    { id: "g639-description", title: "A clear description of the exact records you are asking for — the more specific you are, the better USCIS can find them", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-639", auditRule: "incomplete_form_section", blocking: true },
    { id: "g639-consent", title: "A signed consent statement from the person the records are about, with their identity information and signature under penalty of perjury or notarized", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-639", condition: "Only if you are asking for someone else's records", auditRule: "missing_document", blocking: true },
    { id: "g639-guardian", title: "Proof of parentage or guardianship (for example a birth certificate or court order)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "G-639", condition: "Only if a parent or guardian is asking for a child's records", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "g639-death", title: "Proof the person has died (for example a death certificate, obituary, or Social Security Death Index printout)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-639", condition: "Only if the person the records are about has died", auditRule: "missing_document", blocking: true },
    { id: "g639-expedite", title: "A separate statement, certified true and correct, explaining in detail why your request needs expedited processing", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-639", condition: "Only if you ask for expedited processing", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const N648_TEMPLATE: FormChecklistTemplate = {
  id: "n648",
  name: "N-648 Medical Certification for Disability Exceptions",
  formsIncluded: ["N-648"],
  summary:
    "Medical Certification for Disability Exceptions — asks USCIS to excuse the English and/or civics requirements because of a physical or developmental disability or mental impairment that has lasted, or is expected to last, 12 months or more. Only a licensed medical doctor, doctor of osteopathy, or clinical psychologist may certify this form, after examining you in person.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-648",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees. The doctor's own exam fee is separate and is not a USCIS fee.",
  checklist: [
    { id: "n648-certified", title: "The completed Form N-648, certified and signed by a medical doctor, doctor of osteopathy, or clinical psychologist licensed to practice in the United States — every question answered, in plain words a non-medical person can understand", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "N-648", auditRule: "n648_clock", blocking: true },
    { id: "n648-exam", title: "An in-person examination by the certifying medical professional (the form cannot be certified without it)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "N-648", auditRule: "incomplete_form_section", blocking: true },
    { id: "n648-with-n400", title: "Your Form N-400 — file this Form N-648 together with it (filing the N-648 later can delay your N-400)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-648", auditRule: "incomplete_form_section", blocking: true },
    { id: "n648-records", title: "Supporting medical diagnostic reports or records the doctor attaches", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "N-648", condition: "Optional — the doctor may attach them, but they never replace the answers on the form itself", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const N565_TEMPLATE: FormChecklistTemplate = {
  id: "n565",
  name: "N-565 Replacement Naturalization / Citizenship Document",
  formsIncluded: ["N-565"],
  summary:
    "Application for Replacement Naturalization/Citizenship Document — replace a certificate that was lost, stolen, destroyed, or damaged, get one in a new legal name, correct a USCIS error, or request a special certificate of naturalization.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-565",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "n565-photos", title: "Two passport-style photographs of yourself, taken within the last 30 days", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", auditRule: "missing_document", blocking: true },
    { id: "n565-mutilated", title: "The damaged (mutilated) document itself — send the original", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", condition: "Only if your document was mutilated or damaged", auditRule: "missing_document", blocking: true },
    { id: "n565-name-change", title: "The original USCIS document, plus a copy of the marriage certificate or court order showing your name change", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", condition: "Only if your name changed after the document was issued", auditRule: "missing_document", blocking: true },
    { id: "n565-lost-copy", title: "A copy of the document you are replacing, if you have one", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", condition: "Only if your document was lost, stolen, or destroyed", auditRule: "missing_document", blocking: false },
    { id: "n565-uscis-error", title: "The original incorrect document, plus evidence showing the correct information (for example your birth certificate)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", condition: "Only if USCIS made the typographical or clerical error", auditRule: "missing_document", blocking: true },
    { id: "n565-special", title: "A copy of your naturalization certificate", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-565", condition: "Only if you are asking for a special certificate of naturalization so a foreign country will recognize you as a U.S. citizen", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I907_TEMPLATE: FormChecklistTemplate = {
  id: "i907",
  name: "I-907 Premium Processing",
  formsIncluded: ["I-907"],
  summary:
    "Request for Premium Processing Service — ask USCIS to act on an eligible petition or application within the guaranteed timeframe. It can be filed together with the petition or later, while the case is still pending and USCIS has not yet decided it. On this platform the I-907 counts $0 toward bundle prices; its USCIS fee is separate and confirmed on Form G-1055.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-907",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED — the amount depends on the classification (see Form G-1055). Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the premium processing fee depends on the classification and is TO BE CONFIRMED on Form G-1055.",
  checklist: [
    { id: "i907-together", title: "The petition or application itself, complete", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-907", condition: "Only if you file Form I-907 at the same time as the petition or application", auditRule: "missing_document", blocking: true },
    { id: "i907-receipt", title: "The receipt notice (Form I-797C) for your pending case", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-907", condition: "Only if your case is already filed and still pending", auditRule: "missing_document", blocking: true },
    { id: "i907-fee", title: "The premium processing fee as its own separate payment — never combined with the petition's filing fee", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-907", auditRule: "missing_document", blocking: true },
    { id: "i907-g28", title: "Form G-28 or Form G-28I, signed by your attorney or accredited representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-907", condition: "Only if an attorney or accredited representative is filing this request for you", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I730_TEMPLATE: FormChecklistTemplate = {
  id: "i730",
  name: "I-730 Refugee / Asylee Relative Petition",
  formsIncluded: ["I-730"],
  summary:
    "Refugee/Asylee Relative Petition — a principal refugee or asylee asks for a spouse or unmarried child under 21 to join them in the United States. One petition per family member, generally filed within 2 years of your admission or asylum grant.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-730",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i730-status", title: "Proof of your status as a principal refugee or asylee (for example your Form I-94 showing refugee or asylee status, an immigration judge's order, your EAD, an advance parole document, or a Refugee Travel Document)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-730", auditRule: "missing_document", blocking: true },
    { id: "i730-photo", title: "A passport-style photograph (or a recent, clear photograph) of each family member you are petitioning for", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-730", auditRule: "missing_document", blocking: true },
    { id: "i730-ben-i94", title: "A copy of both sides of your family member's Form I-94", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "Identity", formCode: "I-730", condition: "Only if your family member is in the United States", auditRule: "missing_document", blocking: true },
    { id: "i730-spouse", title: "Your marriage certificate, proof that every earlier marriage (yours and your spouse's) legally ended, and evidence of any legal name changes", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if you are petitioning for your spouse", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i730-child-mother", title: "Your child's birth certificate showing the child's name and your name, plus evidence of any legal name changes", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if you are the child's mother", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i730-child-father", title: "Your child's birth certificate and your marriage certificate to the child's mother — or, if you were not married to the mother, evidence the child was legitimated or that a real parent-child relationship exists", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if you are the child's father", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i730-stepchild", title: "Your stepchild's birth certificate and the marriage certificate between you and the child's natural parent, plus evidence of any legal name changes", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if you are petitioning for a stepchild", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i730-adopted", title: "A certified copy of the adoption decree, proof you lived with the child for at least 2 years, a certified copy of any custody order, and evidence of any legal name changes", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if you are petitioning for an adopted child", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i730-secondary", title: "Secondary evidence — a religious institution record, school record, or census record; if none exists, sworn affidavits that explain the missing records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-730", condition: "Only if the primary civil documents above are not available", auditRule: "untranslated_foreign_document", blocking: false },
    { id: "i730-i590", title: "Form I-590, Registration for Classification as Refugee, for your relative (they do not complete Parts 5 or 8 and do not sign it)", assignedTo: "Spouse-Beneficiary", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-730", condition: "Following-to-join refugee cases only — USCIS will request it if it is missing", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I824_TEMPLATE: FormChecklistTemplate = {
  id: "i824",
  name: "I-824 Action on an Approved Application or Petition",
  formsIncluded: ["I-824"],
  summary:
    "Application for Action on an Approved Application or Petition — ask USCIS for a duplicate approval notice, or to notify a consulate or the National Visa Center about an approval. It only works on a case that was APPROVED; it cannot check the status of a pending or denied case. One Form I-824 per action requested.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-824",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i824-approval", title: "A copy of the original approval notice (Form I-797) for the approved petition or application", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-824", auditRule: "missing_document", blocking: true },
    { id: "i824-details", title: "The details of your original approved case — receipt number, the form that was approved, and the approval date (Part 3 of the form asks for them)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-824", auditRule: "incomplete_form_section", blocking: true },
    { id: "i824-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-824", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I102_TEMPLATE: FormChecklistTemplate = {
  id: "i102",
  name: "I-102 Replacement Arrival-Departure Document",
  formsIncluded: ["I-102"],
  summary:
    "Application for Replacement/Initial Nonimmigrant Arrival-Departure Document — replace a lost, stolen, or mutilated Form I-94, I-94W, or I-95, or get one you were never issued. If CBP put wrong information on your I-94, do NOT file this form — CBP corrects its own errors in person at a port of entry or deferred inspection office.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-102",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i102-id", title: "A copy of a government-issued ID that verifies your legal name and date of birth", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-102", auditRule: "missing_document", blocking: true },
    { id: "i102-lost", title: "A copy of your passport's biographic page and the page showing your admission — or other evidence of your admission (if you cannot provide it, a full written explanation plus copies of any identity evidence and proof you have)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-102", condition: "Only if your Form I-94, I-94W, or I-95 was lost or stolen", auditRule: "missing_document", blocking: true },
    { id: "i102-police", title: "A copy of the police report about the theft (or a written explanation of why no report exists)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-102", condition: "Only if your document was stolen", auditRule: "missing_document", blocking: false },
    { id: "i102-mutilated", title: "The original damaged Form I-94, I-94W, or I-95 — attach the original, not a copy", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-102", condition: "Only if your document was mutilated", auditRule: "missing_document", blocking: true },
    { id: "i102-notissued", title: "A copy of your passport with the admission stamp issued by CBP", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-102", condition: "Only if you were never issued a Form I-94 at admission", auditRule: "missing_document", blocking: true },
    { id: "i102-correction", title: "Your Form I-94, I-94W, or I-95 itself, your signed and dated statement naming exactly what information is wrong, and evidence proving the correct information", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-102", condition: "Only if USCIS (not CBP) issued your document with incorrect information", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I290B_TEMPLATE: FormChecklistTemplate = {
  id: "i290b",
  name: "I-290B Notice of Appeal or Motion",
  formsIncluded: ["I-290B"],
  summary:
    "Notice of Appeal or Motion — appeal a USCIS decision to the Administrative Appeals Office (AAO), or ask USCIS to reopen or reconsider its own decision. The deadline is short: for most cases, within 30 calendar days after personal service of the decision (33 if it was mailed). An appeal or motion is not properly filed until USCIS accepts it.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-290B",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i290b-decision", title: "The USCIS decision you are appealing or asking to reopen/reconsider (the form asks for its receipt number, date, and office — keep the decision with your filing)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", auditRule: "missing_document", blocking: true },
    { id: "i290b-basis", title: "Your completed Part 3 — the basis for the appeal or motion, with the decision's receipt number, date, and office", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", auditRule: "incomplete_form_section", blocking: true },
    { id: "i290b-reopen-evidence", title: "The new facts and/or documentary evidence that show you were eligible when you first filed — it must be filed WITH the motion; no extra time is given afterward", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", condition: "Only if you file a motion to reopen", auditRule: "missing_document", blocking: true },
    { id: "i290b-reconsider-citations", title: "Your statement citing the statute, regulation, or precedent decisions, showing the decision used the law or policy incorrectly and was wrong on the evidence USCIS already had — filed WITH the motion", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", condition: "Only if you file a motion to reconsider", auditRule: "missing_document", blocking: true },
    { id: "i290b-brief", title: "A brief and/or additional evidence supporting your appeal (send it with the Form I-290B, or directly to the AAO within 30 days of filing)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", condition: "Only if you file an appeal — a brief is optional, not required", auditRule: "missing_document", blocking: false },
    { id: "i290b-more-time", title: "A written request for more time to file your brief, or a request for oral argument before the AAO", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", condition: "Only if you need more than 30 days for the brief, or want to ask for oral argument", auditRule: "missing_document", blocking: false },
    { id: "i290b-g28", title: "Form G-28, signed by your attorney or accredited representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-290B", condition: "Only if an attorney or representative files for you", auditRule: "missing_document", blocking: false },
    { id: "i290b-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-290B", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I864EZ_TEMPLATE: FormChecklistTemplate = {
  id: "i864ez",
  name: "I-864EZ Affidavit of Support (Short Form)",
  formsIncluded: ["I-864EZ"],
  summary:
    "Affidavit of Support Under Section 213A of the INA — the SHORT form. You may use it only if ALL three are true: you are the petitioner who filed the immigrant petition, the person you sponsor is the only immigrant on that petition, and the income you use is entirely your own salary or pension shown on Form W-2. If any one is not true, you must use the full Form I-864 instead.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-864EZ",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i864ez-tax", title: "A photocopy or IRS transcript of your federal income tax return for the most recent tax year", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864EZ", auditRule: "missing_document", blocking: true },
    { id: "i864ez-w2", title: "Every W-2 (and every 1099) for the most recent tax year", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864EZ", condition: "Only if you send a copy of the return itself instead of an IRS transcript", auditRule: "missing_document", blocking: true },
    { id: "i864ez-conditions", title: "Confirmation that all three EZ conditions are true: you are the petitioner, the immigrant is the only person on the petition, and your income is entirely your own salary or pension shown on W-2s", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864EZ", auditRule: "incomplete_form_section", blocking: true },
    { id: "i864ez-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-864EZ", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

const I612_TEMPLATE: FormChecklistTemplate = {
  id: "i612",
  name: "I-612 Waiver of the Foreign Residence Requirement",
  formsIncluded: ["I-612"],
  summary:
    "Application for Waiver of the Foreign Residence Requirement (INA 212(e)) — for J-1/J-2 exchange visitors asking to waive the two-year home-residence requirement. Form I-612 covers two grounds only: exceptional hardship to a U.S. citizen or permanent-resident spouse or child, or fear of persecution on account of race, religion, or political opinion. Clerical prep only — the hardship/persecution statement is a legal argument; an attorney or DOJ representative is strongly recommended.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-612",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "i612-ds2019", title: "Copies of ALL Forms DS-2019 ever issued to you (they show your program and that the two-year requirement applies)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-612", auditRule: "missing_document", blocking: true },
    { id: "i612-i94", title: "Copies of your Form I-94 arrival/departure record(s)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-612", auditRule: "missing_document", blocking: true },
    { id: "i612-statement", title: "Your detailed written statement explaining the ground you are claiming — the exceptional hardship, or the persecution you fear — and the facts that support it", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-612", auditRule: "missing_document", blocking: true },
    { id: "i612-hardship-evidence", title: "Evidence supporting the exceptional hardship your spouse or child would face (for example medical, financial, educational, or family circumstances)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-612", condition: "Only if you claim exceptional hardship", auditRule: "missing_document", blocking: true },
    { id: "i612-persecution-evidence", title: "Evidence supporting your fear of persecution on account of race, religion, or political opinion", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-612", condition: "Only if you claim persecution", auditRule: "missing_document", blocking: true },
    { id: "i612-relationship", title: "Proof of your relationship to your U.S. citizen or permanent-resident spouse or child (marriage certificate, birth certificates) and proof of their status (naturalization certificate or green card)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-612", condition: "Only if you claim exceptional hardship", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i612-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-612", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
  clericalOnly: true,
};

const N336_TEMPLATE: FormChecklistTemplate = {
  id: "n336",
  name: "N-336 Request for Hearing After N-400 Denial",
  formsIncluded: ["N-336"],
  summary:
    "Request for a Hearing on a Decision in Naturalization Proceedings (INA 336) — ask for a hearing before a different immigration officer after your Form N-400 was denied. The deadline is strict: file within 30 calendar days of receiving the denial (33 if the decision was mailed). USCIS will generally reject a late request.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-336",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the total is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees.",
  checklist: [
    { id: "n336-denial", title: "A copy of the denial notice (the decision on your Form N-400)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-336", auditRule: "missing_document", blocking: true },
    { id: "n336-statement", title: "A brief, or a simple written statement, explaining why the denial was wrong", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-336", condition: "Optional — you may submit it with the Form N-336 or bring it to the hearing", auditRule: "missing_document", blocking: false },
    { id: "n336-evidence", title: "Additional documents or evidence that answer the reasons in your denial notice", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-336", condition: "If you have them — you may submit them with the Form N-336 or at the hearing", auditRule: "missing_document", blocking: false },
    { id: "n336-g28", title: "Form G-28, signed by your attorney or accredited representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-336", condition: "Only if an attorney or representative files for you", auditRule: "missing_document", blocking: false },
    { id: "n336-translations", title: "Certified English translations for any document that is not in English", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-336", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form, then e-sign once the balance is paid.",
};

// ---------------------------------------------------------------------------
// Tranche 2 (Dec 12, 2026) — a real checklist for every remaining form
// page. Each template below was built from that form's current official
// USCIS instructions or official USCIS form page (the evidence list the
// instructions or the form page itself publishes) — no invented items
// and no padding: a form whose filing genuinely needs three documents
// carries three. Conditional evidence renders as "(Only if …)" exactly
// as Tranche 1 does. Prep fees follow the platform's own buy-kind
// classification (ladder $250 / AR-11 $19.70 / I-140G $1,499 flat /
// quoted, included, reference and attorney-only forms carry no price —
// none is invented). Gov fees stay TO BE CONFIRMED unless the form's
// own instructions state there is no fee (locked $0, I-912 pattern) or
// state a figure, which is then quoted in the note as TO BE CONFIRMED.
// English only — ES/HT stays pipeline-gated, nothing machine-invented.
// ---------------------------------------------------------------------------

const I821D_TEMPLATE: FormChecklistTemplate = {
  id: "i821d",
  name: "I-821D Consideration of Deferred Action for Childhood Arrivals",
  formsIncluded: ["I-821D"],
  summary:
    "Requests DACA consideration or renewal for individuals who arrived in the United States as children and meet the DACA guidelines.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-821D",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-821D fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i821d-identity", title: "Submit a copy of a document proving your identity, such as a passport, a birth certificate with photo identification, a school or military identification card with a photograph, or another government-issued photo identification document", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821D", auditRule: "missing_document", blocking: true },
    { id: "i821d-under-31-age-proof", title: "Submit a document showing your date of birth, such as a birth certificate or passport, proving you were under 31 years of age as of June 15, 2012", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-821D", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i821d-arrival-before-16", title: "Submit evidence that you came to the United States before your 16th birthday, such as a passport with an admission stamp, Form I-94, travel records, or dated school or medical records from before age 16", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821D", auditRule: "missing_document", blocking: true },
    { id: "i821d-presence-june-15-2012", title: "Submit a dated record showing you were physically present in the United States on June 15, 2012, such as a school, employment, medical, bank, or rent record bearing that date", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821D", auditRule: "missing_document", blocking: true },
    { id: "i821d-continuous-residence", title: "Submit records covering your continuous residence in the United States since June 15, 2007, such as school records, employment records, bank statements, leases, utility bills, or tax returns spanning that period", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-821D", auditRule: "missing_document", blocking: true },
    { id: "i821d-education-military", title: "Submit evidence of your education or military status, such as proof of current school enrollment, a high school diploma or GED certificate, or a report of separation showing an honorable discharge from the U.S. Coast Guard or Armed Forces", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821D", auditRule: "missing_document", blocking: true },
    { id: "i821d-i765-and-i765ws", title: "File Form I-765, Application for Employment Authorization, and Form I-765WS, Worksheet, together with Form I-821D", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821D", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821d-renewal-prior-approval", title: "Submit evidence of your prior DACA approval, such as your most recent DACA approval notice or Employment Authorization Document", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-821D", condition: "Only if you are filing a renewal request", auditRule: "missing_document", blocking: true },
    { id: "i821d-arrest-conviction-records", title: "Submit certified court dispositions and police records for each arrest, charge, or conviction", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-821D", condition: "Only if you have ever been arrested, charged, or convicted of an offense", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I601_TEMPLATE: FormChecklistTemplate = {
  id: "i601",
  name: "I-601 Waiver of Grounds of Inadmissibility",
  formsIncluded: ["I-601"],
  summary:
    "Asks USCIS to waive specified grounds of inadmissibility for an applicant seeking an immigrant visa, adjustment of status, or certain other immigration benefits.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-601",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-601 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i601-waiver-qualification-evidence", title: "Submit evidence establishing why you qualify for a waiver of your ground(s) of inadmissibility, including evidence showing why USCIS should grant the waiver as a matter of discretion", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", auditRule: "missing_document", blocking: true },
    { id: "i601-qualifying-relative-relationship", title: "Submit evidence establishing your family relationship to your qualifying relative, a spouse, parent, son, or daughter who is a U.S. citizen or lawful permanent resident, such as a marriage or birth certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-601", condition: "Only if your waiver requires a showing of extreme hardship to a qualifying relative", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i601-hardship", title: "Submit evidence supporting your claim of extreme hardship to your qualifying relative if your admission is denied, including the qualifying relative's own hardship statement and supporting medical, financial, and country-condition records", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-601", condition: "Only if your waiver requires a showing of extreme hardship to a qualifying relative", auditRule: "missing_document", blocking: true },
    { id: "i601-health-communicable-disease", title: "Submit evidence to support a waiver for inadmissibility due to a communicable disease of public health significance", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-601", condition: "Only if you are inadmissible on a health-related ground under INA section 212(a)(1)", auditRule: "missing_document", blocking: true },
    { id: "i601-vaccination-exemption", title: "Submit evidence to support your request for an exemption from the vaccination requirement", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-601", condition: "Only if you are seeking a vaccination exemption", auditRule: "missing_document", blocking: true },
    { id: "i601-mental-disorder", title: "Submit evidence to support a waiver for inadmissibility due to a physical or mental disorder and associated harmful behavior", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-601", condition: "Only if you are inadmissible due to a physical or mental disorder and associated harmful behavior", auditRule: "missing_document", blocking: true },
    { id: "i601-criminal-grounds", title: "Submit evidence to support a waiver of criminal grounds of inadmissibility under INA section 212(a)(2), including certified court and police records for each offense", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-601", condition: "Only if you are inadmissible on a criminal ground under INA section 212(a)(2)", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i601-fraud-misrepresentation", title: "Submit evidence to support a waiver for immigration fraud or misrepresentation", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are inadmissible for immigration fraud or misrepresentation under INA section 212(a)(6)(C)", auditRule: "missing_document", blocking: true },
    { id: "i601-totalitarian-party", title: "Submit evidence to support a waiver for inadmissibility because of your membership in a totalitarian party", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are inadmissible because of membership in a totalitarian party under INA section 212(a)(3)(D)", auditRule: "missing_document", blocking: true },
    { id: "i601-alien-smuggling", title: "Submit evidence to support a waiver for inadmissibility due to alien smuggling", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are inadmissible as an alien smuggler under INA section 212(a)(6)(E)", auditRule: "missing_document", blocking: true },
    { id: "i601-civil-penalty", title: "Submit evidence to support a waiver for inadmissibility due to being the subject of a civil penalty under INA section 212(a)(6)(F)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are inadmissible as the subject of a civil penalty under INA section 212(a)(6)(F)", auditRule: "missing_document", blocking: true },
    { id: "i601-unlawful-presence-bar", title: "Submit evidence to support a waiver of the 3-year or 10-year unlawful presence bar under INA section 212(a)(9)(B)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are inadmissible under the 3-year or 10-year unlawful presence bar in INA section 212(a)(9)(B)", auditRule: "missing_document", blocking: true },
    { id: "i601-tps-waiver-warranted", title: "Submit evidence showing that a waiver is warranted in your case", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are an applicant for Temporary Protected Status", auditRule: "missing_document", blocking: true },
    { id: "i601-nacara-hrifa-consent-factors", title: "Submit evidence on the factors that would be considered if you were seeking consent to reapply for admission", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are seeking adjustment of status under NACARA section 202 or HRIFA section 902 and are inadmissible under INA section 212(a)(9)(A) or (C)", auditRule: "missing_document", blocking: true },
    { id: "i601-vawa-212a9c-connection", title: "Submit evidence showing the connection between the battery or extreme cruelty that is the basis for your VAWA claim and your removal, departure, reentry or attempted reentry", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are an approved VAWA self-petitioner, or the child of one, and are inadmissible under INA section 212(a)(9)(C)(i)", auditRule: "missing_document", blocking: true },
    { id: "i601-sij-waiver", title: "Submit evidence to support a waiver of inadmissibility in connection with adjustment of status as a Special Immigrant Juvenile", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-601", condition: "Only if you are applying for adjustment of status as a Special Immigrant Juvenile", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I212_TEMPLATE: FormChecklistTemplate = {
  id: "i212",
  name: "I-212 Permission to Reapply for Admission After Removal",
  formsIncluded: ["I-212"],
  summary:
    "Asks for consent to reapply for admission to the United States for a person inadmissible under INA section 212(a)(9)(A) or (C) after deportation or removal.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-212",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-212 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i212-removal-orders", title: "Submit copies of documentation relating to every exclusion, deportation, or removal proceeding initiated against you, including the final order or orders of exclusion, deportation, or removal", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-212", auditRule: "missing_document", blocking: true },
    { id: "i212-relative-relationship", title: "Submit evidence of your relationship to any relative listed in your application, and, if that relative is a U.S. citizen, proof of their U.S. citizenship", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-212", condition: "Only if you listed relatives in your application", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i212-relative-status-information", title: "Provide your non-U.S.-citizen relative's full name, date and place of birth, place of admission to or entry into the United States, current immigration status, immigration status at the time of entry, and A-Number if known", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-212", condition: "Only if a relative listed in your application is not a U.S. citizen", auditRule: "incomplete_form_section", blocking: true },
    { id: "i212-212a9c-inadmissibility-evidence", title: "Submit evidence about your inadmissibility under INA section 212(a)(9)(C), covering your exclusion, deportation, or removal, the date you entered or attempted to reenter the United States without being admitted or paroled, and the date of your last departure from the United States", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-212", condition: "Only if you are inadmissible under INA section 212(a)(9)(C)", auditRule: "missing_document", blocking: true },
    { id: "i212-10-year-absence-evidence", title: "Submit evidence of your absence from the United States for 10 years since your last departure, such as copies of entry and exit stamps in your passport, airplane ticket receipts, registration of your residence abroad, utility bills in your name at the residence abroad, or employment records from your foreign job", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-212", condition: "Only if you are inadmissible under INA section 212(a)(9)(C)", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i212-favorable-unfavorable-factors", title: "Submit evidence regarding the favorable and unfavorable factors listed in the Form I-212 instructions that apply to your case", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-212", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const AR11_TEMPLATE: FormChecklistTemplate = {
  id: "ar11",
  name: "AR-11 Change of Address Card",
  formsIncluded: ["AR-11"],
  summary:
    "Most noncitizens in the United States report a change of address to USCIS within 10 days using this card or the USCIS Online Change of Address tool; asylum applicants and people with pending VAWA, T, or U cases must not use the online tool and must mail the paper form to the address the instructions list for their case type.",
  prepFeeUsd: 19.7,
  prepFeeNote:
    "Prep fee — $19.70 flat (the one locked exception to the per-form price).",
  govFees: [
    {
      label: "USCIS fee — AR-11",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form AR-11.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (AR-11 itself has no filing fee).",
  checklist: [
    { id: "ar11-current-identity-information", title: "Your current full legal name (family name, given name, middle name) and your date of birth, entered exactly as USCIS has them on file", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "AR-11", auditRule: "incomplete_form_section", blocking: true },
    { id: "ar11-new-physical-address", title: "Your new physical address in the United States, including city, state, and ZIP code — not a P.O. Box, unless you are in the Federal Witness Protection Program or a state address confidentiality program", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "AR-11", auditRule: "incomplete_form_section", blocking: true },
    { id: "ar11-previous-physical-address", title: "Your previous physical address in the United States, including city, state, and ZIP code", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "AR-11", auditRule: "incomplete_form_section", blocking: true },
    { id: "ar11-receipt-numbers-pending-applications", title: "The USCIS receipt numbers of your pending applications or petitions, so the address change reaches every open case", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "AR-11", condition: "Only if you have a pending application or petition with USCIS", auditRule: "incomplete_form_section", blocking: false },
    { id: "ar11-signature-paper-filing", title: "Your signature on the paper Form AR-11 before mailing it to the address the instructions list for your case type", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "AR-11", condition: "Only if you file the paper form instead of using the USCIS Online Change of Address tool", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I134A_TEMPLATE: FormChecklistTemplate = {
  id: "i134a",
  name: "I-134A Online Request to Be a Supporter (Parole Processes)",
  formsIncluded: ["I-134A"],
  summary:
    "A supporter in the United States files this form online only to declare financial support for a beneficiary under a parole process.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-134A",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-134A fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i134a-beneficiary-information", title: "Enter the beneficiary's identifying information in the online form, including full name, date of birth, and passport and contact details, filing a separate Form I-134A for each beneficiary", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-134A", auditRule: "incomplete_form_section", blocking: true },
    { id: "i134a-supporter-status-proof", title: "Submit proof of the supporter's U.S. citizenship or lawful immigration status in the United States", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-134A", auditRule: "missing_document", blocking: true },
    { id: "i134a-bank-statement", title: "Submit a statement from an officer of the bank or other financial institution holding the supporter's deposits, stating the date the account was opened, the total amount deposited for the past year, and the present balance", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134A", auditRule: "missing_document", blocking: true },
    { id: "i134a-employment-letter", title: "Submit a statement from the supporter's employer on business letterhead stating the date and nature of employment, the salary paid, and whether the position is temporary or permanent", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134A", auditRule: "missing_document", blocking: true },
    { id: "i134a-tax-return", title: "Submit a copy of the supporter's last federal income tax return filed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134A", auditRule: "missing_document", blocking: true },
    { id: "i134a-bonds-list", title: "Submit a list containing the serial numbers and denominations of the supporter's bonds and the names of the record owners", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134A", condition: "Only if the supporter is relying on bonds as part of their financial resources", auditRule: "missing_document", blocking: false },
    { id: "i134a-support-plan", title: "Describe in the online form how the supporter will receive, maintain, and support the beneficiary for the duration of parole, including basic living needs, appropriate housing, and access to services such as learning English, securing employment, and enrolling in school", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-134A", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I129_TEMPLATE: FormChecklistTemplate = {
  id: "i129",
  name: "I-129 Petition for a Nonimmigrant Worker",
  formsIncluded: ["I-129"],
  summary:
    "An employer, agent, or sponsoring organization petitions for a worker in a nonimmigrant classification such as H-1B, H-2A, H-2B, L-1, O, P, or R-1, or requests extension or change of status to a listed classification.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-129",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-129 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i129-maintained-status-evidence", title: "Evidence the beneficiary maintained lawful status, such as Form I-94, passport, or Form I-797 records", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129", condition: "Only if filing for a change of status, extension of stay, or amendment of stay", auditRule: "missing_document", blocking: true },
    { id: "i129-itinerary", title: "A complete itinerary with dates, names and addresses of actual employers, and locations of services or engagements", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the petitioner is an agent, the beneficiary will work at multiple locations, or the classification is O or P and an itinerary is required for the events or activities", auditRule: "missing_document", blocking: false },
    { id: "i129-employment-contract-or-oral-summary", title: "A copy of any written contract between the petitioner and the beneficiary, or a summary of the terms of the oral agreement under which the beneficiary will be employed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is H-1B, H-1B1, O-1, O-2, P, or another classification whose instructions require the contract or oral-agreement summary", auditRule: "missing_document", blocking: false },
    { id: "i129-h1b-lca", title: "A corresponding Labor Condition Application certified by the Department of Labor and signed by the petitioner and attorney or representative, if applicable", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129", condition: "Only if the classification is H-1B", auditRule: "missing_document", blocking: true },
    { id: "i129-h1b-specialty-occupation-evidence", title: "Evidence showing the proposed employment qualifies as a specialty occupation and evidence showing the beneficiary is qualified to perform it", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is H-1B", auditRule: "missing_document", blocking: true },
    { id: "i129-h1b-degree-or-equivalency", title: "The beneficiary's degree, foreign degree, or education-and-experience equivalency evidence for the specialty occupation, with any required license to perform the occupation in the state of intended employment", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is H-1B and the qualification evidence includes a foreign degree or a license is required", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i129-h2-temporary-labor-certification", title: "An approved temporary labor certification from the U.S. Department of Labor, or from the governor of Guam if the employment will occur on Guam, plus the H Classification Supplement to Form I-129", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129", condition: "Only if the classification is H-2A or H-2B", auditRule: "missing_document", blocking: true },
    { id: "i129-h2-beneficiary-job-requirements", title: "Evidence showing each named beneficiary meets the minimum job requirements stated in the temporary labor certification at the time the certification application was filed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is H-2A or H-2B and the temporary labor certification states minimum job requirements", auditRule: "missing_document", blocking: true },
    { id: "i129-l1-qualifying-relationship", title: "Evidence of the qualifying relationship between the U.S. and foreign employer based on ownership and control", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-129", condition: "Only if the classification is L-1", auditRule: "missing_document", blocking: true },
    { id: "i129-l1-foreign-employment", title: "Evidence the beneficiary was employed abroad for the required one year in a managerial, executive, or specialized knowledge capacity, with a description of the foreign job duties and qualifications and of the proposed U.S. job duties and qualifications", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-129", condition: "Only if the classification is L-1", auditRule: "missing_document", blocking: true },
    { id: "i129-o1-consultation", title: "A written consultation from a peer group or labor and/or management organization with expertise in the field, with separate labor and management consultations if the petition is based on extraordinary achievement in motion picture or television", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is O-1", auditRule: "missing_document", blocking: true },
    { id: "i129-o1-extraordinary-evidence", title: "Evidence of the beneficiary's extraordinary ability or achievement in the field of expertise, together with an explanation of the events or activities and their beginning and ending dates", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129", condition: "Only if the classification is O-1", auditRule: "missing_document", blocking: true },
    { id: "i129-r1-tax-exempt-proof", title: "A valid IRS determination letter establishing the petitioning religious organization is tax-exempt, or, for group or denominational exemption, the group determination letter and the documentation and Religious Denomination Certification described in the R-1 supplement instructions", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-129", condition: "Only if the classification is R-1", auditRule: "missing_document", blocking: true },
    { id: "i129-r1-compensation-evidence", title: "Verifiable documentation of how the petitioner intends to compensate the beneficiary, including IRS documentation such as Form W-2 or certified tax returns if available, or an explanation for its absence with comparable verifiable documentation, plus the signed employer attestation in the R-1 Classification Supplement", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-129", condition: "Only if the classification is R-1", auditRule: "missing_document", blocking: true },
    { id: "i129-r1-membership-and-qualification", title: "Evidence the beneficiary has been a member of the religious denomination for at least two years immediately preceding filing and is qualified to perform the duties of the offered position, including ordination and theological education documents if the position is as a minister", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-129", condition: "Only if the classification is R-1", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I140_TEMPLATE: FormChecklistTemplate = {
  id: "i140",
  name: "I-140 Immigrant Petition for Alien Workers",
  formsIncluded: ["I-140"],
  summary:
    "A petitioner asks USCIS to classify a worker as eligible for an employment-based immigrant visa in an EB-1, EB-2, or EB-3 category, including self-petition categories where allowed.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-140",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-140 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i140-labor-certification-eta-9089", title: "An original certified Form ETA-9089, Application for Permanent Employment Certification, signed as required and filed within its 180-day validity period", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-140", condition: "Only if the category is EB-2 advanced degree or exceptional ability without a national interest waiver, EB-3 professional, EB-3 skilled worker, or EB-3 unskilled (other) worker, and no Schedule A or other stated exception applies", auditRule: "missing_document", blocking: true },
    { id: "i140-ability-to-pay", title: "Proof the petitioner can pay the beneficiary the offered wage from the priority date until the beneficiary becomes a permanent resident, such as federal tax returns, audited financial statements, or annual reports", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-140", condition: "Only if the category is E-12, E-13, E-21 except for national interest waivers, E-32, E-31, or EW-3", auditRule: "missing_document", blocking: true },
    { id: "i140-experience-or-training-letters", title: "Letters from current or former employers or trainers giving the writer's name, address, and title and a specific description of the duties the beneficiary performed or the training received, for qualifying experience or training", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-140", auditRule: "missing_document", blocking: false },
    { id: "i140-eb1a-acclaim-criteria", title: "Evidence the beneficiary has sustained national or international acclaim recognized in the field, consisting of a one-time major internationally recognized award or at least three of the ten listed criteria documents, such as lesser prizes, qualifying association membership, published material about the beneficiary, judging others' work, original contributions of major significance, scholarly articles, display of work, a leading or critical role, high salary, or commercial success in the performing arts", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-1A, alien of extraordinary ability", auditRule: "missing_document", blocking: true },
    { id: "i140-eb1a-continue-work", title: "Evidence the beneficiary is coming to the United States to continue work in the area of expertise", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-1A, alien of extraordinary ability", auditRule: "missing_document", blocking: true },
    { id: "i140-eb1b-outstanding-evidence", title: "Evidence the professor or researcher is recognized internationally as outstanding in the academic field, consisting of at least two of the six listed criteria documents, such as major prizes, qualifying association membership, published material by others about the beneficiary's work, judging others' work, original research contributions, or authorship of scholarly books or articles", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-1B, outstanding professor or researcher", auditRule: "missing_document", blocking: true },
    { id: "i140-eb1b-experience-and-offer", title: "Evidence the beneficiary has at least three years of experience in teaching and/or research in the academic field, and the employer's offer letter for a tenured, tenure-track, or permanent research position, with the private-employer evidence of at least three full-time researchers and documented accomplishments if applicable", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-1B, outstanding professor or researcher", auditRule: "missing_document", blocking: true },
    { id: "i140-eb1c-multinational-statement", title: "A statement from the petitioner or an authorized official showing the beneficiary was employed abroad as an executive or manager by a qualifying related entity for at least one year in the three years before filing or the most recent nonimmigrant admission, the U.S. employer has been doing business for at least one year and can pay the salary, the foreign entity continues to do business, and the beneficiary will work in the United States in a managerial or executive capacity with a description of duties", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-140", condition: "Only if the category is EB-1C, multinational executive or manager", auditRule: "missing_document", blocking: true },
    { id: "i140-eb2-advanced-degree-record", title: "An official academic record showing the beneficiary has a U.S. advanced degree or a foreign equivalent degree, or a U.S. baccalaureate or foreign equivalent degree plus letters from current or former employers showing at least five years of progressive post-baccalaureate experience in the specialty", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-2 and the beneficiary is qualifying as a member of the professions holding an advanced degree", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i140-eb2-exceptional-ability-criteria", title: "Evidence of at least three of the six exceptional ability criteria, such as a degree or similar award relating to the area, a letter showing at least ten years of full-time experience, a license or certification, salary demonstrating exceptional ability, professional association membership, or recognition for achievements and significant contributions", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-2 and the beneficiary is qualifying as a person of exceptional ability", auditRule: "missing_document", blocking: true },
    { id: "i140-niw-evidence", title: "Evidence showing a waiver of the job offer and labor certification would be in the national interest, covering substantial merit and national importance of the proposed endeavor, that the beneficiary is well-positioned to advance it, and that waiving the requirements would benefit the United States, together with the uncertified Form ETA-9089 parts specified in the checklist or Form ETA-750 Part B", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the petition seeks a national interest waiver", auditRule: "missing_document", blocking: true },
    { id: "i140-eb3-qualification-evidence", title: "For a professional, an official record of a U.S. baccalaureate or foreign equivalent degree and evidence of membership in the professions and any required experience or skills; for a skilled worker, evidence the beneficiary meets the labor certification's education, training, or experience requirements with at least two years of training or experience; for an unskilled worker, evidence the beneficiary meets the labor certification's requirements with less than two years of training or experience", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140", condition: "Only if the category is EB-3 professional, skilled worker, or unskilled (other) worker", auditRule: "missing_document", blocking: true },
    { id: "i140-successor-in-interest", title: "Documentation fully describing and documenting how the successor-in-interest employer assumed ownership of the original company, evidence the job opportunity is the same as on the labor certification, and ability-to-pay evidence for the original employer from the labor certification filing date to the successor event and for the successor from that event onward", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-140", condition: "Only if a successor-in-interest employer is using the original employer's approved labor certification after an acquisition, merger, corporate restructuring, or significant ownership change, in a job-offer category requiring an individual labor certification", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I140G_TEMPLATE: FormChecklistTemplate = {
  id: "i140g",
  name: "I-140G Immigrant Petition for the Gold Card Program",
  formsIncluded: ["I-140G"],
  summary:
    "An individual self-petitioner, or a corporation or similar entity on behalf of an individual, files this online-only petition for an employment-based immigrant visa under the Gold Card program established by Executive Order 14351, after registering on trumpcard.gov and receiving confirmation the submission was accepted.",
  prepFeeUsd: 1499,
  prepFeeNote:
    "Prep fee — $1,499 flat (the locked Gold Card petition price).",
  govFees: [
    {
      label: "USCIS fee — I-140G",
      amountCents: null,
      locked: false,
      note: "$15,000 per person per the Form I-140G Instructions — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying. The unrestricted gift to the Department of Commerce is separate and is not a USCIS filing fee.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-140G fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i140g-principal-beneficiary-passport-biographical-page", title: "A copy of the biographical page of the principal beneficiary's current unexpired passport, travel document, and/or national identification document", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140G", auditRule: "missing_document", blocking: true },
    { id: "i140g-name-change-documentation", title: "Documentation of the principal beneficiary's name change, for example a marriage certificate, divorce decree, or court order", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-140G", condition: "Only if the principal beneficiary's name changed after birth by marriage, divorce, or court order", auditRule: "missing_document", blocking: false },
    { id: "i140g-account-owner-passport-biographical-page", title: "A copy of the biographical page of the unexpired passport of the legal owner of each financial account from which gift funds will be transferred", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140G", condition: "Only if the self-petitioner or corporate petitioner is not the legal owner of an account from which the gift funds will be transferred", auditRule: "missing_document", blocking: true },
    { id: "i140g-third-party-transferor-identity-documents", title: "The name and address of, and identity-confirming documents for, any third party used to transfer the gift amount to the Department of Commerce, including for an individual a copy of a state-issued identification document, passport, birth certificate, or other identity document", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-140G", condition: "Only if a third party, money-service business, or third-party exchanger is used to transfer the gift amount to the Department of Commerce", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-income-evidence", title: "Complete bank records covering at least the past 5 years showing accumulation and path of funds, employer income certificates for the petitioner and spouse if applicable, income tax returns covering at least the past 3 years, financial statements covering at least the past 3 years, and documentation of any sale of securities or business assets", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were accumulated from income such as salary, wages, or business revenue", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-property-sale-evidence", title: "An appraisal or property value, evidence of ownership, the mortgage, purchase, or sale contract, sales or transfer tax payment receipts, and evidence of how funds were initially acquired to purchase the property sold", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were obtained from the sale or mortgage of property", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-business-ownership-evidence", title: "Company bank statements, financial audit reports or certified financial statements, business registration records, relevant corporate tax returns for the past 3 years, and evidence of how funds were accumulated to purchase the business ownership", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds are derived from ownership in a business, such as dividends, distributions, or investment returns", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-gift-or-inheritance-evidence", title: "A signed and notarized gift letter from the donor specifying the amount and purpose, evidence of how the donor accumulated the funds, bank statements showing the transfer from donor to recipient and complete bank records covering at least the past 5 years, a copy of the will or legal documentation confirming any inheritance, and any applicable tax payment receipts or records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds are derived from receiving a gift, inheritance, grant, or donation", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-loan-evidence", title: "A copy of the loan agreement identifying the amount, lender, and terms, bank statements or transaction records showing disbursement, evidence of any collateral, the lending institution's business registration or license if applicable, complete bank records covering at least the past 5 years showing receipt and path of the loan funds, and any applicable tax payment receipts or records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds are derived from taking out a loan", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-legal-proceedings-evidence", title: "A copy of the court judgment or settlement agreement identifying the amount awarded and the parties, proof of disbursement such as bank statements, transaction records, or wire receipts, documentation from the attorney confirming receipt and disbursement if applicable, any applicable tax records, and complete bank records covering at least the past 5 years", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were derived from a judgment or legal proceeding", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-insurance-evidence", title: "A copy of the relevant insurance policy, documentation that the claim was approved, the settlement agreement or payout details, bank statements or transaction records and wire receipts showing receipt of the proceeds, any applicable tax documentation, and complete bank records covering at least the past 5 years", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were derived from insurance proceeds", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-cryptocurrency-evidence", title: "Documentation of cryptocurrency ownership such as wallet addresses and account information, evidence of how it was acquired including exchange purchase records, records of any cryptocurrency received as payment, records of its sale or conversion to fiat currency, bank statements and wire receipts for the resulting funds, relevant tax filings, and complete bank records covering at least the past 5 years", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were derived from cryptocurrency", auditRule: "missing_document", blocking: true },
    { id: "i140g-source-of-funds-other-evidence", title: "A written statement explaining the nature of the other source of funds and how and when they were accumulated, supporting documentation of legal ownership or entitlement, bank statements or transaction records showing receipt, tax records covering at least the past 3 years, complete bank records covering at least the past 5 years, and letters, affidavits, or certifications from third parties verifying the source", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the gift funds were derived from a source that does not fit the income, property sale, business ownership, gift, loan, legal proceedings, insurance, or cryptocurrency categories", auditRule: "missing_document", blocking: true },
    { id: "i140g-gift-donation-letter-or-loan-agreement", title: "The gift donation letter, as a signed binding contract stating the gift is irrevocable, or the signed loan agreement with the amount, purpose, and repayment terms and maturity date, together with the donor or lender information and relationship explanation required in Part 3, Item Number 6", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the source of funds contains a gift or a loan", auditRule: "missing_document", blocking: true },
    { id: "i140g-corporate-organizational-chart", title: "A comprehensive organizational chart of the corporate petitioner entity", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the petitioner is a corporation or similar entity filing on behalf of an individual", auditRule: "missing_document", blocking: true },
    { id: "i140g-corporate-three-year-financial-evidence", title: "At least one of U.S. Federal Tax Returns, Annual Reports, or Audited Financial Statements for the corporate petitioner, for each of the last 3 years", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the petitioner is a corporation or similar entity filing on behalf of an individual", auditRule: "missing_document", blocking: true },
    { id: "i140g-corporate-transferee-abandonment-evidence", title: "Evidence demonstrating voluntary abandonment of lawful permanent resident status by the previous principal beneficiary and any accompanying spouse and children, and return of every USCIS Gold Card, together with the receipt number of the approved Form I-140G and the previous beneficiaries' A-Numbers", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "USCIS Notices", formCode: "I-140G", condition: "Only if the corporate petitioner is a Corporate Gold Card Transferee relying on gift funds submitted for a previously approved Form I-140G", auditRule: "missing_document", blocking: true },
    { id: "i140g-gift-wire-transfer-evidence", title: "Evidence of the completed wire transfer of the total unrestricted gift amount to the Department of Commerce, of a type provided with the wire instructions, uploaded to the USCIS online account associated with the petition", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-140G", condition: "Only if the immigrant visa interview is complete, all other eligibility requirements are met, and USCIS has sent instructions to wire the total unrestricted gift amount before visa issuance", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I129S_TEMPLATE: FormChecklistTemplate = {
  id: "i129s",
  name: "I-129S Nonimmigrant Petition Based on Blanket L Petition",
  formsIncluded: ["I-129S"],
  summary:
    "A petitioner with an approved blanket L petition classifies an employee as an L-1 intracompany transferee executive, manager, or specialized knowledge professional under that blanket approval.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-129S",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-129S fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i129s-blanket-approval-notice", title: "A copy of the approval notice for the blanket L petition", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129S", auditRule: "missing_document", blocking: true },
    { id: "i129s-foreign-employer-letter", title: "A letter from the beneficiary's foreign qualifying employer detailing dates of employment, job duties, qualifications, and salary, and showing the beneficiary worked for the employer for at least one continuous year in the three-year period preceding filing in an executive, managerial, or specialized knowledge professional capacity", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-129S", auditRule: "missing_document", blocking: true },
    { id: "i129s-specialized-knowledge-degree", title: "A copy of the beneficiary's U.S. degree, a foreign degree equivalent to a U.S. degree, or evidence establishing that the combination of the beneficiary's education and experience is the equivalent of a U.S. degree", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-129S", condition: "Only if the beneficiary is a specialized knowledge professional", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i129s-previously-approved-i129s", title: "A copy of the beneficiary's previously approved Form I-129S, filed together with Forms I-129 and I-129S", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129S", condition: "Only if requesting an extension of stay for a beneficiary admitted to the United States based on an approved blanket L petition", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I129CW_TEMPLATE: FormChecklistTemplate = {
  id: "i129cw",
  name: "I-129CW Petition for a CNMI-Only Nonimmigrant Transitional Worker",
  formsIncluded: ["I-129CW"],
  summary:
    "A CNMI employer petitions for a worker who is ineligible for another employment-based nonimmigrant classification to work temporarily in the Commonwealth of the Northern Mariana Islands as a CW-1 transitional worker.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-129CW",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-129CW fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i129cw-additional-worker-attachment-attestation", title: "A complete Additional Worker Attachment for CW Classification Supplement to Form I-129CW for each beneficiary, with the required attestation and evidence that supports the elements in the attestation to the extent available", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129CW", auditRule: "incomplete_form_section", blocking: true },
    { id: "i129cw-temporary-labor-certification", title: "A single, valid temporary labor certification approved by the U.S. Department of Labor", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129CW", condition: "Only if the petition requests an employment start date on or after October 1, 2019", auditRule: "missing_document", blocking: true },
    { id: "i129cw-employer-definition-evidence", title: "Evidence demonstrating the petitioner meets the definition of an employer, including but not limited to a copy of any written contract between the petitioner and the alien worker or a summary of the terms of the oral agreement under which the worker may be employed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-129CW", auditRule: "missing_document", blocking: true },
    { id: "i129cw-beneficiary-job-requirements", title: "Evidence showing each beneficiary meets the minimum job requirements, if any, stated on the temporary labor certification at the time the certification application was filed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129CW", auditRule: "missing_document", blocking: true },
    { id: "i129cw-cnmi-local-license", title: "A copy of any required Commonwealth or local license for the beneficiary to fully perform or practice the duties of the occupation", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129CW", condition: "Only if a Commonwealth or local license is required for the occupation", auditRule: "missing_document", blocking: false },
    { id: "i129cw-job-vacancy-posting", title: "Evidence the petitioner posted a job vacancy announcement for the proffered position on the CNMI Department of Labor website", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-129CW", auditRule: "missing_document", blocking: true },
    { id: "i129cw-i94-change-extension", title: "A copy of each beneficiary's Form I-94, Arrival-Departure Record", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129CW", condition: "Only if seeking a change of status or extension of stay", auditRule: "missing_document", blocking: true },
    { id: "i129cw-pay-stubs-w2", title: "A copy of the worker's last two pay stubs and most recent Form W-2, if applicable", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-129CW", condition: "Only if seeking a change of status or extension of stay", auditRule: "missing_document", blocking: false },
    { id: "i129cw-maintained-status-admissibility-eligibility", title: "Evidence each beneficiary maintained status, remains admissible, and remains eligible for CW-1 classification", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129CW", condition: "Only if seeking a change of status or extension of stay, with admissibility and continued eligibility evidence as specified for an extension of stay", auditRule: "missing_document", blocking: true },
    { id: "i129cw-long-term-worker-evidence", title: "Evidence each beneficiary was admitted as a CW-1 during fiscal year 2015, October 1, 2014 to September 30, 2015, and during every subsequent fiscal year through fiscal year 2018", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129CW", condition: "Only if requesting long-term CW-1 workers", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I129CWR_TEMPLATE: FormChecklistTemplate = {
  id: "i129cwr",
  name: "I-129CWR Semiannual Report for CW-1 Employers",
  formsIncluded: ["I-129CWR"],
  summary:
    "An employer of an approved CW-1 petition uses this report every six months to verify each worker's continued employment and payment under the terms and conditions of the approved petition.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-129CWR",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-129CWR fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i129cwr-semiannual-report", title: "The completed and signed Form I-129CWR, Semiannual Report for CW-1 Employers, for the approved Form I-129CW petition, filed no earlier than 30 days before and no later than 30 days after the applicable six-month reporting date", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-129CWR", condition: "Only if the approved CW-1 petition has a validity period of six months or more and an employment start date on or after October 1, 2019", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I131A_TEMPLATE: FormChecklistTemplate = {
  id: "i131a",
  name: "I-131A Application for Carrier Documentation",
  formsIncluded: ["I-131A"],
  summary:
    "A lawful permanent resident whose Green Card or reentry permit was lost, stolen, destroyed, or mutilated while traveling outside the United States files this form with a U.S. Embassy or Consulate to obtain a boarding foil (carrier documentation) to return to the United States.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-131A",
      amountCents: null,
      locked: false,
      note: "$575 per the Form I-131A Instructions — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-131A fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i131a-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-131A", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", auditRule: "missing_document", blocking: true },
    { id: "i131a-valid-passport-copy", title: "A copy of your valid passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", auditRule: "missing_document", blocking: true },
    { id: "i131a-green-card-copy", title: "A copy of your Permanent Resident Card (Form I-551), front and back", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", condition: "Only if you have a copy of your Green Card", auditRule: "missing_document", blocking: false },
    { id: "i131a-police-report", title: "A police report documenting the loss or theft of your Green Card or reentry permit", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-131A", condition: "Only if your Green Card or reentry permit was lost or stolen", auditRule: "missing_document", blocking: false },
    { id: "i131a-reentry-permit-copy", title: "A copy of your reentry permit (Form I-327)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", condition: "Only if your reentry permit was lost, stolen, destroyed, or mutilated", auditRule: "missing_document", blocking: false },
    { id: "i131a-return-travel-evidence", title: "Evidence of your intended return travel to the United States, such as an airline ticket or itinerary, and evidence of your last departure from the United States", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", auditRule: "missing_document", blocking: true },
    { id: "i131a-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i131a-lpr-status-evidence", title: "Any other evidence of your lawful permanent resident status available to you, such as a copy of a passport page bearing an admission stamp or an I-551 stamp", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-131A", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I191_TEMPLATE: FormChecklistTemplate = {
  id: "i191",
  name: "I-191 Application for Relief Under Former Section 212(c)",
  formsIncluded: ["I-191"],
  summary:
    "A lawful permanent resident who was convicted before April 1, 1997 of a crime making them inadmissible or deportable uses this form to request discretionary relief under former INA section 212(c); the old title \"Application for Advance Permission to Return to Unrelinquished Domicile\" is retired and this version satisfies 8 CFR 1212.3.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-191",
      amountCents: null,
      locked: false,
      note: "$930 per the Form I-191 Instructions (a separate biometrics fee may also apply if USCIS notifies you) — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-191 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i191-certified-charging-document", title: "A certified copy of the indictment, information, complaint, citation, or other formal charging document for each criminal conviction listed in Part 3", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-191", auditRule: "missing_document", blocking: true },
    { id: "i191-certified-plea-agreement", title: "A certified copy of any plea agreement, showing the date it was signed, for each conviction", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-191", condition: "Only if the conviction was based on a guilty or no contest plea", auditRule: "missing_document", blocking: true },
    { id: "i191-certified-court-judgment", title: "A certified copy of the court judgment for each conviction, showing the specific offense, the citation to the law, and the sentence, probation, or other punishment imposed", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-191", auditRule: "missing_document", blocking: true },
    { id: "i191-seven-year-residence-and-employment", title: "Part 4 residence history and Part 5 employment history covering the seven consecutive years of lawful unrelinquished domicile in the United States", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-191", auditRule: "incomplete_form_section", blocking: true },
    { id: "i191-family-information", title: "Part 6 information about your family, as part of the family-ties factors weighed in discretion", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-191", auditRule: "incomplete_form_section", blocking: true },
    { id: "i191-other-grounds-and-discretion-statement", title: "Part 7 explanation of any other grounds of removal and any other arrests, charges, or offenses, and the Part 8 statement of why relief should be granted as a matter of discretion", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-191", auditRule: "incomplete_form_section", blocking: true },
    { id: "i191-english-translations", title: "A full English translation with the translator's certification of completeness, accuracy, and competence for any foreign-language document submitted", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-191", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I193_TEMPLATE: FormChecklistTemplate = {
  id: "i193",
  name: "I-193 Application for Waiver of Passport and/or Visa",
  formsIncluded: ["I-193"],
  summary:
    "A returning lawful permanent resident seeking reentry without a passport and/or visa for good cause, or a nonimmigrant seeking a waiver of the passport and/or visa requirement because of an unforeseen emergency, files this one-page DHS form at the local office with jurisdiction over the port of entry.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-193",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-193 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i193-reason-for-no-passport-or-visa", title: "Item 10 of the form, a statement of the reason you are not in possession of a passport and/or visa", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-193", auditRule: "incomplete_form_section", blocking: true },
    { id: "i193-prior-visa-and-passport-details", title: "Items 8 and 9 of the form, the place, date, classification, and validity of any visa previously issued and the place, date, and validity of the passport previously issued", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-193", auditRule: "incomplete_form_section", blocking: true },
    { id: "i193-identity-and-arrival-details", title: "Items 1 through 7 of the form, your name, U.S. destination, permanent address abroad, country of citizenship, place and date of birth, and date, port, and manner of arrival", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-193", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I356_TEMPLATE: FormChecklistTemplate = {
  id: "i356",
  name: "I-356 Request for Cancellation of Public Charge Bond",
  formsIncluded: ["I-356"],
  summary:
    "The alien, the alien's attorney or accredited representative, the executor of a deceased alien's estate, the obligor who posted the bond, or the obligor's authorized agent uses this USCIS form to request cancellation of a public charge bond submitted on Form I-945.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-356",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-356 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i356-proof-of-us-citizenship", title: "Proof of your U.S. citizenship for Part 4, Item Number 2, such as the Certificate of Naturalization or citizenship certificate number and U.S. passport number requested on the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-356", condition: "Only if cancellation is requested because the alien became a U.S. citizen", auditRule: "missing_document", blocking: true },
    { id: "i356-permanent-departure-evidence", title: "Evidence of permanent departure: Form I-407 submitted from outside the United States or at a port of entry with actual departure, evidence of departure or physical removal after a final order of removal, exclusion, or deportation, or evidence that an immigration judge granted voluntary departure under INA 240B and the alien departed while that order was in effect", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "USCIS Notices", formCode: "I-356", condition: "Only if cancellation is requested because the alien permanently departed the United States", auditRule: "missing_document", blocking: true },
    { id: "i356-certified-death-certificate", title: "A certified copy of the death certificate of the alien for whom the public charge bond was posted", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-356", condition: "Only if cancellation is requested because the alien died", auditRule: "missing_document", blocking: true },
    { id: "i356-executor-authority-document", title: "A certified copy of the document establishing the executor's legal authority to act on behalf of the deceased alien's estate, such as a small estate affidavit, a will, or a court order", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-356", condition: "Only if an executor signs on behalf of a deceased alien", auditRule: "missing_document", blocking: true },
    { id: "i356-permanent-resident-card-copy", title: "A copy of your Permanent Resident Card, with the date you became a lawful permanent resident, for Part 4, Item Number 5", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-356", condition: "Only if cancellation is requested after five years as a lawful permanent resident", auditRule: "missing_document", blocking: true },
    { id: "i356-english-translations", title: "A full English translation for any document submitted with information in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-356", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I361_TEMPLATE: FormChecklistTemplate = {
  id: "i361",
  name: "I-361 Affidavit of Financial Support and Intent to Petition for Legal Custody (Amerasian)",
  formsIncluded: ["I-361"],
  summary:
    "A sponsor files this sworn affidavit in support of Form I-360 to agree to provide financial support for five years for a Public Law 97-359 Amerasian, and to petition a court for legal custody if the Amerasian is under 18.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-361",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-361 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i361-bank-officer-statement", title: "A statement from an officer of the bank or other financial institution in which you have deposits, giving the date the account was opened, the total amount deposited for the past year, and the present balance", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-361", auditRule: "missing_document", blocking: true },
    { id: "i361-employer-statement", title: "A statement from your employer, preferably on business stationery, showing the dates and nature of employment, the salary paid, and whether the position is temporary or permanent", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-361", auditRule: "missing_document", blocking: true },
    { id: "i361-tax-return-or-commercial-rating", title: "A copy of your last income tax return filed, or a report of commercial rating concern", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-361", condition: "Only if you are self-employed", auditRule: "missing_document", blocking: true },
    { id: "i361-bonds-list", title: "A list containing the serial numbers and denominations of bonds and the name(s) of record of the owner(s)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-361", condition: "Only if you hold bonds", auditRule: "missing_document", blocking: false },
    { id: "i361-filed-with-form-i-360", title: "The completed Form I-361 submitted along with Form I-360, Petition for Amerasian, Widow(er), or Special Immigrant, sworn to or affirmed before a USCIS officer in the United States or a U.S. immigration or consular officer outside the United States", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-361", auditRule: "incomplete_form_section", blocking: true },
    { id: "i361-english-translations", title: "A full English translation along with the translator's certification that the translation is complete and accurate and that the translator is competent to translate, for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-361", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I363_TEMPLATE: FormChecklistTemplate = {
  id: "i363",
  name: "I-363 Request to Enforce Affidavit of Financial Support and Intent to Petition for Legal Custody",
  formsIncluded: ["I-363"],
  summary:
    "After admission to the United States, the beneficiary of a P.L. 97-359 Amerasian petition (or, if the beneficiary is under 18, an agency or individual other than the sponsor having legal custody) files this form with USCIS to request enforcement of the sponsor's Form I-361 guarantee of financial support and intent to petition for legal custody.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-363",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-363 Instructions state there is no filing fee for Form I-363.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-363 itself has no filing fee).",
  checklist: [
    { id: "i363-copy-of-form-i-361", title: "A copy of Form I-361, Affidavit of Financial Support and Intent to Petition for Legal Custody for P.L. 97-359 Amerasian, executed by the sponsor", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-363", condition: "Only if a copy of Form I-361 is available", auditRule: "missing_document", blocking: false },
    { id: "i363-beneficiary-and-sponsor-information", title: "Part 1 information about the beneficiary initially admitted to the United States (including port of entry, relationship to the sponsor, and the USCIS office holding the beneficiary's file) and Part 2 information about the sponsor", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-363", auditRule: "incomplete_form_section", blocking: true },
    { id: "i363-support-and-custody-facts", title: "Part 3 other information: whether the beneficiary lives with the sponsor, how and for how long the beneficiary has been supported, whether the beneficiary is in the sponsor's legal custody, whether and since when the sponsor stopped support and any reason given, and the applicant's relationship to the beneficiary", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-363", auditRule: "incomplete_form_section", blocking: true },
    { id: "i363-signature", title: "The applicant's signed certification in Part 4 — an unsigned Form I-363 is rejected, and a stamped or typewritten name is not accepted in place of a signature", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-363", auditRule: "incomplete_form_section", blocking: true },
    { id: "i363-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-363", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I407_TEMPLATE: FormChecklistTemplate = {
  id: "i407",
  name: "I-407 Record of Abandonment of Lawful Permanent Resident Status",
  formsIncluded: ["I-407"],
  summary:
    "A lawful permanent resident uses this form to record abandonment of lawful permanent resident status before a U.S. immigration or consular officer; a preparer only assembles the form — the decision and the statement are the resident's own.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-407",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-407 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i407-green-card-copy", title: "A copy of your Permanent Resident Card (Form I-551), front and back — or the card itself, which you may surrender with the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-407", auditRule: "missing_document", blocking: true },
    { id: "i407-passport-copy", title: "A copy of your passport biographic page", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-407", auditRule: "missing_document", blocking: false },
    { id: "i407-signed-statement", title: "Your signed Form I-407, signed before a U.S. immigration or consular officer or mailed as the instructions direct — the abandonment recorded is your own decision, stated in your own words", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-407", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I508_TEMPLATE: FormChecklistTemplate = {
  id: "i508",
  name: "I-508 Waiver of Rights, Privileges, Exemptions and Immunities",
  formsIncluded: ["I-508"],
  summary:
    "A nonimmigrant in A, G, or E status who holds diplomatic-type privileges files this form to waive those privileges and immunities so that they can be treated under ordinary immigration law.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-508",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-508 Instructions state there is no filing fee for Form I-508.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-508 itself has no filing fee).",
  checklist: [
    { id: "i508-status-evidence", title: "Evidence of your current A, G, or E nonimmigrant status, such as a copy of your visa and Form I-94, Arrival-Departure Record", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-508", auditRule: "missing_document", blocking: true },
    { id: "i508-signed-waiver", title: "Your signed Form I-508 waiving the rights, privileges, exemptions, and immunities of your diplomatic-type status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-508", auditRule: "incomplete_form_section", blocking: true },
    { id: "i508-state-department-copy", title: "The copy of the filed form transmitted to the U.S. Department of State, as the instructions direct for your mission or organization", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-508", auditRule: "missing_document", blocking: false },
    { id: "i508-passport-copy", title: "A copy of your passport biographic page", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-508", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I526_TEMPLATE: FormChecklistTemplate = {
  id: "i526",
  name: "I-526 Immigrant Petition by Standalone Investor",
  formsIncluded: ["I-526"],
  summary:
    "A standalone (non-regional-center) EB-5 investor petitions for immigrant classification based on their own investment in a new commercial enterprise that will create at least 10 full-time jobs.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-526",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-526 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i526-nce-formation-documents", title: "Complete NCE formation documents, such as articles of incorporation, organization or association, or certificate of merger or consolidation, with all amendments", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-nce-organizational-documents", title: "Complete copies of all other NCE organizational documents, such as the partnership agreement, operating agreement, or bylaws, with all amendments", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-certificate-of-authority-to-do-business", title: "A certificate evidencing the NCE's authority to do business in the state, municipality, or other jurisdiction where the NCE is principally doing business", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-tea-rural-area-map", title: "A map of the proposed rural area with population counts establishing the NCE is principally doing business outside a metropolitan statistical area and outside any city or town of 20,000 or more people", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if the NCE is principally doing business in a rural targeted employment area", auditRule: "missing_document", blocking: false },
    { id: "i526-tea-high-unemployment-area-evidence", title: "A list of the census tracts used, the method by which the unemployment statistics were obtained, and the national unemployment rate used, showing a weighted unemployment average of at least 150 percent of the national average", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if the NCE is principally doing business in a high unemployment targeted employment area", auditRule: "missing_document", blocking: false },
    { id: "i526-investment-agreements-and-equity-records", title: "Executed investment, organizational, and offering agreements (including subscription and operating or partnership agreements) and, as applicable, equity certificates, equity ledgers, or capitalization tables showing the investment remains invested in the NCE on the filing date", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-cash-investment-transfer-evidence", title: "Bank statements showing amounts transferred from or on behalf of the investor into the NCE's U.S. business accounts, evidence from the escrow agent showing deposit of the investor's capital, and evidence from the NCE showing receipt of the capital", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if the investment is made in cash", auditRule: "missing_document", blocking: false },
    { id: "i526-non-cash-capital-evidence", title: "Evidence of assets purchased for use in the NCE (invoices, sales receipts, purchase contracts), property transferred from abroad (CBP commercial entry documents and transit insurance policies), and the fair market value and valuation methodology for any non-cash capital", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if capital other than cash is invested", auditRule: "missing_document", blocking: false },
    { id: "i526-promissory-note-evidence", title: "Evidence that assets securing the promissory note are owned by the investor, the security interests are perfected, the assets are amenable to seizure, and the assets have adequate fair market value, with payments due before the end of the conditional permanent resident period", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if a promissory note is used as capital or as evidence of commitment to invest", auditRule: "missing_document", blocking: false },
    { id: "i526-meaningful-business-activity-evidence", title: "Evidence that the NCE has undertaken meaningful concrete business activity", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-lawful-source-accumulated-capital", title: "For capital accumulated by the investor, bank records demonstrating the accumulation, income certificates issued by the investor's employer, and personal income tax returns for the period when the capital was accumulated", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if any part of the capital was accumulated by the investor", auditRule: "missing_document", blocking: false },
    { id: "i526-lawful-source-property-sale-or-mortgage", title: "For capital from the sale or mortgage of property, the appraisal or property value, evidence the investor owns the property, the mortgage contract, the purchase or sale contract, sales or transfer tax payment receipts, and evidence of how the funds used to purchase the property were accumulated", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if any part of the capital comes from the sale or mortgage of property", auditRule: "missing_document", blocking: false },
    { id: "i526-lawful-source-business-ownership", title: "For capital derived from the investor's ownership in a business, capital verification reports, company bank statements, financial audit reports, foreign business registration records, loan contracts between the investor and the business, shareholder resolutions authorizing the loan or distribution, relevant tax returns, and evidence of how the funds used to purchase the business ownership were accumulated", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if any part of the capital is derived from the investor's ownership in a business", auditRule: "missing_document", blocking: false },
    { id: "i526-judgments-and-pending-actions", title: "Certified copies of any judgments, or evidence of all pending governmental administrative, civil, or criminal actions and private civil actions involving monetary judgments against the petitioner from any court in or outside the United States, or an attestation that the investor is not subject to any such judgments, actions, or proceedings", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-identity-of-funds-transferors", title: "The identity of all persons who transferred or will transfer, on the investor's behalf, any capital or funds for the investment into the United States or to pay administrative costs and fees", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-gift-or-loan-source-evidence", title: "For gifted or borrowed capital, a letter from the donor acknowledging the gift with no expectation of repayment, or a copy of the loan agreement, identification of the donor or lender, evidence the donor's or non-bank lender's funds were obtained through lawful means and given in good faith, and evidence the gift or loan can be used for investment purposes", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526", condition: "Only if any part of the investment capital is gifted or borrowed", auditRule: "missing_document", blocking: false },
    { id: "i526-job-creation-evidence", title: "Evidence the enterprise has created or will create at least 10 full-time positions for qualifying employees: copies of relevant tax records, Forms I-9, or similar documents if employees are already hired, or a comprehensive business plan showing when employees will be hired, plus employment eligibility verification forms and evidence the NCE uses or commits to use E-Verify", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-government-issued-identification", title: "A photocopy of government-issued identification, which may include a copy of the investor's passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-526", auditRule: "missing_document", blocking: true },
    { id: "i526-english-translation-certification", title: "A full English translation of any foreign-language document, with the translator's signed certification that the translation is complete and accurate and that they are competent to translate, including their signature, printed name, signature date, and contact information", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-526", condition: "Only if any submitted document contains information in a foreign language", auditRule: "untranslated_foreign_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I526E_TEMPLATE: FormChecklistTemplate = {
  id: "i526e",
  name: "I-526E Immigrant Petition by Regional Center Investor",
  formsIncluded: ["I-526E"],
  summary:
    "An investor pooling capital through a USCIS-designated regional center petitions for immigrant classification under the EB-5 regional center program.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-526E",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-526E fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i526e-form-i-956f-receipt-notice", title: "A copy of the receipt notice for the regional center's Form I-956F, Application for Approval of an Investment in a Commercial Enterprise, which the regional center must have submitted before the investor can file", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-investment-evidence", title: "Evidence the investor has invested or is actively investing the required capital, such as bank statements showing amounts deposited into the NCE's U.S. business accounts, evidence of assets purchased for use in the NCE, evidence of property transferred from abroad for use in the NCE, evidence of monies transferred to the NCE for non-redeemable shares, or borrowing evidence secured by the petitioner's own assets", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-foreign-business-registration-records", title: "Foreign business registration records supporting that the invested capital, and any funds used to pay administrative costs and fees, were obtained through lawful means", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526E", condition: "Only if applicable to the investor's source of capital", auditRule: "missing_document", blocking: false },
    { id: "i526e-tax-returns-seven-years", title: "Tax returns of any kind filed by the investor or on the investor's behalf within the last seven years, in or outside the United States", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-other-sources-of-capital-evidence", title: "Evidence of any other sources of the investor's capital relied on to show the funds were obtained through lawful means", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526E", condition: "Only if applicable to the investor's source of capital", auditRule: "missing_document", blocking: false },
    { id: "i526e-judgments-and-pending-actions", title: "Certified copies of any judgments, or evidence of all pending governmental administrative, civil, or criminal actions and any private civil actions involving monetary judgments against the petitioner from any court in or outside the United States within the past 15 years", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-identity-of-funds-transferor", title: "The identity of any person who transferred capital used for the investment into the United States on the investor's behalf", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-gift-or-loan-source-evidence", title: "Evidence from the donor or, if other than a bank, the lender demonstrating that gifted or borrowed funds were obtained through lawful means and were gifted or loaned in good faith and not to circumvent limitations on permissible sources of capital", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-526E", condition: "Only if the investment funds were gifted or borrowed", auditRule: "missing_document", blocking: false },
    { id: "i526e-government-issued-identification", title: "A photocopy of government-issued identification, which may include a copy of the investor's passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-526E", auditRule: "missing_document", blocking: true },
    { id: "i526e-english-translation-certification", title: "A full English translation of any foreign-language document, with the translator's signed certification that the translation is complete and accurate and that they are competent to translate, including their signature, printed name, signature date, and contact information", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-526E", condition: "Only if any submitted document contains information in a foreign language", auditRule: "untranslated_foreign_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I566_TEMPLATE: FormChecklistTemplate = {
  id: "i566",
  name: "I-566 Interagency Record of Request (A, G, F, J, M or Q Status Actions)",
  formsIncluded: ["I-566"],
  summary:
    "A nonimmigrant in A, G, F, J, M, or Q status files this interagency record to request a change of status, an extension of stay, employment authorization, or another record action routed through the sponsoring agency, mission, or school.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-566",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-566 Instructions state there is no filing fee for Form I-566.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-566 itself has no filing fee).",
  checklist: [
    { id: "i566-passport-copy", title: "A copy of your passport biographic page", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-566", auditRule: "missing_document", blocking: true },
    { id: "i566-i94-copy", title: "A copy of your Form I-94, Arrival-Departure Record, or the electronic I-94 printout showing your current status and authorized stay", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-566", auditRule: "missing_document", blocking: true },
    { id: "i566-status-document", title: "A copy of the document showing your current status, such as Form I-20 for F or M students, Form DS-2019 for J exchange visitors, or the notification from your mission or international organization for A or G status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-566", auditRule: "missing_document", blocking: true },
    { id: "i566-certifying-official-signature", title: "The certification and signature of the responsible official of your school, exchange program, mission, or international organization, as the form requires for the action requested — the mission or program certifies, not the applicant", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-566", auditRule: "incomplete_form_section", blocking: true },
    { id: "i566-dependent-documents", title: "Copies of the passport and Form I-94 for each dependent included in the request", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-566", condition: "Only if dependents are included in the request", auditRule: "missing_document", blocking: false },
    { id: "i566-employment-evidence", title: "Evidence supporting the employment authorization requested, such as the employer's offer letter describing the position and duties", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-566", condition: "Only if you are requesting employment authorization", auditRule: "missing_document", blocking: false },
    { id: "i566-relationship-evidence", title: "Evidence of the dependent's relationship to you, such as a marriage or birth certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-566", condition: "Only if dependents are included in the request", auditRule: "untranslated_foreign_document", blocking: false },
    { id: "i566-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-566", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I600_TEMPLATE: FormChecklistTemplate = {
  id: "i600",
  name: "I-600 Petition to Classify Orphan as an Immediate Relative",
  formsIncluded: ["I-600"],
  summary:
    "A U.S. citizen petitions USCIS to classify a child from a non-Hague Convention country as an orphan and immediate relative.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-600",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-600 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i600-i600a-approval-proof", title: "Proof of the petitioner's approved and valid Form I-600A approval notice", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-600", condition: "Only if a Form I-600A was previously filed and approved", auditRule: "missing_document", blocking: true },
    { id: "i600-petitioner-us-citizenship", title: "Proof of petitioner's U.S. citizenship, such as a U.S. birth certificate, Certificate of Naturalization or Citizenship, Form FS-240, or unexpired 10-year U.S. passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600", condition: "Only if not previously submitted with a pending or approved and valid Form I-600A, or if filing a combination I-600/I-600A filing", auditRule: "missing_document", blocking: true },
    { id: "i600-spouse-lawful-status", title: "Proof that a spouse living in the United States is living there lawfully, such as citizenship/national evidence, Permanent Resident Card, Form I-94, or passport biographic and visa pages with admission stamp", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600", condition: "Only if the petitioner is married and the spouse lives in the United States and this proof was not previously submitted with an approved Form I-600A", auditRule: "missing_document", blocking: true },
    { id: "i600-marriage-certificate", title: "Copy of the petitioner's marriage certificate to the spouse", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if the petitioner is married and the certificate was not previously submitted with an approved Form I-600A", auditRule: "missing_document", blocking: true },
    { id: "i600-prior-marriage-termination", title: "Proof of termination of any prior marriages of the petitioner and spouse, such as a divorce decree or former spouse's death certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if the petitioner or spouse was previously married and the proof was not previously submitted with an approved Form I-600A", auditRule: "missing_document", blocking: true },
    { id: "i600-child-age-identity", title: "Copy of the orphan's birth certificate proving age and identity, or if unavailable a written explanation with secondary evidence such as medical, school or religious records, orphanage intake sheets, or affidavits from persons with first-hand knowledge", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-600", auditRule: "missing_document", blocking: true },
    { id: "i600-orphan-status-no-parents", title: "Evidence the child has no legal parents due to death or disappearance of, abandonment or desertion by, or separation or loss from both parents, as defined in INA 101(b)(1)(F) and 8 CFR 204.3(b)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if the child qualifies as an orphan on the no-parents basis in INA 101(b)(1)(F)", auditRule: "missing_document", blocking: true },
    { id: "i600-orphan-status-sole-parent-release", title: "Evidence the child's birth mother is a sole parent incapable of providing proper care who has in writing irrevocably released the child for emigration and adoption", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if the child qualifies as an orphan through a sole birth mother under 8 CFR 204.3(b)", auditRule: "missing_document", blocking: true },
    { id: "i600-orphan-status-surviving-parent-release", title: "Evidence one birth parent is deceased and the surviving parent is incapable of providing proper care and has in writing irrevocably released the child for emigration and adoption", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if the child qualifies as an orphan through a deceased parent and a surviving parent", auditRule: "missing_document", blocking: true },
    { id: "i600-parents-death-certificates", title: "Copies of the death certificates of the child's prior legal parents", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", condition: "Only if a parent of the child is deceased", auditRule: "missing_document", blocking: true },
    { id: "i600-adoption-custody-decree", title: "Certified copy of the final adoption decree or legal custody decree for emigration and adoption, with certified English translation", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i600-home-study", title: "Home study with original signature(s), prepared under 8 CFR 204.311 by an authorized preparer and not more than six months old when submitted", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-600", condition: "Only if a home study was not previously submitted with an approved Form I-600A or Supplement 3, or if requesting a suitability determination in a combination filing", auditRule: "missing_document", blocking: true },
    { id: "i600-state-preadoption-compliance", title: "Proof that pre-adoption requirements of the state of the child's proposed residence have been met or will be met", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600", condition: "Only if the child will be coming to the United States for adoption", auditRule: "missing_document", blocking: true },
    { id: "i600-supplement-1-adult-household", title: "Form I-600A/Form I-600 Supplement 1, Listing of Adult Member of the Household, completed for each adult household member other than the petitioner and spouse", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600", condition: "Only if there is an adult member of the household other than the petitioner and spouse, in a combination filing", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I600A_TEMPLATE: FormChecklistTemplate = {
  id: "i600a",
  name: "I-600A Application for Advance Processing of an Orphan Petition",
  formsIncluded: ["I-600A"],
  summary:
    "A U.S. citizen asks USCIS in advance to determine their suitability and eligibility to adopt an orphan from a non-Hague Convention country.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-600A",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-600A fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i600a-applicant-us-citizenship", title: "Proof of the applicant's U.S. citizenship, such as a U.S. birth certificate, Certificate of Naturalization or Citizenship, Form FS-240, or unexpired 10-year U.S. passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600A", auditRule: "missing_document", blocking: true },
    { id: "i600a-spouse-identity-status", title: "Proof of the spouse's name, identity, and citizenship if the spouse is not a resident of the United States, or proof the spouse living in the United States is living there lawfully", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600A", condition: "Only if the applicant is married", auditRule: "missing_document", blocking: true },
    { id: "i600a-marriage-certificate", title: "Copy of the applicant's marriage certificate to the spouse", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600A", condition: "Only if the applicant is married", auditRule: "missing_document", blocking: true },
    { id: "i600a-prior-marriage-termination", title: "Proof the applicant and spouse terminated all prior marriages, such as divorce decrees or a former spouse's death certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-600A", condition: "Only if the applicant or spouse was previously married", auditRule: "missing_document", blocking: true },
    { id: "i600a-home-study", title: "Home study with original signature(s), prepared under 8 CFR 204.311 by an authorized preparer, submitted with the application or within one year of filing and not more than six months old when submitted", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-600A", auditRule: "missing_document", blocking: true },
    { id: "i600a-state-preadoption-compliance", title: "Proof of compliance with pre-adoption requirements in the state of the child's proposed residence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600A", condition: "Only if pre-adoption requirements apply in the state of the child's proposed residence", auditRule: "missing_document", blocking: false },
    { id: "i600a-supplement-1-adult-household", title: "Form I-600A/Form I-600 Supplement 1, Listing of Adult Member of the Household, completed for each adult household member other than the applicant and spouse", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-600A", condition: "Only if there is an adult member of the household other than the applicant and spouse", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I602_TEMPLATE: FormChecklistTemplate = {
  id: "i602",
  name: "I-602 Application by Refugee for Waiver of Inadmissibility Grounds",
  formsIncluded: ["I-602"],
  summary:
    "A refugee, derivative refugee, or refugee/asylee adjusting status asks USCIS to waive grounds of inadmissibility for humanitarian purposes, family unity, or the public interest.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-602",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-602 Instructions state there is no filing fee for Form I-602.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-602 itself has no filing fee).",
  checklist: [
    { id: "i602-inadmissibility-statement", title: "The applicant's own statement in Part 2, Item 36 explaining in their own words the acts, convictions, and medical conditions believed to make them inadmissible, with all applicable INA 212(a) grounds selected in Items 1–35", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-602", auditRule: "incomplete_form_section", blocking: true },
    { id: "i602-waiver-reason-statement", title: "The applicant's detailed statement in Part 2, Item 38 explaining why granting the waiver would serve humanitarian purposes, preserve family unity, or be in the public interest, for the reason(s) selected in Item 37", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-602", auditRule: "incomplete_form_section", blocking: true },
    { id: "i602-discretion-statement", title: "The applicant's statement in Part 2, Item 39 explaining why the application should be approved as a matter of discretion and why favourable factors outweigh unfavourable factors", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-602", condition: "Only if a discretion statement is applicable to the ground(s) claimed", auditRule: "incomplete_form_section", blocking: false },
    { id: "i602-certified-court-records", title: "Certified court records and dispositions for all arrests and convictions, including judgments showing the disposition — an uncertified copy is not sufficient", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the applicant was ever arrested or convicted", auditRule: "missing_document", blocking: true },
    { id: "i602-communicable-disease-medical-report", title: "Completed medical history and report addressing any possible treatment for a communicable disease of public health significance under INA 212(a)(1)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the waiver is sought for a communicable disease of public health significance", auditRule: "missing_document", blocking: true },
    { id: "i602-part-4-tuberculosis", title: "Part 4 completed and signed by the applicant and the physician at the local health department where the applicant plans to reside, for a Class A tuberculosis condition", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the applicant has a Class A tuberculosis condition as defined by HHS regulations", auditRule: "incomplete_form_section", blocking: true },
    { id: "i602-part-3-disorder-report", title: "Part 3 completed and signed by a treating physician or health facility, with a complete medical history and report on the physical or mental disorder and associated harmful behaviour, current condition, prognosis on recurrence, and treatment recommendation", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the applicant has or had a physical or mental disorder with behaviour associated with the disorder", auditRule: "incomplete_form_section", blocking: true },
    { id: "i602-vaccination-exemption-evidence", title: "Evidence the applicant is opposed to vaccinations in any form, that the objection is based on religious beliefs or moral convictions, and that the belief or conviction is sincere", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the applicant seeks a waiver of the INA 212(a)(1)(A)(ii) vaccination requirement under INA 209 on religious or moral grounds", auditRule: "missing_document", blocking: true },
    { id: "i602-drug-abuse-medical-records", title: "Copy of the immigration medical examination report (Form I-693 or Form DS-2054 and worksheets) and medical documentation of any drug abuse or addiction diagnosis, substances, severity, periods, therapy, rehabilitation, remission, counselling, laboratory tests, and evaluations", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-602", condition: "Only if the applicant was determined to be a drug abuser or addict under INA 212(a)(1)(A)(iv)", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I687_TEMPLATE: FormChecklistTemplate = {
  id: "i687",
  name: "I-687 Application for Status as a Temporary Resident (Legalization)",
  formsIncluded: ["I-687"],
  summary:
    "An applicant under the INA section 245A legalization program (amnesty) or a related class uses this legacy application for status as a temporary resident; a preparer assembles the documents, and the applicant's own statements and presence evidence stay the applicant's.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-687",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-687 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i687-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-687", auditRule: "missing_document", blocking: true },
    { id: "i687-identity-document", title: "A copy of a government-issued identity document, such as a passport or birth certificate with photo identification", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-687", auditRule: "missing_document", blocking: true },
    { id: "i687-continuous-residence-evidence", title: "Evidence of continuous residence in the United States since before January 1, 1982, or the qualifying date for your class, such as rent receipts, utility bills, school records, employment records, or tax records covering the period", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-687", auditRule: "missing_document", blocking: true },
    { id: "i687-continuous-physical-presence-evidence", title: "Evidence of continuous physical presence in the United States since the qualifying date, with documentation of any departures and returns", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-687", auditRule: "missing_document", blocking: true },
    { id: "i687-medical-examination", title: "A medical examination completed on the form USCIS directs by a designated civil surgeon, submitted in the sealed envelope as instructed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-687", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I690_TEMPLATE: FormChecklistTemplate = {
  id: "i690",
  name: "I-690 Application for Waiver of Grounds of Inadmissibility (Legalization / SAW)",
  formsIncluded: ["I-690"],
  summary:
    "An applicant for adjustment of status under INA sections 210, 245A, or 302 whose case is blocked by a ground of inadmissibility files this application for a waiver of those grounds; the core of the request is the applicant's own statement of the facts and reasons, which a preparer must never author.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-690",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-690 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i690-own-statement", title: "Your own written statement of the facts and the reasons you ask USCIS to waive the ground of inadmissibility — written in your own words; a preparer may only transcribe what you say", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-690", auditRule: "missing_document", blocking: true },
    { id: "i690-medical-evidence", title: "Medical evidence supporting the waiver where the ground is health-related, such as a physician's statement describing the condition, treatment, and prognosis", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-690", condition: "Only if the ground of inadmissibility you ask to waive is health-related", auditRule: "missing_document", blocking: true },
    { id: "i690-court-police-records", title: "Certified court dispositions and police records for each arrest, charge, or conviction behind the ground of inadmissibility you ask to waive", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-690", condition: "Only if the ground of inadmissibility you ask to waive arises from an arrest, charge, or conviction", auditRule: "missing_document", blocking: true },
    { id: "i690-rehabilitation-evidence", title: "Evidence of rehabilitation and changed circumstances since the conduct behind the ground of inadmissibility, such as treatment or program completion records and statements from people who know you", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-690", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I694_TEMPLATE: FormChecklistTemplate = {
  id: "i694",
  name: "I-694 Notice of Appeal of Decision (Legalization / LIFE Act)",
  formsIncluded: ["I-694"],
  summary:
    "A person whose application under the legalization or special agricultural worker programs (INA sections 210 or 245A), or whose LIFE Act family unity decision, was denied files this notice to appeal that denial to the USCIS Administrative Appeals Office.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-694",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-694 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i694-denial-notice-copy", title: "A copy of the decision or denial notice you are appealing", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-694", auditRule: "missing_document", blocking: true },
    { id: "i694-brief-statement-of-reasons", title: "A brief statement of the specific reasons for the appeal, identifying the errors of fact or law in the decision", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-694", auditRule: "incomplete_form_section", blocking: true },
    { id: "i694-supporting-evidence", title: "Evidence and documentation supporting the reasons for the appeal, addressing each ground stated in the denial", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "USCIS Notices", formCode: "I-694", auditRule: "missing_document", blocking: true },
    { id: "i694-written-brief", title: "A written brief in support of the appeal, filed with the notice or submitted within the time the Administrative Appeals Office allows", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-694", condition: "Only if you submit a separate written brief with the appeal", auditRule: "missing_document", blocking: false },
    { id: "i694-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-694", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I698_TEMPLATE: FormChecklistTemplate = {
  id: "i698",
  name: "I-698 Application to Adjust Status From Temporary to Permanent Resident (Legalization)",
  formsIncluded: ["I-698"],
  summary:
    "A temporary resident under the INA section 245A legalization program applies on this form to adjust status to that of a lawful permanent resident after completing the required period of temporary residence.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-698",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-698 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i698-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-698", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-698", auditRule: "missing_document", blocking: true },
    { id: "i698-temporary-residence-evidence", title: "Evidence of your status as a temporary resident, such as a copy of your Temporary Resident Card (Form I-688) or your approval notice for temporary residence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-698", auditRule: "missing_document", blocking: true },
    { id: "i698-continuous-residence-evidence", title: "Evidence that you have resided continuously in the United States since you were granted temporary residence, such as leases, utility bills, school records, employment records, or tax records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-698", auditRule: "missing_document", blocking: true },
    { id: "i698-physical-presence-evidence", title: "Evidence of your continuous physical presence in the United States, accounting for any absences, including travel documents and entry and exit records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-698", auditRule: "missing_document", blocking: true },
    { id: "i698-english-civics-evidence", title: "Evidence that you meet the English language and U.S. history and government requirements, or that you are satisfactorily pursuing a course of study to meet them, such as a certificate of completion or enrollment records from a recognized course", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-698", auditRule: "missing_document", blocking: true },
    { id: "i698-court-police-records", title: "Certified court dispositions and police records for each arrest, charge, or conviction since you were granted temporary residence", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-698", condition: "Only if you have been arrested, charged, or convicted since you were granted temporary residence", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I765V_TEMPLATE: FormChecklistTemplate = {
  id: "i765v",
  name: "I-765V Application for Employment Authorization for Abused Nonimmigrant Spouse",
  formsIncluded: ["I-765V"],
  summary:
    "A noncitizen spouse or child of an abusive U.S. citizen or lawful permanent resident who is eligible under INA section 106 files this form for employment authorization; the core evidence is the applicant's own declaration of the abuse, which a preparer must never author.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-765V",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form I-765V Instructions state there is no filing fee for Form I-765V.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-765V itself has no filing fee).",
  checklist: [
    { id: "i765v-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-765V", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765V", auditRule: "missing_document", blocking: true },
    { id: "i765v-identity-document", title: "A copy of a government-issued identity document, such as a passport, birth certificate with photo identification, or visa issued by a consulate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-765V", auditRule: "missing_document", blocking: true },
    { id: "i765v-marriage-certificate", title: "A copy of your marriage certificate showing your marriage to the abusive U.S. citizen or lawful permanent resident", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-765V", condition: "Only if you are the spouse of the abuser", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i765v-birth-certificate-child", title: "A copy of your birth certificate showing your parentage by the abusive U.S. citizen or lawful permanent resident", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-765V", condition: "Only if you are the child of the abuser", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i765v-abuser-status-proof", title: "Evidence that the abuser is or was a U.S. citizen or lawful permanent resident, such as a copy of the abuser's birth certificate, Certificate of Naturalization, or Permanent Resident Card", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-765V", auditRule: "missing_document", blocking: true },
    { id: "i765v-abuse-declaration", title: "Your own signed declaration describing the battery or extreme cruelty you were subjected to by the U.S. citizen or lawful permanent resident spouse or parent — written in your own words; a preparer may only transcribe what you say", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-765V", auditRule: "missing_document", blocking: true },
    { id: "i765v-abuse-corroborating-evidence", title: "Any available evidence corroborating the abuse, such as police reports, court records, medical records, or statements from witnesses or counselors", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-765V", auditRule: "missing_document", blocking: false },
    { id: "i765v-cohabitation-evidence", title: "Evidence that you resided with the abuser, such as leases, utility bills, school or medical records, or correspondence showing a shared address", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-765V", auditRule: "missing_document", blocking: false },
    { id: "i765v-good-faith-marriage-evidence", title: "Evidence that the marriage was entered into in good faith and not solely for immigration benefits, such as joint financial records, photographs, or statements from people who know you as a couple", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-765V", condition: "Only if you are the spouse of the abuser", auditRule: "missing_document", blocking: false },
    { id: "i765v-good-moral-character-evidence", title: "Evidence of your good moral character, such as police clearance records from places you have lived or statements from people who know you", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-765V", auditRule: "missing_document", blocking: false },
    { id: "i765v-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765V", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I800_TEMPLATE: FormChecklistTemplate = {
  id: "i800",
  name: "I-800 Petition to Classify Convention Adoptee as an Immediate Relative",
  formsIncluded: ["I-800"],
  summary:
    "A U.S. citizen with an approved Form I-800A petitions USCIS to classify a child habitually resident in a Hague Convention country as a Convention adoptee and immediate relative.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-800",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-800 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i800-i800a-approval-notice", title: "The petitioner's Form I-800A approval notice showing a valid, unexpired suitability approval", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-800", auditRule: "missing_document", blocking: true },
    { id: "i800-i800a-extension-proof", title: "Proof USCIS extended the Form I-800A approval period", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-800", condition: "Only if the Form I-800A approval period was extended", auditRule: "missing_document", blocking: true },
    { id: "i800-article-16-report", title: "The Article 16 report from the Convention country's Central Authority including all information specified in 8 CFR 204.313(d)(3) and (4), establishing the child is eligible for intercountry adoption and that required consents were given", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-800", auditRule: "missing_document", blocking: true },
    { id: "i800-child-birth-certificate", title: "Copy of the child's birth certificate or secondary evidence of the child's age accompanying the Article 16 report", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-800", auditRule: "missing_document", blocking: true },
    { id: "i800-training-completion-statement", title: "Statement from the primary adoption service provider verifying the petitioner completed all pre-placement preparation and training required under 22 CFR 96.48", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800", auditRule: "missing_document", blocking: true },
    { id: "i800-post-placement-plan", title: "The post-placement plan for the child", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-800", condition: "Only if a post-placement plan is applicable to the case", auditRule: "missing_document", blocking: false },
    { id: "i800-state-preadoption-compliance", title: "Evidence of compliance with pre-adoption requirements in the state of the child's proposed residence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800", condition: "Only if pre-adoption requirements apply in the state of the child's proposed residence", auditRule: "missing_document", blocking: false },
    { id: "i800-form-i864", title: "Form I-864, Affidavit of Support, or Form I-864EZ submitted with the petition", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-800", auditRule: "missing_document", blocking: true },
    { id: "i800-form-i601", title: "Form I-601, Application for Waiver of Grounds of Inadmissibility, for the child", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-800", condition: "Only if the child is inadmissible on a waivable ground and a Form I-601 is applicable", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I800A_TEMPLATE: FormChecklistTemplate = {
  id: "i800a",
  name: "I-800A Application for Determination of Suitability to Adopt a Child from a Convention Country",
  formsIncluded: ["I-800A"],
  summary:
    "A U.S. citizen habitually resident in the United States asks USCIS to determine their eligibility and suitability to adopt a child from a Hague Convention country.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-800A",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-800A fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i800a-applicant-us-citizenship", title: "Proof of the applicant's U.S. citizenship, such as a birth certificate, unexpired U.S. passport, Certificate of Naturalization, or Certificate of Citizenship", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800A", auditRule: "missing_document", blocking: true },
    { id: "i800a-spouse-citizenship-status", title: "Proof of the spouse's U.S. citizenship or lawful immigration status in the United States, such as a birth certificate, unexpired U.S. passport, Certificate of Naturalization or Citizenship, Permanent Resident Card, or Form I-94", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800A", condition: "Only if the applicant is married and the spouse resides in the United States", auditRule: "missing_document", blocking: true },
    { id: "i800a-spouse-identity-nonresident", title: "Proof of the spouse's name, identity, and citizenship if the spouse is not a resident of the United States", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-800A", condition: "Only if the applicant is married and the spouse is not a resident of the United States", auditRule: "missing_document", blocking: true },
    { id: "i800a-marriage-proof", title: "Proof of marriage of the applicant and spouse, by a copy of the current marriage certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-800A", condition: "Only if the applicant is married", auditRule: "missing_document", blocking: true },
    { id: "i800a-prior-marriage-termination", title: "Proof the applicant and spouse terminated all prior marriages, such as a divorce or dissolution decree or a former spouse's death certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-800A", condition: "Only if the applicant or spouse was previously married", auditRule: "missing_document", blocking: true },
    { id: "i800a-home-study", title: "Home study with the preparer's original signature, meeting 8 CFR 204.311, and not more than six months old when submitted to USCIS", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-800A", auditRule: "missing_document", blocking: true },
    { id: "i800a-state-preadoption-compliance", title: "Evidence of compliance with pre-adoption requirements in the state of the child's proposed residence, or a written description of those requirements and the steps taken or planned to comply", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800A", condition: "Only if pre-adoption requirements apply in the state of the child's proposed residence and the child will be adopted in the United States", auditRule: "missing_document", blocking: false },
    { id: "i800a-supplement-1-adult-household", title: "Form I-800A Supplement 1, Listing of Adult Member of the Household, completed for each adult household member other than the applicant and spouse", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-800A", condition: "Only if there is an adult member of the household other than the applicant and spouse", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I817_TEMPLATE: FormChecklistTemplate = {
  id: "i817",
  name: "I-817 Application for Family Unity Benefits",
  formsIncluded: ["I-817"],
  summary:
    "A person who was granted Family Unity Program benefits, or who is eligible for them as the spouse or child of a legalized alien, files this form to apply for an initial grant or an extension of Family Unity benefits and employment authorization.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-817",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-817 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i817-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-817", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-817", auditRule: "missing_document", blocking: true },
    { id: "i817-relationship-evidence", title: "Evidence of your relationship to the legalized alien, such as a marriage certificate for a spouse or a birth certificate for a child", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-817", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i817-principal-status-evidence", title: "Evidence that the principal alien holds the qualifying legalized status, such as a copy of the principal's Permanent Resident Card, Temporary Resident Card, or approval notice", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-817", auditRule: "missing_document", blocking: true },
    { id: "i817-continuous-residence-evidence", title: "Evidence of your continuous residence in the United States since the qualifying date for the Family Unity Program, such as leases, school records, employment records, or other dated records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-817", condition: "Only if you are applying for an initial grant of Family Unity benefits", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I829_TEMPLATE: FormChecklistTemplate = {
  id: "i829",
  name: "I-829 Petition by Investor to Remove Conditions on Permanent Resident Status",
  formsIncluded: ["I-829"],
  summary:
    "A conditional permanent resident investor petitions, within the 90 days before the second anniversary of conditional residence, to remove the conditions on their status by proving the investment was sustained and the required jobs were created.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-829",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-829 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i829-capital-invested-evidence", title: "Evidence the investor invested or was actively in the process of investing the requisite amount of capital, such as audited financial statements, bank statements, investment agreements, or other probative evidence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-829", auditRule: "missing_document", blocking: true },
    { id: "i829-investment-sustained-evidence", title: "Evidence the investor sustained their investment in the NCE throughout the period of conditional permanent residence, such as invoices and receipts, bank statements, contracts, business licenses, federal or state income tax returns or quarterly tax statements, or audited financial statements", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-829", auditRule: "missing_document", blocking: true },
    { id: "i829-job-creation-payroll-and-form-i-9", title: "Evidence the investment created, or can be expected to create within a reasonable time, 10 full-time jobs for qualifying employees, including payroll records, tax documents, and copies of Form I-9 for the enterprise's employees", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-829", auditRule: "missing_document", blocking: true },
    { id: "i829-indirect-job-creation-inputs", title: "Evidence supporting the inputs used in the reasonable methodologies claiming indirect job creation, such as payroll records, tax documents, invoices and receipts, purchase agreements, and bank statements", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-829", condition: "Only if indirect job creation is claimed based on reasonable methodologies", auditRule: "missing_document", blocking: false },
    { id: "i829-troubled-business-employment-maintained", title: "Evidence the NCE maintained the number of existing employees at no less than the pre-investment level during the period of conditional permanent residence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-829", condition: "Only if the investment was made in a troubled business", auditRule: "missing_document", blocking: false },
    { id: "i829-separate-petition-investor-form-i-797", title: "A copy of the investor's Form I-797, Notice of Action, relating to the investor's own Form I-829 petition", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-829", condition: "Only if the petitioner is filing a separate petition from the investor", auditRule: "missing_document", blocking: false },
    { id: "i829-former-spouse-or-deceased-investor-documents", title: "The investor spouse's or parent's Permanent Resident Card (Green Card) and, if applicable, the divorce decree or death certificate for the former spouse or deceased investor", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-829", condition: "Only if the petitioner is filing as a former spouse, or as a spouse or child whose investor spouse or parent has died", auditRule: "missing_document", blocking: false },
    { id: "i829-criminal-history-records", title: "For any arrest or detention since becoming a conditional permanent resident, an original official statement or court order confirming no charges were filed, or an original or court-certified copy of the complete incident record showing the disposition, and for any conviction or alternative sentencing program an original or court-certified sentencing record plus evidence of completion of the sentence or program", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-829", condition: "Only if the petitioner has ever been arrested, detained, charged, convicted, or placed in an alternative sentencing or rehabilitative program since becoming a conditional permanent resident", auditRule: "missing_document", blocking: false },
    { id: "i829-english-translation-certification", title: "A full English translation of any foreign-language document, with the translator's signed certification that the translation is complete and accurate and that they are competent to translate, including their signature, printed name, signature date, and contact information", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-829", condition: "Only if any submitted document contains information in a foreign language", auditRule: "untranslated_foreign_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I854_TEMPLATE: FormChecklistTemplate = {
  id: "i854",
  name: "I-854 Inter-Agency Alien Witness and Informant Record (Law Enforcement Use Only)",
  formsIncluded: ["I-854"],
  summary:
    "A federal, state, or local law enforcement agency files this interagency record to request that USCIS grant an S nonimmigrant classification (informant or witness) to a person assisting the agency; only the agency files it — a person cannot file it for themselves.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-854",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-854 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i854-agency-certification", title: "The certification of the requesting law enforcement agency, signed by an authorized agency official, attesting that the person possesses information essential to a criminal investigation or prosecution or is a witness to it", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", auditRule: "incomplete_form_section", blocking: true },
    { id: "i854-prosecutor-endorsement", title: "The endorsement of the responsible prosecuting authority for the investigation or prosecution the person is assisting", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", auditRule: "missing_document", blocking: true },
    { id: "i854-subject-identity-documents", title: "Copies of the subject's identity and travel documents, such as a passport, provided by the requesting agency", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-854", auditRule: "missing_document", blocking: true },
    { id: "i854-subject-biographic-information", title: "The subject's complete biographic information requested on the form, including full name, other names used, date and place of birth, and citizenship", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-854", auditRule: "incomplete_form_section", blocking: true },
    { id: "i854-family-member-information", title: "Information about the subject's spouse and children for whom derivative S classification is requested", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-854", condition: "Only if derivative classification is requested for the subject's spouse or children", auditRule: "incomplete_form_section", blocking: false },
    { id: "i854-criminal-history-information", title: "The subject's criminal history information requested on the form, including arrests, charges, and convictions known to the agency", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "I-854", auditRule: "incomplete_form_section", blocking: true },
    { id: "i854-cooperation-description", title: "The agency's description of the information or testimony the subject is providing and why it is essential to the investigation or prosecution", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", auditRule: "incomplete_form_section", blocking: true },
    { id: "i854-agency-contact-information", title: "The requesting agency's contact information and the name of the agency official responsible for the subject's cooperation and supervision", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", auditRule: "incomplete_form_section", blocking: true },
    { id: "i854-dea-fbi-concurrence", title: "Written concurrence of the Drug Enforcement Administration or the Federal Bureau of Investigation where the subject's cooperation concerns a matter within that agency's jurisdiction", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", condition: "Only if the matter falls within DEA or FBI jurisdiction", auditRule: "missing_document", blocking: false },
    { id: "i854-departure-control-information", title: "The information requested on the form about the subject's intended stay, supervision, and departure arrangements at the end of the cooperation", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-854", auditRule: "incomplete_form_section", blocking: false },
    { id: "i854-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-854", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I864P_TEMPLATE: FormChecklistTemplate = {
  id: "i864p",
  name: "I-864P HHS Poverty Guidelines for Affidavit of Support (Reference)",
  formsIncluded: ["I-864P"],
  summary:
    "Form I-864P is the HHS Poverty Guidelines reference table for the Affidavit of Support — it is not filed — and the sponsor uses it to compare household income against the minimum required for the sponsor's household size.",
  prepFeeUsd: null,
  prepFeeNote:
    "No prep fee — this is a free USCIS reference document; there is nothing to prepare or sell.",
  govFees: [
    {
      label: "USCIS fee — I-864P",
      amountCents: 0,
      locked: true,
      note: "$0 — Form I-864P is a free USCIS reference table; it is not filed and carries no fee.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-864P itself has no filing fee).",
  checklist: [
    { id: "i864p-current-guidelines-table-consulted", title: "The current Form I-864P HHS Poverty Guidelines table for Affidavit of Support (2026 guidelines effective March 1, 2026), consulted rather than filed, using the table for the sponsor's state (48 contiguous states, D.C., and U.S. territories; Alaska; or Hawaii)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864P", auditRule: "missing_document", blocking: false },
    { id: "i864p-sponsor-household-size", title: "The sponsor's household size, counted under the Form I-864 rules, used to select the correct row of the Form I-864P table", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864P", auditRule: "incomplete_form_section", blocking: false },
    { id: "i864p-household-income-compared-to-guideline", title: "The sponsor's household income compared against the Form I-864P figure for that household size — 125% of the HHS Poverty Guidelines for most sponsors, or 100% for a sponsor on active duty in the U.S. armed forces petitioning for a spouse or child", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-864P", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I865_TEMPLATE: FormChecklistTemplate = {
  id: "i865",
  name: "I-865 Sponsor's Notice of Change of Address",
  formsIncluded: ["I-865"],
  summary:
    "A sponsor who signed a Form I-864 Affidavit of Support reports a change of the sponsor's own address to USCIS on this form within 30 days of the change; a preparer only assembles the sponsor's own notice.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-865",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-865 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i865-sponsor-new-address", title: "The sponsor's new address, the date of the move, and the sponsor's previous address, entered in the parts of the form provided", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-865", auditRule: "incomplete_form_section", blocking: true },
    { id: "i865-sponsor-signature", title: "The sponsor's signature on Form I-865 — an unsigned form is rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-865", auditRule: "incomplete_form_section", blocking: true },
    { id: "i865-sponsored-immigrant-information", title: "The name and A-Number of each immigrant the sponsor sponsored on Form I-864, as requested on the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-865", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I881_TEMPLATE: FormChecklistTemplate = {
  id: "i881",
  name: "I-881 Application for Suspension of Deportation or Special Rule Cancellation of Removal (NACARA)",
  formsIncluded: ["I-881"],
  summary:
    "A person whose removal is suspended under the former INA section 244, or whose case qualifies under NACARA section 203, files this application for suspension of deportation or special rule cancellation of removal; the core evidence is the applicant's own hardship showing, assembled clerically only.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-881",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-881 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i881-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-881", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-881", auditRule: "missing_document", blocking: true },
    { id: "i881-identity-travel-documents", title: "Copies of your passport and any travel documents, and of documents showing your entries into and departures from the United States", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-881", auditRule: "missing_document", blocking: true },
    { id: "i881-continuous-physical-presence-evidence", title: "Evidence of your continuous physical presence in the United States for the required period, such as leases, utility bills, school records, employment records, medical records, or tax records covering the whole period", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-881", auditRule: "missing_document", blocking: true },
    { id: "i881-good-moral-character-evidence", title: "Evidence of your good moral character during the required period, such as police clearance records from the places you have lived and statements from people who know you", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-881", auditRule: "missing_document", blocking: true },
    { id: "i881-hardship-evidence", title: "Evidence of the extreme hardship you or your qualifying family members would face if you were removed, including medical, financial, educational, and country-condition records — the hardship facts are stated in your own words and a preparer only assembles the documents", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-881", auditRule: "missing_document", blocking: true },
    { id: "i881-family-relationship-evidence", title: "Evidence of your family relationships, such as marriage and birth certificates for your spouse and children, and evidence of their citizenship or immigration status", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-881", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i881-court-police-records", title: "Certified court dispositions and police records for each arrest, charge, or conviction", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-881", condition: "Only if you have ever been arrested, charged, or convicted", auditRule: "missing_document", blocking: true },
    { id: "i881-tax-returns", title: "Copies of your federal income tax returns for the years of the required presence period, or an explanation of why you were not required to file", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-881", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I905_TEMPLATE: FormChecklistTemplate = {
  id: "i905",
  name: "I-905 Application for Authorization to Issue Certification for Health Care Workers",
  formsIncluded: ["I-905"],
  summary:
    "An organization authorized to employ health care workers files this application for authorization to issue certificates for health care workers under INA section 212(a)(5)(C); it is filed by the organization, never by an individual worker.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-905",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-905 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i905-standards-statement", title: "The organization's statement describing how it meets the standards for an authorized credentialing organization, including its evaluation methodology and how it verifies education, training, and licensure", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-905", auditRule: "incomplete_form_section", blocking: true },
    { id: "i905-duplicate-copy", title: "A duplicate copy of the completed application and all supporting documentation, as the instructions require the filing in duplicate", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-905", auditRule: "missing_document", blocking: true },
    { id: "i905-signature", title: "The signature of the organization's authorized official on the application — an unsigned application is rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-905", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I910_TEMPLATE: FormChecklistTemplate = {
  id: "i910",
  name: "I-910 Application for Civil Surgeon Designation",
  formsIncluded: ["I-910"],
  summary:
    "A person who wants to become a designated civil surgeon, or a civil surgeon seeking redesignation, files this application with USCIS; the evidence is the physician's own professional credentials, assembled clerically only.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-910",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-910 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i910-medical-license-copy", title: "A copy of your current, unrestricted license to practice medicine in the state where you will perform immigration medical examinations", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-910", auditRule: "missing_document", blocking: true },
    { id: "i910-medical-degree-evidence", title: "Evidence of your medical degree, such as a copy of your diploma or transcripts from your medical school", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-910", auditRule: "missing_document", blocking: true },
    { id: "i910-professional-experience-evidence", title: "Evidence of at least four years of professional experience as a licensed physician, such as employer letters or a curriculum vitae documenting your practice history", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-910", auditRule: "missing_document", blocking: true },
    { id: "i910-legal-status-evidence", title: "Evidence that you are a U.S. citizen or lawful permanent resident, such as a copy of your birth certificate, Certificate of Naturalization, or Permanent Resident Card", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-910", auditRule: "missing_document", blocking: true },
    { id: "i910-office-information", title: "The information about the medical practice location where immigration medical examinations will be performed, including the office address and contact information requested on the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-910", auditRule: "incomplete_form_section", blocking: true },
    { id: "i910-signature", title: "Your signature on the application — an unsigned Form I-910 is rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-910", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I929_TEMPLATE: FormChecklistTemplate = {
  id: "i929",
  name: "I-929 Petition for Qualifying Family Member of a U-1 Nonimmigrant",
  formsIncluded: ["I-929"],
  summary:
    "The petitioner for a qualifying family member of a U nonimmigrant files this petition so the family member can obtain U nonimmigrant status; the core evidence includes the family member's own signed statement and the hardship showing, assembled clerically only.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-929",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-929 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i929-relationship-evidence", title: "Evidence of the qualifying relationship between the U nonimmigrant petitioner and the family member, such as a marriage certificate or birth certificate", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-929", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i929-petitioner-u-status-evidence", title: "Evidence of the petitioner's U nonimmigrant status, such as a copy of the approval notice for Form I-918 or the petitioner's U visa", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-929", auditRule: "missing_document", blocking: true },
    { id: "i929-family-member-passport-copy", title: "A copy of the family member's passport or other travel or identity document", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-929", auditRule: "missing_document", blocking: true },
    { id: "i929-hardship-evidence", title: "Evidence that the family member would suffer extreme hardship if not admitted, or that the petitioner would suffer extreme hardship if the family member is not admitted, including medical, financial, and country-condition records", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-929", condition: "Only if the petition rests on an extreme hardship showing", auditRule: "missing_document", blocking: true },
    { id: "i929-family-member-signed-statement", title: "The family member's own signed statement of the facts supporting the petition — written in the family member's own words; a preparer may only transcribe what they say", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "I-929", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  clericalOnly: true,
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I941_TEMPLATE: FormChecklistTemplate = {
  id: "i941",
  name: "I-941 Application for Entrepreneur Parole",
  formsIncluded: ["I-941"],
  summary:
    "An entrepreneur whom USCIS has granted parole under the International Entrepreneur Rule files this application to extend the period of authorized stay (re-parole) or to document changed employment circumstances with the start-up entity.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-941",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-941 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i941-startup-ownership-evidence", title: "Evidence that you own at least the required ownership stake in the start-up entity, such as capitalization records, stock certificates, or operating agreements showing your ownership percentage", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-central-active-role-evidence", title: "Evidence that you have a central and active role in the start-up entity, such as an employment agreement, organizational charts, or a statement of your duties and responsibilities", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-investment-evidence", title: "Evidence of the qualifying investment the start-up entity received from established U.S. investors, such as investment agreements, wire records, or investor letters showing the amounts and dates", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-government-funding-evidence", title: "Evidence of qualifying grants or awards the start-up entity received from federal, state, or local government entities, such as award letters showing the amounts and dates", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-941", condition: "Only if the entity's qualification rests in part on government grants or awards", auditRule: "missing_document", blocking: false },
    { id: "i941-revenue-job-creation-evidence", title: "Evidence of the start-up entity's substantial revenue growth and job creation since the initial grant of parole, such as audited or reviewed financial statements, payroll records, and tax filings", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-941", condition: "Only if you are applying for re-parole", auditRule: "missing_document", blocking: true },
    { id: "i941-passport-copy", title: "A copy of your passport, including the biographic page and any U.S. visa and admission stamps", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-i94-copy", title: "A copy of your Form I-94, Arrival-Departure Record, showing your admission on entrepreneur parole", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-passport-photographs", title: "Two identical color passport-style photographs of yourself taken within 30 days of filing Form I-941", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-941", auditRule: "missing_document", blocking: true },
    { id: "i941-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-941", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I945_TEMPLATE: FormChecklistTemplate = {
  id: "i945",
  name: "I-945 Public Charge Bond",
  formsIncluded: ["I-945"],
  summary:
    "A person whom USCIS has directed to post a public charge bond submits the bond on this form; the bond amount and the USCIS invitation control the filing, and a preparer only assembles what USCIS directed.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-945",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the amount payable is the public charge bond amount USCIS sets in the notice directing the bond — it is not a standard filing fee and is TO BE CONFIRMED from that notice.",
  checklist: [
    { id: "i945-uscis-invitation-copy", title: "A copy of the USCIS notice or letter directing you to post a public charge bond on Form I-945 and stating the bond amount", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-945", auditRule: "missing_document", blocking: true },
    { id: "i945-bond-amount-payment", title: "Payment or security for the full bond amount USCIS directed, in the form the USCIS notice instructs — a cash deposit or a surety bond from a company certified by the U.S. Department of the Treasury", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-945", auditRule: "missing_document", blocking: true },
    { id: "i945-surety-power-of-attorney", title: "The surety company's power of attorney authorizing its agent to execute the bond", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-945", condition: "Only if the bond is posted through a surety company", auditRule: "missing_document", blocking: true },
    { id: "i945-obligor-information", title: "The obligor's complete identifying information requested on the form, including full legal name, address, and taxpayer identification information", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-945", auditRule: "incomplete_form_section", blocking: true },
    { id: "i945-signatures", title: "The signatures of the obligor and, where a surety is used, the surety's authorized agent, executed exactly as the form directs", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-945", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I956_TEMPLATE: FormChecklistTemplate = {
  id: "i956",
  name: "I-956 Application for Regional Center Designation",
  formsIncluded: ["I-956"],
  summary:
    "An entity applies for USCIS designation as an EB-5 regional center, or to amend an approved regional center, so it can pool investor capital and promote economic growth in a defined geographic area.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-956",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-956 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i956-geographic-area-map", title: "A map or other illustration of the geographic components comprising the regional center's defined, contiguous, and limited geographic area, including a list of those geographic components", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-substantive-economic-impact-evidence", title: "Evidence the pooled investment will have a substantive economic impact on the proposed geographic area, including reasonable predictions supported by economically and statistically valid and transparent forecasting tools covering the amount of investment to be pooled, the kinds of commercial enterprises to receive it, the jobs to be created directly or indirectly, and other positive economic effects", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-market-analysis", title: "A general market analysis of the proposed job-creating activities, with an explanation of how the proposed project activities are likely to promote economic growth and create jobs", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-promotional-activities-description", title: "A description of the promotional efforts taken and planned to recruit regional center investors, including any planned use of social media and web-based communications tools and any engagement of direct or third-party promoters", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-ownership-and-management-statement", title: "A detailed statement of the direct and indirect ownership and management of the regional center, including biographies for management, officers, directors, and any person with similar responsibilities", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-relevant-experience-and-expertise", title: "A description of the relevant experience and expertise of the persons involved with the regional center demonstrating the likelihood of the regional center's success in creating jobs and increasing capital investment", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-compliance-and-oversight-policies", title: "A written description of the specific policies and procedures reasonably designed to ensure legal compliance and to monitor and oversee associated new commercial enterprises and job-creating entities, including documentation of internal-controls programs with regular project reviews and examination of financial records and any planned independent reviews by local third-party accountants or auditors", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-form-i-956h-persons-involved", title: "A completed Supplement Form I-956H, Bona Fides of Persons Involved with Regional Center Program, attached for each person involved with the regional center (for an amendment adding new persons, only for the persons being added)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956", auditRule: "missing_document", blocking: true },
    { id: "i956-english-translation-certification", title: "A full English translation of any foreign-language document, with the translator's signed certification that the translation is complete and accurate and that they are competent to translate, including their signature, printed name, signature date, and contact information", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-956", condition: "Only if any submitted document contains information in a foreign language", auditRule: "untranslated_foreign_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I956F_TEMPLATE: FormChecklistTemplate = {
  id: "i956f",
  name: "I-956F Application for Approval of an Investment in a Commercial Enterprise",
  formsIncluded: ["I-956F"],
  summary:
    "A designated regional center applies for USCIS approval of a specific project or investment offering through one associated new commercial enterprise, or to amend a previously approved Form I-956F.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-956F",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-956F fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i956f-nce-formation-documents", title: "Complete NCE formation documents, such as articles of incorporation, organization, or association, or a certificate of merger or consolidation, together with all amendments to those documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-nce-organizational-documents", title: "Complete copies of all other NCE organizational documents, such as a partnership agreement, operating agreement, or bylaws, together with all amendments to those documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-certificates-of-authority-to-do-business", title: "Certificates evidencing the NCE's authority to do business in the state, municipality, or other applicable jurisdiction of the United States where the NCE is principally doing business", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-comprehensive-business-plan", title: "A comprehensive business plan for the specific capital investment project", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-economic-impact-analysis", title: "An economic impact analysis estimating job creation from the job-creating activity, showing the project will create full-time employment for not fewer than 10 qualifying employees per regional center investor within the timeline in the business plan, based on an economically and statistically valid and transparent methodology with reproducible outputs and fully explained inputs and adjustments, with at least one direct job per investor", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-investor-and-regional-center-agreements", title: "Copies of any agreements between any investor in the offering and the regional center or its related entities, or between the regional center and its related entities, relating to the transfer of capital in the project application, including offering memoranda, subscription agreements, escrow agreements, organizational documents, term sheets, side letters, documentation of oral agreements, and any marketing materials used or to be used in connection with the offering", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-form-i-956h-persons-involved", title: "A Form I-956H for any person involved with the new commercial enterprise or the job-creating entity", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-fund-administration-account-evidence", title: "Documentation showing the NCE and/or affiliated job-creating entity has established a separate account and retained a fund administrator, including bank statements for the separate account(s) required to be established", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-project-descriptions-and-disclosures", title: "A description, if not already addressed in other submitted evidence, of the biographies of management, officers, and directors of the NCE and job-creating entity(ies); the risks associated with the NCE and job-creating entity(ies); any investment and offering documents provided to potential investors; any documents related to the offering filed with the SEC under the Securities Act of 1933 or with a state securities regulator; conflicts of interest among the regional center, NCE, job-creating entity(ies), and their attorneys, owners, officers, managers, and directors; and pending investigations, litigation, bankruptcy, or adverse judgments or bankruptcy orders from the most recent 10-year period involving those entities or persons", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", auditRule: "missing_document", blocking: true },
    { id: "i956f-rural-area-map", title: "A map of the area where the NCE will principally be doing business, with population counts establishing it is outside any metropolitan statistical area designated by the Office of Management and Budget and outside the boundary of any city or town with a population of 20,000 or more based on the most recent decennial census", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", condition: "Only if the commercial enterprise identified in the Form I-956F will principally be doing business in a rural area", auditRule: "missing_document", blocking: false },
    { id: "i956f-high-unemployment-area-evidence", title: "A list of the census tracts used in the calculation, the unemployment statistics for the proposed area, the method by which the statistics were obtained and the national unemployment rate used, and the calculation showing the area is experiencing a weighted unemployment rate of at least 150 percent of the national average", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", condition: "Only if the commercial enterprise identified in the Form I-956F will principally be doing business in a high unemployment area", auditRule: "missing_document", blocking: false },
    { id: "i956f-infrastructure-project-contract", title: "Evidence of a contract with a Federal, State, local, or Tribal agency or authority to provide EB-5 investment capital to a public works project", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956F", condition: "Only if the commercial enterprise identified in the Form I-956F will principally be doing business in an infrastructure project", auditRule: "missing_document", blocking: false },
    { id: "i956f-english-translation-certification", title: "A full English translation of any foreign-language document, with the translator's signed certification that the translation is complete and accurate and that they are competent to translate, including their signature, printed name, signature date, and contact information", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-956F", condition: "Only if any submitted document contains information in a foreign language", auditRule: "untranslated_foreign_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I956G_TEMPLATE: FormChecklistTemplate = {
  id: "i956g",
  name: "I-956G Regional Center Annual Statement",
  formsIncluded: ["I-956G"],
  summary:
    "An approved regional center files this annual statement each Federal fiscal year to provide information, certifications, and evidence supporting its continued eligibility for regional center designation.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-956G",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-956G fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i956g-accounting-of-investor-capital-evidence", title: "Evidence supporting an accounting of all alien investor capital invested in the regional center and its associated new commercial enterprises and job-creating entities, such as an annual financial statement or bank statements", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-litigation-bankruptcy-documentation", title: "Documentation describing all pending material litigation or bankruptcy proceedings involving the regional center, new commercial enterprise, or affiliated job-creating entity", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", condition: "Only if the regional center, new commercial enterprise, or affiliated job-creating entity is the subject of pending material litigation or bankruptcy proceedings", auditRule: "missing_document", blocking: true },
    { id: "i956g-resolved-litigation-bankruptcy-documentation", title: "Documentation describing all material litigation or bankruptcy proceedings involving the regional center, new commercial enterprise, or affiliated job-creating entity that were resolved during the preceding fiscal year", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", condition: "Only if material litigation or bankruptcy proceedings were resolved during the preceding fiscal year", auditRule: "missing_document", blocking: false },
    { id: "i956g-attachment-1-per-nce", title: "Completed Attachment 1, Information About Each New Commercial Enterprise and Capital Investment Project, for each sponsored new commercial enterprise and capital investment project with active EB-5 investors in the reporting period", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-956G", auditRule: "incomplete_form_section", blocking: true },
    { id: "i956g-nce-investor-list", title: "A list, for each new commercial enterprise, of all regional center investors who have committed capital to that enterprise and the job-creating entities to which that capital was provided", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-nce-capital-accounting-use-and-commitment-evidence", title: "Evidence, such as an annual financial statement or bank statements, supporting an accounting of the aggregate capital invested in each new commercial enterprise and job-creating entity, describing how the capital is being used to execute each capital investment project, and showing 100 percent of the capital has been committed to each project", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-project-progress-evidence", title: "Detailed evidence of progress toward completion of each capital investment project, such as evidence of expenditures, photographic evidence of construction, news articles, affidavits from persons with first-hand knowledge, or copies of permits or certificates of occupancy", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-fees-statement-and-accounting", title: "A statement describing the amount and purpose of the fees, and an accounting, which may be supported by an annual financial statement or bank statements, of all fees collected from regional center investors by the regional center, new commercial enterprise, affiliated job-creating entity, affiliated securities issuer, or any promoter, finder, broker-dealer, or other employed entity", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-job-creation-accounting", title: "An accounting of the aggregate direct jobs created or preserved, which may include a summary update to the economic impact analysis", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-separate-account-bank-statements", title: "Bank statements supporting the establishment of separate accounts for the deposit and maintenance of all capital investment from alien investors for the offering and project undertaken by the new commercial enterprise and/or described in Form I-956F", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956G", auditRule: "missing_document", blocking: true },
    { id: "i956g-material-changes-to-i-956f-documents", title: "Documentation of material changes made during the preceding fiscal year to the documents submitted with the associated Form I-956F, including any documentation or disclosures referred to in INA section 203(b)(5)(F)(i)(IV)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "USCIS Notices", formCode: "I-956G", condition: "Only if there were material changes during the preceding fiscal year to the new commercial enterprise's offering or Form I-956F documents", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I956H_TEMPLATE: FormChecklistTemplate = {
  id: "i956h",
  name: "I-956H Bona Fides of Persons Involved with Regional Center Program",
  formsIncluded: ["I-956H"],
  summary:
    "Each person in a position of substantive authority over a regional center, new commercial enterprise, or affiliated job-creating entity files this form to attest to their eligibility to be involved with the EB-5 entity.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-956H",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-956H fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i956h-us-citizenship-evidence", title: "Evidence of U.S. citizenship, such as a copy of a valid U.S. passport, U.S. birth certificate, or Certificate of Naturalization", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-956H", condition: "Only if the person involved is a U.S. citizen", auditRule: "missing_document", blocking: true },
    { id: "i956h-permanent-resident-card", title: "A copy of the front and back of the person's Permanent Resident Card", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956H", condition: "Only if the person involved is a lawful permanent resident", auditRule: "missing_document", blocking: true },
    { id: "i956h-biographic-and-passport-information", title: "The person's full legal name including aliases, maiden name and nicknames, date and country of birth, current and relinquished countries of citizenship or nationality, passport numbers for each such country, A-Number if any, and U.S. Social Security number if any, in Part 3 of the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956H", condition: "Only if the person involved is an individual", auditRule: "incomplete_form_section", blocking: true },
    { id: "i956h-organizational-information", title: "The organization's name, date established, U.S. state or territory where established, and Federal Employer Identification Number, in Part 3 of the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-956H", condition: "Only if the person involved is an organization", auditRule: "incomplete_form_section", blocking: true },
    { id: "i956h-bona-fides-yes-explanation-and-documentation", title: "An explanation in Part 8, Additional Information, with all relevant documentation showing why the person was arrested, cited, detained, or charged and the outcome or disposition, for each bona fides question answered \"Yes.\"", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "I-956H", condition: "Only if the person answers \"Yes\" to any of the bona fides questions in the form (Items 1-13)", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I956K_TEMPLATE: FormChecklistTemplate = {
  id: "i956k",
  name: "I-956K Registration for Direct and Third-Party Promoters",
  formsIncluded: ["I-956K"],
  summary:
    "Each person acting as a direct or third-party promoter, including a migration agent, of a regional center, new commercial enterprise, affiliated job-creating entity, or securities issuer registers with USCIS on this form before promoting an EB-5 offering.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — I-956K",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the I-956K fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "i956k-individual-id-and-passports", title: "A copy of a valid government-issued identification card and copies of all passports of the individual promoter", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-956K", condition: "Only if the registrant is an individual", auditRule: "missing_document", blocking: true },
    { id: "i956k-organization-formation-documents", title: "A copy of the organization's current formation documents, along with any other filings under which the organization is authorized to do business, such as foreign entity registration documents and fictitious business name statements", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "I-956K", condition: "Only if the registrant is an organization", auditRule: "missing_document", blocking: true },
    { id: "i956k-social-media-and-web-tools-information", title: "Information on any social media platforms and web-based communications tools used to advertise, promote, sell, market, or communicate EB-5 visa program information to prospective regional center investors", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "I-956K", auditRule: "missing_document", blocking: false },
    { id: "i956k-written-agreement-copy", title: "A copy of each written agreement required by INA section 203(b)(5)(K)(iii) with a regional center, new commercial enterprise, or affiliated job-creating entity on whose behalf the promoter is operating", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956K", auditRule: "missing_document", blocking: true },
    { id: "i956k-written-agreement-table", title: "For each written agreement for active or planned promotional activities, the agreement title, date executed or amended, its parties, whether the entity is a regional center, new commercial enterprise, job-creating entity, or issuer of securities, and the relevant regional center and new commercial enterprise identification numbers if available, in Part 3, Item Number 2", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-956K", auditRule: "incomplete_form_section", blocking: true },
    { id: "i956k-employee-subagent-agreement-reference", title: "A reference to the employing or primary promoter's own Form I-956K filing and its relevant written agreements, plus a description and copy of any written agreement the registrant personally entered into with the primary promoter and/or the regional center, new commercial enterprise, and affiliated job-creating entity", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "I-956K", condition: "Only if the registrant is an employee of a promoter, or a subagent or other person engaged by a primary promoter, whose promoter has already submitted its own Form I-956K with copies of the relevant written agreements", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const N300_TEMPLATE: FormChecklistTemplate = {
  id: "n300",
  name: "N-300 Application to File Declaration of Intention",
  formsIncluded: ["N-300"],
  summary:
    "A lawful permanent resident over 18 who is residing in the United States files this form to declare an intention to become a U.S. citizen, which is not required for naturalization but may be required by some states for certain occupations, professions, or licenses.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-300",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the N-300 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "n300-permanent-resident-card-copy", title: "Submit a copy of the front and back of your Form I-551, Permanent Resident Card, or other evidence that you are a lawful permanent resident", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-300", auditRule: "missing_document", blocking: true },
    { id: "n300-passport-photographs", title: "Submit two identical color passport-style photographs of yourself taken within 30 days of filing Form N-300", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-300", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const N426_TEMPLATE: FormChecklistTemplate = {
  id: "n426",
  name: "N-426 Request for Certification of Military or Naval Service",
  formsIncluded: ["N-426"],
  summary:
    "A service member applying for naturalization under INA section 328 or 329 uses this form to have an authorized official of their military branch certify their honorable military or naval service.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-426",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form N-426 Instructions state there is no filing fee for Form N-426.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (N-426 itself has no filing fee).",
  checklist: [
    { id: "n426-certified-form", title: "Submit Form N-426 completed and signed by you in Parts 1–2, including your enlistment information and periods of military service, and completed, attested, and signed by an authorized certifying official in Parts 3–4, filed with Form N-400", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-426", condition: "Only if you are currently serving in the U.S. Armed Forces and applying for naturalization under INA section 328 or 329", auditRule: "incomplete_form_section", blocking: true },
    { id: "n426-discharge-document", title: "Submit a copy of Form DD-214, Certificate of Release or Discharge from Active Duty, or NGB Form 22, National Guard Report of Separation and Record of Service, or an equivalent discharge document for all periods of service, with Form N-400 instead of Form N-426", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-426", condition: "Only if you previously served in the U.S. Armed Forces and are no longer serving", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const N470_TEMPLATE: FormChecklistTemplate = {
  id: "n470",
  name: "N-470 Application to Preserve Residence for Naturalization Purposes",
  formsIncluded: ["N-470"],
  summary:
    "A lawful permanent resident who must leave the United States for one year or longer for qualifying employment files this form to preserve continuous residence for naturalization purposes.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-470",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the N-470 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "n470-employer-affidavit", title: "Submit a letter or affidavit from the appropriate officer of the U.S. Government department or agency, American research institution, American firm or corporation or its subsidiary, public international organization, or religious denomination or interdenominational mission organization that employs you, stating the official's title and organization, the nature of the business or organization, and, for an American firm or subsidiary, whether it is an American firm or corporation engaged in the development of U.S. foreign trade and commerce or a subsidiary of one", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Financial/Tax", formCode: "N-470", auditRule: "missing_document", blocking: true },
    { id: "n470-permanent-resident-card-copy", title: "Attach a copy showing the front and back of your Form I-551, Permanent Resident Card", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-470", auditRule: "missing_document", blocking: true },
    { id: "n470-all-passports-copy", title: "Submit a complete copy of all passports in your possession, expired or unexpired, issued to you since your admission as a permanent resident to the United States, as proof of your residence and travel since admission", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-470", auditRule: "missing_document", blocking: true },
    { id: "n470-name-change-or-birth-date-evidence", title: "Submit copies of legal evidence of a name change or of your date of birth", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-470", condition: "Only if your legal name or date of birth differs from the name or date of birth shown on your Permanent Resident Card or other filing records", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const N600K_TEMPLATE: FormChecklistTemplate = {
  id: "n600k",
  name: "N-600K Application for Citizenship and Issuance of Certificate Under Section 322",
  formsIncluded: ["N-600K"],
  summary:
    "A U.S. citizen parent files this form for a child who regularly resides outside the United States to obtain U.S. citizenship and a Certificate of Citizenship for the child under INA section 322.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-600K",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the N-600K fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "n600k-child-photographs", title: "Submit two identical color passport-style photographs of the child taken within 30 days of filing this application", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600K", auditRule: "missing_document", blocking: true },
    { id: "n600k-child-birth-certificate", title: "Submit the child's birth certificate or record, issued and certified by a civil authority in the country of birth", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-600K", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600k-parent-birth-certificate", title: "Submit the U.S. citizen parent's birth certificate or record", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-600K", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "n600k-parent-citizenship-proof", title: "Submit proof of U.S. citizenship for the qualifying U.S. citizen parent, such as a birth certificate, Certificate of Naturalization, Certificate of Citizenship, Consular Report of Birth Abroad, or valid unexpired U.S. passport", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-600K", auditRule: "missing_document", blocking: true },
    { id: "n600k-physical-presence-proof", title: "Submit proof that the U.S. citizen parent was physically present in the United States for periods totaling at least five years, at least two of which were after age 14, such as school, employment, tax, or military records covering those periods", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "N-600K", auditRule: "missing_document", blocking: true },
    { id: "n600k-grandparent-presence-and-citizenship-proof", title: "Submit proof of the U.S. citizen grandparent's U.S. citizenship and of the grandparent's physical presence in the United States for periods totaling at least five years, at least two of which were after age 14", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-600K", condition: "Only if the U.S. citizen parent does not meet the five-year physical presence requirement and citizenship is claimed through the U.S. citizen grandparent", auditRule: "missing_document", blocking: true },
    { id: "n600k-physical-custody-proof", title: "Submit proof that the child resides in the physical custody of the U.S. citizen parent", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", auditRule: "missing_document", blocking: true },
    { id: "n600k-legal-custody-proof", title: "Submit proof of legal custody of the child by the U.S. citizen parent", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the child's parents are divorced or legally separated, or the child is adopted", auditRule: "missing_document", blocking: true },
    { id: "n600k-lawful-admission-evidence", title: "Provide Form I-94, Arrival-Departure Record, if available, at the time of interview as evidence of the child's lawful admission to the United States and maintenance of lawful status, including the I-94 number and the date the authorized period of stay expires or expired", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "N-600K", condition: "Only if the child is not an eligible child of a member of the U.S. Armed Forces", auditRule: "missing_document", blocking: true },
    { id: "n600k-parent-marriage-certificate", title: "Submit the U.S. citizen parent's marriage certificate or certificates", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the U.S. citizen parent is or was married", auditRule: "untranslated_foreign_document", blocking: false },
    { id: "n600k-prior-marriage-termination-evidence", title: "Submit evidence that the U.S. citizen parent terminated any prior marriage, such as a divorce decree or a death certificate for a former spouse", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the U.S. citizen parent had a prior marriage", auditRule: "missing_document", blocking: false },
    { id: "n600k-legitimation-proof", title: "Submit proof of legitimation of the child under the laws of the child's or the father's place of residence or domicile", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the child was born out of wedlock and citizenship is claimed based on the U.S. citizenship of the father", auditRule: "missing_document", blocking: false },
    { id: "n600k-legal-guardianship-evidence", title: "Submit certified evidence of legal guardianship issued by the legal authority of the guardian's residence or domicile", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the application is filed by a U.S. citizen legal guardian, including in lieu of a deceased U.S. citizen parent", auditRule: "missing_document", blocking: false },
    { id: "n600k-adoption-approval-and-custody-evidence", title: "Submit a copy of the Form I-600 or Form I-800 approval notice and supporting documentation (except the home study), or evidence the child was adopted before the 16th birthday (or 18th birthday if the sibling exception applies) and the U.S. citizen parent complied with the two-year legal custody and joint residence requirement", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the child is adopted", auditRule: "missing_document", blocking: false },
    { id: "n600k-adoption-decree", title: "Submit a copy of the full, final adoption decree for the child", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-600K", condition: "Only if the child is adopted", auditRule: "untranslated_foreign_document", blocking: false },
    { id: "n600k-legal-name-change-evidence", title: "Submit evidence of all legal name changes for the child, the U.S. citizen parent, the U.S. citizen grandparent, or the U.S. citizen legal guardian", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-600K", condition: "Only if the child, parent, grandparent, or legal guardian has legally changed their name", auditRule: "missing_document", blocking: false },
    { id: "n600k-unavailable-document-secondary-evidence", title: "Submit an explanation and secondary evidence for any requested document that is unavailable", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Identity", formCode: "N-600K", condition: "Only if a document requested in the instructions is unavailable", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const N644_TEMPLATE: FormChecklistTemplate = {
  id: "n644",
  name: "N-644 Application for Posthumous Citizenship",
  formsIncluded: ["N-644"],
  summary:
    "The next of kin or representative of a noncitizen service member who died as a result of injury or disease incurred on active duty during a designated period of hostilities files this form, within two years of the death, to obtain posthumous U.S. citizenship for the decedent.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — N-644",
      amountCents: 0,
      locked: true,
      note: "$0 — the Form N-644 Instructions state there is no filing fee for Form N-644.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (N-644 itself has no filing fee).",
  checklist: [
    { id: "n644-next-of-kin-authorization-affidavits", title: "Submit authorization documents in the form of an affidavit from each living next of kin above you in the order of succession (spouse; father/mother; son/daughter; brother/sister), stating the affiant's name, address, and relationship to the decedent and authorizing you to apply for posthumous U.S. citizenship on behalf of the decedent", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "N-644", condition: "Only if you are not the spouse of the decedent or the executor or administrator of the decedent's estate", auditRule: "missing_document", blocking: true },
    { id: "n644-letter-of-appointment", title: "Submit a certified copy of your letter of appointment as the executor or administrator of the decedent's estate, or as the guardian, conservator, or committee of the decedent's next of kin", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "N-644", condition: "Only if you file as the decedent's representative in category (e) or (f) of the \"Who May File Form N-644?\" section", auditRule: "missing_document", blocking: true },
    { id: "n644-va-organization-recognition-evidence", title: "Submit evidence of recognition of your organization by the Department of Veterans Affairs", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "N-644", condition: "Only if you file as an organization in group (g) of the \"Who May File Form N-644?\" section", auditRule: "missing_document", blocking: true },
    { id: "n644-dd214", title: "Submit a legible copy of Form DD-214, Certificate of Release or Discharge from Active Duty, for the decedent, to facilitate certification of the decedent's military service", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "N-644", condition: "Only if Form DD-214 is available", auditRule: "missing_document", blocking: false },
    { id: "n644-death-certificate-dd1300", title: "Submit a legible copy of Form DD Form 1300, Report of Casualty/Military Death Certificate, or any other military or state issued certificate of the decedent's death, to facilitate certification of the decedent's service-connected death", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Medical/Police", formCode: "N-644", condition: "Only if Form DD Form 1300 or another military or state issued certificate of the decedent's death is available", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const EOIR29_TEMPLATE: FormChecklistTemplate = {
  id: "eoir29",
  name: "EOIR-29 Notice of Appeal to the Board of Immigration Appeals",
  formsIncluded: ["EOIR-29"],
  summary:
    "The alien, the alien's attorney or representative, or a dissatisfied respondent in a bond case files this notice to appeal an immigration judge's decision to the Board of Immigration Appeals, serving a copy on the DHS Office of the Principal Legal Advisor and filing it with the Board within 30 calendar days of service of the decision.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — EOIR-29",
      amountCents: null,
      locked: false,
      note: "$1,060 per Form G-1055 (edition 10/16/26) and 8 CFR 1103.7 — TO BE CONFIRMED. Confirm at uscis.gov/fees before paying. The figure printed on the form itself is not the current figure.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the EOIR-29 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "eoir29-alien-identification", title: "The alien's full name exactly as it appears in the proceedings, the A-Number, the immigration court that heard the case, and the type of proceedings (removal, deportation, exclusion, bond, or other), in Part 1 of the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", auditRule: "incomplete_form_section", blocking: true },
    { id: "eoir29-decision-being-appealed", title: "The date and a description of the immigration judge's decision being appealed, identifying whether the appeal challenges a decision on removability, a decision on an application for relief, or another decision", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", auditRule: "incomplete_form_section", blocking: true },
    { id: "eoir29-brief-statement-of-reasons", title: "A specific statement of the facts and law relied on for the appeal — vague statements such as \"the decision is wrong\" or \"the decision is against the weight of the evidence\" are not sufficient", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", auditRule: "incomplete_form_section", blocking: true },
    { id: "eoir29-oral-argument-election", title: "Your election on the form whether you request oral argument before the Board of Immigration Appeals", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", auditRule: "incomplete_form_section", blocking: true },
    { id: "eoir29-attorney-appearance-eoir28", title: "Form EOIR-28, Notice of Entry of Appearance as Attorney or Representative Before the Board of Immigration Appeals, filed with this appeal", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", condition: "Only if an attorney or accredited representative files this appeal for you", auditRule: "missing_document", blocking: true },
    { id: "eoir29-certificate-of-service-opla", title: "A completed certificate of service showing a copy of this notice of appeal was served on the DHS Office of the Principal Legal Advisor for the immigration court location where the case was heard", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", auditRule: "missing_document", blocking: true },
    { id: "eoir29-bond-appeal-statement", title: "A brief statement of the reasons for the bond appeal, attached to the form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", condition: "Only if this appeal challenges a bond decision", auditRule: "missing_document", blocking: true },
    { id: "eoir29-bond-i352-contract-copy", title: "A copy of the bond contract, Form I-352, Immigration Bond", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "EOIR-29", condition: "Only if this appeal challenges a bond decision", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I9_TEMPLATE: FormChecklistTemplate = {
  id: "i9",
  name: "I-9 Employment Eligibility Verification",
  formsIncluded: ["I-9"],
  summary:
    "Every U.S. employer completes this form for each person hired for employment in the United States, verifying the employee's identity and employment authorization; the completed form is kept in the employer's own files and is never filed with USCIS.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — I-9",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form I-9; the form is kept by the employer and is not filed with USCIS.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-9 itself has no filing fee).",
  checklist: [
    { id: "i9-section-1-employee-information", title: "Section 1, completed and signed by the employee on or before the first day of employment: full legal name, other legal names used, current address, date of birth, and the attestation of citizenship or immigration status", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", auditRule: "incomplete_form_section", blocking: true },
    { id: "i9-list-a-document", title: "An unexpired List A document the employee presents in person, establishing both identity and employment authorization, such as a U.S. passport, a Permanent Resident Card (Form I-551), or an Employment Authorization Document (Form I-766)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", condition: "Only if the employee presents a List A document", auditRule: "missing_document", blocking: true },
    { id: "i9-list-b-document", title: "An unexpired List B document the employee presents in person, establishing identity, such as a state driver's license or identification card or a school identification card with a photograph", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", condition: "Only if the employee presents a List B document together with a List C document", auditRule: "missing_document", blocking: true },
    { id: "i9-list-c-document", title: "An unexpired List C document the employee presents in person, establishing employment authorization, such as an unrestricted Social Security card, a U.S. birth certificate, or a Certification of Birth Abroad (Form FS-545)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", condition: "Only if the employee presents a List C document together with a List B document", auditRule: "missing_document", blocking: true },
    { id: "i9-section-2-employer-examination", title: "Section 2, completed by the employer after physically examining the employee's original, unexpired document(s) in the employee's presence, recording the document title, issuing authority, document number, and expiration date, and signing the employer attestation within three business days of the first day of employment", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", auditRule: "incomplete_form_section", blocking: true },
    { id: "i9-supplement-b-reverification", title: "Supplement B, completed by the employer when the employee's employment authorization or employment authorization document expires and must be reverified", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-9", condition: "Only if the employee's employment authorization expires and reverification is required", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G28_TEMPLATE: FormChecklistTemplate = {
  id: "g28",
  name: "G-28 Notice of Entry of Appearance (Attorney or Accredited Representative Only)",
  formsIncluded: ["G-28"],
  summary:
    "An attorney or accredited representative enters an appearance before USCIS on this notice; only an attorney or a DOJ-accredited representative may file it — a document preparer may never sign or file this form.",
  prepFeeUsd: null,
  prepFeeNote:
    "No prep fee — Form G-28 may only be filed by an attorney or a DOJ-accredited representative; this platform does not prepare or file it.",
  govFees: [
    {
      label: "USCIS fee — G-28",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form G-28.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-28 itself has no filing fee).",
  checklist: [
    { id: "g28-attorney-eligibility-statement", title: "The attorney's or accredited representative's eligibility statement in Part 1, including bar membership and court of admission for an attorney or the DOJ recognition and accreditation details for an accredited representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-28", auditRule: "incomplete_form_section", blocking: true },
    { id: "g28-client-consent-signature", title: "The client's signed consent to representation and to disclosure of the client's records to the representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-28", auditRule: "incomplete_form_section", blocking: true },
    { id: "g28-representative-signature", title: "The signature of the attorney or accredited representative — a preparer, translator, or other non-representative may not sign this form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-28", auditRule: "incomplete_form_section", blocking: true },
    { id: "g28-matter-identification", title: "Identification of the matter the appearance covers, including the form type, the receipt number, and the client's A-Number where assigned", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-28", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G28I_TEMPLATE: FormChecklistTemplate = {
  id: "g28i",
  name: "G-28I Notice of Entry of Appearance — Matters Outside the United States",
  formsIncluded: ["G-28I"],
  summary:
    "An attorney or accredited representative enters an appearance in a matter before USCIS offices outside the United States on this notice; only an attorney or a DOJ-accredited representative may file it — a document preparer may never sign or file this form.",
  prepFeeUsd: null,
  prepFeeNote:
    "No prep fee — Form G-28I may only be filed by an attorney or a DOJ-accredited representative; this platform does not prepare or file it.",
  govFees: [
    {
      label: "USCIS fee — G-28I",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form G-28I.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-28I itself has no filing fee).",
  checklist: [
    { id: "g28i-representative-eligibility-statement", title: "The attorney's or accredited representative's eligibility statement, including bar membership details for an attorney or DOJ recognition and accreditation details for an accredited representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-28I", auditRule: "incomplete_form_section", blocking: true },
    { id: "g28i-client-consent-signature", title: "The client's signed consent to representation and to disclosure of the client's records to the representative", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-28I", auditRule: "incomplete_form_section", blocking: true },
    { id: "g28i-representative-signature", title: "The signature of the attorney or accredited representative — a preparer, translator, or other non-representative may not sign this form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-28I", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G325A_TEMPLATE: FormChecklistTemplate = {
  id: "g325a",
  name: "G-325A Biographic Information",
  formsIncluded: ["G-325A"],
  summary:
    "A biographic information sheet filed with certain Form I-765 applications, most often by applicants in the (c)(14) deferred action and related categories the instructions name; it carries no fee of its own unless an EAD is requested in Part 3.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $0: this form is included free with the case it belongs to and is never sold on its own.",
  govFees: [
    {
      label: "USCIS fee — G-325A",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form G-325A unless an Employment Authorization Document is requested in Part 3; that request carries its own fee, confirmed on Form G-1055 before paying.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-325A itself has no filing fee).",
  checklist: [
    { id: "g325a-biographic-information", title: "Your complete biographic information in Part 1: full name, other names used, date and place of birth, citizenship, current address, and address history for the period the form asks", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325a-family-information", title: "The information about your parents and spouse requested on the form, including names, dates and places of birth, and current addresses", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Relationship Proof", formCode: "G-325A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325a-employment-history", title: "Your employment history for the period the form asks, including employer names, addresses, occupations, and dates", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-325A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325a-signature", title: "Your signature on Form G-325A — an unsigned form is rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325a-filed-with-i765", title: "The completed Form G-325A filed together with the Form I-765 application it supports, in the category the instructions name", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-325A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325a-english-translations", title: "A full English translation with the translator's signed certification of completeness, accuracy, and competence for any document in a foreign language", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325A", condition: "Only if a submitted document is in a foreign language", auditRule: "untranslated_foreign_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G325R_TEMPLATE: FormChecklistTemplate = {
  id: "g325r",
  name: "G-325R Biographic Information (Registration)",
  formsIncluded: ["G-325R"],
  summary:
    "A noncitizen who must register under INA section 262 and has not already been registered and fingerprinted completes this biographic registration online, in their own USCIS online account; there is no paper form and no instructions PDF.",
  prepFeeUsd: 250,
  prepFeeNote:
    "Prep fee — $250 flat (Prepared With You, one price per form).",
  govFees: [
    {
      label: "USCIS fee — G-325R",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the G-325R fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "g325r-own-uscis-online-account", title: "Your own USCIS online account, created by you — registration is completed online only, and no one may register in an account that is not yours", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325R", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325r-biographic-information-online", title: "The biographic and address information the online registration asks for, including your full name, date and place of birth, citizenship, and current U.S. address", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325R", auditRule: "incomplete_form_section", blocking: true },
    { id: "g325r-biometrics-appointment", title: "Attendance at the biometrics services appointment USCIS schedules after you register, bringing the appointment notice and a government-issued photo identification document", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-325R", condition: "Only if USCIS schedules you for a biometrics appointment", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G845_TEMPLATE: FormChecklistTemplate = {
  id: "g845",
  name: "G-845 Verification Request (Agency Use Only)",
  formsIncluded: ["G-845"],
  summary:
    "A government agency — never the applicant — uses this form to ask USCIS to verify a person's immigration status for a benefit the agency administers, through the SAVE program.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — G-845",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form G-845.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-845 itself has no filing fee).",
  checklist: [
    { id: "g845-agency-request-information", title: "The requesting agency's completed verification request, identifying the benefit sought and the agency case information the form asks for — completed and submitted by the agency, not by the applicant", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-845", auditRule: "incomplete_form_section", blocking: true },
    { id: "g845-applicant-status-documents", title: "Copies of the applicant's immigration status documents as submitted to the agency, such as a Permanent Resident Card, Employment Authorization Document, or Form I-94 — the agency attaches the copies it received; the applicant files nothing with USCIS", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-845", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G884_TEMPLATE: FormChecklistTemplate = {
  id: "g884",
  name: "G-884 Request for Return of Original Documents",
  formsIncluded: ["G-884"],
  summary:
    "A person asks USCIS on this form to return original documents they previously submitted with an application or petition; a preparer only assembles the request — the documents returned are the filer's own originals.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — G-884",
      amountCents: 0,
      locked: true,
      note: "$0 — there is no filing fee for Form G-884.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-884 itself has no filing fee).",
  checklist: [
    { id: "g884-original-documents-identification", title: "A description identifying each original document you ask USCIS to return, including the document type and the application or petition it was submitted with", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-884", auditRule: "incomplete_form_section", blocking: true },
    { id: "g884-receipt-number-information", title: "The receipt number and filing information for the application or petition with which the original documents were submitted", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-884", auditRule: "incomplete_form_section", blocking: true },
    { id: "g884-identity-proof", title: "Proof of your identity, such as a copy of a government-issued photo identification document, so USCIS can match you to the file holding your originals", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-884", auditRule: "missing_document", blocking: true },
    { id: "g884-signature", title: "Your signature on Form G-884 — an unsigned form is rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-884", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1041_TEMPLATE: FormChecklistTemplate = {
  id: "g1041",
  name: "G-1041 Genealogy Index Search Request",
  formsIncluded: ["G-1041"],
  summary:
    "Use this form to request a search of USCIS historical indices to determine whether records exist on a deceased immigrant ancestor and to capture the file number or other identifier of each record found.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — G-1041",
      amountCents: null,
      locked: false,
      note: "$80 paper / $30 online per Form G-1055 (edition 10/16/26) — TO BE CONFIRMED against the current Form G-1055 edition before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the G-1041 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "g1041-immigrant-full-name-and-aliases", title: "The immigrant's full name (last, first, and middle) plus any alias names or variant spellings, as required to begin an index search", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1041", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1041-immigrant-date-and-country-of-birth", title: "The immigrant's date of birth, stated as exact or an estimated year, and the immigrant's country or place of birth", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1041", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1041-documentary-proof-of-death", title: "A copy of documentary proof of death for the immigrant, such as an uncertified death certificate, printed obituary, funeral program, photograph of a gravestone, Bible/church/religious record, U.S. Social Security Death Index individual record, or record of payment of death benefits (copies only, never originals)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "G-1041", condition: "Only if the immigrant's date of birth is less than 100 years before the date of the request", auditRule: "missing_document", blocking: true },
    { id: "g1041-signed-requestor-certification", title: "The requester's signature on Form G-1041, certifying the request and consenting to pay the search costs; USCIS rejects any unsigned form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1041", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1041A_TEMPLATE: FormChecklistTemplate = {
  id: "g1041a",
  name: "G-1041A Genealogy Records Request",
  formsIncluded: ["G-1041A"],
  summary:
    "Use this form to obtain copies of USCIS historical records, identifying each record by the file number or other file identifier found through a prior G-1041 index search.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — G-1041A",
      amountCents: null,
      locked: false,
      note: "$80 paper / $30 online per Form G-1055 (edition 10/16/26) — TO BE CONFIRMED against the current Form G-1055 edition before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the G-1041A fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "g1041a-uscis-file-number-from-index-search", title: "The valid USCIS file number or other file identifier for the historical record requested, such as the file number returned by a Form G-1041 index search, because USCIS cannot retrieve a record without a file number", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-1041A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1041a-immigrant-identifying-information", title: "The immigrant's name and other identifying information matching the record identified by the file number", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1041A", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1041a-documentary-proof-of-death", title: "A copy of documentary proof of death for the immigrant, such as an uncertified death certificate, printed obituary, funeral program, photograph of a gravestone, Bible/church/religious record, U.S. Social Security Death Index individual record, or record of payment of death benefits (copies only, never originals)", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "G-1041A", condition: "Only if the immigrant's date of birth is less than 100 years before the date of the request", auditRule: "missing_document", blocking: true },
    { id: "g1041a-signed-request", title: "The requester's signature on Form G-1041A; USCIS rejects any unsigned form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1041A", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1055_TEMPLATE: FormChecklistTemplate = {
  id: "g1055",
  name: "G-1055 Fee Schedule (Reference)",
  formsIncluded: ["G-1055"],
  summary:
    "Form G-1055 is the USCIS fee schedule itself — a reference document that is not filed — used to verify the correct fee for the immigration form being filed.",
  prepFeeUsd: null,
  prepFeeNote:
    "No prep fee — this is a free USCIS reference document; there is nothing to prepare or sell.",
  govFees: [
    {
      label: "USCIS fee — G-1055",
      amountCents: 0,
      locked: true,
      note: "$0 — Form G-1055 is a free USCIS reference document; it is not filed and carries no fee.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-1055 itself has no filing fee).",
  checklist: [
    { id: "g1055-current-edition-fee-schedule-consulted", title: "The current edition of Form G-1055, Fee Schedule (edition 11/30/26 as read), consulted for the specific form being filed, because each application, petition, or request must be accompanied by the correct fee or it will be rejected", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1055", auditRule: "missing_document", blocking: false },
    { id: "g1055-fee-for-filing-category-including-pub-l-119-21", title: "The fee amount shown in Form G-1055 for that form's filing category, including any additional non-waivable fee required under Pub. L. 119-21, which must be paid by separate payment concurrent with the filing fee where listed", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1055", auditRule: "missing_document", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1145_TEMPLATE: FormChecklistTemplate = {
  id: "g1145",
  name: "G-1145 E-Notification of Application/Petition Acceptance",
  formsIncluded: ["G-1145"],
  summary:
    "Use this form, clipped to the front of a paper filing at a USCIS Lockbox, to request a text message and/or email when USCIS accepts your form.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $0: this form is included free with the case it belongs to and is never sold on its own.",
  govFees: [
    {
      label: "USCIS fee — G-1145",
      amountCents: 0,
      locked: true,
      note: "$0 — Form G-1055 (edition 10/16/26) lists no filing fee for Form G-1145.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-1145 itself has no filing fee).",
  checklist: [
    { id: "g1145-completed-form-clipped-to-front-of-filing", title: "The completed Form G-1145 clipped to the front of the application or petition being filed by paper at a USCIS Lockbox location", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-1145", auditRule: "missing_document", blocking: false },
    { id: "g1145-applicant-name-and-notification-contact", title: "The applicant's name together with the email address and/or mobile telephone number to which USCIS will send the e-notification listing the receipt number and how to obtain case status information", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1145", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1256_TEMPLATE: FormChecklistTemplate = {
  id: "g1256",
  name: "G-1256 Declaration for Interpreted USCIS Interview",
  formsIncluded: ["G-1256"],
  summary:
    "This form documents, at a scheduled domestic USCIS interview, that the interviewee provided an interpreter and is satisfied with the interpreter's ability, and that the interpreter understands the duty to interpret accurately, literally, and fully.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $0: this form is included free with the case it belongs to and is never sold on its own.",
  govFees: [
    {
      label: "USCIS fee — G-1256",
      amountCents: null,
      locked: false,
      note: "TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the G-1256 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "g1256-unsigned-form-brought-to-interview", title: "Form G-1256 brought unsigned to the scheduled domestic interview, because the interviewee and the interpreter must not sign it before the interview and must sign it in the presence of the interviewing officer", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-1256", condition: "Only if the interviewee is bringing an interpreter to a scheduled domestic USCIS interview", auditRule: "missing_document", blocking: true },
    { id: "g1256-interpreter-identification-details", title: "The interpreter's name, address, and telephone number, the languages used by the interpreter, the interviewee's name, A-Number, and native language(s), and whether a copy of the interpreter's identity document is attached, as entered at the top of Form G-1256", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1256", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1256-interviewee-and-interpreter-signatures-in-officer-presence", title: "The Interviewee's Declaration and signature authorizing the interpreter and consenting to the interpreter learning personal information, and the Interpreter's Declaration and signature agreeing to interpret accurately, literally, and fully, both signed in the interviewing officer's presence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1256", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1566_TEMPLATE: FormChecklistTemplate = {
  id: "g1566",
  name: "G-1566 Request for Certificate of Non-Existence",
  formsIncluded: ["G-1566"],
  summary:
    "Use this form to ask USCIS to determine whether specific immigration records for a subject of record exist in its database, and to issue a Certificate of Non-Existence if they do not.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — quoted individually for this form; no locked price is published for it and none is invented here.",
  govFees: [
    {
      label: "USCIS fee — G-1566",
      amountCents: null,
      locked: false,
      note: "$330 paper / $280 online per Form G-1055 (edition 10/16/26) — TO BE CONFIRMED against the current Form G-1055 edition before paying.",
    },
  ],
  govTotalNote:
    "No verified gov total in this template: the G-1566 fee is TO BE CONFIRMED on Form G-1055 / uscis.gov/fees before paying.",
  checklist: [
    { id: "g1566-certificate-type-and-signed-request", title: "Form G-1566 with one certificate type selected in Part 1 (Certificate of Non-Existence of Naturalization, Certificate of Non-Existence of any USCIS records, or Other with an explanation), signed by the requester, because USCIS rejects any unsigned form", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "USCIS Notices", formCode: "G-1566", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1566-subject-names-aliases-and-dates-of-birth", title: "All possible names, aliases, and dates of birth for the subject of the request, as listed in the USCIS \"Did you provide the following?\" checklist for Form G-1566", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1566", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1566-subject-country-of-birth-and-us-mailing-address", title: "The country of birth for the subject of the request and a valid U.S. mailing address for the requester, as listed in the USCIS \"Did you provide the following?\" checklist for Form G-1566", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "G-1566", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1566-proof-of-death", title: "Proof of death for the subject of record, such as a death certificate or obituary", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Medical/Police", formCode: "G-1566", condition: "Only if the subject of record was born less than 100 years ago", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1650_TEMPLATE: FormChecklistTemplate = {
  id: "g1650",
  name: "G-1650 Authorization for ACH Transactions",
  formsIncluded: ["G-1650"],
  summary:
    "Use this form to electronically pay filing fees for a benefit request filed by mail by ACH debit from a U.S. bank account, with USCIS debiting the account directly using the information on the form.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $0: this form is included free with the case it belongs to and is never sold on its own.",
  govFees: [
    {
      label: "USCIS fee — G-1650",
      amountCents: 0,
      locked: true,
      note: "$0 — USCIS states there is no fee for Form G-1650.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-1650 itself has no filing fee).",
  checklist: [
    { id: "g1650-account-holder-name-and-account-selections", title: "The name of the account holder as it appears on the account (the individual for a personal account or the business name for a business account), with exactly one box selected for personal versus business account and exactly one box selected for checking versus savings account", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1650", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1650-routing-number-account-number-and-bank-name", title: "The correct 9-digit routing number and the bank account number for the U.S. bank account, together with the name of the bank (financial institution)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1650", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1650-authorized-fee-amount", title: "The exact dollar amount of the filing fee authorized to be paid with the form, which must not be left blank, with sufficient funds in the account to cover the entire filing fee", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1650", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1650-signed-authorization-placed-on-top-of-filing", title: "The completed and signed Form G-1650 placed on top of the benefit request and supporting documents mailed together to the filing location; the account holder must complete and sign the form even for a third-party payment", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1650", auditRule: "incomplete_form_section", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const G1651_TEMPLATE: FormChecklistTemplate = {
  id: "g1651",
  name: "G-1651 Exemption for Paper Fee Payment",
  formsIncluded: ["G-1651"],
  summary:
    "Use this form to certify an exemption from the electronic payment requirement (effective Oct. 28, 2025) so the filing fee for a mailed benefit request can be paid by a paper-based payment instead.",
  prepFeeUsd: null,
  prepFeeNote:
    "Prep fee — $0: this form is included free with the case it belongs to and is never sold on its own.",
  govFees: [
    {
      label: "USCIS fee — G-1651",
      amountCents: 0,
      locked: true,
      note: "$0 — USCIS states there is no fee to file Form G-1651.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (G-1651 itself has no filing fee).",
  checklist: [
    { id: "g1651-certification-of-exemption-ground", title: "The payer's certification that electronic payment and collection methods are not possible and that one or more listed requirements are met: no access to banking services or electronic payment systems; undue hardship from electronic disbursement as discussed in 31 C.F.R. Part 208; national security or law enforcement reasons for a non-electronic transaction; or other circumstances determined by the Secretary of the Treasury", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1651", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1651-payer-signature", title: "The payer's signature on Form G-1651 in the space provided, because USCIS will reject any unsigned form and the payer requesting the exemption is the person who must complete and sign it", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1651", auditRule: "incomplete_form_section", blocking: true },
    { id: "g1651-paper-payment-instrument-for-correct-fee", title: "The correct fee payment submitted with Form G-1651 on top of the completed benefit request, paid by personal or business check, money order, bank draft, or cashier's check, with any check made payable to \"U.S. Department of Homeland Security,\" showing the exact dollar amount in numerals and spelled out, and dated within the previous 365 days", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "G-1651", auditRule: "missing_document", blocking: true },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

const I912P_TEMPLATE: FormChecklistTemplate = {
  id: "i912p",
  name: "I-912P HHS Poverty Guidelines for Fee Waiver Request (Reference)",
  formsIncluded: ["I-912P"],
  summary:
    "Form I-912P is the HHS Poverty Guidelines reference table for fee waiver requests — a companion to Form I-912 that is not filed — used to check household income against the guidelines when requesting a fee waiver based on limited income, or a reduced fee for Form N-400.",
  prepFeeUsd: null,
  prepFeeNote:
    "No prep fee — this is a free USCIS reference document; there is nothing to prepare or sell.",
  govFees: [
    {
      label: "USCIS fee — I-912P",
      amountCents: 0,
      locked: true,
      note: "$0 — Form I-912P is a free USCIS reference table; it is not filed and carries no fee.",
    },
  ],
  govTotalNote:
    "Locked gov fee in this template: $0 (I-912P itself has no filing fee).",
  checklist: [
    { id: "i912p-current-guidelines-table-consulted", title: "The current Form I-912P HHS Poverty Guidelines table (guidelines effective Jan. 13, 2026 on the USCIS Poverty Guidelines page), consulted rather than filed, using the table for the requester's state (48 contiguous states, D.C., and U.S. territories; Alaska; or Hawaii)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912P", auditRule: "missing_document", blocking: false },
    { id: "i912p-household-income-compared-to-150-percent", title: "The requester's household size and household income compared against 150% of the HHS Poverty Guidelines for that household size, the limited-income basis for a fee waiver requested on Form I-912 or a written request (the same USCIS Poverty Guidelines page also lists the 400% figures for the reduced fee for Form N-400)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Financial/Tax", formCode: "I-912P", auditRule: "incomplete_form_section", blocking: false },
  ],
  lifecycleStage: "active_client",
  stage4Note:
    "Stage 4 — Active Client (Docs & Drafting): collect the items above, run the packet audit to 100%, draft the form(s), then e-sign once the balance is paid.",
};

export const FORM_CHECKLIST_TEMPLATES: FormChecklistTemplate[] = [
  I130_NVC_TEMPLATE,
  I485_TEMPLATE,
  I821_I765_TEMPLATE,
  I765_TEMPLATE,
  N400_TEMPLATE,
  I589_TEMPLATE,
  I864_TEMPLATE,
  I90_TEMPLATE,
  I131_TEMPLATE,
  I751_TEMPLATE,
  I539_TEMPLATE,
  I129F_TEMPLATE,
  buildFamilyAdjustmentTemplate(),
  I912_TEMPLATE,
  N600_TEMPLATE,
  I134_TEMPLATE,
  I192_TEMPLATE,
  G639_TEMPLATE,
  N648_TEMPLATE,
  N565_TEMPLATE,
  I907_TEMPLATE,
  I730_TEMPLATE,
  I824_TEMPLATE,
  I102_TEMPLATE,
  I290B_TEMPLATE,
  I864EZ_TEMPLATE,
  I612_TEMPLATE,
  N336_TEMPLATE,
  I821D_TEMPLATE,
  I601_TEMPLATE,
  I212_TEMPLATE,
  AR11_TEMPLATE,
  I134A_TEMPLATE,
  I129_TEMPLATE,
  I140_TEMPLATE,
  I140G_TEMPLATE,
  I129S_TEMPLATE,
  I129CW_TEMPLATE,
  I129CWR_TEMPLATE,
  I131A_TEMPLATE,
  I191_TEMPLATE,
  I193_TEMPLATE,
  I356_TEMPLATE,
  I361_TEMPLATE,
  I363_TEMPLATE,
  I407_TEMPLATE,
  I508_TEMPLATE,
  I526_TEMPLATE,
  I526E_TEMPLATE,
  I566_TEMPLATE,
  I600_TEMPLATE,
  I600A_TEMPLATE,
  I602_TEMPLATE,
  I687_TEMPLATE,
  I690_TEMPLATE,
  I694_TEMPLATE,
  I698_TEMPLATE,
  I765V_TEMPLATE,
  I800_TEMPLATE,
  I800A_TEMPLATE,
  I817_TEMPLATE,
  I829_TEMPLATE,
  I854_TEMPLATE,
  I864P_TEMPLATE,
  I865_TEMPLATE,
  I881_TEMPLATE,
  I905_TEMPLATE,
  I910_TEMPLATE,
  I929_TEMPLATE,
  I941_TEMPLATE,
  I945_TEMPLATE,
  I956_TEMPLATE,
  I956F_TEMPLATE,
  I956G_TEMPLATE,
  I956H_TEMPLATE,
  I956K_TEMPLATE,
  N300_TEMPLATE,
  N426_TEMPLATE,
  N470_TEMPLATE,
  N600K_TEMPLATE,
  N644_TEMPLATE,
  EOIR29_TEMPLATE,
  I9_TEMPLATE,
  G28_TEMPLATE,
  G28I_TEMPLATE,
  G325A_TEMPLATE,
  G325R_TEMPLATE,
  G845_TEMPLATE,
  G884_TEMPLATE,
  G1041_TEMPLATE,
  G1041A_TEMPLATE,
  G1055_TEMPLATE,
  G1145_TEMPLATE,
  G1256_TEMPLATE,
  G1566_TEMPLATE,
  G1650_TEMPLATE,
  G1651_TEMPLATE,
  I912P_TEMPLATE,
];

export function getTemplate(templateId: string): FormChecklistTemplate | null {
  return FORM_CHECKLIST_TEMPLATES.find((t) => t.id === templateId) ?? null;
}

/** Lead Sheet service -> template. "other" has no template (TO BE CONFIRMED). */
export function templateIdForService(
  serviceRequested: ServiceRequested
): string | null {
  switch (serviceRequested) {
    case "family_bundle":
      return "family-adjustment";
    case "I-130":
      return "i130-nvc";
    case "I-485":
      return "i485";
    case "N-400":
      return "n400";
    case "I-589":
      return "i589";
    case "I-821":
      return "i821-i765";
    case "other":
      return null;
  }
}

/**
 * Expanded-form code -> template. Kept separate from
 * templateIdForService() because ServiceRequested in
 * src/lib/lifecycle.ts does not include I-131 / I-751 / I-539 / I-129F
 * (that file was not in scope for this task) — this helper is the
 * mapping the Dynamic Intake Engine uses. Returns null for any other
 * code, never a guessed template.
 */
export function templateIdForDynamicForm(
  formCode: "I-131" | "I-751" | "I-539" | "I-129F"
): string {
  switch (formCode) {
    case "I-131":
      return "i131";
    case "I-751":
      return "i751";
    case "I-539":
      return "i539";
    case "I-129F":
      return "i129f";
  }
}

// ---------------------------------------------------------------------------
// Rows for a template (pure — no Supabase, no side effects)
// ---------------------------------------------------------------------------

export interface InboxItemDraft {
  /** inbox_items.type — always 'missing_document' for a checklist row. */
  type: "missing_document";
  status: "missing";
  title: string;
  /** Assigned person + translation flag + condition, in plain text. */
  instructions: string;
  vaultCategory: ChecklistVaultCategory;
  formCode: string;
}

export interface PacketAuditItemDraft {
  rule: AuditItem["rule"];
  label: string;
  weight: number;
  status: "fail";
  blocking: boolean;
  detail: string;
}

export interface OrderLineDraft {
  kind: "preparation" | "uscis_government";
  label: string;
  /** Integer cents. Null = TO BE CONFIRMED — do not charge this line yet. */
  amountCents: number | null;
  locked: boolean;
  note?: string;
}

export interface TemplateRows {
  template: FormChecklistTemplate;
  prepFeeCents: number | null;
  lockedGovFeeCents: number;
  inboxItems: InboxItemDraft[];
  auditItems: PacketAuditItemDraft[];
  /** Prep fee first, then one line per gov fee — never combined. */
  orderLines: OrderLineDraft[];
}

export function rowsForTemplate(templateId: string): TemplateRows | null {
  const template = getTemplate(templateId);
  if (!template) return null;
  const feeCents = prepFeeCents(template);
  const lockedGov = lockedGovFeeCents(template);
  const inboxItems: InboxItemDraft[] = template.checklist.map((item) => ({
    type: "missing_document",
    status: "missing",
    title: item.title,
    instructions: [
      `Assigned to: ${item.assignedTo}.`,
      item.translationRequired
        ? "Certified English translation required if the document is not in English."
        : "",
      item.condition ? `Applies: ${item.condition}.` : "",
      `Form: ${item.formCode}.`,
    ]
      .filter(Boolean)
      .join(" "),
    vaultCategory: item.vaultCategory,
    formCode: item.formCode,
  }));
  const auditItems: PacketAuditItemDraft[] = template.checklist.map((item) => ({
    rule: item.auditRule,
    label: item.title,
    weight: 10,
    status: "fail",
    blocking: item.blocking,
    detail: `Assigned to: ${item.assignedTo}${item.translationRequired ? " — certified translation required" : ""}${item.condition ? ` — ${item.condition}` : ""}.`,
  }));
  const orderLines: OrderLineDraft[] = [
    {
      kind: "preparation",
      label: `Clerical prep fee — ${template.name} (Prepared With You)`,
      amountCents: feeCents,
      locked: feeCents !== null,
      note:
        feeCents === null
          ? "TO BE CONFIRMED — no locked prep fee for this template. Do not charge until confirmed."
          : template.prepFeeNote,
    },
    ...template.govFees.map((fee) => ({
      kind: "uscis_government" as const,
      label: fee.label,
      amountCents: fee.amountCents,
      locked: fee.locked,
      note: fee.note,
    })),
  ];
  return { template, prepFeeCents: feeCents, lockedGovFeeCents: lockedGov, inboxItems, auditItems, orderLines };
}

// ---------------------------------------------------------------------------
// Packet audit wiring (src/lib/audit.ts)
// ---------------------------------------------------------------------------

/** AuditItem rows for a template, for computePacketReadiness. */
export function auditItemsForTemplate(templateId: string): AuditItem[] {
  const template = getTemplate(templateId);
  if (!template) return [];
  return template.checklist.map((item) => ({
    id: `audit-${item.id}`,
    rule: item.auditRule,
    label: item.title,
    weight: 10,
    status: "fail",
    blocking: item.blocking,
    detail: `Assigned to: ${item.assignedTo}${item.translationRequired ? " — certified translation required" : ""}.`,
  }));
}

/**
 * Readiness for a template given the checklist item ids already cleared.
 * Ready only at 100% with every blocking item cleared (audit.ts).
 */
export function readinessForTemplate(templateId: string, clearedItemIds: string[]) {
  const items = auditItemsForTemplate(templateId).map((item) => ({
    ...item,
    status: clearedItemIds.includes(item.id.replace(/^audit-/, ""))
      ? ("pass" as const)
      : item.status,
  }));
  return computePacketReadiness(items);
}

// ---------------------------------------------------------------------------
// Service-order draft (migration 0006 service_orders columns)
// ---------------------------------------------------------------------------

export interface ServiceOrderDraft {
  packageTitle: string;
  orderedForms: string[];
  paymentPlanType: PaymentPlanType;
  /** Prep fee ONLY, integer cents. Null = TO BE CONFIRMED — do NOT insert the order yet. */
  totalServiceFeeCents: number | null;
  /** LOCKED, one-off, always-applicable gov fees only, integer cents.
   *  TBC, recurring and conditional gov fees are excluded (named in govFeeNote). */
  estimatedUscisGovFeeCents: number;
  /** Names the excluded TBC gov fees, so the estimate is never misread. */
  govFeeNote: string;
  prepFeeNote: string;
}

export function serviceOrderDraftForTemplate(
  templateId: string,
  plan: PaymentPlanType
): ServiceOrderDraft | null {
  const template = getTemplate(templateId);
  if (!template) return null;
  const tbcGov = template.govFees
    .filter((fee) => !fee.locked)
    .map((fee) => fee.label)
    .join("; ");
  return {
    packageTitle: template.name,
    orderedForms: template.formsIncluded,
    paymentPlanType: plan,
    totalServiceFeeCents: prepFeeCents(template),
    estimatedUscisGovFeeCents: lockedGovFeeCents(template),
    govFeeNote: tbcGov
      ? `Gov fees NOT in this estimate (TO BE CONFIRMED): ${tbcGov}. ${template.govTotalNote}`
      : template.govTotalNote,
    prepFeeNote: template.prepFeeNote,
  };
}

// ---------------------------------------------------------------------------
// Insert checklist rows into Supabase (Lead Sheet / Case Creator hook)
// ---------------------------------------------------------------------------

export interface InsertChecklistArgs {
  caseId: string;
  /** accounts.id of the client (primary client on the case). */
  clientId: string;
  /** accounts.id of the preparer doing the insert (RLS: inbox_items
   *  INSERT requires requested_by = current_account_id()). */
  requestedBy: string;
  providerId?: string | null;
  templateId: string;
  /** Extra case-level items appended to the template rows — used by
   *  the spouse-medical flag (spouseMedicalFlag.ts): the two medical
   *  items are added automatically when the flag is YES. They are
   *  counted in insertedInboxItems / insertedAuditItems. */
  extraItems?: {
    inbox: InboxItemDraft[];
    audit: PacketAuditItemDraft[];
  };
}

export interface InsertChecklistResult {
  templateId: string;
  insertedInboxItems: number;
  insertedAuditItems: number;
  errors: string[];
}

/**
 * Insert a template's checklist into the REAL tables:
 *   inbox_items (type 'missing_document', status 'missing') and
 *   packet_audit_items (status 'fail', blocking per template).
 *
 * Deliberately NOT public.documents: a documents row is a real file
 * (file_name, whitelisted mime_type, UNIQUE storage_path,
 * storage_bucket = 'vault'). Checklist rows have no file yet; when a
 * file is uploaded, inbox_items.document_id links to the documents
 * row. RLS: the caller must be a case participant (migration 0001 /
 * 0003 via is_case_participant) and requested_by must be themself.
 * Returns counts + errors instead of throwing, so the Case Creator
 * can show exactly what landed and what did not. Nothing is claimed
 * live: if Supabase is not connected, the caller must not call this
 * (getSupabase() returns null) — see the header integration note.
 */
export async function insertChecklistRows(
  supabase: SupabaseClient,
  args: InsertChecklistArgs
): Promise<InsertChecklistResult> {
  const result: InsertChecklistResult = {
    templateId: args.templateId,
    insertedInboxItems: 0,
    insertedAuditItems: 0,
    errors: [],
  };
  const rows = rowsForTemplate(args.templateId);
  if (!rows) {
    result.errors.push(
      `Unknown template id "${args.templateId}" — no checklist rows inserted.`
    );
    return result;
  }
  if (rows.prepFeeCents === null) {
    result.errors.push(
      `Prep fee for "${rows.template.name}" is TO BE CONFIRMED — checklist rows were still inserted, but do NOT create a service order or charge until the prep fee is confirmed.`
    );
  }
  const inboxPayload = [...rows.inboxItems, ...(args.extraItems?.inbox ?? [])].map((item) => ({
    case_id: args.caseId,
    client_id: args.clientId,
    provider_id: args.providerId ?? null,
    type: item.type,
    status: item.status,
    title: item.title,
    instructions: item.instructions,
    vault_category: item.vaultCategory,
    requested_by: args.requestedBy,
  }));
  const { error: inboxError } = await supabase
    .from("inbox_items")
    .insert(inboxPayload);
  if (inboxError) {
    result.errors.push(`inbox_items insert failed: ${inboxError.message}`);
    return result;
  }
  result.insertedInboxItems = inboxPayload.length;

  const auditPayload = [...rows.auditItems, ...(args.extraItems?.audit ?? [])].map((item) => ({
    case_id: args.caseId,
    rule: item.rule,
    label: item.label,
    weight: item.weight,
    status: item.status,
    blocking: item.blocking,
    detail: item.detail,
  }));
  const { error: auditError } = await supabase
    .from("packet_audit_items")
    .insert(auditPayload);
  if (auditError) {
    result.errors.push(
      `packet_audit_items insert failed: ${auditError.message} (${result.insertedInboxItems} inbox_items rows were already inserted — re-run only the audit insert, do not duplicate the checklist.)`
    );
    return result;
  }
  result.insertedAuditItems = auditPayload.length;
  return result;
}

/** Human-readable gov-fee line for quotes: "$120" or "TO BE CONFIRMED". */
export function govFeeDisplay(line: GovFeeLine): string {
  return line.amountCents === null
    ? "TO BE CONFIRMED"
    : dollars(line.amountCents);
}
