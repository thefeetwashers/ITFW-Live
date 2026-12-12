import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  createSupabaseOptOutStore,
  partitionRecipientsByOptOut,
} from "@/lib/emailOptOut";
import { writeAuditLog } from "@/lib/auditLog";
import { buildOfficeBrief, type BriefSectionInput } from "@/lib/officeBrief";
import { VA_AUTOMATIONS } from "@/lib/virtualAssistant";

// Morning Office Brief. Owner-gated (founder account or platform
// admin). GET builds the brief from real rows only; a section that
// cannot be read says so instead of inventing numbers. POST builds
// the same brief and emails it to the CALLER's own account address
// through the standard gates (suppression fail-closed, then SES) —
// until SES is configured the email leg records an honest queued
// state, exactly like every other VA send. No new cron exists for
// this: the founder opens the panel and taps the button (the Hobby
// plan's cron slots are spoken for).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function requireOwner(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return {
      error: "Supabase is not connected. The brief cannot be built.",
      status: 503,
    } as const;
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) return { error: caller.error, status: caller.status } as const;
  const { data } = await admin
    .from("accounts")
    .select("id, role, email")
    .eq("id", caller.accountId)
    .maybeSingle();
  const account = data as { id: string; role: string | null; email: string | null } | null;
  const isAdmin = account?.role === "admin";
  if (!isAdmin && !isFounderAccountId(caller.accountId)) {
    return {
      error: "The morning brief is owner-only (founder or platform admin).",
      status: 403,
    } as const;
  }
  return {
    admin,
    callerId: caller.accountId,
    email: account?.email ?? caller.email ?? null,
    isAdmin,
  } as const;
}

async function buildBrief(admin: SupabaseClient, callerId: string, isAdmin: boolean) {
  const now = new Date();
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const windowStart = new Date(now.getTime() - 30 * DAY_MS).toISOString().slice(0, 10);
  const windowEnd = new Date(now.getTime() + 7 * DAY_MS).toISOString().slice(0, 10);
  const sections: Record<string, BriefSectionInput> = {};
  // Scope: the platform admin sees everything; the founder-preparer
  // sees her own house (leads/invoices assigned to her account).
  const scopeAll = isAdmin;

  // --- New leads -------------------------------------------------------
  try {
    let q = admin
      .from("preparer_leads")
      .select("full_name, form_code, source, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(50);
    if (!scopeAll) q = q.eq("preparer_id", callerId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{
      full_name: string | null;
      form_code: string | null;
      source: string | null;
    }>;
    sections.leads = {
      count: rows.length,
      lines: rows
        .slice(0, 5)
        .map((r) => [r.full_name ?? "New lead", r.form_code, r.source].filter(Boolean).join(" — ")),
      emptyNote: "No new leads in the last 24 hours.",
    };
  } catch {
    sections.leads = {
      count: 0,
      lines: [],
      emptyNote: "No new leads in the last 24 hours.",
      unavailable: "Lead counts could not be read right now.",
    };
  }

  // --- Cases moved ------------------------------------------------------
  try {
    const { data: life, error } = await admin
      .from("case_lifecycle")
      .select("case_id, to_stage, stage_changed_at")
      .gte("stage_changed_at", since)
      .order("stage_changed_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const lifeRows = (life ?? []) as Array<{ case_id: string; to_stage: string | null }>;
    const caseIds = Array.from(new Set(lifeRows.map((r) => r.case_id)));
    const formByCase = new Map<string, string>();
    const visible = new Set<string>();
    if (caseIds.length > 0) {
      const { data: caseRows } = await admin
        .from("cases")
        .select("id, form_code, assigned_provider_id")
        .in("id", caseIds);
      for (const c of (caseRows ?? []) as Array<{
        id: string;
        form_code: string | null;
        assigned_provider_id: string | null;
      }>) {
        formByCase.set(c.id, c.form_code ?? "Case");
        if (scopeAll || c.assigned_provider_id === callerId) visible.add(c.id);
      }
    }
    const moved = lifeRows.filter((r) => visible.has(r.case_id));
    sections.cases_moved = {
      count: new Set(moved.map((r) => r.case_id)).size,
      lines: moved
        .slice(0, 5)
        .map((r) => `${formByCase.get(r.case_id) ?? "Case"} → ${r.to_stage ?? "next stage"}`),
      emptyNote: "No case changed stage in the last 24 hours.",
    };
  } catch {
    sections.cases_moved = {
      count: 0,
      lines: [],
      emptyNote: "No case changed stage in the last 24 hours.",
      unavailable: "Case movement could not be read right now.",
    };
  }

  // --- Deadlines inside the window --------------------------------------
  try {
    const lines: string[] = [];
    let count = 0;
    const { data: rfes } = await admin
      .from("rfe_uploads")
      .select("case_id, deadline")
      .gte("deadline", windowStart)
      .lte("deadline", windowEnd)
      .order("deadline", { ascending: true })
      .limit(50);
    const rfeRows = (rfes ?? []) as Array<{ case_id: string; deadline: string }>;
    const { data: renewals } = await admin
      .from("case_renewals")
      .select("case_id, eligibility_or_expiry_date")
      .gte("eligibility_or_expiry_date", windowStart)
      .lte("eligibility_or_expiry_date", windowEnd)
      .order("eligibility_or_expiry_date", { ascending: true })
      .limit(50);
    const renewalRows = (renewals ?? []) as Array<{
      case_id: string;
      eligibility_or_expiry_date: string;
    }>;
    const ids = Array.from(
      new Set([...rfeRows.map((r) => r.case_id), ...renewalRows.map((r) => r.case_id)]),
    );
    const formByCase = new Map<string, string>();
    const visible = new Set<string>();
    if (ids.length > 0) {
      const { data: caseRows } = await admin
        .from("cases")
        .select("id, form_code, assigned_provider_id")
        .in("id", ids);
      for (const c of (caseRows ?? []) as Array<{
        id: string;
        form_code: string | null;
        assigned_provider_id: string | null;
      }>) {
        formByCase.set(c.id, c.form_code ?? "Case");
        if (scopeAll || c.assigned_provider_id === callerId) visible.add(c.id);
      }
    }
    for (const r of rfeRows) {
      if (!visible.has(r.case_id)) continue;
      count += 1;
      if (lines.length < 5) lines.push(`${formByCase.get(r.case_id) ?? "Case"} — RFE due ${r.deadline}`);
    }
    for (const r of renewalRows) {
      if (!visible.has(r.case_id)) continue;
      count += 1;
      if (lines.length < 5) {
        lines.push(`${formByCase.get(r.case_id) ?? "Case"} — renewal/expiry ${r.eligibility_or_expiry_date}`);
      }
    }
    sections.deadlines = {
      count,
      lines,
      emptyNote: "No RFE or renewal deadlines in the window.",
    };
  } catch {
    sections.deadlines = {
      count: 0,
      lines: [],
      emptyNote: "No RFE or renewal deadlines in the window.",
      unavailable: "Deadline data could not be read right now.",
    };
  }

  // --- Unpaid invoices ----------------------------------------------------
  try {
    let q = admin
      .from("invoices")
      .select("service_fee_cents, created_at, status")
      .in("status", ["open", "pending", "past_due"])
      .order("created_at", { ascending: true })
      .limit(200);
    if (!scopeAll) q = q.eq("provider_id", callerId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ service_fee_cents: number | null; created_at: string }>;
    const total = rows.reduce((sum, r) => sum + (r.service_fee_cents ?? 0), 0);
    sections.unpaid = {
      count: rows.length,
      lines:
        rows.length > 0
          ? [
              `Open service-fee total: $${(total / 100).toFixed(2)}`,
              `Oldest open invoice since ${rows[0].created_at.slice(0, 10)}`,
            ]
          : [],
      emptyNote: "No unpaid invoices. The books are clear.",
    };
  } catch {
    sections.unpaid = {
      count: 0,
      lines: [],
      emptyNote: "No unpaid invoices. The books are clear.",
      unavailable: "Invoice data could not be read right now.",
    };
  }

  // --- Filing Desk movement ------------------------------------------------
  try {
    const { data, error } = await admin
      .from("filing_desk_cases")
      .select("status")
      .gte("updated_at", since)
      .limit(200);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ status: string }>;
    const byStatus = new Map<string, number>();
    for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    sections.desk = {
      count: rows.length,
      lines: Array.from(byStatus.entries()).map(([s, n]) => `${s}: ${n}`),
      emptyNote: "No Filing Desk cases changed in the last 24 hours.",
    };
  } catch {
    sections.desk = {
      count: 0,
      lines: [],
      emptyNote: "No Filing Desk cases changed in the last 24 hours.",
      unavailable: "Filing Desk data is unavailable until migration 0062 is run (Sitting A).",
    };
  }

  // --- VA activity ----------------------------------------------------------
  try {
    const exactKeys = VA_AUTOMATIONS.map((a) => a.stageKey).filter((k) => !k.endsWith(":"));
    const prefixKeys = VA_AUTOMATIONS.map((a) => a.stageKey).filter((k) => k.endsWith(":"));
    const keyFilter = [
      ...exactKeys.map((k) => `stage_key.eq.${k}`),
      ...prefixKeys.map((p) => `stage_key.like.${p}%`),
    ].join(",");
    const { data: logs } = await admin
      .from("notification_logs")
      .select("status")
      .or(keyFilter)
      .gte("created_at", since)
      .limit(300);
    const logRows = (logs ?? []) as Array<{ status: string }>;
    const byStatus = new Map<string, number>();
    for (const r of logRows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    let draftQuery = admin
      .from("dashboard_email_drafts")
      .select("id", { count: "exact", head: true })
      .eq("status", "draft");
    if (!scopeAll) draftQuery = draftQuery.eq("professional_id", callerId);
    const { count: draftCount } = await draftQuery;
    const { count: pausedCount } = await admin
      .from("audit_log")
      .select("id", { count: "exact", head: true })
      .eq("action", "va_notice_paused")
      .gte("created_at", since);
    const lines = Array.from(byStatus.entries()).map(([s, n]) => `Notices ${s}: ${n}`);
    lines.push(`Drafts waiting for a human: ${draftCount ?? 0}`);
    if ((pausedCount ?? 0) > 0) lines.push(`Sends held by a pause switch: ${pausedCount}`);
    sections.va = {
      count: logRows.length,
      lines,
      emptyNote: "The assistant sent nothing in the last 24 hours.",
    };
  } catch {
    sections.va = {
      count: 0,
      lines: [],
      emptyNote: "The assistant sent nothing in the last 24 hours.",
      unavailable: "Assistant activity could not be read right now.",
    };
  }

  return buildOfficeBrief({
    generatedAt: now.toISOString(),
    windowLabel: "Last 24 hours",
    sections,
  });
}

export async function GET(req: Request) {
  const gate = await requireOwner(req);
  if ("error" in gate) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status });
  }
  const brief = await buildBrief(gate.admin, gate.callerId, gate.isAdmin);
  return NextResponse.json({ ok: true, brief });
}

export async function POST(req: Request) {
  const gate = await requireOwner(req);
  if ("error" in gate) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status });
  }
  const brief = await buildBrief(gate.admin, gate.callerId, gate.isAdmin);
  const to = gate.email;

  let emailState: { status: string; detail: string };
  if (!to) {
    emailState = {
      status: "not_configured",
      detail: "Your account has no email address on file.",
    };
  } else {
    const partition = await partitionRecipientsByOptOut(createSupabaseOptOutStore(gate.admin), [to]);
    if (partition.checkFailed) {
      emailState = {
        status: "not_configured",
        detail:
          "Email opt-out storage is not ready (migration 0063, Sitting A) — the brief was not emailed.",
      };
    } else if (partition.suppressed.includes(to)) {
      emailState = {
        status: "suppressed",
        detail: "Your own address is on the email opt-out list — the brief was not emailed.",
      };
    } else if (!isEmailConfigured()) {
      emailState = {
        status: "not_configured",
        detail: "Email is not configured yet (SES, Sitting C) — the brief is in the panel only.",
      };
    } else {
      const result = await sendEmail({
        to,
        subject: `Morning office brief — ${new Date().toISOString().slice(0, 10)}`,
        text: brief.text,
      });
      emailState = result.ok
        ? { status: "sent", detail: "The brief was emailed to your account address." }
        : {
            status: result.code === "email_not_configured" ? "not_configured" : "failed",
            detail: result.error,
          };
    }
  }

  await writeAuditLog(gate.admin, {
    actorId: gate.callerId,
    action: emailState.status === "sent" ? "va_brief_sent" : "va_brief_queued",
    entityType: "account",
    entityId: gate.callerId,
    detail: { outcome: emailState.status, mail: emailState.status },
  });

  return NextResponse.json({ ok: true, brief, email: emailState });
}
