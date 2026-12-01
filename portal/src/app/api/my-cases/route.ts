// GET /api/my-cases — the signed-in caller's REAL cases, from the DB.
//
// Server-side scoping only (the /api/me + /api/today pattern):
// the caller is resolved from their Bearer token with
// resolveDiyCaller() (lib/diy.ts) — an account id in the query is
// never trusted. A client sees only cases where client_id is their
// own account; a professional (preparer / attorney / nonprofit)
// sees only cases where assigned_provider_id is their own account.
// A client NEVER sees another client's case, and a professional
// NEVER sees a case that is not assigned to them.
//
// Founder/admin full-case visibility is deliberately NOT here: the
// §7a decision (migration 0003) is still open, so an admin gets an
// honest 403, not a list. The admin verification queue stays the
// only admin view.
//
// Readiness is the canonical score: packet_audit_items rows for the
// case scored by computePacketReadiness() (lib/caseReadiness.ts) —
// the same rows and scorer /api/generate-packet enforces at 100%.
// A case with no audit rows reports audited:false, never a score.
//
// Responses:
//   200 { ok, role, accountId, cases: MyCaseSummary[] }
//   401 not signed in / token invalid
//   403 no Immigration account, or admin (see above)
//   501 Supabase not configured — fail closed
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  auditItemsFromRows,
  caseReadinessFromItems,
  deriveNextStep,
  myCasesScope,
  CASE_STATUS_LABELS,
  type MyCaseSummary,
} from "@/lib/caseReadiness";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : [];
const num = (v: unknown): number => (typeof v === "number" ? v : 0);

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
  const accountId = caller.accountId;
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so your cases cannot be read. Nothing is shown." },
      { status: 501 }
    );
  }
  const { data: accountRow, error: accountError } = await admin
    .from("accounts")
    .select("id, role, full_name")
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
  if (scope.kind === "denied") {
    return NextResponse.json({ ok: false, error: scope.reason }, { status: 403 });
  }

  const { data: caseData, error: caseError } = await admin
    .from("cases")
    .select(
      "id, client_id, assigned_provider_id, assigned_provider_role, case_for, help_needed, service_option, forms, status, assigned_at, created_at, updated_at"
    )
    .eq(scope.column, accountId)
    .order("created_at", { ascending: false });
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: "Your cases could not be read." },
      { status: 502 }
    );
  }
  const cases = asRows(caseData);
  if (cases.length === 0) {
    return NextResponse.json({ ok: true, role, accountId, cases: [] });
  }
  const caseIds = cases.map((c) => str(c.id)).filter(Boolean);

  // Per-case stored rows (existing tables only).
  const [
    { data: auditData },
    { data: invoiceData },
    { data: docData },
    { data: inboxData },
  ] = await Promise.all([
    admin
      .from("packet_audit_items")
      .select("case_id, rule, label, weight, status, blocking, detail")
      .in("case_id", caseIds),
    admin
      .from("invoices")
      .select("id, case_id, description, form_code, service_fee_cents, uscis_fee_cents, status, due_at, paid_at")
      .in("case_id", caseIds)
      .order("created_at", { ascending: false }),
    admin
      .from("documents")
      .select("id, case_id, review_status")
      .in("case_id", caseIds),
    admin
      .from("inbox_items")
      .select("id, case_id, type, status")
      .in("case_id", caseIds)
      .eq("type", "missing_document"),
  ]);

  // The other side of each case: the client (for professionals) or
  // the assigned provider (for clients). Names + contact only — no
  // DOB, A-Number, SSN or passport number is ever selected.
  const otherIds = Array.from(
    new Set(
      cases.flatMap((c) =>
        scope.kind === "provider"
          ? [str(c.client_id)]
          : [str(c.assigned_provider_id)]
      ).filter(Boolean)
    )
  );
  const others = new Map<string, Row>();
  if (otherIds.length > 0) {
    const { data: otherData } = await admin
      .from("accounts")
      .select("id, role, full_name, email, phone")
      .in("id", otherIds);
    for (const r of asRows(otherData)) others.set(str(r.id), r);
  }

  const summaries: MyCaseSummary[] = cases.map((c) => {
    const caseId = str(c.id);
    const auditItems = auditItemsFromRows(
      asRows(auditData).filter((r) => str(r.case_id) === caseId)
    );
    const readiness = caseReadinessFromItems(auditItems);
    const caseInvoices = asRows(invoiceData)
      .filter((r) => str(r.case_id) === caseId)
      .map((r) => ({
        id: str(r.id),
        description: str(r.description),
        formCode: str(r.form_code) || null,
        serviceFeeCents: num(r.service_fee_cents),
        uscisFeeCents: num(r.uscis_fee_cents),
        status: str(r.status),
        dueAt: str(r.due_at) || null,
        paidAt: str(r.paid_at) || null,
      }));
    const openInvoiceCents = caseInvoices
      .filter((i) => ["open", "pending", "past_due"].includes(i.status))
      .reduce((s, i) => s + i.serviceFeeCents + i.uscisFeeCents, 0);
    const caseDocs = asRows(docData).filter((r) => str(r.case_id) === caseId);
    const missingDocuments = asRows(inboxData).filter(
      (r) => str(r.case_id) === caseId && str(r.status) === "missing"
    ).length;
    const status = str(c.status);
    const other =
      scope.kind === "provider"
        ? others.get(str(c.client_id))
        : others.get(str(c.assigned_provider_id));
    return {
      id: caseId,
      forms: strArr(c.forms),
      status,
      statusLabel: CASE_STATUS_LABELS[status] ?? status,
      caseFor: str(c.case_for),
      helpNeeded: str(c.help_needed),
      serviceOption: str(c.service_option),
      assignedAt: str(c.assigned_at) || null,
      createdAt: str(c.created_at),
      updatedAt: str(c.updated_at),
      client:
        scope.kind === "provider" && other
          ? {
              id: str(other.id),
              fullName: str(other.full_name),
              email: str(other.email),
              phone: str(other.phone) || null,
            }
          : null,
      provider:
        scope.kind === "client" && other
          ? {
              id: str(other.id),
              fullName: str(other.full_name),
              role: str(other.role),
            }
          : null,
      readiness,
      documents: {
        total: caseDocs.length,
        accepted: caseDocs.filter((d) => str(d.review_status) === "accepted").length,
        underReview: caseDocs.filter((d) => str(d.review_status) === "under_review").length,
        retakeRequested: caseDocs.filter((d) => str(d.review_status) === "retake_requested").length,
        uploaded: caseDocs.filter((d) => str(d.review_status) === "uploaded").length,
      },
      missingDocuments,
      invoices: caseInvoices,
      openInvoiceCents,
      nextStep: deriveNextStep({
        status,
        missingDocuments,
        openInvoices: caseInvoices.filter((i) =>
          ["open", "pending", "past_due"].includes(i.status)
        ).length,
        blockingCount: readiness.blockingCount,
        audited: readiness.audited,
      }),
    };
  });

  return NextResponse.json({ ok: true, role, accountId, cases: summaries });
}
