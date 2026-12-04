import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import type { BundleCompletionOverride } from "@/lib/bundleCompletion";

// Bundle completion override — Stream 4, Addition A (founder Dec 3,
// 2026 ~4:27 PM). The completion check marks a case ready for filing
// only when EVERY item is complete. A preparer may override that with
// a RECORDED note + reason — never silently. This route is the record.
//
//   GET  /api/cases/:id/bundle-completion-override — latest active
//        override for the case (or { ok, override: null }).
//   POST /api/cases/:id/bundle-completion-override — create one.
//        Body: { bundleId, reason, note? }. Preparer/admin only.
//   PATCH same path — revoke: { overrideId }. Preparer/admin only.
//
// Auth: the caller is Bearer-verified FIRST (resolveDiyCaller). The
// caller must be the case's assigned provider, or an admin/founder.
// A client can READ the override on their own case but can never
// create or revoke one. A stranger gets "Case not found".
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

async function loadCase(
  admin: SupabaseClient,
  caseId: string
): Promise<Row | null> {
  const { data, error } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (error || !data) return null;
  return data as Row;
}

function canWrite(
  role: string,
  caseRow: Row,
  accountId: string
): boolean {
  if (role === "admin" || role === "founder") return true;
  return str(caseRow.assigned_provider_id) === accountId;
}

function canRead(
  role: string,
  caseRow: Row,
  accountId: string
): boolean {
  if (role === "admin" || role === "founder") return true;
  if (str(caseRow.client_id) === accountId) return true;
  return str(caseRow.assigned_provider_id) === accountId;
}

async function roleOf(
  admin: SupabaseClient,
  accountId: string
): Promise<string> {
  const { data } = await admin
    .from("accounts")
    .select("role")
    .eq("id", accountId)
    .maybeSingle();
  return str((data as Row | null)?.role);
}

function toOverride(row: Row): BundleCompletionOverride {
  return {
    id: str(row.id),
    caseId: str(row.case_id),
    bundleId: str(row.bundle_id),
    reason: str(row.reason),
    note: typeof row.note === "string" ? row.note : null,
    overriddenBy: str(row.overridden_by),
    createdAt: str(row.created_at),
  };
}

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const caller = await resolveDiyCaller(_req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so the override cannot be read. Nothing is shown." },
      { status: 501 }
    );
  }
  const caseRow = await loadCase(admin, params.id);
  if (!caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const role = await roleOf(admin, caller.accountId);
  if (!canRead(role, caseRow, caller.accountId)) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const { data } = await admin
    .from("bundle_completion_overrides")
    .select("id, case_id, bundle_id, reason, note, overridden_by, created_at")
    .eq("case_id", params.id)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return NextResponse.json({
    ok: true,
    override: data ? toOverride(data as Row) : null,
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
      { ok: false, error: "Supabase is not configured, so the override cannot be recorded. Nothing was saved." },
      { status: 501 }
    );
  }
  const caseRow = await loadCase(admin, params.id);
  if (!caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const role = await roleOf(admin, caller.accountId);
  if (!canWrite(role, caseRow, caller.accountId)) {
    return NextResponse.json(
      { ok: false, error: "Only the assigned preparer or an admin can record a completion override." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as Row;
  const bundleId = str(body.bundleId).trim();
  const reason = str(body.reason).trim();
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!bundleId) {
    return NextResponse.json({ ok: false, error: "bundleId is required." }, { status: 400 });
  }
  if (!reason) {
    return NextResponse.json(
      { ok: false, error: "A reason is required — an override is never recorded silently." },
      { status: 400 }
    );
  }
  // Participation rule (same gate as /api/my-cases): only the
  // assigned provider or an admin/founder may write.
  const { data, error } = await admin
    .from("bundle_completion_overrides")
    .insert({
      case_id: params.id,
      bundle_id: bundleId,
      reason,
      note: note || null,
      overridden_by: caller.accountId,
    })
    .select("id, case_id, bundle_id, reason, note, overridden_by, created_at")
    .single();
  if (error || !data) {
    const msg = error?.message ?? "Could not record the override.";
    const missingTable =
      /relation .* does not exist|bundle_completion_overrides/i.test(msg);
    return NextResponse.json(
      {
        ok: false,
        error: missingTable
          ? "The overrides table is not live yet (migration 0054 has not run) — the override was NOT recorded."
          : msg,
      },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, override: toOverride(data as Row) });
}

export async function PATCH(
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
      { ok: false, error: "Supabase is not configured, so the override cannot be revoked. Nothing was changed." },
      { status: 501 }
    );
  }
  const caseRow = await loadCase(admin, params.id);
  if (!caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const role = await roleOf(admin, caller.accountId);
  if (!canWrite(role, caseRow, caller.accountId)) {
    return NextResponse.json(
      { ok: false, error: "Only the assigned preparer or an admin can revoke a completion override." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as Row;
  const overrideId = str(body.overrideId).trim();
  if (!overrideId) {
    return NextResponse.json({ ok: false, error: "overrideId is required." }, { status: 400 });
  }
  const { error } = await admin
    .from("bundle_completion_overrides")
    .update({ revoked_at: new Date().toISOString(), revoked_by: caller.accountId })
    .eq("id", overrideId)
    .eq("case_id", params.id)
    .is("revoked_at", null);
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, revoked: true });
}
