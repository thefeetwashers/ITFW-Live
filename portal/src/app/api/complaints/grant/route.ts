import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

// Open a complaint's logged access grant (back-office #13,
// Dec 12, 2026) — the Two-House Law's ONE door into a storefront
// case's contents.
//
// POST {complaintId} — founder/admin only. The order of
// operations IS the law:
//   1. the complaint must exist, be about a real case, and not
//      already carry a grant;
//   2. the grant row is written to admin_case_access_log FIRST
//      (reason 'complaint', granted_by = the caller — grants are
//      personal, migration 0068);
//   3. the complaint is stamped with the grant's id.
// Only then may content be opened, and the DATABASE enforces it
// (0068's RLS checks for the caller's own grant row) — this route
// creates the key; it does not itself read any case content.
//
// Until migrations 0068 + 0070 have run, this answers 501 with
// the missing gate named. Nothing is half-opened.

export const dynamic = "force-dynamic";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so no grant can be opened. Nothing was changed." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const { data: acct } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = (acct as { role?: string } | null)?.role ?? "";
  if (role !== "admin" && !isFounderAccountId(caller.accountId)) {
    return NextResponse.json(
      { error: "Only the founder/admin can open a case-access grant. Nothing was changed." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const complaintId = typeof body.complaintId === "string" ? body.complaintId.trim() : "";
  if (!complaintId) {
    return NextResponse.json({ error: "complaintId is required. Nothing was changed." }, { status: 400 });
  }

  const { data: complaint, error: readError } = await admin
    .from("complaints")
    .select("id, case_id, access_grant_id, status")
    .eq("id", complaintId)
    .maybeSingle();
  if (readError) {
    if (isMissingSchemaError(readError)) {
      return NextResponse.json(
        { error: "Complaints are not switched on yet — migration 0070 has not been run (founder, Sitting A). No grant was opened.", migrationPending: true },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The complaint could not be read. No grant was opened.", undefined, readError) },
      { status: 500 }
    );
  }
  const c = complaint as { id: string; case_id: string | null; access_grant_id: string | null } | null;
  if (!c) {
    return NextResponse.json({ error: "No complaint with that id. No grant was opened." }, { status: 404 });
  }
  if (!c.case_id) {
    return NextResponse.json(
      { error: "This complaint is about the platform generally — there is no case to open a grant for. No grant was opened." },
      { status: 400 }
    );
  }
  if (c.access_grant_id) {
    return NextResponse.json(
      { error: "This complaint already has its logged grant. No second grant was opened." },
      { status: 409 }
    );
  }

  // The grant FIRST — before any content can be opened anywhere.
  const { data: grant, error: grantError } = await admin
    .from("admin_case_access_log")
    .insert({
      case_id: c.case_id,
      granted_by: caller.accountId,
      reason: "complaint",
      note: `Opened from complaint ${c.id} via the Owner complaints queue.`,
    })
    .select("id, created_at")
    .single();
  if (grantError) {
    if (isMissingSchemaError(grantError)) {
      return NextResponse.json(
        {
          error:
            "The grant log is not switched on yet — migration 0068 (admin_case_access_log) has not been run (founder, Sitting A). No grant was opened and no content can be opened.",
          migrationPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The grant could not be written. No grant was opened.", undefined, grantError) },
      { status: 500 }
    );
  }
  const grantRow = grant as { id: string; created_at: string };

  const { error: stampError } = await admin
    .from("complaints")
    .update({ access_grant_id: grantRow.id, updated_at: new Date().toISOString() })
    .eq("id", c.id);
  if (stampError) {
    return NextResponse.json(
      {
        error:
          "The grant WAS written to the access log (so content access is now logged and lawful), but the complaint could not be stamped with it. The grant id is in this response — nothing is hidden.",
        grantId: grantRow.id,
      },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "case_access_grant_opened",
    entityType: "admin_case_access_log",
    entityId: grantRow.id,
    caseId: c.case_id,
    detail: { reason: "complaint" },
  });

  return NextResponse.json({
    ok: true,
    grantId: grantRow.id,
    caseId: c.case_id,
    loggedAt: grantRow.created_at,
    note: "Grant logged FIRST, in the open: the case's preparer can see this access in the log. You may now open this case's contents for this complaint — the database checks for your grant.",
  });
}
