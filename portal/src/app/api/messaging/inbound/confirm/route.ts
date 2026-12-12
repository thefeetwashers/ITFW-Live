import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

// Confirm an inbound photo's suggested document-request match
// (back-office #5, Dec 12, 2026).
//
// The machine suggested; the human decides. Until this call, the
// texted photo sits in the case file UNLINKED (documents row with
// inbox_item_id null, review_status 'uploaded'). Confirming sets
// documents.inbox_item_id to the suggested request — the same
// link a portal upload carries — and stamps the inbound log row
// with who confirmed and when. It does NOT complete the request:
// the preparer still reviews and accepts/retakes the document
// through the normal verdict flow, exactly like an upload.
//
// Who may confirm: the house the photo arrived at (the log's
// account — normally the case's assigned provider), or
// founder/admin. Anyone else gets a 403 and nothing changes.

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
      { error: "Supabase is not configured, so the match cannot be confirmed. Nothing was changed." },
      { status: 501 }
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const logId = typeof body.logId === "string" ? body.logId.trim() : "";
  if (!logId) {
    return NextResponse.json({ error: "logId is required. Nothing was changed." }, { status: 400 });
  }

  const { data: logRow, error: logError } = await admin
    .from("inbound_messages")
    .select(
      "id, account_id, matched_case_id, document_id, suggested_inbox_item_id, suggestion_confirmed_at"
    )
    .eq("id", logId)
    .maybeSingle();
  if (logError) {
    if (isMissingSchemaError(logError)) {
      return NextResponse.json(
        {
          error:
            "Photo suggestions turn on when migration 0066 is run (founder, Sitting A). Nothing was changed.",
          migrationPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The inbound record could not be read. Nothing was changed.", undefined, logError) },
      { status: 500 }
    );
  }
  if (!logRow) {
    return NextResponse.json({ error: "No inbound record with that id. Nothing was changed." }, { status: 404 });
  }
  const log = logRow as {
    id: string;
    account_id: string;
    matched_case_id: string | null;
    document_id: string | null;
    suggested_inbox_item_id: string | null;
    suggestion_confirmed_at: string | null;
  };
  if (!log.document_id || !log.suggested_inbox_item_id || !log.matched_case_id) {
    return NextResponse.json(
      { error: "This inbound record has no photo suggestion to confirm. Nothing was changed." },
      { status: 400 }
    );
  }
  if (log.suggestion_confirmed_at) {
    return NextResponse.json(
      { error: "This match was already confirmed. Nothing was changed." },
      { status: 409 }
    );
  }

  // Who may confirm: the house itself, or founder/admin.
  let allowed = caller.accountId === log.account_id || isFounderAccountId(caller.accountId);
  if (!allowed) {
    const { data: acct } = await admin
      .from("accounts")
      .select("role")
      .eq("id", caller.accountId)
      .maybeSingle();
    allowed = (acct as { role?: string } | null)?.role === "admin";
  }
  if (!allowed) {
    return NextResponse.json(
      { error: "Only the house this photo arrived at (or the founder/admin) can confirm the match. Nothing was changed." },
      { status: 403 }
    );
  }

  const { error: docError } = await admin
    .from("documents")
    .update({ inbox_item_id: log.suggested_inbox_item_id })
    .eq("id", log.document_id)
    .eq("case_id", log.matched_case_id);
  if (docError) {
    return NextResponse.json(
      { error: safeDbError("The document could not be linked. Nothing was changed.", undefined, docError) },
      { status: 500 }
    );
  }
  const { error: stampError } = await admin
    .from("inbound_messages")
    .update({
      suggestion_confirmed_at: new Date().toISOString(),
      suggestion_confirmed_by: caller.accountId,
    })
    .eq("id", log.id);
  if (stampError) {
    return NextResponse.json(
      { error: safeDbError("The document was linked, but the confirmation stamp failed.", undefined, stampError) },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "inbound_suggestion_confirmed",
    entityType: "documents",
    entityId: log.document_id,
    caseId: log.matched_case_id,
    detail: { suggested_inbox_item_id: log.suggested_inbox_item_id },
  });

  return NextResponse.json({
    ok: true,
    documentId: log.document_id,
    inboxItemId: log.suggested_inbox_item_id,
    note: "Match confirmed — the photo is now linked to the request. Review and accept it as usual; confirming the match does not accept the document.",
  });
}
