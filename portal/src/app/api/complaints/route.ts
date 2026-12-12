import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

// Client complaints (back-office #13, Dec 12, 2026; migration
// 0070).
//
// POST — a CLIENT files a complaint from their portal. Against a
// case: the case must be THEIR case, and provider_id is derived
// from the case's assigned provider server-side — a client can
// never name the house in a way the data would trust more than
// the case itself. Without a case it is a platform complaint
// (provider_id null — the Main House's frame carries it).
// GET — the filer's own complaints; a house's complaints about
// itself; the owner's whole queue (?status= to filter).
// PATCH — founder/admin only: status + resolution note. A house
// can never resolve a complaint about itself, here or at the
// database (0070 gives status changes no user policy at all).
//
// Until 0070 runs, POST answers 501 migrationPending and GET
// answers an empty list with migrationPending — nothing pretends
// a complaint was filed or read.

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

async function callerInfo(admin: Admin, accountId: string): Promise<{ role: string; owner: boolean }> {
  const { data } = await admin.from("accounts").select("role").eq("id", accountId).maybeSingle();
  const role = (data as { role?: string } | null)?.role ?? "";
  return { role, owner: role === "admin" || isFounderAccountId(accountId) };
}

const SELECT =
  "id, client_id, case_id, provider_id, subject, body, status, resolution_note, resolved_by, resolved_at, access_grant_id, created_at, updated_at";

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so the complaint cannot be filed. Nothing was saved." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const info = await callerInfo(admin, caller.accountId);
  if (info.role !== "client") {
    return NextResponse.json(
      { error: "Complaints are filed by clients from their own portal. Nothing was saved." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!subject || subject.length > 200 || !text || text.length > 5000) {
    return NextResponse.json(
      { error: "A complaint needs a subject (up to 200 characters) and the details (up to 5000). Nothing was saved." },
      { status: 400 }
    );
  }

  let caseId: string | null = null;
  let providerId: string | null = null;
  if (typeof body.caseId === "string" && body.caseId.trim()) {
    caseId = body.caseId.trim();
    const { data: caseRow } = await admin
      .from("cases")
      .select("id, client_id, assigned_provider_id")
      .eq("id", caseId)
      .maybeSingle();
    const c = caseRow as { client_id: string; assigned_provider_id: string | null } | null;
    if (!c || c.client_id !== caller.accountId) {
      return NextResponse.json(
        { error: "That case is not yours, so the complaint cannot be attached to it. Nothing was saved." },
        { status: 403 }
      );
    }
    providerId = c.assigned_provider_id;
  }

  const { data, error } = await admin
    .from("complaints")
    .insert({
      client_id: caller.accountId,
      case_id: caseId,
      provider_id: providerId,
      subject,
      body: text,
    })
    .select(SELECT)
    .single();
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            "Complaints are not switched on yet — migration 0070 has not been run (founder, Sitting A). Your complaint was NOT saved. Please call (772) 971-6129 — a person will take it.",
          migrationPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The complaint could not be saved.", undefined, error) },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "complaint_filed",
    entityType: "complaints",
    entityId: String((data as { id: string }).id),
    caseId,
    detail: { has_case: caseId !== null },
  });

  return NextResponse.json({
    ok: true,
    complaint: data,
    note: "Your complaint is filed and goes to the owner of Immigration with NIPTEI. It is recorded exactly as you wrote it.",
  });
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
  const info = await callerInfo(admin, caller.accountId);
  const statusFilter = new URL(req.url).searchParams.get("status");

  let query = admin.from("complaints").select(SELECT).order("created_at", { ascending: false }).limit(200);
  if (info.owner) {
    // The whole queue.
  } else if (info.role === "client") {
    query = query.eq("client_id", caller.accountId);
  } else {
    // A house reads the complaints about itself.
    query = query.eq("provider_id", caller.accountId);
  }
  if (statusFilter && ["open", "under_review", "resolved", "dismissed"].includes(statusFilter)) {
    query = query.eq("status", statusFilter);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({
        ok: true,
        complaints: [],
        migrationPending: true,
        note: "Complaints turn on when migration 0070 is run (founder, Sitting A).",
      });
    }
    return NextResponse.json(
      { error: safeDbError("The complaints could not be read.", undefined, error) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, complaints: data ?? [], ownerView: info.owner });
}

export async function PATCH(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so nothing can be updated. Nothing was changed." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const info = await callerInfo(admin, caller.accountId);
  if (!info.owner) {
    return NextResponse.json(
      { error: "Only the founder/admin can change a complaint's status. Nothing was changed." },
      { status: 403 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!id || !["open", "under_review", "resolved", "dismissed"].includes(status)) {
    return NextResponse.json(
      { error: "A complaint id and a valid status are required. Nothing was changed." },
      { status: 400 }
    );
  }
  const resolutionNote =
    typeof body.resolutionNote === "string" ? body.resolutionNote.trim().slice(0, 2000) : "";
  if ((status === "resolved" || status === "dismissed") && !resolutionNote) {
    return NextResponse.json(
      { error: "Closing a complaint needs the resolution written down — the client deserves the words. Nothing was changed." },
      { status: 400 }
    );
  }
  const closed = status === "resolved" || status === "dismissed";
  const { data, error } = await admin
    .from("complaints")
    .update({
      status,
      ...(resolutionNote ? { resolution_note: resolutionNote } : {}),
      ...(closed
        ? { resolved_by: caller.accountId, resolved_at: new Date().toISOString() }
        : { resolved_by: null, resolved_at: null }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(SELECT)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: "Complaints are not switched on yet — migration 0070 has not been run. Nothing was changed.", migrationPending: true },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The complaint could not be updated.", undefined, error) },
      { status: 500 }
    );
  }
  if (!data) {
    return NextResponse.json({ error: "No complaint with that id. Nothing was changed." }, { status: 404 });
  }
  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "complaint_status_changed",
    entityType: "complaints",
    entityId: id,
    caseId: (data as { case_id: string | null }).case_id,
    detail: { status },
  });
  return NextResponse.json({ ok: true, complaint: data });
}
