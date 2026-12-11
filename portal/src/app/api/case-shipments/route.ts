// /api/case-shipments — the Physical Mail & USCIS Receipt Proof Vault
// writer/reader (migration 0006: case_shipments_and_notices).
// Records are facts a participant typed in (a tracking number, a
// receipt number, a notice deadline) — this route never claims a live
// carrier or USCIS pull (see src/lib/shipments.ts).
//
// Auth: resolveDiyCaller from @/lib/diy + a local serviceClient()
// (the /api/preparer-dashboard pattern). Participant = the case's
// client, the case's assigned provider, an admin/founder role, or the
// founder's own account (isFounderAccountId, @/lib/founder).
//
// contents_note: the column is added by migration 0061, which may not
// have run yet. POST tries the insert WITH contents_note first; if the
// database rejects it for mentioning contents_note, POST retries
// without it and reports contentsNoteSaved: false (the /api/leads
// fallback pattern) — the shipment still saves.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";

export const runtime = "nodejs";

const RECORD_TYPES = ["outgoing_packet", "uscis_receipt", "biometrics", "rfe", "approval"];
const CARRIERS = ["USPS", "FedEx", "UPS", "USCIS"];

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

interface CaseRow {
  id: string;
  client_id: string;
  assigned_provider_id: string | null;
  forms: unknown;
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
        "Supabase is not configured, so shipment records cannot be read. Nothing is shown.",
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
  return { ok: true, accountId: caller.accountId, role, service };
}

function isParticipant(g: GateOk, caseRow: CaseRow): boolean {
  return (
    caseRow.client_id === g.accountId ||
    caseRow.assigned_provider_id === g.accountId ||
    g.role === "admin" ||
    g.role === "founder" ||
    isFounderAccountId(g.accountId)
  );
}

async function loadParticipantCase(
  g: GateOk,
  caseId: string,
): Promise<{ ok: true; caseRow: CaseRow } | { ok: false; response: NextResponse }> {
  const { data, error } = await g.service
    .from("cases")
    .select("id, client_id, assigned_provider_id, forms")
    .eq("id", caseId)
    .maybeSingle();
  if (error) {
    return { ok: false, response: fail("Could not read the case.", 500) };
  }
  if (!data) {
    return { ok: false, response: fail("That case was not found.", 404) };
  }
  const caseRow = data as CaseRow;
  if (!isParticipant(g, caseRow)) {
    return {
      ok: false,
      response: fail("Only the client and the assigned provider on this case can see its shipment records.", 403),
    };
  }
  return { ok: true, caseRow };
}

function shipmentShape(r: Record<string, unknown>) {
  const shape: Record<string, unknown> = {
    id: r.id as string,
    recordType: r.record_type as string,
    trackingOrReceiptNumber: r.tracking_or_receipt_number as string,
    carrierOrAgency: r.carrier_or_agency as string,
    documentUrl: (r.document_url as string | null) ?? null,
    actionDeadline: (r.action_deadline as string | null) ?? null,
    createdAt: r.created_at as string,
  };
  // contents_note exists only after migration 0061 runs — pass it
  // through when the column is present, omit it otherwise.
  if ("contents_note" in r) {
    shape.contentsNote = (r.contents_note as string | null) ?? null;
  }
  return shape;
}

export async function GET(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const caseId = new URL(request.url).searchParams.get("caseId") ?? "";
  if (!caseId) return fail("caseId is required.", 400);
  const loaded = await loadParticipantCase(g, caseId);
  if (!loaded.ok) return loaded.response;

  const { data, error } = await g.service
    .from("case_shipments_and_notices")
    .select("*")
    .eq("case_id", caseId)
    .order("created_at", { ascending: false });
  if (error) return fail("Could not read the shipment records for this case.", 500);
  return NextResponse.json({
    ok: true,
    shipments: (data ?? []).map((r) => shipmentShape(r as Record<string, unknown>)),
  });
}

export async function POST(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail("Request body must be valid JSON.", 400);
  }
  const body =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  if (!body) return fail("Request body must be valid JSON.", 400);

  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  if (!caseId) return fail("caseId is required.", 400);
  const loaded = await loadParticipantCase(g, caseId);
  if (!loaded.ok) return loaded.response;

  const recordType = typeof body.recordType === "string" ? body.recordType : "";
  if (!RECORD_TYPES.includes(recordType)) {
    return fail(
      "recordType must be one of: outgoing_packet, uscis_receipt, biometrics, rfe, approval.",
      400,
    );
  }
  const carrierOrAgency =
    typeof body.carrierOrAgency === "string" ? body.carrierOrAgency : "";
  if (!CARRIERS.includes(carrierOrAgency)) {
    return fail("carrierOrAgency must be one of: USPS, FedEx, UPS, USCIS.", 400);
  }
  const tracking =
    typeof body.trackingOrReceiptNumber === "string"
      ? body.trackingOrReceiptNumber.trim()
      : "";
  if (!tracking) return fail("trackingOrReceiptNumber is required.", 400);

  const contentsNote =
    typeof body.contentsNote === "string" && body.contentsNote.trim()
      ? body.contentsNote.trim()
      : null;
  const documentUrl =
    typeof body.documentUrl === "string" && body.documentUrl.trim()
      ? body.documentUrl.trim()
      : null;
  let actionDeadline: string | null = null;
  if (
    body.actionDeadline !== undefined &&
    body.actionDeadline !== null &&
    body.actionDeadline !== ""
  ) {
    if (!isDateString(body.actionDeadline)) {
      return fail("actionDeadline must be YYYY-MM-DD.", 400);
    }
    actionDeadline = body.actionDeadline;
  }

  const baseInsert: Record<string, unknown> = {
    case_id: caseId,
    client_id: loaded.caseRow.client_id,
    record_type: recordType,
    tracking_or_receipt_number: tracking,
    carrier_or_agency: carrierOrAgency,
    document_url: documentUrl,
    action_deadline: actionDeadline,
  };

  // No duplicates (founder rule, Dec 11, 2026): the same case +
  // the same tracking / receipt number IS the same shipment — a
  // double-tap or a retry returns the existing record instead of
  // writing a second one. A tracking number is unique to a real
  // mailing, so this is a fact, not a guess.
  const { data: existingShipment } = await g.service
    .from("case_shipments_and_notices")
    .select("*")
    .eq("case_id", caseId)
    .eq("tracking_or_receipt_number", tracking)
    .limit(1)
    .maybeSingle();
  if (existingShipment) {
    return NextResponse.json({
      ok: true,
      shipment: shipmentShape(existingShipment as Record<string, unknown>),
      contentsNoteSaved: true,
      deduplicated: true,
    });
  }

  // First attempt includes contents_note when one was provided. If the
  // column is not migrated yet the insert errors mentioning it —
  // retry without it and say so honestly (the /api/leads pattern).
  let contentsNoteSaved = contentsNote === null;
  let insertRow: Record<string, unknown> = baseInsert;
  if (contentsNote !== null) {
    insertRow = { ...baseInsert, contents_note: contentsNote };
  }
  let { data, error } = await g.service
    .from("case_shipments_and_notices")
    .insert(insertRow)
    .select("*")
    .single();
  if (error && contentsNote !== null && error.message.includes("contents_note")) {
    contentsNoteSaved = false;
    const retry = await g.service
      .from("case_shipments_and_notices")
      .insert(baseInsert)
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
  } else if (!error && contentsNote !== null) {
    contentsNoteSaved = true;
  }
  if (error || !data) return fail("The shipment record could not be saved.", 500);

  return NextResponse.json({
    ok: true,
    shipment: shipmentShape(data as Record<string, unknown>),
    contentsNoteSaved,
  });
}
