import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { sendBundleSelectionEmail } from "@/lib/bundleSelectionEmail";

// Manual "email this selection" / resend — Stream 4, Addition B
// (founder Dec 3, 2026 ~4:29 PM, paid-only correction ~4:31 PM).
//
//   POST /api/cases/:id/bundle-selection-email
//
// PAID-ONLY: only for paid cases. An unpaid case gets no email and an
// honest message explaining it sends after payment. The sender itself
// enforces the gate; this route adds the caller check.
//
// Who may call: the case's client, its assigned preparer, or an
// admin/founder. A stranger gets "Case not found".
export const runtime = "nodejs";

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so the email cannot be sent. Nothing was sent." },
      { status: 501 }
    );
  }
  const { data: caseRow, error } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", params.id)
    .maybeSingle();
  if (error || !caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const row = caseRow as Row;
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as Row | null)?.role);
  const isClient = str(row.client_id) === caller.accountId;
  const isProvider = str(row.assigned_provider_id) === caller.accountId;
  const isAdmin = role === "admin" || role === "founder";
  if (!isClient && !isProvider && !isAdmin) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const result = await sendBundleSelectionEmail(admin, { caseId: params.id });
  if (!result.sent) {
    // Paid-only gate (or another honest reason): no email, and the
    // caller is told why in plain language.
    const status = /not paid yet/i.test(result.reason) ? 402 : 200;
    return NextResponse.json(
      { ok: false, sent: false, reason: result.reason },
      { status }
    );
  }
  return NextResponse.json({ ok: true, sent: true, messageId: result.messageId });
}
