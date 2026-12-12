import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

// Case call log (back-office #11, Dec 12, 2026).
//
// GET ?caseId= — the case's calls, newest first. Participants
// only (the client, the assigned provider, founder/admin): the
// log sits on the case history beside the messages, visible to
// the people on the case and nobody else.
// POST {caseId, whoLabel, outcome, calledAt?} — two taps: who was
// called + the outcome note; the time defaults to now. The
// office side writes (assigned provider / founder / admin) — a
// client does not log the office's calls. Append-only: there is
// no edit or delete here.
//
// Until migration 0069 runs, GET answers an empty list with
// migrationPending and POST answers 501 — nothing pretends a
// call was saved. Lead calls live in lead_activity (0071) and
// are logged from the lead queue, not here.

export const dynamic = "force-dynamic";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Admin = NonNullable<ReturnType<typeof serviceClient>>;

async function loadCaseGate(
  admin: Admin,
  caseId: string,
  callerId: string
): Promise<
  | { ok: true; canWrite: boolean }
  | { ok: false; status: number; error: string }
> {
  const { data: caseRow, error } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (error || !caseRow) {
    return { ok: false, status: 404, error: "No case with that id. Nothing was read or saved." };
  }
  const c = caseRow as { client_id: string; assigned_provider_id: string | null };
  const { data: acct } = await admin
    .from("accounts")
    .select("role")
    .eq("id", callerId)
    .maybeSingle();
  const role = (acct as { role?: string } | null)?.role ?? "";
  const isAdmin = role === "admin" || isFounderAccountId(callerId);
  const isClient = c.client_id === callerId;
  const isProvider = c.assigned_provider_id === callerId;
  if (!isClient && !isProvider && !isAdmin) {
    return { ok: false, status: 403, error: "You are not on this case. Nothing was read or saved." };
  }
  return { ok: true, canWrite: isProvider || isAdmin };
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 501 });
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const caseId = new URL(req.url).searchParams.get("caseId") ?? "";
  if (!caseId) {
    return NextResponse.json({ error: "caseId is required." }, { status: 400 });
  }
  const gate = await loadCaseGate(admin, caseId, caller.accountId);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const { data, error } = await admin
    .from("case_call_log")
    .select("id, logged_by, called_at, who_label, outcome, created_at")
    .eq("case_id", caseId)
    .order("called_at", { ascending: false })
    .limit(200);
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({
        ok: true,
        calls: [],
        canWrite: gate.canWrite,
        migrationPending: true,
        note: "The call log turns on when migration 0069 is run (founder, Sitting A).",
      });
    }
    return NextResponse.json(
      { error: safeDbError("The call log could not be read.", undefined, error) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, calls: data ?? [], canWrite: gate.canWrite });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so the call could not be logged. Nothing was saved." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const caseId = typeof body.caseId === "string" ? body.caseId.trim() : "";
  const whoLabel = typeof body.whoLabel === "string" ? body.whoLabel.trim() : "";
  const outcome = typeof body.outcome === "string" ? body.outcome.trim() : "";
  if (!caseId || !whoLabel || !outcome) {
    return NextResponse.json(
      { error: "A call log needs the case, who was called, and the outcome. Nothing was saved." },
      { status: 400 }
    );
  }
  if (whoLabel.length > 120 || outcome.length > 1000) {
    return NextResponse.json(
      { error: "Keep who-called under 120 characters and the outcome under 1000. Nothing was saved." },
      { status: 400 }
    );
  }
  let calledAt: string | null = null;
  if (body.calledAt !== undefined && body.calledAt !== null) {
    if (typeof body.calledAt !== "string" || Number.isNaN(Date.parse(body.calledAt))) {
      return NextResponse.json({ error: "calledAt must be an ISO date/time. Nothing was saved." }, { status: 400 });
    }
    calledAt = new Date(body.calledAt).toISOString();
  }

  const gate = await loadCaseGate(admin, caseId, caller.accountId);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  if (!gate.canWrite) {
    return NextResponse.json(
      { error: "The office side logs the calls — the assigned provider or the founder/admin. Nothing was saved." },
      { status: 403 }
    );
  }

  const { data, error } = await admin
    .from("case_call_log")
    .insert({
      case_id: caseId,
      logged_by: caller.accountId,
      who_label: whoLabel,
      outcome,
      ...(calledAt ? { called_at: calledAt } : {}),
    })
    .select("id, logged_by, called_at, who_label, outcome, created_at")
    .single();
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            "The call log is not switched on yet — migration 0069 (case_call_log) has not been run (founder, Sitting A). The call was NOT saved.",
          migrationPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The call could not be logged.", undefined, error) },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "case_call_logged",
    entityType: "case_call_log",
    entityId: String((data as { id: string }).id),
    caseId,
    detail: {},
  });

  return NextResponse.json({ ok: true, call: data });
}
