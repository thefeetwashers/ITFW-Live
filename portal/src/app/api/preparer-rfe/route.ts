// /api/preparer-rfe — a professional's clerical RFE tracker for one
// case (migration 0012: preparer_rfe_items; migration 0002:
// rfe_uploads). Clerical only: which documents USCIS asked for and
// whether they were collected. NO legal-response content is stored or
// returned here — an RFE legal response belongs to an attorney.
//
// Auth + gate + case scope copy /api/preparer-case-notes (and
// /api/preparer-dashboard before it): resolveDiyCaller from
// @/lib/diy, a local serviceClient(), the server-side professional
// role gate, and myCasesScope for the case check.
//
//   GET    ?caseId                 -> { ok, uploads, items }
//   POST   {caseId, rfeLabel, deadline, checklistItem}
//   PATCH  {id, isCollected?, documentsUploaded?, attorneyReferralSuggested?}
//   DELETE ?id=&caseId=
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";

export const runtime = "nodejs";

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

// Same service-client pattern as /api/preparer-dashboard: env vars
// unset → null, and the route fails closed with 501 instead of reading.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

function isDateString(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return (
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() === Number(m[2]) - 1 &&
    d.getUTCDate() === Number(m[3])
  );
}

interface GateOk {
  ok: true;
  accountId: string;
  role: string;
  service: SupabaseClient;
}
type GateResult = GateOk | { ok: false; response: NextResponse };

async function gate(request: Request): Promise<GateResult> {
  const caller = await resolveDiyCaller(request);
  if (!caller.ok) {
    return { ok: false, response: fail(caller.error, caller.status) };
  }
  const service = serviceClient();
  if (!service) {
    return {
      ok: false,
      response: fail(
        "Supabase is not configured, so the RFE tracker cannot be read. Nothing is shown.",
        501,
      ),
    };
  }
  const { data: account, error: accountError } = await service
    .from("accounts")
    .select("id, role")
    .eq("id", caller.accountId)
    .maybeSingle();
  if (accountError || !account) {
    return {
      ok: false,
      response: fail("No Immigration account exists for this login.", 403),
    };
  }
  const role = typeof account.role === "string" ? account.role : "";
  if (!PROFESSIONAL_ROLES.includes(role)) {
    return {
      ok: false,
      response: fail(
        "The RFE tracker is for document preparers, attorneys, DOJ-accredited nonprofits and supervised law students.",
        403,
      ),
    };
  }
  return { ok: true, accountId: caller.accountId, role, service };
}

/** Load the case and confirm it is inside the caller's scope. */
async function scopedCase(
  g: GateOk,
  caseId: string,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const scope = myCasesScope(g.role);
  if (scope.kind === "admin" || scope.kind === "denied" || !scope.column) {
    return { ok: false, response: fail("Your role has no case scope.", 403) };
  }
  const { data: caseRow, error } = await g.service
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (error) {
    return { ok: false, response: fail("Could not read the case.", 500) };
  }
  if (!caseRow) {
    return { ok: false, response: fail("That case was not found.", 404) };
  }
  if ((caseRow as Record<string, unknown>)[scope.column] !== g.accountId) {
    return {
      ok: false,
      response: fail("That case is not in your Command Center.", 403),
    };
  }
  return { ok: true };
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function itemShape(r: Record<string, unknown>) {
  return {
    id: r.id as string,
    caseId: r.case_id as string,
    rfeLabel: r.rfe_label as string,
    deadline: r.deadline as string,
    checklistItem: r.checklist_item as string,
    isCollected: r.is_collected === true,
    documentsUploaded: r.documents_uploaded === true,
    attorneyReferralSuggested: r.attorney_referral_suggested === true,
    createdAt: r.created_at as string,
  };
}

const ITEM_COLUMNS =
  "id, case_id, rfe_label, deadline, checklist_item, is_collected, documents_uploaded, attorney_referral_suggested, created_at";

export async function GET(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const caseId = new URL(request.url).searchParams.get("caseId") ?? "";
  if (!caseId) return fail("caseId is required.", 400);
  const scoped = await scopedCase(g, caseId);
  if (!scoped.ok) return scoped.response;

  const { data: uploadRows, error: uploadsError } = await g.service
    .from("rfe_uploads")
    .select("id, case_id, deadline, status, checklist, created_at")
    .eq("case_id", caseId)
    .order("created_at", { ascending: false });
  if (uploadsError) return fail("Could not read the RFE uploads for this case.", 500);

  const { data: itemRows, error: itemsError } = await g.service
    .from("preparer_rfe_items")
    .select(ITEM_COLUMNS)
    .eq("preparer_id", g.accountId)
    .eq("case_id", caseId)
    .order("deadline", { ascending: true });
  if (itemsError) return fail("Could not read your RFE items for this case.", 500);

  return NextResponse.json({
    ok: true,
    uploads: (uploadRows ?? []).map((r) => ({
      id: r.id as string,
      caseId: r.case_id as string,
      deadline: (r.deadline as string | null) ?? null,
      status: r.status as string,
      checklist: r.checklist ?? [],
      createdAt: r.created_at as string,
    })),
    items: (itemRows ?? []).map((r) => itemShape(r as Record<string, unknown>)),
  });
}

export async function POST(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const body = await readJson(request);
  if (!body) return fail("Request body must be valid JSON.", 400);
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  if (!caseId) return fail("caseId is required.", 400);
  const scoped = await scopedCase(g, caseId);
  if (!scoped.ok) return scoped.response;

  const rfeLabel = typeof body.rfeLabel === "string" ? body.rfeLabel.trim() : "";
  const checklistItem =
    typeof body.checklistItem === "string" ? body.checklistItem.trim() : "";
  if (!rfeLabel) return fail("rfeLabel is required.", 400);
  if (!checklistItem) return fail("checklistItem is required.", 400);
  if (!isDateString(body.deadline)) return fail("deadline must be YYYY-MM-DD.", 400);

  const { data, error } = await g.service
    .from("preparer_rfe_items")
    .insert({
      preparer_id: g.accountId,
      case_id: caseId,
      rfe_label: rfeLabel,
      deadline: body.deadline,
      checklist_item: checklistItem,
    })
    .select(ITEM_COLUMNS)
    .single();
  if (error || !data) return fail("The RFE item could not be saved.", 500);
  return NextResponse.json({ ok: true, item: itemShape(data as Record<string, unknown>) });
}

export async function PATCH(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const body = await readJson(request);
  if (!body) return fail("Request body must be valid JSON.", 400);
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return fail("id is required.", 400);

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.isCollected !== undefined) {
    if (typeof body.isCollected !== "boolean") return fail("isCollected must be true or false.", 400);
    patch.is_collected = body.isCollected;
  }
  if (body.documentsUploaded !== undefined) {
    if (typeof body.documentsUploaded !== "boolean") return fail("documentsUploaded must be true or false.", 400);
    patch.documents_uploaded = body.documentsUploaded;
  }
  if (body.attorneyReferralSuggested !== undefined) {
    if (typeof body.attorneyReferralSuggested !== "boolean") return fail("attorneyReferralSuggested must be true or false.", 400);
    patch.attorney_referral_suggested = body.attorneyReferralSuggested;
  }
  if (Object.keys(patch).length === 1) {
    return fail("Nothing to update — send isCollected, documentsUploaded or attorneyReferralSuggested.", 400);
  }

  const { data, error } = await g.service
    .from("preparer_rfe_items")
    .update(patch)
    .eq("id", id)
    .eq("preparer_id", g.accountId)
    .select(ITEM_COLUMNS)
    .maybeSingle();
  if (error) return fail("The RFE item could not be updated.", 500);
  if (!data) return fail("That RFE item was not found.", 404);
  return NextResponse.json({ ok: true, item: itemShape(data as Record<string, unknown>) });
}

export async function DELETE(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  const caseId = params.get("caseId") ?? "";
  if (!id) return fail("id is required.", 400);
  if (!caseId) return fail("caseId is required.", 400);
  const scoped = await scopedCase(g, caseId);
  if (!scoped.ok) return scoped.response;

  const { data, error } = await g.service
    .from("preparer_rfe_items")
    .delete()
    .eq("id", id)
    .eq("preparer_id", g.accountId)
    .eq("case_id", caseId)
    .select("id")
    .maybeSingle();
  if (error) return fail("The RFE item could not be deleted.", 500);
  if (!data) return fail("That RFE item was not found.", 404);
  return NextResponse.json({ ok: true, deletedId: id });
}
