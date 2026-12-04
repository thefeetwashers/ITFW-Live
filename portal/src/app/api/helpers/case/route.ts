// GET /api/helpers/case?caseId= — the scoped case view for a HELPER.
//
// Family helper access (Dec 3, 2026 — migration 0049): a helper who
// was invited to this case and accepted sees the document checklist
// and what is missing, the case status, and document COUNTS —
// nothing else. The response is built by scopeHelperCaseView()
// (src/lib/helperAccess.ts): invoices, messages and the full file
// are replaced by redaction notices and are NEVER in the returned
// object. No document contents, no storage paths, no download links,
// no DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
//
// Server-side scoping only: the caller is resolved from their Bearer
// token (resolveDiyCaller) and the helper row is verified in code
// against THIS case (helperMemberForCase — accepted, not revoked,
// relationship 'Helper'). A client-supplied id is never trusted.
//
// Responses: 200 { ok, view }; 400 missing caseId; 401 not signed
// in; 403 not an active helper on this case — this is the negative
// test: a helper for case A asking for case B gets 403, and a
// removed helper gets 403; 404 case not found; 501 Supabase not
// configured. A helper can NEVER sign or submit through here —
// signing lives on /api/service-agreement, which requires the caller
// to be the case client.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  auditItemsFromRows,
  caseReadinessFromItems,
  deriveNextStep,
  CASE_STATUS_LABELS,
} from "@/lib/caseReadiness";
import {
  helperMemberForCase,
  scopeHelperCaseView,
  type HelperCaseShared,
} from "@/lib/helperAccess";
import { sanitizeUscisText } from "@/lib/uscis";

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

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const caseId = new URL(req.url).searchParams.get("caseId") ?? "";
  if (!caseId) {
    return NextResponse.json(
      { ok: false, error: "Choose a case to view." },
      { status: 400 }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so this case cannot be read right now." },
      { status: 501 }
    );
  }

  // The ONLY gate: an active helper row linking THIS account to THIS
  // case. A helper for case A, a revoked helper, an unaccepted
  // invite, or anyone else gets the same 403 — no information about
  // whether the case exists leaks through this branch.
  const member = await helperMemberForCase(admin, caller.accountId, caseId);
  if (!member) {
    return NextResponse.json(
      { ok: false, error: "You are not a helper on this case." },
      { status: 403 }
    );
  }

  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, forms, status")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "That case could not be found." },
      { status: 404 }
    );
  }
  const c = caseRow as Row;
  const status = str(c.status);
  const forms = strArr(c.forms);

  const [
    { data: auditData },
    { data: docData },
    { data: inboxData },
    { data: watchData },
  ] = await Promise.all([
    admin
      .from("packet_audit_items")
      .select("case_id, rule, label, weight, status, blocking, detail")
      .eq("case_id", caseId),
    admin
      .from("documents")
      .select("id, case_id, review_status")
      .eq("case_id", caseId),
    admin
      .from("inbox_items")
      .select("id, case_id, type, status, title")
      .eq("case_id", caseId)
      .eq("type", "missing_document")
      .eq("status", "missing"),
    admin
      .from("case_watch")
      .select("case_id, uscis_status, uscis_status_at, uscis_checked_at, uscis_status_source")
      .eq("case_id", caseId)
      .order("uscis_status_at", { ascending: false })
      .limit(1),
  ]);

  const auditItems = auditItemsFromRows(asRows(auditData));
  const readiness = caseReadinessFromItems(auditItems);
  const caseDocs = asRows(docData);
  const missingTitles = asRows(inboxData)
    .map((r) => str(r.title))
    .filter(Boolean);
  const watchRow = asRows(watchData)[0];
  const agencyStatusText = watchRow
    ? sanitizeUscisText(str(watchRow.uscis_status) || null)
    : null;

  const shared: HelperCaseShared = {
    status,
    statusLabel: CASE_STATUS_LABELS[status] ?? status,
    // openInvoices is 0 on purpose: the next step shown to a helper
    // never mentions money — invoices are not theirs to see or pay.
    nextStep: deriveNextStep({
      status,
      missingDocuments: missingTitles.length,
      openInvoices: 0,
      blockingCount: readiness.blockingCount,
      audited: readiness.audited,
    }),
    forms,
    checklist: auditItems.map((i) => ({
      label: i.label,
      status: i.status,
      blocking: i.blocking,
    })),
    audited: readiness.audited,
    missingDocuments: missingTitles,
    documents: {
      total: caseDocs.length,
      accepted: caseDocs.filter((d) => str(d.review_status) === "accepted").length,
      underReview: caseDocs.filter((d) => str(d.review_status) === "under_review").length,
      retakeRequested: caseDocs.filter((d) => str(d.review_status) === "retake_requested").length,
      uploaded: caseDocs.filter((d) => str(d.review_status) === "uploaded").length,
    },
    agencyStatus:
      agencyStatusText && watchRow
        ? {
            status: agencyStatusText,
            at: str(watchRow.uscis_status_at) || str(watchRow.uscis_checked_at) || null,
            source: str(watchRow.uscis_status_source) || null,
          }
        : null,
  };

  return NextResponse.json({ ok: true, view: scopeHelperCaseView(member, shared) });
}
