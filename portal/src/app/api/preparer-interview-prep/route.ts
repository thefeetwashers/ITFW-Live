// GET /api/preparer-interview-prep — Interview Prep for the cases
// ASSIGNED to the signed-in professional (Dec 11, 2026, Interview
// School Part 4).
//
// TWO-HOUSE LAW (locked): a professional sees ONLY cases assigned
// to them (cases.assigned_provider_id = their account). Scoping
// mirrors /api/my-cases and /api/case-status exactly:
//   * The caller is resolved from the Bearer token with
//     resolveDiyCaller() (lib/diy.ts) — an account id in the query
//     is never trusted. No token → 401; no account → 403; no
//     Supabase env → 501 fail-closed (resolveDiyCaller and the
//     service-client check below both fail closed).
//   * The caller's role goes through myCasesScope()
//     (lib/caseReadiness.ts): provider scope filters on
//     assigned_provider_id = the caller's account id; admin scope
//     may read all (matching the sibling routes' §7a behaviour);
//     CLIENT-scope callers get 403 — this is a professional back
//     office view, never a second door into a client's own data.
//
// Practice data is read ONLY from audit_log rows matching the
// practice-data contract exactly (action
// "interview_practice_scored", entity_type "interview_practice"),
// linked to the case when detail->>'caseId' = the case id OR
// entity_id = the case id. Aggregation is summarizePractice()
// (lib/preparerInterviewPrep.ts) — malformed rows are skipped and
// no count, session, or date is ever invented: a case with no
// practice rows reports "No practice recorded yet".
//
// What-to-bring status comes from the case's real rows only: the
// documents table counted by review_status (the same shape
// /api/my-cases returns) and packet readiness from
// packet_audit_items via caseReadinessFromItems()
// (lib/caseReadiness.ts) — the canonical scorer. A case with no
// audit rows reports score null ("not audited yet"), never 0%.
//
// DEFENSIVE READS: every sub-read (audit items, documents,
// practice) is best-effort per case — a failed sub-read yields
// that case's honest empty values, never a 500 for the whole list.
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route. No client name or contact is
// returned — the card is labelled by forms + status only.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  auditItemsFromRows,
  caseReadinessFromItems,
  myCasesScope,
  CASE_STATUS_LABELS,
} from "@/lib/caseReadiness";
import {
  readinessLineFor,
  summarizePractice,
  trackIdForForms,
  trackLabelFor,
  type PracticeSummary,
} from "@/lib/preparerInterviewPrep";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : [];

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Interview stage label for the readiness line: the case's own
// status, in plain words. A case in the interview status is an
// interview that has been scheduled (the label
// whatsappCaseUpdates.ts uses for the same status); every other
// status uses the canonical CASE_STATUS_LABELS.
function interviewStageLabelFor(status: string): string {
  if (status === "interview") return "Interview scheduled";
  return CASE_STATUS_LABELS[status] ?? (status || "Not set");
}

// Practice rows for ONE case, per the contract: action +
// entity_type must match exactly, and the row must be linked to
// the case by entity_id (case-linked runs store the case id
// there) OR by detail.caseId. Best-effort: any read failure
// returns no rows, so the case honestly reports no practice.
async function practiceRowsForCase(
  admin: SupabaseClient,
  caseId: string
): Promise<Row[]> {
  const byId = new Map<string, Row>();
  const collect = (data: unknown) => {
    for (const r of asRows(data)) {
      const detail = r.detail;
      const detailCaseId =
        detail && typeof detail === "object" && !Array.isArray(detail)
          ? str((detail as Row).caseId)
          : "";
      // A row only counts for this case when it is actually linked
      // to it — the query filters are the first gate, this check
      // is the second (a detail.caseId naming another case never
      // leaks into this case's summary).
      if (str(r.entity_id) !== caseId && detailCaseId !== caseId) continue;
      const key = str(r.id) || `${str(r.created_at)}-${byId.size}`;
      if (!byId.has(key)) byId.set(key, r);
    }
  };
  try {
    const { data, error } = await admin
      .from("audit_log")
      .select("id, created_at, detail, entity_id")
      .eq("action", "interview_practice_scored")
      .eq("entity_type", "interview_practice")
      .eq("entity_id", caseId)
      .order("created_at", { ascending: false });
    if (!error) collect(data);
  } catch {
    // No rows — the case reports no practice recorded.
  }
  try {
    const { data, error } = await admin
      .from("audit_log")
      .select("id, created_at, detail, entity_id")
      .eq("action", "interview_practice_scored")
      .eq("entity_type", "interview_practice")
      .filter("detail->>caseId", "eq", caseId)
      .order("created_at", { ascending: false });
    if (!error) collect(data);
  } catch {
    // No rows — the case reports no practice recorded.
  }
  return Array.from(byId.values());
}

export async function GET(req: Request) {
  // Bearer verification FIRST (the sibling-route pattern): no
  // token → 401, no account → 403, no Supabase env → 501.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const accountId = caller.accountId;
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Supabase is not configured, so interview prep cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const { data: accountRow, error: accountError } = await admin
    .from("accounts")
    .select("id, role")
    .eq("id", accountId)
    .maybeSingle();
  if (accountError || !accountRow) {
    return NextResponse.json(
      { ok: false, error: "No Immigration account exists for this login." },
      { status: 403 }
    );
  }
  const role = str((accountRow as Row).role);
  const scope = myCasesScope(role);
  // Professional back office only: client-scope callers (clients
  // and law students, who scope to their own cases in /api/my-cases)
  // get 403 here, as do unknown roles.
  if (scope.kind === "client") {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Interview prep in the preparer back office is for the professional assigned to a case. Clients see their own practice in Interview School.",
      },
      { status: 403 }
    );
  }
  if (scope.kind === "denied") {
    return NextResponse.json(
      { ok: false, error: scope.reason },
      { status: 403 }
    );
  }

  // The case list itself is the scope gate (Two-House Law):
  // provider scope filters on assigned_provider_id = the caller's
  // account id — a professional NEVER receives a case that is not
  // assigned to them. Admin scope has no column filter (all cases),
  // matching /api/my-cases §7a. Every sub-read below is keyed to
  // THIS list, so nothing outside it can leak into a summary.
  const casesQuery = admin
    .from("cases")
    .select("id, forms, status, created_at, updated_at")
    .order("created_at", { ascending: false });
  const { data: caseData, error: caseError } = await (
    scope.kind === "admin"
      ? casesQuery
      : casesQuery.eq(scope.column, accountId)
  );
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: "Your assigned cases could not be read." },
      { status: 502 }
    );
  }
  const cases = asRows(caseData);
  if (cases.length === 0) {
    return NextResponse.json({ ok: true, role, accountId, cases: [] });
  }
  const caseIds = cases.map((c) => str(c.id)).filter(Boolean);

  // Packet audit rows for the scoped cases (defensive: a failed
  // read means "not audited yet" per case, never a failed list).
  let auditRows: Row[] = [];
  try {
    const { data, error } = await admin
      .from("packet_audit_items")
      .select("case_id, rule, label, weight, status, blocking, detail")
      .in("case_id", caseIds);
    if (!error) auditRows = asRows(data);
  } catch {
    auditRows = [];
  }

  // Document rows for the scoped cases (defensive, same rule).
  let docRows: Row[] = [];
  try {
    const { data, error } = await admin
      .from("documents")
      .select("id, case_id, review_status")
      .in("case_id", caseIds);
    if (!error) docRows = asRows(data);
  } catch {
    docRows = [];
  }

  // Practice rows per case (defensive per case — see helper).
  const practiceByCase = new Map<string, PracticeSummary>();
  await Promise.all(
    caseIds.map(async (caseId) => {
      const rows = await practiceRowsForCase(admin, caseId);
      practiceByCase.set(caseId, summarizePractice(rows));
    })
  );

  const summaries = cases.map((c) => {
    const caseId = str(c.id);
    const forms = strArr(c.forms);
    const status = str(c.status);
    const readiness = caseReadinessFromItems(
      auditItemsFromRows(
        auditRows.filter((r) => str(r.case_id) === caseId)
      )
    );
    const caseDocs = docRows.filter((r) => str(r.case_id) === caseId);
    const documents = {
      total: caseDocs.length,
      accepted: caseDocs.filter((d) => str(d.review_status) === "accepted")
        .length,
      underReview: caseDocs.filter(
        (d) => str(d.review_status) === "under_review"
      ).length,
      retakeRequested: caseDocs.filter(
        (d) => str(d.review_status) === "retake_requested"
      ).length,
      uploaded: caseDocs.filter((d) => str(d.review_status) === "uploaded")
        .length,
    };
    const trackId = trackIdForForms(forms);
    const practice =
      practiceByCase.get(caseId) ?? summarizePractice([]);
    const interviewStageLabel = interviewStageLabelFor(status);
    const readinessLine = readinessLineFor({
      documentsReadyPct: readiness.score,
      blockingCount: readiness.blockingCount,
      interviewStageLabel,
      practice,
    });
    return {
      caseId,
      forms,
      status,
      statusLabel: CASE_STATUS_LABELS[status] ?? status,
      trackId,
      trackLabel: trackLabelFor(trackId),
      practice,
      documents,
      readiness: {
        audited: readiness.audited,
        score: readiness.score,
        blockingCount: readiness.blockingCount,
        readyToFile: readiness.readyToFile,
      },
      documentsReadyPct: readiness.score,
      blockingCount: readiness.blockingCount,
      interviewStageLabel,
      readinessLine,
    };
  });

  return NextResponse.json({ ok: true, role, accountId, cases: summaries });
}
