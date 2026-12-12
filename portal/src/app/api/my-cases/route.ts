// GET /api/my-cases — the signed-in caller's REAL cases, from the DB.
//
// Server-side scoping only (the /api/me + /api/today pattern):
// the caller is resolved from their Bearer token with
// resolveDiyCaller() (lib/diy.ts) — an account id in the query is
// never trusted. A client sees only cases where client_id is their
// own account; a professional (preparer / attorney / nonprofit)
// sees only cases where assigned_provider_id is their own account.
// A client NEVER sees another client's case, and a professional
// NEVER sees a case that is not assigned to them. A helper (Dec 3,
// 2026 — migration 0049, src/lib/helperAccess.ts) additionally sees
// the ONE case they were invited to and accepted — redacted
// (viaHelper: true; no client, no invoices, no money, no qualifier
// line). A revoked helper sees nothing.
//
// §7a DECIDED Dec 3, 2026 (founder routing build): admin/founder
// see ALL cases (myCasesScope kind "admin" — no column filter).
// That matches the founder/admin full reads migration 0003 §7a
// already permits in RLS; this is the policy switch, not a migration.
//
// Readiness is the canonical score: packet_audit_items rows for the
// case scored by computePacketReadiness() (lib/caseReadiness.ts) —
// the same rows and scorer /api/generate-packet enforces at 100%.
// A case with no audit rows reports audited:false, never a score.
//
// Responses:
//   200 { ok, role, accountId, cases: MyCaseSummary[] }
//   401 not signed in / token invalid
//   403 no Immigration account, or unknown role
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
import {
  qualifierSummaryFromRow,
  type QualifierResultSummary,
} from "@/lib/qualifierResults";
import {
  helperCasesForAccount,
  redactSummaryForHelper,
} from "@/lib/helperAccess";
import {
  STAFF_SEAT_NOT_READY_MESSAGE,
  redactSummaryForStaff,
  resolveStaffShop,
  type StaffShop,
} from "@/lib/staffSeat";
import { sanitizeUscisText } from "@/lib/uscis";
import { buildCaseTracker } from "@/lib/caseTracker";
import { approvalDateFromShipments, buildMilestonesForCase } from "@/lib/clientMilestones";
import { maskReceiptNumber } from "@/lib/caseTracking";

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

  // Shop staff seat (Dec 12, 2026 — migration 0064,
  // src/lib/staffSeat.ts): a staff caller sees their SHOP's cases —
  // the cases assigned to the shop OWNER's account — through the
  // provider scope, with money redacted (redactSummaryForStaff
  // below). The staff member's own account id never scopes a case
  // query: staff hold no cases of their own. No accepted seat, no
  // cases (fail closed).
  let staffShop: StaffShop | null = null;
  if (role === "staff") {
    const resolved = await resolveStaffShop(admin, accountId);
    if (!resolved.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: resolved.migrationPending
            ? STAFF_SEAT_NOT_READY_MESSAGE
            : "Your staff seat is not active. Ask your shop to invite you again.",
        },
        { status: resolved.migrationPending ? 503 : 403 }
      );
    }
    staffShop = resolved.shop;
  }
  const scope = staffShop
    ? ({ kind: "provider", column: "assigned_provider_id" } as const)
    : myCasesScope(role);
  if (scope.kind === "denied") {
    return NextResponse.json({ ok: false, error: scope.reason }, { status: 403 });
  }
  // The id the case query filters on: the caller's own account —
  // or, for staff, the shop owner's account.
  const scopeAccountId = staffShop ? staffShop.ownerAccountId : accountId;

  // Admin scope has no column filter: every case is read. Client /
  // professional scopes filter on their own column (see
  // myCasesScope in lib/caseReadiness.ts).
  const casesQuery = admin
    .from("cases")
    .select(
      "id, client_id, assigned_provider_id, assigned_provider_role, case_for, help_needed, service_option, forms, status, assigned_at, created_at, updated_at"
    );
  const { data: caseData, error: caseError } = await (
    scope.kind === "admin"
      ? casesQuery
      : casesQuery.eq(scope.column, scopeAccountId)
  ).order("created_at", { ascending: false });
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: "Your cases could not be read." },
      { status: 502 }
    );
  }
  const cases = asRows(caseData);

  // Family helper access (Dec 3, 2026 — migration 0049): an account
  // that actively helps on a case (accepted, not revoked
  // case_family_members row, relationship 'Helper') sees THAT case
  // too, redacted (see below). Admin scope already reads every case,
  // so helpers are merged only for client / provider scopes. A case
  // the caller already sees as client or provider is never
  // downgraded to the redacted helper view — the helper merge only
  // adds cases that are otherwise missing.
  const helperCaseIds = new Set<string>();
  if (scope.kind !== "admin" && !staffShop) {
    const helperIds = await helperCasesForAccount(admin, accountId);
    const missing = helperIds.filter(
      (id) => !cases.some((c) => str(c.id) === id)
    );
    if (missing.length > 0) {
      const { data: helperCaseData } = await admin
        .from("cases")
        .select(
          "id, client_id, assigned_provider_id, assigned_provider_role, case_for, help_needed, service_option, forms, status, assigned_at, created_at, updated_at"
        )
        .in("id", missing)
        .order("created_at", { ascending: false });
      for (const r of asRows(helperCaseData)) {
        cases.push(r);
        helperCaseIds.add(str(r.id));
      }
    }
  }

  if (cases.length === 0) {
    return NextResponse.json({ ok: true, role, accountId, cases: [] });
  }
  const caseIds = cases.map((c) => str(c.id)).filter(Boolean);

  // Saved qualifier result attached to each case (Dec 3, 2026,
  // Stream A — migration 0045). DEFENSIVE read: before 0045 runs
  // the table does not exist, and the route must keep returning
  // cases — so a missing-table error means "no qualifier lines",
  // never a failed cases list. The rows are already scoped by the
  // case list above (the caller only ever sees their own cases),
  // so no second ownership check is needed here.
  const qualifierByCase = new Map<string, QualifierResultSummary>();
  try {
    const { data: qrData, error: qrError } = await admin
      .from("qualifier_results")
      .select("*")
      .in("case_id", caseIds)
      .order("created_at", { ascending: false });
    if (!qrError && Array.isArray(qrData)) {
      for (const r of qrData as Row[]) {
        const cid = str(r["case_id"]);
        if (cid && !qualifierByCase.has(cid)) {
          qualifierByCase.set(cid, qualifierSummaryFromRow(r));
        }
      }
    }
  } catch {
    // Pre-0045 (or any read failure): cases render without a
    // qualifier line. Never fail the whole list over it.
  }

  // Latest recorded agency status per case (Dec 3, 2026,
  // real-account readiness fix): the most recent case_watch row
  // (uscis_status / uscis_status_at / uscis_status_source).
  // DEFENSIVE read like the qualifier read above — a read failure
  // means "no status line", never a failed cases list. The status
  // text is sanitised server-side (the sandbox API returns a real
  // <a> tag in the text; React would otherwise escape it into
  // literal markup on /portal). Rows are already scoped by the
  // case list above, so no second ownership check is needed.
  const agencyStatusByCase = new Map<
    string,
    { status: string; at: string | null; source: string | null }
  >();
  try {
    const { data: watchData, error: watchError } = await admin
      .from("case_watch")
      .select("case_id, uscis_status, uscis_status_at, uscis_checked_at, uscis_status_source")
      .in("case_id", caseIds)
      .order("uscis_status_at", { ascending: false, nullsFirst: false });
    if (!watchError && Array.isArray(watchData)) {
      for (const r of watchData as Row[]) {
        const cid = str(r["case_id"]);
        if (!cid || agencyStatusByCase.has(cid)) continue;
        const status = sanitizeUscisText(str(r["uscis_status"]) || null);
        if (!status) continue;
        agencyStatusByCase.set(cid, {
          status,
          at: str(r["uscis_status_at"]) || str(r["uscis_checked_at"]) || null,
          source: str(r["uscis_status_source"]) || null,
        });
      }
    }
  } catch {
    // No status line: cases render with the stage only.
  }

  // Case Tracker inputs (Dec 11, 2026, Part 3 — lib/caseTracker.ts):
  // the real case_shipments_and_notices rows for these cases, and
  // each case's case_watch receipt number. DEFENSIVE reads like
  // the qualifier / agency-status reads above — a failure of
  // EITHER read means "no tracker on any summary", never a failed
  // cases list. The receipt number is masked HERE, server-side,
  // with maskReceiptNumber (lib/caseTracking.ts) before it is
  // stored in the map: a full receipt number NEVER leaves this
  // route — buildCaseTracker only ever sees the masked form.
  // Rows are already scoped by the case list above, so no second
  // ownership check is needed.
  let trackerReadsOk = true;
  const shipmentsByCase = new Map<
    string,
    { recordType: string; carrierOrAgency: string; createdAt: string }[]
  >();
  try {
    const { data: shipData, error: shipError } = await admin
      .from("case_shipments_and_notices")
      .select("case_id, record_type, carrier_or_agency, created_at")
      .in("case_id", caseIds)
      .order("created_at", { ascending: true });
    if (shipError) {
      trackerReadsOk = false;
    } else if (Array.isArray(shipData)) {
      for (const r of shipData as Row[]) {
        const cid = str(r["case_id"]);
        if (!cid) continue;
        const list = shipmentsByCase.get(cid) ?? [];
        list.push({
          recordType: str(r["record_type"]),
          carrierOrAgency: str(r["carrier_or_agency"]),
          createdAt: str(r["created_at"]),
        });
        shipmentsByCase.set(cid, list);
      }
    }
  } catch {
    trackerReadsOk = false;
  }
  const watchReceiptByCase = new Map<
    string,
    { receiptNumberMasked: string | null; recordedAt: string | null }
  >();
  try {
    const { data: receiptData, error: receiptError } = await admin
      .from("case_watch")
      .select("case_id, receipt_number, uscis_status_at, created_at")
      .in("case_id", caseIds)
      .order("uscis_status_at", { ascending: false, nullsFirst: false });
    if (receiptError) {
      trackerReadsOk = false;
    } else if (Array.isArray(receiptData)) {
      for (const r of receiptData as Row[]) {
        const cid = str(r["case_id"]);
        if (!cid || watchReceiptByCase.has(cid)) continue;
        const rawReceipt = str(r["receipt_number"]);
        if (!rawReceipt) continue;
        watchReceiptByCase.set(cid, {
          receiptNumberMasked: maskReceiptNumber(rawReceipt),
          recordedAt:
            str(r["uscis_status_at"]) || str(r["created_at"]) || null,
        });
      }
    }
  } catch {
    trackerReadsOk = false;
  }

  // Per-case stored rows (existing tables only).
  const [
    { data: auditData },
    { data: invoiceData },
    { data: docData },
    { data: inboxData },
    { data: orderData },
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
    // Dec 4, 2026 (Pay in 3): the service orders, so the payment
    // arrangements below can be joined to their case.
    admin
      .from("service_orders")
      .select("id, case_id")
      .in("case_id", caseIds),
  ]);

  // Dec 4, 2026: the Pay-in-3 arrangements still to pay (status
  // "scheduled") for those orders — the days the client picked,
  // with how each is collected. Best-effort: a failed read means
  // an empty schedule, never a failed page.
  const orderIdToCase = new Map<string, string>();
  for (const r of asRows(orderData)) {
    if (str(r.id) && str(r.case_id)) orderIdToCase.set(str(r.id), str(r.case_id));
  }
  const arrangementByCase = new Map<string, {
    installment: number;
    amountCents: number;
    dueDate: string | null;
    status: string;
    collection: "auto" | "link";
  }[]>();
  if (orderIdToCase.size > 0) {
    try {
      const { data: arrangementData } = await admin
        .from("payment_arrangements")
        .select("order_id, installment_number, due_date, amount_cents, status, stripe_payment_link")
        .in("order_id", Array.from(orderIdToCase.keys()))
        .eq("status", "scheduled")
        .order("installment_number", { ascending: true });
      for (const r of asRows(arrangementData)) {
        const caseId = orderIdToCase.get(str(r.order_id));
        if (!caseId) continue;
        const list = arrangementByCase.get(caseId) ?? [];
        list.push({
          installment: num(r.installment_number),
          amountCents: num(r.amount_cents),
          dueDate: str(r.due_date) || null,
          status: str(r.status),
          collection:
            typeof r.stripe_payment_link === "string" && r.stripe_payment_link
              ? "link"
              : "auto",
        });
        arrangementByCase.set(caseId, list);
      }
    } catch {
      // Empty schedule — the page still renders.
    }
  }

  // The other side of each case: the client (for professionals) or
  // the assigned provider (for clients). Names + contact only — no
  // DOB, A-Number, SSN or passport number is ever selected. An admin
  // sees both sides of every case.
  const otherIds = Array.from(
    new Set(
      cases.flatMap((c) =>
        scope.kind === "admin" || staffShop
          ? [str(c.client_id), str(c.assigned_provider_id)]
          : scope.kind === "provider"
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
      scope.kind === "admin"
        ? others.get(str(c.client_id))
        : scope.kind === "provider"
          ? others.get(str(c.client_id))
          : others.get(str(c.assigned_provider_id));
    // Admin sees both sides of a case; a professional sees the
    // client; a client sees the assigned provider.
    const clientRow =
      scope.kind === "provider" || scope.kind === "admin" ? other : null;
    const providerRow =
      scope.kind === "admin" || staffShop
        ? others.get(str(c.assigned_provider_id))
        : scope.kind === "client"
          ? other
          : null;
    const summary: MyCaseSummary = {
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
      client: clientRow
        ? {
            id: str(clientRow.id),
            fullName: str(clientRow.full_name),
            email: str(clientRow.email),
            phone: str(clientRow.phone) || null,
          }
        : null,
      provider: providerRow
        ? {
            id: str(providerRow.id),
            fullName: str(providerRow.full_name),
            role: str(providerRow.role),
            // The client sees their own assigned professional's
            // contact (Dec 3, 2026 — professional dashboards): a
            // client who cannot reach their preparer cannot get
            // help. The professional's business contact is public
            // storefront information; no DOB / A-Number / SSN /
            // passport number is ever selected (see the query
            // above — id, role, full_name, email, phone only).
            email: str(providerRow.email) || null,
            phone: str(providerRow.phone) || null,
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
      // Dec 4, 2026: the Pay-in-3 schedule still to pay (empty
      // for Pay in Full). Redacted for helpers by
      // redactSummaryForHelper.
      paymentSchedule: arrangementByCase.get(caseId) ?? [],
      nextStep: deriveNextStep({
        status,
        missingDocuments,
        openInvoices: caseInvoices.filter((i) =>
          ["open", "pending", "past_due"].includes(i.status)
        ).length,
        blockingCount: readiness.blockingCount,
        audited: readiness.audited,
      }),
      qualifier: qualifierByCase.get(caseId) ?? null,
      agencyStatus: agencyStatusByCase.get(caseId) ?? null,
      // Bundle Completion Check (Stream 4, Addition A): the real
      // audit rows, so the client can compute per-form / per-document
      // completion live. Label/status/blocking/rule only — no weights,
      // no internal detail.
      auditItems: auditItems.map((i) => ({
        label: i.label,
        rule: i.rule,
        status: i.status,
        blocking: i.blocking,
      })),
    };
    // Case Tracker (Dec 11, 2026, Part 3): derived ONLY from the
    // case's recorded status, its real shipment/notice rows, and
    // its MASKED watch receipt — buildCaseTracker invents nothing.
    // Attached only when both defensive tracker reads succeeded;
    // on any read failure the summary simply has no tracker.
    if (trackerReadsOk) {
      summary.tracker = buildCaseTracker({
        status,
        shipments: shipmentsByCase.get(caseId) ?? [],
        watch: watchReceiptByCase.get(caseId) ?? null,
      });
      summary.milestones = buildMilestonesForCase({
        caseId,
        clientId: str(c.client_id),
        status,
        forms: strArr(c.forms),
        caseFor: str(c.case_for) || null,
        helpNeeded: str(c.help_needed) || null,
        serviceOption: str(c.service_option) || null,
        approvalDate: approvalDateFromShipments(shipmentsByCase.get(caseId) ?? []),
        approvalBasis: "approval_shipment",
      });
    }
    // Helper view: the client, the invoices, the money and the
    // qualifier line are stripped — the helper sees status,
    // checklist, missing items and document COUNTS only. A case the
    // caller already sees as client / provider keeps its full view.
    // The tracker is KEPT on helper summaries on purpose:
    // redactSummaryForHelper does not strip it, because it is
    // status-only data (stage states + dates of notices) and its
    // receipt number is already masked server-side — the same
    // category as the status and checklist a helper may already
    // see, and it carries no client contact, money, or full
    // receipt number.
    // Staff view: the shop's money is stripped (invoices, open
    // balance, payment schedule, qualifier line) — the client and
    // the provider (their shop owner) stay visible. The tracker is
    // kept, as on helper summaries: status-only data with an
    // already-masked receipt number.
    if (staffShop) return redactSummaryForStaff(summary);
    return helperCaseIds.has(caseId)
      ? redactSummaryForHelper(summary)
      : summary;
  });

  return NextResponse.json({ ok: true, role, accountId, cases: summaries });
}
