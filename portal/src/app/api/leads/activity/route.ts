// /api/leads/activity — the per-lead contact history (back-office
// #3, Dec 12, 2026): every call, email, text, WhatsApp and note on
// one lead, on one timeline (migration 0071: lead_activity).
//
//   GET  ?leadId=<id>  -> { ok, activities, migrationPending }
//   POST { leadId, kind, body } -> append one entry
//
// Auth (both): Bearer session -> resolveDiyCaller -> the lead's
// preparer_id must equal the caller's account id, else 403 (a lead's
// history belongs to its preparer — the Two-House rule at lead
// scale). Writes go through the service client only after that
// check.
//
// Honest degradation: migration 0071 is founder-run (Sitting A).
// Until it exists, GET answers an empty history with
// migrationPending: true (never a 500, never invented rows) and
// POST refuses 501 saying nothing was saved. 'call' entries are
// the lead half of the back-office call log (#11).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

const ACTIVITY_KINDS = ["call", "email", "text", "whatsapp", "note", "reminder"] as const;

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function notConfigured() {
  return NextResponse.json(
    {
      error:
        "Lead activity is not configured — NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set. Nothing was saved.",
      notConfigured: true,
    },
    { status: 501 }
  );
}

function migrationPendingPost() {
  return NextResponse.json(
    {
      error:
        "Contact history is not switched on yet — migration 0071 (lead_activity) has not been run. Nothing was saved.",
      migrationPending: true,
    },
    { status: 501 }
  );
}

interface LeadGate {
  ok: true;
  leadId: string;
  preparerId: string;
  admin: SupabaseClient;
  accountId: string;
}
type GateResult = LeadGate | { ok: false; response: NextResponse };

async function gateLead(req: Request, leadId: string): Promise<GateResult> {
  const admin = serviceClient();
  if (!admin) return { ok: false, response: notConfigured() };
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: caller.error }, { status: caller.status }),
    };
  }
  const { data: lead, error } = await admin
    .from("preparer_leads")
    .select("id, preparer_id")
    .eq("id", leadId)
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: safeDbError("Could not look up the lead.", undefined, error) },
        { status: 500 }
      ),
    };
  }
  const row = lead as { id: string; preparer_id: string } | null;
  if (!row) {
    return {
      ok: false,
      response: NextResponse.json({ error: "No lead with that id." }, { status: 404 }),
    };
  }
  if (row.preparer_id !== caller.accountId) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "That lead belongs to another preparer." },
        { status: 403 }
      ),
    };
  }
  return {
    ok: true,
    leadId: row.id,
    preparerId: row.preparer_id,
    admin,
    accountId: caller.accountId,
  };
}

export async function GET(req: Request) {
  const leadId = new URL(req.url).searchParams.get("leadId")?.trim() ?? "";
  if (!leadId) {
    return NextResponse.json({ error: "leadId query parameter is required." }, { status: 400 });
  }
  const gate = await gateLead(req, leadId);
  if (!gate.ok) return gate.response;

  const { data, error } = await gate.admin
    .from("lead_activity")
    .select("id, kind, body, created_by, created_at")
    .eq("lead_id", gate.leadId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ ok: true, activities: [], migrationPending: true });
    }
    return NextResponse.json(
      { error: safeDbError("Could not read the contact history.", undefined, error) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, activities: data ?? [], migrationPending: false });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
  const kind = typeof body.kind === "string" ? body.kind : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!leadId) {
    return NextResponse.json({ error: "leadId is required." }, { status: 400 });
  }
  if (!(ACTIVITY_KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json(
      { error: `kind must be one of: ${ACTIVITY_KINDS.join(", ")}.` },
      { status: 400 }
    );
  }
  if (!text) {
    return NextResponse.json(
      { error: "Write what happened — an empty history entry helps no one." },
      { status: 400 }
    );
  }

  const gate = await gateLead(req, leadId);
  if (!gate.ok) return gate.response;

  const { data, error } = await gate.admin
    .from("lead_activity")
    .insert({
      lead_id: gate.leadId,
      preparer_id: gate.preparerId,
      kind,
      body: text.slice(0, 2000),
      created_by: gate.accountId,
    })
    .select("id, kind, body, created_by, created_at")
    .single();
  if (error) {
    if (isMissingSchemaError(error)) return migrationPendingPost();
    return NextResponse.json(
      { error: safeDbError("The entry could not be saved. Nothing was saved.", undefined, error) },
      { status: 500 }
    );
  }

  // Audit: kind + ids only — the entry body stays in the history,
  // never in the audit detail (same PII discipline as lead_saved).
  await writeAuditLog(gate.admin, {
    actorId: gate.accountId,
    action: "lead_activity_logged",
    entityType: "preparer_leads",
    entityId: gate.leadId,
    detail: { kind },
  });

  return NextResponse.json({ ok: true, activity: data }, { status: 201 });
}
