// Real-case readiness + next-step derivation (Nov 30, 2026).
//
// The canonical readiness score is computePacketReadiness() over the
// packet_audit_items rows for a case — the same rows and the same
// scorer /api/generate-packet enforces at 100% before it will
// generate a packet. This lib only DERIVES the score from stored
// rows; it never invents one. A case with no audit rows is reported
// as "not audited yet" (score null), never as 0% — 0% would claim a
// failed audit that never happened.
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this lib.
import { computePacketReadiness, type AuditItem } from "./audit";
import type { QualifierResultSummary } from "./qualifierResults";
import type { CaseTracker } from "./caseTracker";
import type { ClientMilestone } from "./clientMilestones";

export const CASE_STATUS_LABELS: Record<string, string> = {
  intake: "Intake",
  documents_pending: "Documents pending",
  in_preparation: "In preparation",
  ready_to_sign: "Ready to sign",
  filed: "Filed with USCIS",
  uscis_pending: "Pending with USCIS",
  rfe: "RFE — response needed",
  interview: "Interview",
  approved: "Approved",
  denied: "Denied",
  closed: "Closed",
};

export type AuditRow = Record<string, unknown>;

const AUDIT_RULES = [
  "missing_signature",
  "expired_passport",
  "untranslated_foreign_document",
  "missing_document",
  "incomplete_form_section",
] as const;

// Same row mapping as /api/generate-packet (the canonical reader of
// packet_audit_items). Rows with an unknown rule are skipped, never
// counted as passed or failed.
export function auditItemsFromRows(rows: AuditRow[]): AuditItem[] {
  return rows
    .filter((r) => (AUDIT_RULES as readonly string[]).includes(String(r.rule)))
    .map((r, i) => ({
      id: `db-${i}`,
      rule: r.rule as AuditItem["rule"],
      label: String(r.label ?? r.rule),
      weight: typeof r.weight === "number" ? r.weight : 0,
      status: (
        r.status === "pass" || r.status === "fail" || r.status === "warning"
          ? r.status
          : "fail"
      ) as AuditItem["status"],
      blocking: r.blocking === true,
      detail: typeof r.detail === "string" ? r.detail : undefined,
    }));
}

export type CaseReadiness = {
  audited: boolean;
  score: number | null;
  totalWeight: number;
  earnedWeight: number;
  blockingCount: number;
  readyToFile: boolean;
};

export function caseReadinessFromItems(items: AuditItem[]): CaseReadiness {
  if (items.length === 0) {
    return {
      audited: false,
      score: null,
      totalWeight: 0,
      earnedWeight: 0,
      blockingCount: 0,
      readyToFile: false,
    };
  }
  const r = computePacketReadiness(items);
  return {
    audited: true,
    score: r.score,
    totalWeight: r.totalWeight,
    earnedWeight: r.earnedWeight,
    blockingCount: r.blockingItems.length,
    readyToFile: r.readyToFile,
  };
}

// Next step for a real case, derived from stored state only — never
// a legal determination, never an invented deadline.
export function deriveNextStep(input: {
  status: string;
  missingDocuments: number;
  openInvoices: number;
  blockingCount: number;
  audited: boolean;
}): string {
  const { status, missingDocuments, openInvoices, blockingCount } = input;
  if (status === "denied")
    return "Denied — ask your provider or an attorney about your options.";
  if (status === "closed") return "Case closed.";
  if (status === "approved")
    return "Approved — follow your provider's next steps for your green card.";
  if (status === "rfe")
    return "Respond to the RFE — check the deadline and the documents your provider requested.";
  if (status === "interview")
    return "Prepare for your interview — open Interview Prep.";
  if (status === "filed" || status === "uscis_pending")
    return "Filed — watch for USCIS updates; your provider records each status change.";
  if (blockingCount > 0)
    return `Clear ${blockingCount} blocking item${blockingCount === 1 ? "" : "s"} in your packet audit.`;
  if (missingDocuments > 0)
    return `Upload ${missingDocuments} missing document${missingDocuments === 1 ? "" : "s"}.`;
  if (openInvoices > 0)
    return "Pay the open invoice(s) to keep your case moving.";
  if (status === "ready_to_sign") return "Review and sign your packet.";
  if (status === "in_preparation") return "Your provider is drafting your forms.";
  if (status === "documents_pending") return "Upload your documents.";
  if (status === "intake") return "Complete your intake.";
  return "Check your case for the next step.";
}

// Which cases the caller may see, by role. The route enforces this
// server-side; the client never chooses it.
//
// §7a DECIDED Dec 3, 2026 (founder routing build): admin/founder
// see ALL cases — full visibility, matching the founder/admin full
// reads migration 0003 §7a already permits in RLS. This is the
// policy switch, not a migration: no RLS change was needed.
// Clients still see only their own cases; professionals still see
// only cases assigned to them.
export type MyCasesScope =
  | { kind: "client"; column: "client_id" }
  | { kind: "provider"; column: "assigned_provider_id" }
  | { kind: "admin" }
  | { kind: "denied"; reason: string };

export function myCasesScope(role: string): MyCasesScope {
  if (role === "client" || role === "law_student")
    return { kind: "client", column: "client_id" };
  if (role === "preparer" || role === "attorney" || role === "nonprofit")
    return { kind: "provider", column: "assigned_provider_id" };
  if (role === "admin" || role === "founder") return { kind: "admin" };
  return {
    kind: "denied",
    reason: `Unknown role "${role}" — no cases are shown.`,
  };
}

// The shape /api/my-cases returns per case. Shared by the route and
// the client components that render real cases.
export type MyCaseSummary = {
  id: string;
  forms: string[];
  status: string;
  statusLabel: string;
  caseFor: string;
  helpNeeded: string;
  serviceOption: string;
  assignedAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: { id: string; fullName: string; email: string; phone: string | null } | null;
  provider: {
    id: string;
    fullName: string;
    role: string;
    email: string | null;
    phone: string | null;
  } | null;
  readiness: CaseReadiness;
  documents: {
    total: number;
    accepted: number;
    underReview: number;
    retakeRequested: number;
    uploaded: number;
  };
  missingDocuments: number;
  invoices: {
    id: string;
    description: string;
    formCode: string | null;
    serviceFeeCents: number;
    uscisFeeCents: number;
    status: string;
    dueAt: string | null;
    paidAt: string | null;
  }[];
  openInvoiceCents: number;
  nextStep: string;
  /** Saved sponsor-qualifier / scanner result attached to this
   *  case (Dec 3, 2026, Stream A — migration 0045). Null when no
   *  result is attached. The summary line is the shortfall line
   *  the client sees ("Sponsor shortfall $X — … joint sponsor
   *  (I-864) or household member (I-864A) may be needed"). */
  qualifier: QualifierResultSummary | null;
  /** Latest recorded agency status for this case (Dec 3, 2026,
   *  real-account readiness fix): the most recent case_watch row
   *  — uscis_status as recorded by the provider (manual entry or
   *  sandbox check), sanitised server-side, with the date it was
   *  recorded and the source (uscis_sandbox = mock data, never a
   *  live lookup). Null when no status has been recorded yet.
   *  Without this, /portal showed only the stage ("Filed with
   *  USCIS") while /today showed the status text itself. */
  agencyStatus: {
    status: string;
    at: string | null;
    source: string | null;
  } | null;
  /** Helper view (Dec 3, 2026 — family helper access, migration
   *  0049): true when this summary was reached through a helper
   *  invite rather than as the case client. A helper summary is
   *  REDACTED — invoices is always [], openInvoiceCents is always
   *  0, client is always null — and helperChecklist carries the
   *  document checklist (packet audit items) the helper may see.
   *  Absent (undefined) for ordinary client / provider summaries. */
  viaHelper?: boolean;
  /** Staff view (Dec 12, 2026 — shop staff seat, migration 0064):
   *  true when this summary was reached through the shop's staff
   *  seat (src/lib/staffSeat.ts). A staff summary is REDACTED for
   *  money — invoices is always [], openInvoiceCents is always 0,
   *  paymentSchedule is always [] and qualifier is always null —
   *  but the client and provider stay visible: staff work WITH
   *  the client, for the shop. Absent for ordinary summaries. */
  viaStaff?: boolean;
  helperChecklist?: {
    label: string;
    status: string;
    blocking: boolean;
  }[];
  /** Real packet_audit_items rows for this case (Dec 3, 2026,
   *  Stream 4 — Bundle Completion Check). The completion check
   *  computes per-form / per-document states from these rows live;
   *  no readiness flag is stored. Helpers get the same rows their
   *  helperChecklist already exposes (label/status/blocking only). */
  auditItems?: {
    label: string;
    rule: string;
    status: string;
    blocking: boolean;
  }[];
  /** Pay-in-3 payment schedule (Dec 4, 2026): the instalments
   *  still to pay, on the days the client picked, with how each
   *  is collected ("auto" = charged automatically to the card
   *  they paid with; "link" = pay with a payment link). Empty
   *  for Pay in Full. Helpers never see it (redacted with the
   *  money — see helperAccess.redactSummaryForHelper). */
  paymentSchedule: {
    installment: number;
    amountCents: number;
    dueDate: string | null;
    status: string;
    collection: "auto" | "link";
  }[];
  /** Post-filing case tracker (Dec 11, 2026, Part 3 —
   *  lib/caseTracker.ts): the 7 derived stages + the dark-period
   *  steps, built by /api/my-cases from the case's recorded
   *  status, its case_shipments_and_notices rows, and its
   *  case_watch receipt (MASKED — a full receipt number is never
   *  in this summary). Optional: absent when the tracker reads
   *  failed (the route never fails the case list over them). */
  tracker?: CaseTracker;
  /** Client-for-Life milestones (Dec 12, 2026 — lib/clientMilestones):
   *  computed by /api/my-cases ONLY from an approval notice record
   *  (case_shipments_and_notices record_type='approval') on this case.
   *  Absent/empty when no such record exists — never invented. */
  milestones?: ClientMilestone[];
};
