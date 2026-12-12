// GET /api/admin/audit — the founder/admin audit-log viewer API
// (back-office #13, Dec 12, 2026).
//
// The audit log has been WRITTEN everywhere for a long time
// (lib/auditLog.ts app rows + the 0003 database triggers) and
// read nowhere. This is the reader: owner-gated
// (resolveAdminCaller + requireOwner — the founder's preparer
// login or the admin spare key), read-only, filterable by
//   ?house=<accountId>  — rows whose actor is that house, or
//                          whose case belongs to that house
//   ?caseId=<uuid>       — one case's trail
//   ?actor=<accountId>   — one actor's trail
//   ?action=<text>       — action prefix (e.g. supervisor_)
//   ?limit=              — up to 500, default 200
// Newest first. Actor names/emails are joined from accounts so
// the viewer reads people, not UUIDs. Nothing here writes.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  requireOwner,
  resolveAdminCaller,
  type AdminCaller,
} from "@/lib/adminVerifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const gate = requireOwner(
    caller.ok ? ({ accountId: caller.accountId, role: caller.role } as AdminCaller) : null
  );
  if (gate) {
    return NextResponse.json({ ok: false, error: gate }, { status: 403 });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected, so the audit log cannot be read. Nothing is shown." },
      { status: 501 }
    );
  }

  const url = new URL(req.url);
  const house = url.searchParams.get("house");
  const caseId = url.searchParams.get("caseId");
  const actor = url.searchParams.get("actor");
  const action = url.searchParams.get("action");
  const limitRaw = Number(url.searchParams.get("limit") ?? "200");
  const limit = Number.isInteger(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 200;

  // House filter: the house's own actions OR the trail of cases
  // assigned to the house.
  let houseCaseIds: string[] | null = null;
  if (house) {
    const { data: caseRows } = await admin
      .from("cases")
      .select("id")
      .eq("assigned_provider_id", house)
      .limit(1000);
    houseCaseIds = ((caseRows ?? []) as Row[]).map((r) => str(r.id)).filter(Boolean);
  }

  let query = admin
    .from("audit_log")
    .select("id, actor_id, actor_role, action, entity_type, entity_id, case_id, detail, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (caseId) query = query.eq("case_id", caseId);
  if (actor) query = query.eq("actor_id", actor);
  if (action) query = query.ilike("action", `${action.replace(/[%_]/g, "")}%`);
  if (house) {
    const caseList = houseCaseIds && houseCaseIds.length > 0 ? houseCaseIds.join(",") : "00000000-0000-0000-0000-000000000000";
    query = query.or(`actor_id.eq.${house},case_id.in.(${caseList})`);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { ok: false, error: `The audit log could not be read: ${error.message}` },
      { status: 502 }
    );
  }
  const rows = (data ?? []) as Row[];

  // Join actor names — people, not UUIDs.
  const actorIds = Array.from(new Set(rows.map((r) => str(r.actor_id)).filter(Boolean)));
  const actorById = new Map<string, { name: string; email: string; role: string }>();
  if (actorIds.length > 0) {
    const { data: accounts } = await admin
      .from("accounts")
      .select("id, full_name, email, role")
      .in("id", actorIds);
    for (const a of (accounts ?? []) as Row[]) {
      actorById.set(str(a.id), {
        name: str(a.full_name) || "Name not recorded",
        email: str(a.email),
        role: str(a.role),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    entries: rows.map((r) => ({
      id: str(r.id),
      actorId: str(r.actor_id) || null,
      actor: r.actor_id ? actorById.get(str(r.actor_id)) ?? null : null,
      actorRole: str(r.actor_role),
      action: str(r.action),
      entityType: str(r.entity_type),
      entityId: str(r.entity_id),
      caseId: str(r.case_id) || null,
      detail: (r.detail ?? {}) as Record<string, unknown>,
      createdAt: str(r.created_at),
    })),
    filters: { house, caseId, actor, action },
    note: "Read-only. The log holds ids, codes and statuses — never PII or money (lib/auditLog.ts scrubs details on write).",
  });
}
