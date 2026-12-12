// Virtual Assistant settings — the pause switches (Dec 12, 2026).
//
// GET  — any signed-in professional may READ the automation
//        states (the panel shows them read-only to tenants).
// POST — the switches themselves are OWNER-gated: role "admin"
//        OR the founder's own account (isFounderAccountId — the
//        owner-panels pattern). A tenant preparer flipping a
//        platform automation off for everyone is not a thing.
//
// Storage: site_content key "va_automation_settings" (migration
// 0002's key/value store — no new table). Every flip is written
// to audit_log (va_automation_toggled — automation id + the new
// state only, no PII, no money).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { writeAuditLog } from "@/lib/auditLog";
import {
  VA_AUTOMATIONS,
  createSupabaseVaSettingsStore,
  getVaAutomation,
  vaAutomationEnabled,
  type VaAutomationId,
} from "@/lib/virtualAssistant";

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

async function callerContext(req: Request, admin: SupabaseClient) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) return { error: caller.error, status: caller.status } as const;
  const { data } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = (data as { role?: string } | null)?.role ?? "";
  return {
    accountId: caller.accountId,
    role,
    isOwner: role === "admin" || isFounderAccountId(caller.accountId),
    isProfessional: PROFESSIONAL_ROLES.includes(role),
  } as const;
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. The assistant's settings cannot be read." },
      { status: 503 },
    );
  }
  const ctx = await callerContext(req, admin);
  if ("error" in ctx) {
    return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  }
  if (!ctx.isOwner && !ctx.isProfessional) {
    return NextResponse.json(
      { ok: false, error: "The Office Assistant panel is for the office team." },
      { status: 403 },
    );
  }
  const store = createSupabaseVaSettingsStore(admin);
  const loaded = await store.load();
  const automations = VA_AUTOMATIONS.map((a) => ({
    id: a.id,
    label: a.label,
    audience: a.audience,
    mode: a.mode,
    description: a.description,
    senderNote: a.senderNote,
    enabled: loaded.ok ? vaAutomationEnabled(loaded.settings, a.id) : a.defaultEnabled,
  }));
  return NextResponse.json({
    ok: true,
    automations,
    canEditSettings: ctx.isOwner,
    settingsReadable: loaded.ok,
    ...(loaded.ok
      ? {}
      : {
          note: "The settings store could not be read — states shown are the roster defaults, and automated dispatch is paused until the store answers (fail closed).",
        }),
  });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing was changed." },
      { status: 503 },
    );
  }
  const ctx = await callerContext(req, admin);
  if ("error" in ctx) {
    return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  }
  if (!ctx.isOwner) {
    return NextResponse.json(
      { ok: false, error: "Only the founder (or the admin spare key) can pause an automation. Nothing was changed." },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => null)) as {
    automationId?: unknown;
    enabled?: unknown;
  } | null;
  const automationId = typeof body?.automationId === "string" ? body.automationId : "";
  const automation = getVaAutomation(automationId);
  if (!automation) {
    return NextResponse.json(
      { ok: false, error: `Unknown automation "${automationId}". Nothing was changed.` },
      { status: 400 },
    );
  }
  if (typeof body?.enabled !== "boolean") {
    return NextResponse.json(
      { ok: false, error: "enabled must be true or false. Nothing was changed." },
      { status: 400 },
    );
  }
  const store = createSupabaseVaSettingsStore(admin);
  const result = await store.setEnabled(
    automation.id as VaAutomationId,
    body.enabled,
    ctx.accountId,
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: "The setting could not be saved. Nothing was changed." },
      { status: 500 },
    );
  }
  await writeAuditLog(admin, {
    actorId: ctx.accountId,
    action: "va_automation_toggled",
    entityType: "va_automation",
    entityId: ctx.accountId,
    detail: { automation: automation.id, enabled: body.enabled },
  });
  return NextResponse.json({
    ok: true,
    automation: automation.id,
    enabled: body.enabled,
    note: body.enabled
      ? `${automation.label} is on.`
      : `${automation.label} is paused — the assistant will record the pause and send nothing for it.`,
  });
}
