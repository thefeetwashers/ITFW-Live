import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import {
  dispatchWhatsAppCaseUpdate,
  maskReceiptNumber,
  WHATSAPP_UPDATE_EVENTS,
  type WhatsAppUpdateEvent,
  type WhatsAppUpdateVars,
} from "@/lib/whatsappCaseUpdates";

// POST /api/whatsapp-case-updates/dispatch — send ONE WhatsApp case
// update (with honest SMS, then email, fallback).
//
// Caller: the case's assigned provider, or an admin/founder —
// Bearer-verified, participation-checked exactly like POST
// /api/case-status (a stranger gets "Case not found"). The client
// never calls this route: the client opts in on the consent route,
// and the system sends.
//
// Body: { caseId, event, vars? } where vars carries ONLY safe
// fields (service, stageLabel, dueDate, deadlineDetail,
// missingCount, appointmentDate, appointmentDetail, amount,
// receiptLast4 — ALREADY masked, e.g. "EAC••••••3402"). A full
// receipt number, A-Number, SSN or passport pattern is rejected
// and nothing is sent. The dispatcher itself also re-checks all of
// this, plus consent, preference, provider connection and dedupe.
//
// This is the manual trigger (preparer dashboard) and the hook the
// deadline cron calls. The case-status route calls the dispatcher
// directly (server-side, no HTTP) when a status is saved.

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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAFE_VAR_KEYS = [
  "service",
  "stageLabel",
  "dueDate",
  "deadlineDetail",
  "missingCount",
  "appointmentDate",
  "appointmentDetail",
  "amount",
  "receiptLast4",
] as const;

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "WhatsApp updates are not connected yet (Supabase is not configured). Nothing was sent." },
      { status: 501 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  if (!UUID_RE.test(caseId)) {
    return NextResponse.json({ ok: false, error: "caseId is required (a case id)." }, { status: 400 });
  }
  const event = typeof body.event === "string" ? body.event : "";
  if (!(WHATSAPP_UPDATE_EVENTS as readonly string[]).includes(event)) {
    return NextResponse.json(
      {
        ok: false,
        error: `event is required — one of: ${WHATSAPP_UPDATE_EVENTS.join(", ")}.`,
      },
      { status: 400 }
    );
  }

  // Participation: assigned provider, or admin/founder.
  const { data: caseRow } = await admin
    .from("cases")
    .select("id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  const assignedProviderId = (caseRow as { assigned_provider_id?: string | null } | null)
    ?.assigned_provider_id ?? null;
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const callerRole = ((accountRow as { role?: string } | null)?.role ?? "") as string;
  const scope = myCasesScope(callerRole);
  const allowed =
    scope.kind === "admin" ||
    (scope.kind === "provider" && assignedProviderId !== null && assignedProviderId === caller.accountId);
  if (!caseRow || !allowed) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }

  // Safe vars only. A full receipt number in receiptLast4 is
  // rejected here (maskReceiptNumber returns null for it) and the
  // dispatcher re-checks the masked shape before any send.
  const rawVars = (body.vars ?? {}) as Record<string, unknown>;
  const vars: WhatsAppUpdateVars = {};
  for (const key of SAFE_VAR_KEYS) {
    const value = rawVars[key];
    if (key === "missingCount") {
      if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
        vars.missingCount = value;
      }
      continue;
    }
    if (typeof value === "string" && value.trim()) {
      if (key === "receiptLast4") {
        const trimmed = value.trim();
        // Already masked (EAC••••••3402) — accept as-is. A full
        // 13-char receipt is masked here. Anything else is rejected.
        if (/^[A-Z]{3}•{6}\d{4}$/.test(trimmed)) {
          vars.receiptLast4 = trimmed;
          continue;
        }
        const masked = maskReceiptNumber(trimmed);
        if (!masked) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "receiptLast4 must already be masked (EAC••••••3402) — never send a full receipt number here. Nothing was sent.",
            },
            { status: 400 }
          );
        }
        vars.receiptLast4 = masked;
        continue;
      }
      (vars as Record<string, string>)[key] = value.trim().slice(0, 500);
    }
  }
  // A caller may pass receiptNumber for convenience — it is masked
  // here, never stored or forwarded in full.
  if (typeof rawVars.receiptNumber === "string" && rawVars.receiptNumber.trim()) {
    const masked = maskReceiptNumber(rawVars.receiptNumber);
    if (masked) vars.receiptLast4 = masked;
  }

  const result = await dispatchWhatsAppCaseUpdate(admin, {
    caseId,
    event: event as WhatsAppUpdateEvent,
    vars,
  });
  return NextResponse.json(
    { caseId, event, ...result },
    { status: result.ok ? 200 : result.status === "skipped" ? 200 : 502 }
  );
}
