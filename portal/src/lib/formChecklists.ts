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
    { id: "i821-passport", title: "Passport / identity documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-nationality", title: "Proof of nationality + continuous residence", assignedTo: "Primary Client", translationRequired: true, vaultCategory: "Relationship Proof", formCode: "I-821", auditRule: "untranslated_foreign_document", blocking: true },
    { id: "i821-presence", title: "Proof of continuous physical presence", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-821", auditRule: "missing_document", blocking: true },
    { id: "i821-i765-category", title: "I-765 eligibility category + prior EAD (if renewing)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "incomplete_form_section", blocking: true },
    { id: "i821-photos", title: "Passport photos (2x2) for EAD", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "missing_document", blocking: true },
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
  // Checklist items are verbatim from the I-821 + I-765 template's
  // I-765 rows (same items, standalone form). No new document was
  // invented here.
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
    { id: "i765-passport", title: "Passport / identity documents", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "missing_document", blocking: true },
    { id: "i765-category", title: "I-765 eligibility category + prior EAD (if renewing)", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "incomplete_form_section", blocking: true },
    { id: "i765-photos", title: "Passport photos (2x2) for EAD", assignedTo: "Primary Client", translationRequired: false, vaultCategory: "Identity", formCode: "I-765", auditRule: "missing_document", blocking: true },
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
      note: "$100 + $105/year — locked. The paste's \"$0 USCIS Filing Fee\" was WRONG.",
    },
    {
      label: "USCIS fee — I-589 annual fee",
      amountCents: 10500,
      locked: true,
      recurring: true,
      note: "$105/year, in addition to the $100 filing fee — locked. Shown as its own line so it is never hidden inside a total.",
    },
  ],
  govTotalNote:
    "Locked gov fee: $100 filing + $105/year. The $105 is an annual fee, so it is shown as its own line and NOT folded into a one-off total.",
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
