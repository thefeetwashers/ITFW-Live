import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  ATTORNEY_REVIEW_LABEL,
  getDraftTemplate,
  listDraftTemplates,
  renderDraft,
  type DraftVars,
} from "@/lib/draftedEmails";
import {
  containsSensitiveIdentifier,
  firstNameOf,
  insertCaseThreadMessage,
  recordEmailSend,
  type ChannelDelivery,
  type DeliveryStatus,
} from "@/lib/caseStatusSync";
import type { LanguageCode } from "@/lib/i18n";

// GET /api/case-status/draft-email — list the draft templates
// (metadata only, no PII) for the professional's picker.
// POST /api/case-status/draft-email — one-click drafted email:
//   { caseId, templateId, vars?, subject?, body?, previewOnly?,
//     confirmAttorneyReview? }
//   * HARDENED Dec 3, 2026 (Item 6) — the old route took
//     `professionalId` from the REQUEST BODY with no Bearer
//     verification, the same class of flaw as the BYO-messaging and
//     changedBy defects fixed Dec 3, 2026. Now the caller is
//     Bearer-verified FIRST (resolveDiyCaller). No token → 401. A
//     `professionalId` in the body is IGNORED — the verified caller
//     id is the sender, always. Participation is enforced in code
//     (myCasesScope): the caller must be the case's assigned
//     provider, or an admin/founder. A client or a stranger gets the
//     same "Case not found" as a missing case.
//   * The case + client reads ALSO moved off the anon client: the
//     old reads ran through getSupabase() with no session, so RLS
//     (cases_select: client_id or assigned_provider_id =
//     current_account_id()) matched zero rows for EVERY case and
//     .single() failed — the same blind-read bug the
//     /api/dashboard-email fix solved Dec 1, 2026. Reads now use
//     the service-role client (same pattern as /api/dashboard-email
//     and /api/case-status); writes stay on the anon client exactly
//     as /api/case-status does.
//   * previewOnly: true → render the full draft, send NOTHING.
//   * otherwise the professional's edited subject/body (when given)
//     wins over the rendered draft, SES sends it, an in-app copy is
//     stored in the thread, and delivery is recorded per channel
//     (notification_logs for email, message_sends for both channels).
//   * Legal-content templates (needsAttorneyReview) are labelled
//     "Draft — for a licensed attorney to review before sending" and
//     REQUIRE confirmAttorneyReview: true before they send.
//   * SES not configured → email "not_configured", in-app copy still
//     lands. Supabase not configured → 501, nothing stored/sent.
//   * Subjects / bodies containing an A-Number or SSN pattern, or an
//     explicit aNumber / ssn / dateOfBirth / passportNumber field,
//     are rejected with 400.
const SENSITIVE_FIELDS = ["aNumber", "a_number", "alienRegistrationNumber", "ssn", "dateOfBirth", "dob", "passportNumber", "passport_number"];

const LANGUAGE_CODES: readonly LanguageCode[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];

// Service-role DB client (server-only). EVERY database access in
// this route — reads AND writes — runs through it. (Dec 3, 2026,
// case-status SAVE fix: the header used to say writes stay on the
// anon client "exactly as /api/case-status does" — that was the
// same defect. The anon client has no session in a server route,
// so auth.uid() is NULL, every RLS policy keyed on
// current_account_id() fails, INSERTs fail hard with RLS
// violations and UPDATEs silently match zero rows. The service key
// bypasses RLS, so participation is enforced in CODE first —
// resolveDiyCaller + myCasesScope, below.)
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  return NextResponse.json({
    templates: listDraftTemplates(),
    attorneyReviewLabel: ATTORNEY_REVIEW_LABEL,
    note: "English first. Templates marked en_only_pending carry the label 'English only — translation pending'. The general document request reuses the existing 7-language missing-document nudge when it names exactly one document.",
  });
}

export async function POST(req: Request) {
  // Bearer verification FIRST — a professionalId in the body is never
  // trusted (see header). No token → 401; no account → 403.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  // The verified caller id is the sender, always. A professionalId
  // in the body is ignored (kept out of the code entirely, not just
  // validated).
  const professionalId = caller.accountId;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }
  for (const f of SENSITIVE_FIELDS) {
    if (body[f] !== undefined) {
      return NextResponse.json(
        { ok: false, error: `Field "${f}" must never be sent here. DOB, A-Numbers, SSNs and passport numbers are never put in subjects or logs.` },
        { status: 400 }
      );
    }
  }
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  const templateId = typeof body.templateId === "string" ? body.templateId : "";
  if (!caseId) return NextResponse.json({ ok: false, error: "caseId is required." }, { status: 400 });
  const tpl = getDraftTemplate(templateId);
  if (!tpl) return NextResponse.json({ ok: false, error: `Unknown template: ${templateId}.` }, { status: 400 });
  const previewOnly = body.previewOnly === true;
  if (tpl.needsAttorneyReview && !previewOnly && body.confirmAttorneyReview !== true) {
    return NextResponse.json(
      {
        ok: false,
        error: `${ATTORNEY_REVIEW_LABEL} — confirm a licensed attorney has reviewed this draft before sending (pass confirmAttorneyReview: true).`,
        attorneyReviewLabel: ATTORNEY_REVIEW_LABEL,
      },
      { status: 400 }
    );
  }

  const vars: DraftVars = {
    firstName: "",
    ...((body.vars as Partial<DraftVars> | undefined) ?? {}),
  };
  const language: LanguageCode =
    typeof body.language === "string" && (LANGUAGE_CODES as readonly string[]).includes(body.language)
      ? (body.language as LanguageCode)
      : "en";

  // Service-role client for EVERYTHING below (see header): the
  // anon client with no session sees zero rows under RLS and cannot
  // write at all. resolveDiyCaller already requires the service
  // key, so this is defensive only — a missing key is a 501, never
  // a silent no-op write.
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        caseId,
        templateId,
        deliveries: [
          { channel: "portal_chat", status: "not_configured", detail: "The server database key is not set — the draft cannot be stored in the thread." },
          { channel: "email", status: "not_configured", detail: "The server database key is not set — the client could not be loaded." },
        ] satisfies ChannelDelivery[],
        error: "Drafted email not configured — the server database key (SUPABASE_SERVICE_ROLE_KEY) is not set. Nothing was stored and nothing was sent.",
      },
      { status: 501 }
    );
  }
  // Load the case — a missing case, a client, or a stranger all get
  // the same "Case not found" (never a leak that the case exists).
  const caseReader = admin;
  const { data: caseRow, error: caseError } = await caseReader
    .from("cases")
    .select("id, client_id, forms, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const assignedProviderId = (caseRow as { assigned_provider_id?: string | null })
    .assigned_provider_id ?? null;
  const { data: accountRow } = await caseReader
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const callerRole = ((accountRow as { role?: string } | null)?.role ?? "") as string;
  const scope = myCasesScope(callerRole);
  const isAssigned =
    assignedProviderId !== null && assignedProviderId === caller.accountId;
  const allowedToPost =
    scope.kind === "admin" || (scope.kind === "provider" && isAssigned);
  if (!allowedToPost) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  // Sender role for the in-app copy + audit trail, derived from the
  // verified caller's real role (mirror /api/case-status).
  const actorRole =
    callerRole === "attorney"
      ? ("attorney" as const)
      : callerRole === "nonprofit"
        ? ("nonprofit" as const)
        : scope.kind === "admin"
          ? ("admin" as const)
          : ("preparer" as const);
  const clientId = caseRow.client_id as string;
  const forms = (caseRow.forms as string[] | null) ?? [];
  const { data: client } = await caseReader
    .from("accounts")
    .select("full_name, email, preferred_language, notification_preference")
    .eq("id", clientId)
    .single();
  const clientFullName = (client?.full_name as string | undefined) ?? "";
  const clientEmail = (client?.email as string | undefined) ?? undefined;
  const clientLanguage =
    (client?.preferred_language as LanguageCode | undefined) ?? language;
  const clientPreference = (client?.notification_preference as string | undefined) ?? "all";
  const formLabel = vars.form ?? forms[0] ?? "Immigration with NIPTEI";

  const { draft, error: renderError } = renderDraft(
    templateId,
    { ...vars, firstName: firstNameOf(clientFullName) || vars.firstName || "", form: formLabel },
    clientLanguage
  );
  if (!draft || renderError) {
    return NextResponse.json({ ok: false, error: renderError ?? "Could not render the draft." }, { status: 400 });
  }
  // The professional's edit wins over the rendered draft.
  const subject = typeof body.subject === "string" && body.subject.trim() ? body.subject.trim() : draft.subject;
  const text = typeof body.body === "string" && body.body.trim() ? body.body : draft.body;
  if (containsSensitiveIdentifier(subject) || containsSensitiveIdentifier(text)) {
    return NextResponse.json(
      { ok: false, error: "The draft contains an A-Number or SSN pattern. Remove it and retry — those identifiers are never sent or logged." },
      { status: 400 }
    );
  }

  if (previewOnly) {
    return NextResponse.json({
      ok: true,
      previewOnly: true,
      caseId,
      clientId,
      draft: { ...draft, subject, body: text },
      note: "Preview only — nothing was sent and nothing was stored.",
    });
  }

  const deliveries: ChannelDelivery[] = [];
  const warnings: string[] = [];
  let messageId: string | null = null;
  let emailStatus: DeliveryStatus = "not_configured";
  let emailDetail = "";
  let sesMessageId: string | null = null;

  // In-app copy first — it lands even when email is not configured.
  // Always attempted: the sender is the VERIFIED caller id, so the
  // messages table always has a real sender now (the old "no
  // professionalId given" branch is gone with the hardening).
  {
    const inApp = await insertCaseThreadMessage(admin, {
      caseId,
      senderId: professionalId,
      senderRole: actorRole,
      recipientId: clientId,
      recipientRole: "client",
      body: text,
      language: draft.language,
    });
    messageId = inApp.messageId;
    if (inApp.ok) {
      deliveries.push({ channel: "portal_chat", status: "sent", detail: "Draft email is in the client's portal thread." });
    } else {
      deliveries.push({ channel: "portal_chat", status: "failed", detail: `In-app copy could not be stored: ${inApp.error ?? "unknown error"}` });
    }
    if (inApp.error) warnings.push(inApp.error);
  }

  const emailAllowed = clientPreference === "email" || clientPreference === "all";
  if (!clientEmail) {
    emailDetail = "No email address on file for the client. Nothing was sent by email.";
    warnings.push(emailDetail);
  } else if (!emailAllowed) {
    emailDetail = `Client chose ${clientPreference} notifications, so no email was sent. The in-app copy above is how they see this message.`;
  } else if (!isEmailConfigured()) {
    emailDetail = "Email not configured — AWS SES is not connected. Nothing was sent by email; the in-app copy above still landed.";
  } else {
    const result = await sendEmail({ to: clientEmail, subject, text });
    if (result.ok) {
      emailStatus = "sent";
      sesMessageId = result.messageId;
      emailDetail = "Email sent via AWS SES.";
    } else {
      emailStatus = "failed";
      emailDetail = result.error;
    }
  }
  deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
  if (messageId) {
    await recordEmailSend(admin, {
      messageId,
      status: emailStatus,
      providerMessageId: sesMessageId,
      errorMessage: emailStatus === "sent" ? null : emailDetail,
    });
  }
  // VERIFIED by the returned row (Dec 3, 2026, case-status SAVE
  // fix): this insert is part of the delivery — the client's
  // notification inbox reads these rows.
  const { data: draftLogRow, error: logError } = await admin
    .from("notification_logs")
    .insert({
      case_id: caseId,
      recipient_account_id: clientId,
      channel: "email",
      stage_key: `draft_email:${templateId}`,
      language: draft.language,
      status: emailStatus,
      sent_at: emailStatus === "sent" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (logError || !draftLogRow?.id) warnings.push(`Email delivery could not be logged to notification_logs: ${logError?.message ?? "insert returned no row"}`);
  try {
    await admin.from("audit_log").insert({
      actor_id: professionalId,
      actor_role: actorRole,
      action: "draft_email_sent",
      entity_type: "case",
      entity_id: caseId,
      case_id: caseId,
      detail: {
        template: templateId,
        language: draft.language,
        attorney_review_required: draft.needsAttorneyReview,
        attorney_review_confirmed: draft.needsAttorneyReview ? true : null,
        email: emailStatus,
        portal_chat: deliveries.find((d) => d.channel === "portal_chat")?.status ?? "not_configured",
      },
    });
  } catch {
    // Audit logging is best-effort.
  }

  // HONEST RESPONSE (Dec 3, 2026, case-status SAVE fix): when
  // NOTHING was delivered (in-app message failed AND no email was
  // sent), the draft did not land anywhere — ok:false + 500, never
  // an ok:true with an error footnote the panel may not surface.
  const anythingDelivered = deliveries.some((d) => d.status === "sent");
  return NextResponse.json(
    {
      ok: anythingDelivered,
      caseId,
      clientId,
      templateId,
      subject,
      attorneyReviewLabel: draft.attorneyReviewLabel,
      translationNote: draft.translationNote,
      deliveries,
      warnings,
      ...(anythingDelivered
        ? {}
        : { error: "Nothing was delivered — see deliveries for the per-channel reason." }),
    },
    { status: anythingDelivered ? 200 : 500 }
  );
}
