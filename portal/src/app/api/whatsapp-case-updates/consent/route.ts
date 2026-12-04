import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  getWhatsAppConsent,
  setWhatsAppConsent,
  type ConsentSource,
} from "@/lib/whatsappCaseUpdates";
import type { LanguageCode } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/i18n";

// GET /api/whatsapp-case-updates/consent?caseId=… — the signed-in
// client's own WhatsApp opt-in state for one case.
// POST /api/whatsapp-case-updates/consent — opt in or out.
//
// The client may only touch THEIR OWN cases (cases.client_id ===
// caller.accountId, checked server-side with the service client).
// A stranger gets the same "Case not found" as a missing case.
// Opting in records the phone + language + time (migration 0048);
// opting out revokes it immediately. `allowTextMessages: true`
// widens the client's notification_preference to 'all' (text
// channels) — WhatsApp needs a text-permitting preference, and
// the client asked for it by opting in; it never narrows a
// preference and never touches anything else.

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

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeLanguage(value: unknown, fallback: string): LanguageCode {
  return typeof value === "string" &&
    (LANGUAGES as readonly { code: string }[]).some((l) => l.code === value)
    ? (value as LanguageCode)
    : ((LANGUAGES as readonly { code: string }[]).some((l) => l.code === fallback)
        ? (fallback as LanguageCode)
        : "en");
}

async function ownCase(
  admin: SupabaseClient,
  accountId: string,
  caseId: string
): Promise<
  | { ok: true; phone: string; language: string; preference: string }
  | { ok: false }
> {
  const { data, error } = await admin
    .from("cases")
    .select("id, client_id")
    .eq("id", caseId)
    .maybeSingle();
  if (error || !data || (data as { client_id?: string }).client_id !== accountId) {
    return { ok: false };
  }
  const { data: account } = await admin
    .from("accounts")
    .select("phone, preferred_language, notification_preference")
    .eq("id", accountId)
    .maybeSingle();
  const row = (account ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    phone: typeof row.phone === "string" ? row.phone : "",
    language: typeof row.preferred_language === "string" ? row.preferred_language : "en",
    preference:
      typeof row.notification_preference === "string"
        ? row.notification_preference
        : "all",
  };
}

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "WhatsApp updates are not connected yet (Supabase is not configured)." },
      { status: 501 }
    );
  }
  const caseId = new URL(req.url).searchParams.get("caseId") ?? "";
  if (!UUID_RE.test(caseId)) {
    return bad("caseId is required (a case id).");
  }
  const owned = await ownCase(admin, caller.accountId, caseId);
  if (!owned.ok) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const consent = await getWhatsAppConsent(admin, caller.accountId, caseId);
  return NextResponse.json({
    ok: true,
    caseId,
    optedIn: consent !== null,
    consent: consent
      ? {
          phone: consent.phoneE164,
          language: consent.language,
          consentedAt: consent.consentedAt,
        }
      : null,
    // WhatsApp also needs a text-permitting preference.
    preference: owned.preference,
    textAllowed: owned.preference === "sms" || owned.preference === "all",
    accountPhone: owned.phone,
    accountLanguage: owned.language,
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "WhatsApp updates are not connected yet (Supabase is not configured)." },
      { status: 501 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad("Invalid JSON body.");
  }
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  if (!UUID_RE.test(caseId)) {
    return bad("caseId is required (a case id).");
  }
  if (typeof body.optedIn !== "boolean") {
    return bad("optedIn is required (true to turn WhatsApp updates on, false to turn them off).");
  }
  const owned = await ownCase(admin, caller.accountId, caseId);
  if (!owned.ok) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const language = normalizeLanguage(body.language, owned.language);
  const phone =
    typeof body.phone === "string" && body.phone.trim()
      ? body.phone.trim()
      : owned.phone;
  const source: ConsentSource = "client_portal";
  const saved = await setWhatsAppConsent(admin, {
    accountId: caller.accountId,
    caseId,
    phone,
    language,
    optedIn: body.optedIn,
    source,
  });
  if (!saved.ok) {
    return NextResponse.json({ ok: false, error: saved.error }, { status: 400 });
  }
  // WhatsApp needs a text-permitting preference. When the client
  // opts in AND asks for text messages, widen the preference to
  // 'all' — it never narrows, and only on their explicit ask.
  let preference = owned.preference;
  if (body.optedIn && body.allowTextMessages === true && preference !== "all") {
    const { error } = await admin
      .from("accounts")
      .update({ notification_preference: "all" })
      .eq("id", caller.accountId);
    if (!error) preference = "all";
  }
  return NextResponse.json({
    ok: true,
    caseId,
    optedIn: saved.consent.status === "active",
    consent: {
      phone: saved.consent.phoneE164,
      language: saved.consent.language,
      consentedAt: saved.consent.consentedAt,
      revokedAt: saved.consent.revokedAt,
    },
    preference,
    textAllowed: preference === "sms" || preference === "all",
  });
}
