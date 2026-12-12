// Virtual Assistant activity — everything the assistant did,
// from the real stores (Dec 12, 2026).
//
// Sources (no parallel VA log exists, by design):
//   * notification_logs — the email legs: VA stage keys
//     (va:<automation>), the deadline digest
//     (deadline_reminder_digest), Pay-in-3 advances
//     (pay_in_3_advance:<n>:<date>) and human case-status
//     notices (case_status_update).
//   * audit_log — the VA's own decisions: sends, queues, pauses
//     (va_notice_* / va_desk_notice_*), appointment
//     confirmations, toggles, drafts created, briefs.
//   * dashboard_email_drafts — the draft queue (status 'draft'),
//     with VA-created rows flagged from the audit trail.
//
// SCOPING (Two-House Law): a professional sees activity for the
// cases assigned to them — nobody else's. The founder (owner
// gate) and the admin spare key see the Main House view: every
// case. A stranger gets the office-team refusal, never data.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { getDraftTemplate } from "@/lib/draftedEmails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

type Row = Record<string, unknown>;
const asRows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. The assistant's activity cannot be read." },
      { status: 503 },
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = (accountRow as { role?: string } | null)?.role ?? "";
  const isOwner = role === "admin" || isFounderAccountId(caller.accountId);
  if (!isOwner && !PROFESSIONAL_ROLES.includes(role)) {
    return NextResponse.json(
      { ok: false, error: "The Office Assistant panel is for the office team." },
      { status: 403 },
    );
  }

  // The caller's case scope. Owner → every case (null = no
  // filter). A professional → only cases assigned to them.
  let caseScope: string[] | null = null;
  if (!isOwner) {
    const { data: caseRows } = await admin
      .from("cases")
      .select("id")
      .eq("assigned_provider_id", caller.accountId)
      .limit(1000);
    caseScope = asRows(caseRows).map((r) => str(r.id)).filter(Boolean);
  }
  const inScope = (caseId: string) => caseScope === null || caseScope.includes(caseId);

  // ---- Email legs (notification_logs) ----
  let logQuery = admin
    .from("notification_logs")
    .select("id, case_id, stage_key, status, language, created_at")
    .or(
      "stage_key.like.va:%,stage_key.eq.deadline_reminder_digest,stage_key.eq.case_status_update,stage_key.like.pay_in_3_advance:%",
    )
    .order("created_at", { ascending: false })
    .limit(60);
  if (caseScope !== null) {
    logQuery =
      caseScope.length > 0
        ? logQuery.in("case_id", caseScope)
        : logQuery.eq("case_id", "00000000-0000-0000-0000-000000000000");
  }
  const { data: logRows } = await logQuery;

  // ---- VA decisions (audit_log) ----
  const { data: auditRows } = await admin
    .from("audit_log")
    .select("id, action, entity_type, entity_id, case_id, actor_id, detail, created_at")
    .like("action", "va_%")
    .order("created_at", { ascending: false })
    .limit(60);

  const actions: {
    at: string;
    source: "email_log" | "audit";
    kind: string;
    status: string;
    caseId: string | null;
  }[] = [];
  for (const r of asRows(logRows)) {
    const caseId = str(r.case_id);
    if (!inScope(caseId)) continue;
    actions.push({
      at: str(r.created_at),
      source: "email_log",
      kind: str(r.stage_key),
      status: str(r.status),
      caseId: caseId || null,
    });
  }
  const vaDraftIds = new Set<string>();
  for (const r of asRows(auditRows)) {
    const action = str(r.action);
    const caseId = str(r.case_id);
    if (action === "va_draft_created") vaDraftIds.add(str(r.entity_id));
    // Scoping: the owner sees every VA decision. A professional
    // sees decisions on their own cases, plus their own actions.
    // Desk / toggle / brief rows carry no platform case — those
    // are the owner's rows unless the professional is the actor.
    if (!isOwner) {
      const mine = (caseId && inScope(caseId)) || str(r.actor_id) === caller.accountId;
      if (!mine) continue;
    }
    const detail = (r.detail ?? {}) as Record<string, unknown>;
    actions.push({
      at: str(r.created_at),
      source: "audit",
      kind: action,
      status: typeof detail.outcome === "string" ? detail.outcome : action === "va_automation_toggled" ? (detail.enabled ? "on" : "paused") : "",
      caseId: caseId || null,
    });
  }
  actions.sort((a, b) => (a.at < b.at ? 1 : -1));

  // ---- Draft queue (dashboard_email_drafts, status 'draft') ----
  let draftQuery = admin
    .from("dashboard_email_drafts")
    .select("id, case_id, professional_id, template_id, subject, created_at")
    .eq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(25);
  if (caseScope !== null) {
    draftQuery =
      caseScope.length > 0
        ? draftQuery.in("case_id", caseScope)
        : draftQuery.eq("case_id", "00000000-0000-0000-0000-000000000000");
  }
  const { data: draftRows } = await draftQuery;
  const drafts = asRows(draftRows).map((r) => {
    const templateId = str(r.template_id);
    const tpl = templateId ? getDraftTemplate(templateId) : null;
    return {
      id: str(r.id),
      caseId: str(r.case_id),
      subject: str(r.subject),
      templateId: templateId || null,
      needsAttorneyReview: tpl?.needsAttorneyReview ?? false,
      vaCreated: vaDraftIds.has(str(r.id)),
      createdAt: str(r.created_at),
    };
  });

  return NextResponse.json({
    ok: true,
    isOwner,
    actions: actions.slice(0, 60),
    drafts,
  });
}
