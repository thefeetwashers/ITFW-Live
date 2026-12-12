// Filing Desk API (Part 7, Dec 11, 2026) — the queue behind the
// Attorney/DOJ door's promise: "your dashboard, verified badge,
// and the Filing Desk — send us a case and we prepare and file
// it, $250 a form, flat" (the /join line; the Desk's own terms
// are the filing-desk agreement: clerical completion at $250 per
// form under the attorney's direction).
//
//   POST  — an attorney / DOJ nonprofit sends a case: their own
//           client REFERENCE (never the client's platform account
//           — Two-House Law), the form codes, notes, and documents
//           via the existing upload path (a source case they are
//           assigned to, whose uploaded documents are snapshotted
//           onto the Desk case, and/or document ids they uploaded).
//           The fee is computed HERE from the form codes at the
//           locked $250/form — a browser-supplied fee is never
//           read — and recorded on the case (fee_status "unpaid"
//           until the founder side confirms payment through the
//           platform's invoice path; no client money is involved).
//   GET   — ?view=attorney: the caller's own Desk cases.
//           ?view=queue: founder/admin see the whole queue;
//           a preparer sees ONLY the Desk cases assigned to them.
//           Nobody else can read the queue at all.
//   PATCH — queue side only (founder/admin, or the assigned
//           preparer for status moves): status transitions per
//           lib/filingDesk (Received → In preparation → Ready /
//           Returned), assignment, and fee-paid marking
//           (founder/admin only).
//
// Storage: public.filing_desk_cases (migration 0062). Until that
// migration is applied the route answers an honest 503 — it never
// pretends a Desk case was saved.

import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isFounderAccountId } from "@/lib/founder";
import {
  canTransitionDeskCase,
  deskFeeCents,
  isDeskStatus,
  validateDeskForms,
} from "@/lib/filingDesk";
import {
  STAFF_SEAT_NOT_READY_MESSAGE,
  resolveStaffShop,
  staffCan,
} from "@/lib/staffSeat";
import {
  dispatchVaDeskNotice,
  renderVaDeskStatusNotice,
} from "@/lib/virtualAssistant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const asRows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function caller(
  req: Request,
  admin: SupabaseClient,
): Promise<{ accountId: string; role: string } | NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing is unlocked." },
      { status: 503 },
    );
  }
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ")
    ? header.slice("bearer ".length).trim()
    : "";
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Sign in to use the Filing Desk." },
      { status: 401 },
    );
  }
  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  if (userError || !userData?.user) {
    return NextResponse.json(
      { ok: false, error: "Your session could not be verified. Sign in again." },
      { status: 401 },
    );
  }
  const { data, error } = await admin
    .from("accounts")
    .select("id, role")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json(
      { ok: false, error: "Your account could not be read." },
      { status: 403 },
    );
  }
  const row = data as Row;
  return { accountId: str(row.id), role: str(row.role) };
}

function deskNotReady(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const msg = `${error.code ?? ""} ${error.message ?? ""}`;
  return msg.includes("filing_desk_cases") || msg.includes("42P01") || msg.includes("PGRST205");
}

const NOT_READY = {
  ok: false,
  error:
    "The Filing Desk opens as soon as the founder finishes the one-time database step for it. Nothing was saved — please try again after that step.",
} as const;

const SELECT =
  "id, attorney_id, client_reference, source_case_id, forms, notes, document_ids, status, fee_cents, fee_status, assigned_to, created_at, updated_at";

function shape(row: Row, attorneyName?: string) {
  const forms = Array.isArray(row.forms) ? (row.forms as string[]) : [];
  const docs = Array.isArray(row.document_ids) ? (row.document_ids as string[]) : [];
  return {
    id: str(row.id),
    clientReference: str(row.client_reference),
    forms,
    notes: typeof row.notes === "string" ? row.notes : null,
    status: str(row.status),
    feeCents: typeof row.fee_cents === "number" ? row.fee_cents : deskFeeCents(forms),
    feeStatus: str(row.fee_status),
    documentCount: docs.length,
    assignedTo: typeof row.assigned_to === "string" ? row.assigned_to : null,
    ...(attorneyName !== undefined ? { attorneyName } : {}),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing is unlocked." },
      { status: 503 },
    );
  }
  const me = await caller(req, admin);
  if (me instanceof NextResponse) return me;
  const view = new URL(req.url).searchParams.get("view") ?? "attorney";
  const isAdmin = me.role === "admin" || isFounderAccountId(me.accountId);

  // Staff seat (Dec 12, 2026 — migration 0064): an ATTORNEY's
  // staff member may view the shop's Desk cases (view=attorney)
  // clerically — the cases belong to the OWNER (attorney_id is
  // the owner's account). The queue view stays closed to staff:
  // the founder's team works the queue, and the check below
  // already refuses them there.
  let deskAttorneyId = me.accountId;
  if (me.role === "staff") {
    if (view === "queue") {
      return NextResponse.json(
        { ok: false, error: "The Desk queue is for the founder's team." },
        { status: 403 },
      );
    }
    const resolved = await resolveStaffShop(admin, me.accountId);
    if (!resolved.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: resolved.migrationPending
            ? STAFF_SEAT_NOT_READY_MESSAGE
            : "Your staff seat is not active. Ask your shop to invite you again.",
        },
        { status: resolved.migrationPending ? 503 : 403 },
      );
    }
    if (!staffCan({ role: me.role, shopRole: resolved.shop.ownerRole }, "filing_desk_view")) {
      return NextResponse.json(
        { ok: false, error: "The Filing Desk view is for attorney shops — your shop does not use the Desk." },
        { status: 403 },
      );
    }
    deskAttorneyId = resolved.shop.ownerAccountId;
  }

  if (view === "queue") {
    if (!isAdmin && me.role !== "preparer") {
      return NextResponse.json(
        { ok: false, error: "The Desk queue is for the founder's team." },
        { status: 403 },
      );
    }
    let query = admin.from("filing_desk_cases").select(SELECT);
    if (!isAdmin) query = query.eq("assigned_to", me.accountId);
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      if (deskNotReady(error)) return NextResponse.json(NOT_READY, { status: 503 });
      return NextResponse.json(
        { ok: false, error: "The Desk queue could not be read." },
        { status: 502 },
      );
    }
    const rows = asRows(data);
    const attorneyIds = Array.from(new Set(rows.map((r) => str(r.attorney_id)).filter(Boolean)));
    const names = new Map<string, string>();
    if (attorneyIds.length > 0) {
      const { data: accs } = await admin
        .from("accounts")
        .select("id, full_name")
        .in("id", attorneyIds);
      for (const a of asRows(accs)) names.set(str(a.id), str(a.full_name));
    }
    // The founder assigns Desk cases from the queue, so the admin
    // view also carries the preparer roster (id + name only).
    let preparers: { id: string; name: string }[] = [];
    if (isAdmin) {
      const { data: preps } = await admin
        .from("accounts")
        .select("id, full_name")
        .eq("role", "preparer")
        .eq("is_active", true)
        .order("full_name")
        .limit(100);
      preparers = asRows(preps).map((p) => ({ id: str(p.id), name: str(p.full_name) }));
    }
    return NextResponse.json({
      ok: true,
      view: "queue",
      isAdmin,
      preparers,
      cases: rows.map((r) => shape(r, names.get(str(r.attorney_id)) ?? "")),
    });
  }

  // Attorney view: the caller's own Desk cases, and only theirs
  // (for a staff caller: their shop owner's Desk cases).
  const { data, error } = await admin
    .from("filing_desk_cases")
    .select(SELECT)
    .eq("attorney_id", deskAttorneyId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (deskNotReady(error)) return NextResponse.json(NOT_READY, { status: 503 });
    return NextResponse.json(
      { ok: false, error: "Your Desk cases could not be read." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, view: "attorney", cases: asRows(data).map((r) => shape(r)) });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing is unlocked." },
      { status: 503 },
    );
  }
  const me = await caller(req, admin);
  if (me instanceof NextResponse) return me;
  // Staff seat (Dec 12, 2026): an attorney's staff member sends
  // Desk cases CLERICALLY for the shop — every ownership check
  // below and the Desk case's attorney_id use the OWNER's account
  // (senderId), never the staff member's own. A preparer's staff
  // never touch the Desk (staffCan: attorney shops only).
  let senderId = me.accountId;
  if (me.role === "staff") {
    const resolved = await resolveStaffShop(admin, me.accountId);
    if (!resolved.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: resolved.migrationPending
            ? STAFF_SEAT_NOT_READY_MESSAGE
            : "Your staff seat is not active. Ask your shop to invite you again.",
        },
        { status: resolved.migrationPending ? 503 : 403 },
      );
    }
    if (!staffCan({ role: me.role, shopRole: resolved.shop.ownerRole }, "filing_desk_send")) {
      return NextResponse.json(
        { ok: false, error: "Only an attorney's staff member can send cases to the Filing Desk for their shop." },
        { status: 403 },
      );
    }
    senderId = resolved.shop.ownerAccountId;
  } else if (me.role !== "attorney" && me.role !== "nonprofit") {
    return NextResponse.json(
      { ok: false, error: "Only attorneys and DOJ-accredited representatives send cases to the Filing Desk." },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => null)) as Row | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }
  const clientReference = str(body.clientReference).trim();
  if (!clientReference || clientReference.length > 120) {
    return NextResponse.json(
      { ok: false, error: "Give the case a client reference (your own label for your client, up to 120 characters)." },
      { status: 400 },
    );
  }
  const formsCheck = validateDeskForms(body.forms);
  if (!formsCheck.ok) {
    return NextResponse.json({ ok: false, error: formsCheck.error }, { status: 400 });
  }
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 4000) : null;
  // No duplicates (founder rule, Dec 11, 2026): the send form
  // generates one submission key per send. A retry with the same
  // key returns the case that already saved — never a twin (the
  // unique index in migration 0062 is the backstop).
  const submissionKey =
    typeof body.submissionKey === "string" && body.submissionKey.trim()
      ? body.submissionKey.trim().slice(0, 80)
      : null;
  if (submissionKey) {
    const { data: existing } = await admin
      .from("filing_desk_cases")
      .select(SELECT)
      .eq("attorney_id", senderId)
      .eq("submission_key", submissionKey)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ ok: true, deduplicated: true, deskCase: shape(existing as Row) });
    }
  }

  // Documents travel via the existing upload path only: a source
  // case the attorney is assigned to (its uploaded documents are
  // snapshotted), and/or document ids the attorney uploaded or
  // that sit on a case assigned to them. Anything else is refused
  // — the Desk never reaches into another house's documents.
  const sourceCaseId = typeof body.sourceCaseId === "string" && body.sourceCaseId ? body.sourceCaseId : null;
  if (sourceCaseId) {
    const { data: src } = await admin
      .from("cases")
      .select("id, assigned_provider_id")
      .eq("id", sourceCaseId)
      .maybeSingle();
    if (!src || str((src as Row).assigned_provider_id) !== senderId) {
      return NextResponse.json(
        { ok: false, error: "That source case is not one of your assigned cases." },
        { status: 400 },
      );
    }
  }
  let documentIds: string[] = [];
  if (Array.isArray(body.documentIds) && body.documentIds.length > 0) {
    const wanted = body.documentIds.filter((d): d is string => typeof d === "string").slice(0, 100);
    const { data: docs } = await admin
      .from("documents")
      .select("id, uploaded_by, case_id")
      .in("id", wanted);
    const docRows = asRows(docs);
    const caseIds = Array.from(new Set(docRows.map((d) => str(d.case_id)).filter(Boolean)));
    const myCases = new Set<string>();
    if (caseIds.length > 0) {
      const { data: cs } = await admin
        .from("cases")
        .select("id")
        .in("id", caseIds)
        .eq("assigned_provider_id", senderId);
      for (const c of asRows(cs)) myCases.add(str(c.id));
    }
    for (const d of docRows) {
      if (str(d.uploaded_by) === senderId || myCases.has(str(d.case_id))) {
        documentIds.push(str(d.id));
      }
    }
    if (documentIds.length !== wanted.length) {
      return NextResponse.json(
        { ok: false, error: "One or more of those documents are not yours to send." },
        { status: 400 },
      );
    }
  } else if (sourceCaseId) {
    const { data: docs } = await admin
      .from("documents")
      .select("id")
      .eq("case_id", sourceCaseId)
      .limit(100);
    documentIds = asRows(docs).map((d) => str(d.id)).filter(Boolean);
  }

  const { data, error } = await admin
    .from("filing_desk_cases")
    .insert({
      attorney_id: senderId,
      client_reference: clientReference,
      source_case_id: sourceCaseId,
      forms: formsCheck.forms,
      notes,
      document_ids: documentIds,
      status: "received",
      fee_cents: deskFeeCents(formsCheck.forms),
      fee_status: "unpaid",
      submission_key: submissionKey,
    })
    .select(SELECT)
    .single();
  if (error || !data) {
    if (deskNotReady(error)) return NextResponse.json(NOT_READY, { status: 503 });
    return NextResponse.json(
      { ok: false, error: "The Desk case could not be saved. Nothing was charged or sent." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, deskCase: shape(data as Row) });
}

export async function PATCH(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Nothing is unlocked." },
      { status: 503 },
    );
  }
  const me = await caller(req, admin);
  if (me instanceof NextResponse) return me;
  const isAdmin = me.role === "admin" || isFounderAccountId(me.accountId);
  if (!isAdmin && me.role !== "preparer") {
    return NextResponse.json(
      { ok: false, error: "Only the founder's team works the Desk queue." },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => null)) as Row | null;
  const id = body ? str(body.id) : "";
  if (!id) {
    return NextResponse.json({ ok: false, error: "id is required." }, { status: 400 });
  }
  const { data: existing, error: readError } = await admin
    .from("filing_desk_cases")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    if (deskNotReady(readError)) return NextResponse.json(NOT_READY, { status: 503 });
    return NextResponse.json({ ok: false, error: "That Desk case could not be read." }, { status: 502 });
  }
  if (!existing) {
    return NextResponse.json({ ok: false, error: "That Desk case does not exist." }, { status: 404 });
  }
  const row = existing as Row;
  const isAssignee = str(row.assigned_to) === me.accountId;
  if (!isAdmin && !isAssignee) {
    return NextResponse.json(
      { ok: false, error: "That Desk case is not assigned to you." },
      { status: 403 },
    );
  }
  const patch: Row = { updated_at: new Date().toISOString() };
  if (body && body.status !== undefined) {
    if (!isDeskStatus(body.status)) {
      return NextResponse.json({ ok: false, error: "Unknown Desk status." }, { status: 400 });
    }
    const from = str(row.status);
    if (!isDeskStatus(from) || !canTransitionDeskCase(from, body.status)) {
      return NextResponse.json(
        { ok: false, error: `A Desk case cannot move from ${from} to ${body.status}.` },
        { status: 400 },
      );
    }
    patch.status = body.status;
  }
  if (body && body.assignedTo !== undefined) {
    if (!isAdmin) {
      return NextResponse.json(
        { ok: false, error: "Only the founder assigns Desk cases." },
        { status: 403 },
      );
    }
    patch.assigned_to = typeof body.assignedTo === "string" && body.assignedTo ? body.assignedTo : null;
  }
  if (body && body.feeStatus !== undefined) {
    if (!isAdmin) {
      return NextResponse.json(
        { ok: false, error: "Only the founder marks a Desk fee paid." },
        { status: 403 },
      );
    }
    if (body.feeStatus !== "paid" && body.feeStatus !== "unpaid") {
      return NextResponse.json({ ok: false, error: "Unknown fee status." }, { status: 400 });
    }
    patch.fee_status = body.feeStatus;
  }
  if (Object.keys(patch).length === 1) {
    return NextResponse.json({ ok: false, error: "Nothing to change." }, { status: 400 });
  }
  const { data, error } = await admin
    .from("filing_desk_cases")
    .update(patch)
    .eq("id", id)
    .select(SELECT)
    .single();
  if (error || !data) {
    return NextResponse.json(
      { ok: false, error: "The Desk case could not be updated." },
      { status: 502 },
    );
  }
  const updated = data as Row;

  // VA hook — Desk status-change notice to the attorney (Office
  // Assistant, automation "desk_status_notice"). Email leg + audit
  // only: notification_logs.case_id is NOT NULL and a Desk case is
  // not a platform case, so no log row is faked (the account-keyed
  // notification store is a Sitting-A candidate). Wrapped: a Desk
  // update can never fail because the notice hiccuped.
  let vaNotice: string | null = null;
  if (typeof patch.status === "string") {
    try {
      const { data: attorneyRow } = await admin
        .from("accounts")
        .select("full_name, email, notification_preference")
        .eq("id", str(updated.attorney_id))
        .maybeSingle();
      const attorney = (attorneyRow ?? {}) as Row;
      const notice = renderVaDeskStatusNotice({
        firstName: (str(attorney.full_name).split(" ")[0] || "").trim(),
        forms: Array.isArray(updated.forms) ? (updated.forms as string[]) : [],
        status: str(updated.status),
        clientReference: str(updated.client_reference),
      });
      const result = await dispatchVaDeskNotice(admin, {
        deskCaseId: id,
        attorneyId: str(updated.attorney_id),
        attorneyEmail: str(attorney.email) || null,
        attorneyPreference: str(attorney.notification_preference) || "all",
        subject: notice.subject,
        body: notice.body,
        deskStatus: str(updated.status),
        actorId: me.accountId,
      });
      vaNotice = result.state;
    } catch {
      vaNotice = null;
    }
  }
  return NextResponse.json({
    ok: true,
    deskCase: shape(updated),
    ...(vaNotice ? { vaNotice } : {}),
  });
}
