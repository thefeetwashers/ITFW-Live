import { withBase } from "@/lib/apiPath";
// Qualifier results — a saved sponsor-qualifier / scanner result
// becomes the visitor's case (Dec 3, 2026, Stream A).
//
// AUDIT (what existed before this file):
//   * The public scanner (Scanner.tsx) saved a LEAD ONLY: name /
//     phone / email to POST /api/leads → preparer_leads. The
//     answers, the fee estimate and the flags were never stored —
//     the result itself was lost.
//   * The sponsor qualifier (/free-tools/sponsor-income) stored
//     NOTHING: its page promises answers stay in the browser. Its
//     only persistence was the same optional lead capture.
//   * No existing table fits: preparer_leads is preparer-owned
//     (visitor cannot read it, no income figures), cases has no
//     qualifier columns and a result precedes any case,
//     quote_requests is for unpriced-form quotes, diy_drafts
//     REQUIRES a case_id. So migration 0045 adds qualifier_results.
//   * Saving is OPT-IN ONLY. This file never changes the
//     qualifier's default: answers stay in the browser unless the
//     visitor taps "Save my result to my account" (the
//     QualifierResultSaveButton the qualifier build mounts).
//
// This lib is PURE (no Supabase, no network): validation of the
// client payload, the one-line summary shown on the dashboard /
// /today, and the signed-out round-trip helpers (pending-result
// key + safe return-to). The route
// (src/app/api/qualifier-results/route.ts) does the server-side
// recompute + participation checks; the component
// (src/components/qualifier/QualifierResultSaveButton.tsx) does
// the browser storage I/O.
//
// No DOB, A-Number, SSN or passport number is accepted here —
// any key that looks like one rejects the whole payload (the
// route never stores it, and the 0023-style DB trigger is not
// needed because the column list is explicit).
// Every USCIS figure here comes from the locked 2026 I-864P table
// in src/lib/sponsorQualifier.ts — nothing is retyped.

export type QualifierToolId = "sponsor_income" | "scanner";

export type QualifierRegion = "contiguous" | "alaska" | "hawaii";

export type QualifierRelationship = "spouseOrChild18Plus" | "other";

export type FeeWaiverOutcome =
  | "may_qualify"
  | "no_ground_indicated"
  | "cannot_tell"
  | "not_checked";

export const QUALIFIER_TOOL_IDS: readonly QualifierToolId[] = [
  "sponsor_income",
  "scanner",
];

export const QUALIFIER_REGIONS: readonly QualifierRegion[] = [
  "contiguous",
  "alaska",
  "hawaii",
];

export const QUALIFIER_RELATIONSHIPS: readonly QualifierRelationship[] = [
  "spouseOrChild18Plus",
  "other",
];

export const FEE_WAIVER_OUTCOMES: readonly FeeWaiverOutcome[] = [
  "may_qualify",
  "no_ground_indicated",
  "cannot_tell",
  "not_checked",
];

/** Asset types the qualifier knows (src/lib/sponsorQualifier.ts). */
export const QUALIFIER_ASSET_TYPES: readonly string[] = [
  "bankCash",
  "stocks",
  "retirement",
  "realEstateUS",
  "realEstateForeign",
  "secondVehicle",
  "wholeLife",
];

export const QUALIFIER_ASSET_OWNERS: readonly string[] = [
  "sponsor",
  "beneficiary",
  "householdMember",
];

export const MAX_QUALIFIER_ASSETS = 20;
export const MAX_QUALIFIER_EXAMPLES = 10;
export const MAX_QUALIFIER_DOLLARS = 999_999_999;

/** localStorage key for the signed-out round trip: the result a
 *  visitor asked to save before signing in. Same browser only —
 *  it never leaves the device until the visitor signs in and the
 *  save completes. */
export const PENDING_QUALIFIER_STORAGE_KEY =
  "niptei.pendingQualifierResult.v1";

// ---------------------------------------------------------------------------
// Input shape (what the qualifier UI hands to the save button / API)
// ---------------------------------------------------------------------------

export interface QualifierAssetInput {
  type: string;
  owner: string;
  gross: number;
  debt: number;
  isForeign: boolean;
  foreignTransferable: boolean | null;
  foreignAnnualCap: number | null;
}

export interface QualifierResultInput {
  toolId: QualifierToolId;
  householdSize: number | null;
  region: QualifierRegion | null;
  military: boolean;
  relationship: QualifierRelationship | null;
  annualHouseholdIncome: number | null;
  beneficiaryIncome: number;
  beneficiaryIncomeCounts: boolean;
  assets: QualifierAssetInput[];
  feeWaiverOutcome: FeeWaiverOutcome;
  feeWaiverThreshold150: number | null;
  examplesShown: string[];
  /** Attach at save time. Must be a case the caller owns. */
  caseId: string | null;
  /** Page the result came from, e.g. "/free-tools/sponsor-income". */
  sourcePage: string | null;
}

// ---------------------------------------------------------------------------
// Validation (pure — the route trusts only what passes here)
// ---------------------------------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** Keys that must never be stored with a result. Any payload
 *  carrying one is rejected whole — never partially saved. */
const FORBIDDEN_KEYS = [
  "ssn",
  "social_security",
  "a_number",
  "anumber",
  "alien_number",
  "passport",
  "date_of_birth",
  "dob",
];

function hasForbiddenKey(value: unknown, seen = new Set<unknown>()): boolean {
  if (value === null || typeof value !== "object" || seen.has(value)) return false;
  seen.add(value);
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k.toLowerCase().replace(/[^a-z0-9]/g, "_");
    if (FORBIDDEN_KEYS.some((f) => key === f || key.includes(f))) return true;
    if (hasForbiddenKey(v, seen)) return true;
  }
  return false;
}

function asDollars(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const n = Math.floor(value);
  if (n < 0 || n > MAX_QUALIFIER_DOLLARS) return null;
  return n;
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export type QualifierValidation =
  | { ok: true; value: QualifierResultInput }
  | { ok: false; error: string };

export function validateQualifierResultInput(
  body: unknown
): QualifierValidation {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "The result must be an object." };
  }
  if (hasForbiddenKey(body)) {
    return {
      ok: false,
      error:
        "That result contains an identifier (such as a Social Security number, A-Number, passport number or date of birth) that is never stored with a qualifier result. Remove it and try again.",
    };
  }
  const b = body as Record<string, unknown>;

  const toolId = b.toolId;
  if (typeof toolId !== "string" || !(QUALIFIER_TOOL_IDS as readonly string[]).includes(toolId)) {
    return {
      ok: false,
      error: "toolId must be \"sponsor_income\" or \"scanner\".",
    };
  }

  let householdSize: number | null = null;
  if (b.householdSize !== null && b.householdSize !== undefined && b.householdSize !== "") {
    if (
      typeof b.householdSize !== "number" ||
      !Number.isInteger(b.householdSize) ||
      b.householdSize < 1 ||
      b.householdSize > 30
    ) {
      return { ok: false, error: "Household size must be a whole number from 1 to 30." };
    }
    householdSize = b.householdSize;
  }

  let region: QualifierRegion | null = null;
  if (b.region !== null && b.region !== undefined && b.region !== "") {
    if (typeof b.region !== "string" || !(QUALIFIER_REGIONS as readonly string[]).includes(b.region)) {
      return { ok: false, error: "Region must be contiguous, alaska or hawaii." };
    }
    region = b.region as QualifierRegion;
  }

  let relationship: QualifierRelationship | null = null;
  if (b.relationship !== null && b.relationship !== undefined && b.relationship !== "") {
    if (
      typeof b.relationship !== "string" ||
      !(QUALIFIER_RELATIONSHIPS as readonly string[]).includes(b.relationship)
    ) {
      return { ok: false, error: "Relationship must be spouseOrChild18Plus or other." };
    }
    relationship = b.relationship as QualifierRelationship;
  }

  const annualHouseholdIncome =
    b.annualHouseholdIncome === null ||
    b.annualHouseholdIncome === undefined ||
    b.annualHouseholdIncome === ""
      ? null
      : asDollars(b.annualHouseholdIncome);
  if (
    b.annualHouseholdIncome !== null &&
    b.annualHouseholdIncome !== undefined &&
    b.annualHouseholdIncome !== "" &&
    annualHouseholdIncome === null
  ) {
    return { ok: false, error: "Annual household income must be a dollar amount of 0 or more." };
  }

  const beneficiaryIncome = asDollars(b.beneficiaryIncome ?? 0);
  if (beneficiaryIncome === null) {
    return { ok: false, error: "Beneficiary income must be a dollar amount of 0 or more." };
  }

  // Assets: validated entries only (type / owner / gross / debt /
  // foreign flags). No account numbers or bank names are accepted.
  const rawAssets = b.assets === undefined || b.assets === null ? [] : b.assets;
  if (!Array.isArray(rawAssets)) {
    return { ok: false, error: "Assets must be a list." };
  }
  if (rawAssets.length > MAX_QUALIFIER_ASSETS) {
    return { ok: false, error: `At most ${MAX_QUALIFIER_ASSETS} assets can be saved with one result.` };
  }
  const assets: QualifierAssetInput[] = [];
  for (const raw of rawAssets as unknown[]) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: "Each asset must be an object." };
    }
    if (hasForbiddenKey(raw)) {
      return {
        ok: false,
        error: "An asset contains an identifier that is never stored. Remove it and try again.",
      };
    }
    const a = raw as Record<string, unknown>;
    if (typeof a.type !== "string" || !QUALIFIER_ASSET_TYPES.includes(a.type)) {
      return { ok: false, error: `Unknown asset type "${String(a.type)}".` };
    }
    if (typeof a.owner !== "string" || !QUALIFIER_ASSET_OWNERS.includes(a.owner)) {
      return { ok: false, error: `Unknown asset owner "${String(a.owner)}".` };
    }
    const gross = asDollars(a.gross ?? 0);
    const debt = asDollars(a.debt ?? 0);
    if (gross === null || debt === null) {
      return { ok: false, error: "Asset values must be dollar amounts of 0 or more." };
    }
    const foreignAnnualCap =
      a.foreignAnnualCap === null || a.foreignAnnualCap === undefined || a.foreignAnnualCap === ""
        ? null
        : asDollars(a.foreignAnnualCap);
    if (a.foreignAnnualCap !== null && a.foreignAnnualCap !== undefined && a.foreignAnnualCap !== "" && foreignAnnualCap === null) {
      return { ok: false, error: "The foreign transfer cap must be a dollar amount of 0 or more." };
    }
    assets.push({
      type: a.type,
      owner: a.owner,
      gross,
      debt,
      isForeign: asBool(a.isForeign, a.type === "realEstateForeign"),
      foreignTransferable:
        a.foreignTransferable === null || a.foreignTransferable === undefined
          ? null
          : asBool(a.foreignTransferable),
      foreignAnnualCap,
    });
  }

  let feeWaiverOutcome: FeeWaiverOutcome = "not_checked";
  if (b.feeWaiverOutcome !== null && b.feeWaiverOutcome !== undefined && b.feeWaiverOutcome !== "") {
    if (
      typeof b.feeWaiverOutcome !== "string" ||
      !(FEE_WAIVER_OUTCOMES as readonly string[]).includes(b.feeWaiverOutcome)
    ) {
      return { ok: false, error: "feeWaiverOutcome is not a known outcome." };
    }
    feeWaiverOutcome = b.feeWaiverOutcome as FeeWaiverOutcome;
  }

  const feeWaiverThreshold150 =
    b.feeWaiverThreshold150 === null ||
    b.feeWaiverThreshold150 === undefined ||
    b.feeWaiverThreshold150 === ""
      ? null
      : asDollars(b.feeWaiverThreshold150);
  if (
    b.feeWaiverThreshold150 !== null &&
    b.feeWaiverThreshold150 !== undefined &&
    b.feeWaiverThreshold150 !== "" &&
    feeWaiverThreshold150 === null
  ) {
    return { ok: false, error: "The fee-waiver threshold must be a dollar amount of 0 or more." };
  }

  const rawExamples = b.examplesShown === undefined || b.examplesShown === null ? [] : b.examplesShown;
  if (!Array.isArray(rawExamples)) {
    return { ok: false, error: "examplesShown must be a list." };
  }
  if (rawExamples.length > MAX_QUALIFIER_EXAMPLES) {
    return { ok: false, error: `At most ${MAX_QUALIFIER_EXAMPLES} worked examples can be recorded.` };
  }
  const examplesShown: string[] = [];
  for (const ex of rawExamples as unknown[]) {
    if (typeof ex !== "string" || !SLUG_RE.test(ex)) {
      return { ok: false, error: "Each worked example must be a short id (letters, numbers and dashes)." };
    }
    if (!examplesShown.includes(ex)) examplesShown.push(ex);
  }

  let caseId: string | null = null;
  if (b.caseId !== null && b.caseId !== undefined && b.caseId !== "") {
    if (typeof b.caseId !== "string" || !UUID_RE.test(b.caseId)) {
      return { ok: false, error: "caseId must be a case id." };
    }
    caseId = b.caseId;
  }

  let sourcePage: string | null = null;
  if (b.sourcePage !== null && b.sourcePage !== undefined && b.sourcePage !== "") {
    if (typeof b.sourcePage !== "string" || !b.sourcePage.startsWith("/")) {
      return { ok: false, error: "sourcePage must be a path on this site." };
    }
    sourcePage = b.sourcePage.slice(0, 200);
  }

  return {
    ok: true,
    value: {
      toolId: toolId as QualifierToolId,
      householdSize,
      region,
      military: asBool(b.military),
      relationship,
      annualHouseholdIncome,
      beneficiaryIncome,
      beneficiaryIncomeCounts: asBool(b.beneficiaryIncomeCounts),
      assets,
      feeWaiverOutcome,
      feeWaiverThreshold150,
      examplesShown,
      caseId,
      sourcePage,
    },
  };
}

// ---------------------------------------------------------------------------
// Stored shape (what the API returns and the dashboard renders)
// ---------------------------------------------------------------------------

export interface QualifierResultSummary {
  id: string;
  accountId: string;
  caseId: string | null;
  toolId: QualifierToolId;
  status: "saved" | "attached_to_case";
  householdSize: number | null;
  region: QualifierRegion | null;
  military: boolean;
  relationship: QualifierRelationship | null;
  annualHouseholdIncome: number | null;
  requiredIncome: number | null;
  combinedIncome: number | null;
  /** Server-computed sponsor shortfall in dollars. Null when the
   *  tool computes no shortfall (the scanner). */
  shortfall: number | null;
  multiplier: number | null;
  assetsNeeded: number | null;
  totalCountableAssets: number;
  assetsCoverShortfall: boolean | null;
  /** Server-computed remainder: assetsNeeded − countable, ≥ 0. */
  gap: number | null;
  feeWaiverOutcome: FeeWaiverOutcome;
  feeWaiverThreshold150: number | null;
  examplesShown: string[];
  assets: QualifierAssetInput[];
  sourcePage: string | null;
  createdAt: string;
  updatedAt: string;
  /** One-tap continuation: guided intake with this result attached. */
  intakeUrl: string;
  /** The case this result belongs to, when one exists. */
  caseUrl: string | null;
  /** True when a joint sponsor (I-864) or household member
   *  (I-864A) may be needed to close the gap. */
  needsJointSponsor: boolean;
  summaryLine: string;
}

export function formatUsd(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function qualifierIntakeUrl(resultId: string): string {
  return `/intake?qr=${encodeURIComponent(resultId)}`;
}

export function qualifierCaseUrl(caseId: string | null): string | null {
  return caseId ? `/portal?caseId=${encodeURIComponent(caseId)}` : null;
}

/**
 * The one-line outcome surfaced on the client dashboard and /today.
 * Derived from STORED numbers only — never a legal determination,
 * never an approval promise. Every line ends with the estimate
 * label: the qualifier is an estimate, not a USCIS decision
 * (2026 I-864P figures, Form I-864).
 */
export function qualifierSummaryLine(input: {
  shortfall: number | null;
  totalCountableAssets: number;
  assetsNeeded: number | null;
  assetsCoverShortfall: boolean | null;
  feeWaiverOutcome: FeeWaiverOutcome;
}): string {
  const feeWaiverLine =
    input.feeWaiverOutcome === "may_qualify"
      ? " Fee-waiver check: you may qualify — an attorney or DOJ-accredited representative should confirm."
      : input.feeWaiverOutcome === "no_ground_indicated"
        ? " Fee-waiver check: no ground indicated."
        : input.feeWaiverOutcome === "cannot_tell"
          ? " Fee-waiver check: could not tell from the answers given."
          : "";
  if (input.shortfall === null) {
    return `Sponsor check saved — no income shortfall was calculated for this tool. Estimate only.${feeWaiverLine}`;
  }
  if (input.shortfall === 0) {
    return `Sponsor income meets the required amount — no shortfall. Estimate only (2026 I-864P, Form I-864).${feeWaiverLine}`;
  }
  const needed = input.assetsNeeded ?? 0;
  const gap = Math.max(0, needed - input.totalCountableAssets);
  if (input.assetsCoverShortfall === true) {
    return `Sponsor shortfall ${formatUsd(input.shortfall)} — your countable assets (${formatUsd(input.totalCountableAssets)}) cover it. Bring proof of each asset. Estimate only.${feeWaiverLine}`;
  }
  return (
    `Sponsor shortfall ${formatUsd(input.shortfall)} — ${formatUsd(input.totalCountableAssets)} of countable assets, ` +
    `${formatUsd(gap)} still needed. A joint sponsor (Form I-864) or household member (Form I-864A) may be needed. Estimate only.${feeWaiverLine}`
  );
}

type QualifierRow = Record<string, unknown>;

const rowNum = (row: QualifierRow, key: string): number | null =>
  typeof row[key] === "number" ? (row[key] as number) : null;
const rowStr = (row: QualifierRow, key: string): string =>
  typeof row[key] === "string" ? (row[key] as string) : "";
const rowStrArr = (row: QualifierRow, key: string): string[] =>
  Array.isArray(row[key]) ? (row[key] as unknown[]).map(String).filter(Boolean) : [];

/** Map a qualifier_results row (any shape) to the API summary.
 *  Never throws on a missing column — a pre-0045-tolerant read
 *  returns nulls instead of crashing the dashboard. */
export function qualifierSummaryFromRow(row: QualifierRow): QualifierResultSummary {
  const shortfall = rowNum(row, "shortfall");
  const assetsNeeded = rowNum(row, "assets_needed");
  const totalCountableAssets = rowNum(row, "total_countable_assets") ?? 0;
  const assetsCoverShortfall =
    typeof row["assets_cover_shortfall"] === "boolean"
      ? (row["assets_cover_shortfall"] as boolean)
      : null;
  const feeWaiverOutcome = ((): FeeWaiverOutcome => {
    const v = rowStr(row, "fee_waiver_outcome");
    return (FEE_WAIVER_OUTCOMES as readonly string[]).includes(v)
      ? (v as FeeWaiverOutcome)
      : "not_checked";
  })();
  const id = rowStr(row, "id");
  const caseId = typeof row["case_id"] === "string" ? (row["case_id"] as string) : null;
  const needsJointSponsor =
    shortfall !== null && shortfall > 0 && assetsCoverShortfall !== true;
  const summaryLine = qualifierSummaryLine({
    shortfall,
    totalCountableAssets,
    assetsNeeded,
    assetsCoverShortfall,
    feeWaiverOutcome,
  });
  const assets = Array.isArray(row["assets"])
    ? (row["assets"] as QualifierAssetInput[])
    : [];
  return {
    id,
    accountId: rowStr(row, "account_id"),
    caseId,
    toolId: (rowStr(row, "tool_id") === "scanner" ? "scanner" : "sponsor_income") as QualifierToolId,
    status:
      rowStr(row, "status") === "attached_to_case" ? "attached_to_case" : "saved",
    householdSize: rowNum(row, "household_size"),
    region: ((): QualifierRegion | null => {
      const v = rowStr(row, "region");
      return (QUALIFIER_REGIONS as readonly string[]).includes(v)
        ? (v as QualifierRegion)
        : null;
    })(),
    military: row["military"] === true,
    relationship: ((): QualifierRelationship | null => {
      const v = rowStr(row, "relationship");
      return (QUALIFIER_RELATIONSHIPS as readonly string[]).includes(v)
        ? (v as QualifierRelationship)
        : null;
    })(),
    annualHouseholdIncome: rowNum(row, "annual_household_income"),
    requiredIncome: rowNum(row, "required_income"),
    combinedIncome: rowNum(row, "combined_income"),
    shortfall,
    multiplier: rowNum(row, "multiplier"),
    assetsNeeded,
    totalCountableAssets,
    assetsCoverShortfall,
    gap:
      shortfall === null || assetsNeeded === null
        ? null
        : Math.max(0, assetsNeeded - totalCountableAssets),
    feeWaiverOutcome,
    feeWaiverThreshold150: rowNum(row, "fee_waiver_threshold_150"),
    examplesShown: rowStrArr(row, "examples_shown"),
    assets,
    sourcePage: rowStr(row, "source_page") || null,
    createdAt: rowStr(row, "created_at"),
    updatedAt: rowStr(row, "updated_at"),
    intakeUrl: qualifierIntakeUrl(id),
    caseUrl: qualifierCaseUrl(caseId),
    needsJointSponsor,
    summaryLine,
  };
}

// ---------------------------------------------------------------------------
// Signed-out round trip — pending result + safe return-to
// (pure string helpers; the component does the localStorage I/O)
// ---------------------------------------------------------------------------

export interface PendingQualifierResult {
  input: QualifierResultInput;
  savedAt: string;
  /** Where to land after sign-in (the qualifier page itself). */
  returnTo: string;
}

export function serializePendingQualifierResult(
  input: QualifierResultInput,
  returnTo: string
): string {
  return JSON.stringify({
    input,
    savedAt: new Date().toISOString(),
    returnTo,
  } satisfies PendingQualifierResult);
}

/** Parse a stored pending result. Stored JSON is NEVER trusted
 *  blindly — it is re-validated exactly like a fresh payload, and
 *  anything invalid is rejected (the caller then clears the key). */
export function parsePendingQualifierResult(
  raw: string | null
): { ok: true; pending: PendingQualifierResult } | { ok: false; error: string } {
  if (!raw) return { ok: false, error: "No pending result was stored." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: "The stored result could not be read." };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "The stored result is not an object." };
  }
  const p = parsed as Record<string, unknown>;
  const validated = validateQualifierResultInput(p.input);
  if (!validated.ok) return { ok: false, error: validated.error };
  const returnTo =
    typeof p.returnTo === "string" && safeReturnTo(p.returnTo)
      ? (p.returnTo as string)
      : "/free-tools/sponsor-income";
  return {
    ok: true,
    pending: {
      input: validated.value,
      savedAt: typeof p.savedAt === "string" ? p.savedAt : "",
      returnTo,
    },
  };
}

/**
 * Safe return-to for /login?returnTo=…: a same-origin path on this
 * site only. Rejects absolute URLs, protocol-relative URLs,
 * backslashes, /api/* landings (an API is not a page), and the
 * auth pages themselves (a return to /login would loop). Returns
 * the cleaned path, or null when the value is unsafe.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || typeof value !== "string") return null;
  const v = value.trim();
  if (!v.startsWith("/") || v.startsWith("//")) return null;
  if (v.includes("\\") || v.includes("://")) return null;
  if (/[\u0000-\u001f]/.test(v)) return null;
  const path = v.split("?")[0].split("#")[0];
  if (path === "/login" || path === "/register") return null;
  if (path.startsWith("/api/") || path.startsWith("/auth/")) return null;
  return withBase(v.slice(0, 500));
}
