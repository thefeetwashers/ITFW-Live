// Client-for-Life Milestones (Dec 12, 2026 — Expert Additions #5).
//
// PURE, NO I/O. A milestone exists ONLY when the case record carries
// the date it is computed from. Discovery (Dec 12, 2026):
//   * `cases` has NO approval_date / lpr_date / resident_since column
//     — only status, forms, case_for, help_needed, service_option,
//     created_at, updated_at, assigned_at. updated_at is NOT an
//     approval date and is never used as one here.
//   * The one provable approval date in the real schema is
//     case_shipments_and_notices.created_at for a row with
//     record_type = 'approval' (the approval notice recorded by the
//     provider — see lib/caseTracker.ts / lib/shipments.ts). The
//     routes read those rows and hand the date in as `approvalDate`.
//   * case_renewals already carries manually-entered n400 eligibility
//     dates and I-751 / I-90 windows (lib/renewals.ts) — this lib does
//     NOT duplicate those; it covers what renewals does not: the
//     naturalization clock computed from an approval date, and
//     approval anniversaries.
//
// FRAMING LAW: the platform computes a CALENDAR DATE, nothing more.
// The only permitted eligibility framing is "you may be eligible to
// ask about" — eligibility is USCIS's decision. No milestone copy
// says a client qualifies, will be approved, or is promised an
// outcome. (Same careful posture as lib/interviewSchool.ts, which
// teaches the N-400 topics as general education, not a promise.)

export type ClientMilestoneKind =
  | "naturalization_5y"
  | "naturalization_5y_early"
  | "naturalization_3y"
  | "naturalization_3y_early"
  | "approval_anniversary";

export type MilestoneCopyKey =
  | "milestone.naturalization"
  | "milestone.naturalization_early"
  | "milestone.anniversary";

export interface ClientMilestone {
  kind: ClientMilestoneKind;
  /** YYYY-MM-DD the milestone falls on. */
  date: string;
  /** YYYY-MM-DD approval (LPR) date this was computed from. */
  basisDate: string;
  basisSource: "approval_shipment";
  copyKey: MilestoneCopyKey;
  caseId: string;
  clientId: string;
  /** For anniversaries: which year (1, 2, 3, …). Null otherwise. */
  anniversaryYear: number | null;
  /** The exact careful copy for this milestone (EN). */
  copy: string;
  /** Standing next step, verbatim for every milestone. */
  nextStep: string;
}

export interface ClientMilestoneCaseInput {
  caseId: string;
  clientId: string;
  status: string;
  forms: string[];
  caseFor?: string | null;
  helpNeeded?: string | null;
  serviceOption?: string | null;
  /** YYYY-MM-DD (or ISO timestamp) of the approval notice record
   *  (case_shipments_and_notices, record_type='approval'), or null
   *  when no such record exists. Null → zero milestones. */
  approvalDate: string | null;
  approvalBasis?: "approval_shipment" | null;
}

/** Standing next step printed with every naturalization milestone. */
export const MILESTONE_NEXT_STEP =
  "Next step: book the free 15-minute call — (772) 971-6129 — or start Citizenship School to prepare.";

export function naturalizationCopy(date: string): string {
  return `You may be eligible to ask about citizenship starting ${date}. Eligibility is USCIS's decision — this date is a calendar reminder from your approval date, not a promise.`;
}
export function naturalizationEarlyCopy(date: string, fullDate: string): string {
  return `You may be eligible to ask about filing early for citizenship starting ${date} (90 days before ${fullDate}). Eligibility is USCIS's decision — this date is a calendar reminder from your approval date, not a promise.`;
}
export function anniversaryCopy(date: string, year: number): string {
  return `Your ${year}-year approval anniversary is ${date} — counted from your approval date on file. This is a calendar reminder only, not a promise about any future filing.`;
}

// --- date math (UTC, date-only, real calendar math) -----------------

export function dateOnlyOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Add whole years, clamping Feb 29 → Feb 28 in a non-leap target year. */
export function addYearsClamped(dateOnly: string, years: number): string {
  const [y, mo, d] = dateOnly.split("-").map(Number);
  const ty = y + years;
  const td = mo === 2 && d === 29 && !isLeap(ty) ? 28 : d;
  const dt = new Date(Date.UTC(ty, mo - 1, td, 12));
  return dt.toISOString().slice(0, 10);
}

export function addDaysToDate(dateOnly: string, days: number): string {
  const [y, mo, d] = dateOnly.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

// --- marriage basis ---------------------------------------------------

const MARRIAGE_WORDS = ["spouse", "marriage", "married", "wife", "husband", "marry"];

/**
 * True ONLY when the case data itself supports a spouse-of-a-U.S.-
 * citizen basis: the case's own text fields (case_for / help_needed /
 * service_option) mention a spouse/marriage, or its form set carries
 * I-751 (removing conditions on a marriage-based conditional card).
 * When the data does not say it, this returns false and NO 3-year
 * date is ever shown — the 5-year date only.
 */
export function hasMarriageBasis(input: Pick<ClientMilestoneCaseInput, "forms" | "caseFor" | "helpNeeded" | "serviceOption">): boolean {
  const forms = (input.forms ?? []).map((f) => f.toUpperCase());
  if (forms.includes("I-751")) return true;
  const text = [input.caseFor ?? "", input.helpNeeded ?? "", input.serviceOption ?? ""].join(" ").toLowerCase();
  return MARRIAGE_WORDS.some((w) => text.includes(w));
}

// --- approval date from shipment rows ---------------------------------

/** Earliest approval-notice date from tracker-shaped shipment rows. */
export function approvalDateFromShipments(
  shipments: { recordType: string; createdAt: string }[],
): string | null {
  const dates = (shipments ?? [])
    .filter((s) => s.recordType === "approval")
    .map((s) => dateOnlyOf(s.createdAt))
    .filter((d): d is string => d !== null)
    .sort();
  return dates[0] ?? null;
}

// --- core derivation ----------------------------------------------------

export function buildMilestonesForCase(
  input: ClientMilestoneCaseInput,
): ClientMilestone[] {
  const basisDate = dateOnlyOf(input.approvalDate);
  if (!basisDate) return [];
  if (input.approvalBasis !== undefined && input.approvalBasis !== "approval_shipment") return [];
  // An approval shipment row is itself the proof; status is not
  // required to also say "approved". Without a basis date above,
  // nothing is computed — honest absence.
  const out: ClientMilestone[] = [];
  const mk = (kind: ClientMilestoneKind, date: string, copyKey: MilestoneCopyKey, copy: string, anniversaryYear: number | null): ClientMilestone => ({
    kind, date, basisDate, basisSource: "approval_shipment", copyKey,
    caseId: input.caseId, clientId: input.clientId, anniversaryYear, copy,
    nextStep: MILESTONE_NEXT_STEP,
  });
  const five = addYearsClamped(basisDate, 5);
  out.push(mk("naturalization_5y", five, "milestone.naturalization", naturalizationCopy(five), null));
  const fiveEarly = addDaysToDate(five, -90);
  out.push(mk("naturalization_5y_early", fiveEarly, "milestone.naturalization_early", naturalizationEarlyCopy(fiveEarly, five), null));
  if (hasMarriageBasis(input)) {
    const three = addYearsClamped(basisDate, 3);
    out.push(mk("naturalization_3y", three, "milestone.naturalization", naturalizationCopy(three), null));
    const threeEarly = addDaysToDate(three, -90);
    out.push(mk("naturalization_3y_early", threeEarly, "milestone.naturalization_early", naturalizationEarlyCopy(threeEarly, three), null));
  }
  for (let year = 1; year <= 10; year += 1) {
    const date = addYearsClamped(basisDate, year);
    out.push(mk("approval_anniversary", date, "milestone.anniversary", anniversaryCopy(date, year), year));
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** All milestones for many cases — used with a client filter for isolation. */
export function buildMilestonesForCases(inputs: ClientMilestoneCaseInput[]): ClientMilestone[] {
  return inputs.flatMap(buildMilestonesForCase).sort((a, b) => a.date.localeCompare(b.date));
}

/** Two-House isolation: only the named client's own milestones. */
export function milestonesForClient(inputs: ClientMilestoneCaseInput[], clientId: string): ClientMilestone[] {
  return buildMilestonesForCases(inputs.filter((i) => i.clientId === clientId));
}

export function nearestFutureMilestone(milestones: ClientMilestone[], todayIso: string): ClientMilestone | null {
  const today = dateOnlyOf(todayIso) ?? todayIso.slice(0, 10);
  const future = milestones.filter((m) => m.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return future[0] ?? null;
}

/** Milestones falling inside the next `days` days (office brief). */
export function milestonesWithinDays(milestones: ClientMilestone[], todayIso: string, days = 90): ClientMilestone[] {
  const today = dateOnlyOf(todayIso) ?? todayIso.slice(0, 10);
  const end = addDaysToDate(today, days);
  return milestones.filter((m) => m.date >= today && m.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}
