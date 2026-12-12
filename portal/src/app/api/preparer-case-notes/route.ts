// /api/preparer-case-notes — a professional's PRIVATE per-case notes
// and to-dos (migration 0012: preparer_case_notes /
// preparer_case_todos are provider-only by design — no client/family
// read exists, and this route never returns another preparer's rows).
//
// Auth + gate copy /api/preparer-dashboard exactly: resolveDiyCaller
// from @/lib/diy, a local serviceClient(), and the server-side role
// gate — only preparer / attorney / nonprofit (DOJ) / law_student.
// Case scope copy /api/my-cases: myCasesScope(role) picks the column
// (provider roles: assigned_provider_id = me; law_student:
// client_id = me) and the case must match it, else 403.
//
//   GET    ?caseId            -> { ok, notes, todos } (mine only)
//   POST   {caseId, kind:"note", body}
//          {caseId, kind:"todo", label, dueDate?}
//   PATCH  {kind:"todo", id, isDone}
//   DELETE ?kind=note|todo&id=&caseId=
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import {
  STAFF_SEAT_NOT_READY_MESSAGE,
  resolveStaffShop,
} from "@/lib/staffSeat";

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
  /** The account id notes & to-dos are READ and WRITTEN under.
   *  For every professional this is their own account. For a STAFF
   *  caller (Dec 12, 2026 — shop staff seat, migration 0064) it is
   *  the shop OWNER's account id: one shared shop notebook, so the
   *  owner and their staff member read and write the same rows.
   *  A staff member's own account id is NEVER written as
   *  preparer_id. */
  effectivePreparerId: string;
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
        "Supabase is not configured, so your case notes cannot be read. Nothing is shown.",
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
  // Staff seat (Dec 12, 2026): a staff caller works in their shop's
  // shared notebook — every read and write below is keyed to the
  // OWNER's account id (effectivePreparerId), never their own.
  if (role === "staff") {
    const resolved = await resolveStaffShop(service, caller.accountId);
    if (!resolved.ok) {
      return {
        ok: false,
        response: fail(
          resolved.migrationPending
            ? STAFF_SEAT_NOT_READY_MESSAGE
            : "Your staff seat is not active. Ask your shop to invite you again.",
          resolved.migrationPending ? 503 : 403,
        ),
      };
    }
    return {
      ok: true,
      accountId: caller.accountId,
      role,
      service,
      effectivePreparerId: resolved.shop.ownerAccountId,
    };
  }
  if (!PROFESSIONAL_ROLES.includes(role)) {
    return {
      ok: false,
      response: fail(
        "Case notes are for document preparers, attorneys, DOJ-accredited nonprofits and supervised law students.",
        403,
      ),
    };
  }
  return {
    ok: true,
    accountId: caller.accountId,
    role,
    service,
    effectivePreparerId: caller.accountId,
  };
}

/** Load the case and confirm it is inside the caller's scope. */
async function scopedCase(
  g: GateOk,
  caseId: string,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  // Staff scope: the case must be assigned to the shop OWNER (the
  // effective preparer id) — myCasesScope has no staff scope.
  if (g.role === "staff") {
    const { data: staffCaseRow, error: staffCaseError } = await g.service
      .from("cases")
      .select("id, assigned_provider_id")
      .eq("id", caseId)
      .maybeSingle();
    if (staffCaseError) {
      return { ok: false, response: fail("Could not read the case.", 500) };
    }
    if (!staffCaseRow) {
      return { ok: false, response: fail("That case was not found.", 404) };
    }
    if (
      (staffCaseRow as Record<string, unknown>).assigned_provider_id !==
      g.effectivePreparerId
    ) {
      return {
        ok: false,
        response: fail("That case is not in your shop.", 403),
      };
    }
    return { ok: true };
  }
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
  if ((caseRow as Record<string, unknown>)[scope.column] !== g.effectivePreparerId) {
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

export async function GET(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const caseId = new URL(request.url).searchParams.get("caseId") ?? "";
  if (!caseId) return fail("caseId is required.", 400);
  const scoped = await scopedCase(g, caseId);
  if (!scoped.ok) return scoped.response;

  const { data: noteRows, error: notesError } = await g.service
    .from("preparer_case_notes")
    .select("id, body, created_at")
    .eq("preparer_id", g.effectivePreparerId)
    .eq("case_id", caseId)
    .order("created_at", { ascending: false });
  if (notesError) return fail("Could not read your notes for this case.", 500);

  const { data: todoRows, error: todosError } = await g.service
    .from("preparer_case_todos")
    .select("id, label, due_date, is_done")
    .eq("preparer_id", g.effectivePreparerId)
    .eq("case_id", caseId)
    .order("due_date", { ascending: true, nullsFirst: false });
  if (todosError) return fail("Could not read your to-dos for this case.", 500);

  return NextResponse.json({
    ok: true,
    notes: (noteRows ?? []).map((r) => ({
      id: r.id as string,
      body: r.body as string,
      createdAt: r.created_at as string,
    })),
    todos: (todoRows ?? []).map((r) => ({
      id: r.id as string,
      label: r.label as string,
      dueDate: (r.due_date as string | null) ?? null,
      isDone: r.is_done === true,
    })),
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

  if (body.kind === "note") {
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (!text) return fail("A note needs text.", 400);
    if (text.length > 2000) return fail("A note can be at most 2000 characters.", 400);
    // No duplicates (founder rule, Dec 11, 2026): the identical
    // note from the same preparer on the same case inside 30
    // seconds is a double-tap / retry — return the row that
    // already saved instead of writing a twin.
    const sinceNote = new Date(Date.now() - 30_000).toISOString();
    const { data: dupNote } = await g.service
      .from("preparer_case_notes")
      .select("id, body, created_at")
      .eq("preparer_id", g.effectivePreparerId)
      .eq("case_id", caseId)
      .eq("body", text)
      .gte("created_at", sinceNote)
      .limit(1)
      .maybeSingle();
    if (dupNote) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        note: { id: dupNote.id as string, body: dupNote.body as string, createdAt: dupNote.created_at as string },
      });
    }
    const { data, error } = await g.service
      .from("preparer_case_notes")
      .insert({ preparer_id: g.effectivePreparerId, case_id: caseId, body: text })
      .select("id, body, created_at")
      .single();
    if (error || !data) return fail("The note could not be saved.", 500);
    return NextResponse.json({
      ok: true,
      note: { id: data.id as string, body: data.body as string, createdAt: data.created_at as string },
    });
  }

  if (body.kind === "todo") {
    const label = typeof body.label === "string" ? body.label.trim() : "";
    if (!label) return fail("A to-do needs a label.", 400);
    if (label.length > 500) return fail("A to-do label can be at most 500 characters.", 400);
    let dueDate: string | null = null;
    if (body.dueDate !== undefined && body.dueDate !== null && body.dueDate !== "") {
      if (!isDateString(body.dueDate)) return fail("dueDate must be YYYY-MM-DD.", 400);
      dueDate = body.dueDate;
    }
    // Same no-duplicates rule for to-dos: identical label + due
    // date from the same preparer on the same case inside 30
    // seconds returns the existing to-do.
    const sinceTodo = new Date(Date.now() - 30_000).toISOString();
    const { data: dupTodo } = await g.service
      .from("preparer_case_todos")
      .select("id, label, due_date, is_done")
      .eq("preparer_id", g.effectivePreparerId)
      .eq("case_id", caseId)
      .eq("label", label)
      .gte("created_at", sinceTodo)
      .limit(1)
      .maybeSingle();
    if (dupTodo && ((dupTodo.due_date as string | null) ?? null) === dueDate) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        todo: {
          id: dupTodo.id as string,
          label: dupTodo.label as string,
          dueDate: (dupTodo.due_date as string | null) ?? null,
          isDone: dupTodo.is_done === true,
        },
      });
    }
    const { data, error } = await g.service
      .from("preparer_case_todos")
      .insert({ preparer_id: g.effectivePreparerId, case_id: caseId, label, due_date: dueDate })
      .select("id, label, due_date, is_done")
      .single();
    if (error || !data) return fail("The to-do could not be saved.", 500);
    return NextResponse.json({
      ok: true,
      todo: {
        id: data.id as string,
        label: data.label as string,
        dueDate: (data.due_date as string | null) ?? null,
        isDone: data.is_done === true,
      },
    });
  }

  return fail('kind must be "note" or "todo".', 400);
}

export async function PATCH(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const body = await readJson(request);
  if (!body) return fail("Request body must be valid JSON.", 400);
  if (body.kind !== "todo") return fail('Only kind "todo" can be updated here.', 400);
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return fail("id is required.", 400);
  if (typeof body.isDone !== "boolean") return fail("isDone must be true or false.", 400);

  const { data, error } = await g.service
    .from("preparer_case_todos")
    .update({ is_done: body.isDone, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("preparer_id", g.effectivePreparerId)
    .select("id, label, due_date, is_done")
    .maybeSingle();
  if (error) return fail("The to-do could not be updated.", 500);
  if (!data) return fail("That to-do was not found.", 404);
  return NextResponse.json({
    ok: true,
    todo: {
      id: data.id as string,
      label: data.label as string,
      dueDate: (data.due_date as string | null) ?? null,
      isDone: data.is_done === true,
    },
  });
}

export async function DELETE(request: Request) {
  const g = await gate(request);
  if (!g.ok) return g.response;
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind") ?? "";
  const id = params.get("id") ?? "";
  const caseId = params.get("caseId") ?? "";
  if (kind !== "note" && kind !== "todo") return fail('kind must be "note" or "todo".', 400);
  if (!id) return fail("id is required.", 400);
  if (!caseId) return fail("caseId is required.", 400);
  const scoped = await scopedCase(g, caseId);
  if (!scoped.ok) return scoped.response;

  const table = kind === "note" ? "preparer_case_notes" : "preparer_case_todos";
  const { data, error } = await g.service
    .from(table)
    .delete()
    .eq("id", id)
    .eq("preparer_id", g.effectivePreparerId)
    .eq("case_id", caseId)
    .select("id")
    .maybeSingle();
  if (error) return fail("The row could not be deleted.", 500);
  if (!data) return fail("That row was not found.", 404);
  return NextResponse.json({ ok: true, deletedId: id });
}
