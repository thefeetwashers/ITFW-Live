import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import {
  autopilotGateStates,
  readAutopilotSwitch,
  setAutopilotSwitch,
} from "@/lib/autopilotControl";
import { writeAuditLog } from "@/lib/auditLog";

// The Missing-Document Autopilot switch (back-office #6,
// Dec 12, 2026).
//
// GET — the caller's own house switch state PLUS the gates that
// decide whether ON can actually send: the suppression storage
// probe (migration 0063 — sending is fail-closed without it) and
// whether SES email is configured at all. The switch surface
// shows all three, so ON never looks stronger than it is.
//
// POST {enabled} — flip the caller's own switch. Founder/admin
// may also flip a named house (?accountId=) — the founder runs
// the Main House and the spare admin key oversees the rest.
// Until migration 0067 runs, POST answers settingsPending and
// nothing is stored: the switch honestly cannot exist yet.
//
// Flipping the switch sends nothing by itself. The daily runner
// (/api/cron/autopilot-reminders) is the only sender, and even
// then decideAutopilotSend() gates every single message.

export const dynamic = "force-dynamic";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function callerRole(
  admin: NonNullable<ReturnType<typeof serviceClient>>,
  accountId: string
): Promise<string> {
  const { data } = await admin.from("accounts").select("role").eq("id", accountId).maybeSingle();
  return (data as { role?: string } | null)?.role ?? "";
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so the autopilot switch cannot be read." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const targetParam = new URL(req.url).searchParams.get("accountId");
  let target = caller.accountId;
  if (targetParam && targetParam !== caller.accountId) {
    const role = await callerRole(admin, caller.accountId);
    if (role !== "admin" && !isFounderAccountId(caller.accountId)) {
      return NextResponse.json(
        { error: "Only the founder/admin can read another house's switch. Nothing was shown." },
        { status: 403 }
      );
    }
    target = targetParam;
  }
  const gates = await autopilotGateStates(admin, target);
  return NextResponse.json({
    ok: true,
    accountId: target,
    enabled: gates.switch.enabled,
    settingsPending: gates.switch.pending,
    suppression: gates.suppression,
    emailConfigured: gates.emailConfigured,
    note: gates.switch.pending
      ? "The switch itself turns on when migration 0067 is run (founder, Sitting A). Until then every house reads OFF and the autopilot sends nothing."
      : gates.suppression !== "ready"
        ? "Email reminders stay blocked until the suppression list answers (migration 0063) — sending is fail-closed. SMS/WhatsApp reminders follow the client's stored preference."
        : "ON means the daily runner may send this house's missing-document reminders. Every message still passes decideAutopilotSend() and the suppression check, and every attempt is logged.",
  });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so the switch cannot be changed. Nothing was changed." },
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
  if (typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "enabled (true/false) is required. Nothing was changed." }, { status: 400 });
  }
  let target = caller.accountId;
  if (typeof body.accountId === "string" && body.accountId !== caller.accountId) {
    const role = await callerRole(admin, caller.accountId);
    if (role !== "admin" && !isFounderAccountId(caller.accountId)) {
      return NextResponse.json(
        { error: "Only the founder/admin can change another house's switch. Nothing was changed." },
        { status: 403 }
      );
    }
    target = body.accountId;
  }

  const before = await readAutopilotSwitch(admin, target);
  const result = await setAutopilotSwitch(admin, target, body.enabled, caller.accountId);
  if (!result.ok) {
    if (result.pending) {
      return NextResponse.json(
        {
          error:
            "The switch cannot be stored yet — migration 0067 (autopilot_settings) has not been run (founder, Sitting A). Nothing was changed, and the autopilot stays off.",
          settingsPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: `The switch could not be saved: ${result.error ?? "unknown error"}. Nothing was changed.` },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: body.enabled ? "autopilot_enabled" : "autopilot_disabled",
    entityType: "autopilot_settings",
    entityId: target,
    detail: { was_enabled: before.enabled },
  });

  return NextResponse.json({
    ok: true,
    accountId: target,
    enabled: body.enabled,
    note: body.enabled
      ? "Autopilot ON for this house. The daily runner may now send missing-document reminders for this house's cases — template logistics only, suppression-checked, every attempt logged. Nothing was sent by flipping the switch."
      : "Autopilot OFF for this house. No automatic reminders will be sent.",
  });
}
