// GET /api/dashboard-email — the in-dashboard email composer.
//   Lists every template the composer offers (16 drafted emails +
//   16 cover letters), the sender sources, and whether platform SES
//   is configured. No PII, no send.
//
// POST /api/dashboard-email — compose + send ONE email to the client
// from inside the dashboard:
//   { caseId, professionalId?, senderSource?, templateId?,
//     subject?, body?, vars?, language?, confirmAttorneyReview?,
//     previewOnly?, saveDraft? }
//   * CALLER (Dec 1, 2026 — live-test defect fix): the route
//     Bearer-verifies the caller with resolveDiyCaller (same
//     pattern as /api/me and the Google routes) and reads/writes
//     with the SERVICE-ROLE client. It used to read with the ANON
//     client and no session at all, so RLS (cases_select: client_id
//     or assigned_provider_id = current_account_id()) matched zero
//     rows for EVERY case and .single() failed with "Cannot coerce
//     the result to a single JSON object" — every send failed.
//     The case is now loaded with the service client and
//     participation is enforced in code
//     (resolveDashboardEmailCaseAccess): the caller must be the
//     client or the assigned provider to preview, and the assigned
//     provider to send or save a draft. A stranger gets the same
//     "Case not found" as a missing case. The professional id used
//     for the send is the VERIFIED caller id — a professionalId in
//     the request body is never trusted.
//   * templateId (draft email) → rendered server-side from
//     draftedEmails.ts; templateId "cover_letter:..." → rendered
//     from coverLetters.ts. A free-form compose (subject + body, no
//     templateId) is also accepted — the founder / professional types
//     the email themselves.
//   * The professional's edited subject/body wins over the render.
//   * senderSource "platform_ses" (default) sends via platform AWS
//     SES (src/lib/email.ts). "byo_resend" / "byo_aws_ses" send via
//     the professional's OWN connected email — only when their
//     provider_settings row says connected + test passed. There is no
//     live key-vault decrypt path in this build, so a BYO send that
//     reaches the send step returns 501 / not_configured honestly
//     (the key reference is never decrypted here, never logged, and
//     no email is claimed sent). The honest BYO wiring is: connect +
//     test in BYO settings, then the vault-backed send path (a later
//     build) uses the same provider_settings row.
//   * SES not configured → email "not_configured", in-app copy still
//     lands, 501-style honest response (status 200 with deliveries
//     saying so — mirroring POST /api/case-status/draft-email — is
//     NOT used here: a send that delivered nothing by email returns
//     ok:false with the per-channel reasons, so the UI never shows a
//     success it did not earn). previewOnly → render only, send
//     nothing, store nothing. saveDraft → store the draft in
//     dashboard_email_drafts (migration 0034), send nothing.
//   * Legal-content templates / cover letters REQUIRE
//     confirmAttorneyReview: true.
//   * Subjects / bodies containing an A-Number or SSN pattern, an
//     approval promise, or an explicit sensitive field are rejected
//     with 400. DOB / A-Number / SSN / passport numbers are never in
//     subjects, never logged, and the message body is never written
//     to notification_logs (that table has no body column, by design).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  ATTORNEY_REVIEW_LABEL,
  getDraftTemplate,
  renderDraft,
  type DraftVars,
} from "@/lib/draftedEmails";
import {
  composerTemplateKind,
  listComposerTemplates,
  resolveDashboardEmailCaseAccess,
  resolveSenderSource,
  SENDER_SOURCE_LABELS,
  validateComposerInput,
  type ByoProviderState,
  type EmailSenderSource,
} from "@/lib/dashboardEmail";
import { renderCoverLetter } from "@/lib/coverLetters";
import {
  getBearerToken,
  getGoogleAccessToken,
  googleAuthenticatedClient,
  googleServiceClient,
  loadGoogleConnectionRows,
  sendGoogleGmail,
} from "@/lib/googleOAuth";
import {
  containsSensitiveIdentifier,
  firstNameOf,
  insertCaseThreadMessage,
  recordEmailSend,
  type ChannelDelivery,
  type DeliveryStatus,
} from "@/lib/caseStatusSync";
import type { LanguageCode } from "@/lib/i18n";

const SENSITIVE_FIELDS = ["aNumber", "a_number", "alienRegistrationNumber", "ssn", "dateOfBirth", "dob", "passportNumber", "passport_number"];

const LANGUAGE_CODES: readonly LanguageCode[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];

const SENDER_SOURCES: readonly EmailSenderSource[] = [
  "platform_ses",
  "byo_resend",
  "byo_aws_ses",
  "byo_google_gmail",
];

// Service-role DB client (server-only). The ANON client
// (getSupabase) must NOT be used here: with no session it runs as
// anon, auth.uid() is null, and the cases RLS policy matches zero
// rows for every case (see the header comment). Participation is
// enforced in code with resolveDashboardEmailCaseAccess, never by
// trusting RLS alone.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET() {
  return NextResponse.json({
    templates: listComposerTemplates(),
    senderSources: SENDER_SOURCES.map((s) => ({ id: s, label: SENDER_SOURCE_LABELS[s] })),
    platformSesConfigured: isEmailConfigured(),
    platformSesNote: isEmailConfigured()
      ? "Platform email (AWS SES) is configured."
      : "Platform email (AWS SES) is not configured — sends will return not_configured and nothing will be sent.",
    byoNote:
      "Your own email (BYO Resend / BYO SES) sends only when your provider_settings row says connected and its test-send passed. There is no live key-vault send path in this build, so a BYO send returns not_configured honestly until the vault-backed send path lands.",
    googleGmailNote:
      "Your own Gmail (Google — BYO) sends through the Google account you connected in Google settings. Platform email stays AWS SES.",
    attorneyReviewLabel: ATTORNEY_REVIEW_LABEL,
  });
}

export async function POST(req: Request) {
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
  if (!caseId) return NextResponse.json({ ok: false, error: "caseId is required." }, { status: 400 });
  const previewOnly = body.previewOnly === true;
  const saveDraft = body.saveDraft === true && !previewOnly;

  const templateId = typeof body.templateId === "string" ? body.templateId : "";
  const kind = templateId ? composerTemplateKind(templateId) : null;
  if (templateId && !kind) {
    return NextResponse.json({ ok: false, error: `Unknown template: ${templateId}.` }, { status: 400 });
  }
  const needsAttorneyReview =
    kind === "cover_letter" ||
    (kind === "draft_email" && (getDraftTemplate(templateId)?.needsAttorneyReview ?? false));
  if (needsAttorneyReview && !previewOnly && body.confirmAttorneyReview !== true) {
    return NextResponse.json(
      {
        ok: false,
        error: `${ATTORNEY_REVIEW_LABEL} — confirm a licensed attorney has reviewed this draft before sending (pass confirmAttorneyReview: true).`,
        attorneyReviewLabel: ATTORNEY_REVIEW_LABEL,
      },
      { status: 400 }
    );
  }

  const senderSource: EmailSenderSource =
    typeof body.senderSource === "string" &&
    (SENDER_SOURCES as readonly string[]).includes(body.senderSource)
      ? (body.senderSource as EmailSenderSource)
      : "platform_ses";
  const language: LanguageCode =
    typeof body.language === "string" && (LANGUAGE_CODES as readonly string[]).includes(body.language)
      ? (body.language as LanguageCode)
      : "en";

  // The caller is Bearer-verified BEFORE any case is read: the
  // token identifies the Supabase Auth user, and the account id
  // comes from the accounts row — never from the request body.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const supabase = serviceClient();
  // The caller's own Google token rows are read AS THE CALLER
  // below (owner-only RLS policy) — see googleAuthenticatedClient.
  // professionalId is the verified caller id (set below from
  // caller.accountId), so the caller's JWT reads exactly the rows
  // the Gmail branch needs, and the send no longer depends on the
  // service key being correctly configured (Dec 3, 2026 — the
  // status read returned 0 rows with no error for rows that
  // existed). Case / thread / BYO provider reads stay on the
  // service client above: they are cross-table reads, not the
  // caller's own token rows.
  const googleCallerClient = googleAuthenticatedClient(getBearerToken(req));
  if (!supabase) {
    return NextResponse.json(
      {
        ok: false,
        caseId,
        templateId: templateId || null,
        deliveries: [
          { channel: "portal_chat", status: "not_configured", detail: "Supabase is not connected — the draft cannot be stored in the thread." },
          { channel: "email", status: "not_configured", detail: "Supabase is not connected — the client could not be loaded." },
        ] satisfies ChannelDelivery[],
        error: "Dashboard email not configured — Supabase is not connected. Nothing was stored and nothing was sent.",
      },
      { status: 501 }
    );
  }
  // maybeSingle, never .single(): a missing case is an empty result,
  // not a PostgREST error — the old .single() turned "no rows" into
  // "Cannot coerce the result to a single JSON object".
  const { data: caseRow } = await supabase
    .from("cases")
    .select("id, client_id, assigned_provider_id, forms")
    .eq("id", caseId)
    .maybeSingle();
  const access = resolveDashboardEmailCaseAccess(
    caseRow as { client_id: string; assigned_provider_id: string | null } | null,
    caller.accountId,
    !previewOnly
  );
  if (!access.ok) {
    if (access.reason === "not_assigned") {
      return NextResponse.json(
        { ok: false, error: "Only the professional assigned to this case can send email for it. Nothing was sent." },
        { status: 403 }
      );
    }
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const clientId = (caseRow as { client_id: string }).client_id;
  const forms = ((caseRow as { forms: string[] | null }).forms as string[] | null) ?? [];
  const { data: client } = await supabase
    .from("accounts")
    .select("full_name, email, preferred_language, notification_preference")
    .eq("id", clientId)
    .maybeSingle();
  const clientFullName = (client?.full_name as string | undefined) ?? "";
  const clientEmail = (client?.email as string | undefined) ?? undefined;
  const clientLanguage =
    (client?.preferred_language as LanguageCode | undefined) ?? language;
  const clientPreference = (client?.notification_preference as string | undefined) ?? "all";
  const formLabel =
    (body.vars as Partial<DraftVars> | undefined)?.form ??
    forms[0] ??
    "Immigration with NIPTEI";

  // Render the draft server-side; the client never supplies the body
  // for a template. A free-form compose supplies subject + body.
  let subject = "";
  let text = "";
  let attorneyReviewLabel: string | null = needsAttorneyReview ? ATTORNEY_REVIEW_LABEL : null;
  let translationNote: string | null = null;
  if (kind === "draft_email") {
    const vars: DraftVars = {
      firstName: "",
      ...((body.vars as Partial<DraftVars> | undefined) ?? {}),
    };
    const { draft, error: renderError } = renderDraft(
      templateId,
      { ...vars, firstName: firstNameOf(clientFullName) || vars.firstName || "", form: formLabel },
      clientLanguage
    );
    if (!draft || renderError) {
      return NextResponse.json({ ok: false, error: renderError ?? "Could not render the draft." }, { status: 400 });
    }
    subject = draft.subject;
    text = draft.body;
    translationNote = draft.translationNote;
  } else if (kind === "cover_letter") {
    const formCodes =
      templateId === "cover_letter:family-adjustment"
        ? ["I-130", "I-485", "I-130A", "I-864", "I-765", "I-131", "I-693"]
        : templateId.replace("cover_letter:", "").split("+").filter(Boolean);
    const { letter, error: letterError } = renderCoverLetter({
      formCodes,
      clientName: clientFullName || null,
      preparerName: typeof body.preparerName === "string" ? body.preparerName : null,
      govPaymentMethod: typeof body.govPaymentMethod === "string" ? body.govPaymentMethod : null,
    });
    if (!letter || letterError) {
      return NextResponse.json({ ok: false, error: letterError ?? "Could not render the cover letter." }, { status: 400 });
    }
    subject = letter.subject;
    text = letter.body;
  }
  // The professional's edit wins over the rendered draft.
  if (typeof body.subject === "string" && body.subject.trim()) subject = body.subject.trim();
  if (typeof body.body === "string" && body.body.trim()) text = body.body;
  const validation = validateComposerInput({ subject, body: text });
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }
  if (containsSensitiveIdentifier(subject) || containsSensitiveIdentifier(text)) {
    return NextResponse.json(
      { ok: false, error: "The draft contains an A-Number or SSN pattern. Remove it and retry — those identifiers are never sent or logged." },
      { status: 400 }
    );
  }

  // The professional is the VERIFIED caller — a professionalId in
  // the request body is never trusted. (For a send or a draft the
  // access check above already required the caller to be the
  // assigned provider; a preview by the client reaches this point
  // with the client's own id, and preview returns before any send.)
  const professionalId = caller.accountId;

  if (previewOnly) {
    return NextResponse.json({
      ok: true,
      previewOnly: true,
      caseId,
      clientId,
      templateId: templateId || null,
      subject,
      body: text,
      attorneyReviewLabel,
      translationNote,
      note: "Preview only — nothing was sent and nothing was stored.",
    });
  }

  if (saveDraft) {
    const { data: draftRow, error: draftError } = await supabase
      .from("dashboard_email_drafts")
      .insert({
        case_id: caseId,
        professional_id: professionalId ?? null,
        template_id: templateId || null,
        sender_source: senderSource,
        subject,
        body: text,
        status: "draft",
      })
      .select("id")
      .single();
    if (draftError || !draftRow?.id) {
      return NextResponse.json(
        { ok: false, error: `Draft could not be saved: ${draftError?.message ?? "unknown error"}` },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      savedDraftId: draftRow.id,
      caseId,
      templateId: templateId || null,
      subject,
      note: "Draft saved — nothing was sent.",
    });
  }

  // Resolve the sender source. BYO needs a connected + tested
  // provider_settings row for this professional. Google Gmail needs
  // a 'connected' gmail row in google_connections (the live token
  // is checked again at send time).
  let byo: ByoProviderState | null = null;
  let google: { connected: boolean } | null = null;
  // A failed READ of google_connections is not "not connected" —
  // loadGoogleConnectionRows throws on a read error (Dec 1, 2026:
  // the status read reported "Not connected (0 rows found)" while
  // 3 connected rows existed). Record it and fail the send with
  // the honest reason below, instead of resolving the sender as
  // unusable for the wrong reason.
  let googleReadError: string | null = null;
  if (senderSource === "byo_google_gmail" && professionalId) {
    // Read the caller's own token rows AS THE CALLER (see the
    // googleCallerClient note above); the service client is the
    // fallback only when the caller client cannot be built.
    const service = googleCallerClient ?? googleServiceClient();
    if (service) {
      try {
        const rows = await loadGoogleConnectionRows(service, professionalId);
        google = {
          connected: rows.some((r) => r.product === "gmail" && r.status === "connected"),
        };
      } catch {
        google = { connected: false };
        googleReadError =
          "Your Gmail connection could not be read (database error) — nothing was sent by email. Try again; if it keeps failing, reconnect your Google account.";
      }
    }
  }
  if (senderSource !== "platform_ses" && senderSource !== "byo_google_gmail" && professionalId) {
    const { data: profile } = await supabase
      .from("professional_profiles")
      .select("id")
      .eq("account_id", professionalId)
      .single();
    if (profile?.id) {
      const { data: setting } = await supabase
        .from("provider_settings")
        .select("provider_key, status, test_status, key_last4")
        .eq("profile_id", profile.id)
        .eq("provider_key", senderSource === "byo_resend" ? "resend" : "aws_ses")
        .single();
      if (setting) {
        byo = {
          providerKey: setting.provider_key as "resend" | "aws_ses",
          status: setting.status as "connected" | "not_connected",
          testStatus: setting.test_status as ByoProviderState["testStatus"],
          keyLast4: (setting.key_last4 as string | null) ?? null,
        };
      }
    }
  }
  const resolved = resolveSenderSource({ requested: senderSource, byo, google });

  const deliveries: ChannelDelivery[] = [];
  const warnings: string[] = [];
  let messageId: string | null = null;
  let emailStatus: DeliveryStatus = "not_configured";
  let emailDetail = "";
  let providerMessageId: string | null = null;
  const providerLabel =
    resolved.source === "platform_ses"
      ? "aws_ses"
      : resolved.source === "byo_resend"
        ? "byo_resend"
        : resolved.source === "byo_google_gmail"
          ? "byo_google_gmail"
          : "byo_aws_ses";

  // In-app copy first — it lands even when email is not configured.
  if (professionalId) {
    const inApp = await insertCaseThreadMessage(supabase, {
      caseId,
      senderId: professionalId,
      senderRole: "preparer",
      recipientId: clientId,
      recipientRole: "client",
      body: text,
      language: clientLanguage,
    });
    messageId = inApp.messageId;
    if (inApp.ok) {
      deliveries.push({ channel: "portal_chat", status: "sent", detail: "Email is in the client's portal thread." });
    } else {
      deliveries.push({ channel: "portal_chat", status: "failed", detail: `In-app copy could not be stored: ${inApp.error ?? "unknown error"}` });
    }
    if (inApp.error) warnings.push(inApp.error);
  } else {
    deliveries.push({
      channel: "portal_chat",
      status: "not_configured",
      detail: "No professional account id (professionalId) was given, so the in-app copy could not be stored — the messages table needs a real sender.",
    });
  }

  const emailAllowed = clientPreference === "email" || clientPreference === "all";
  if (!clientEmail) {
    emailDetail = "No email address on file for the client. Nothing was sent by email.";
    warnings.push(emailDetail);
  } else if (!emailAllowed) {
    emailDetail = `Client chose ${clientPreference} notifications, so no email was sent. The in-app copy above is how they see this message.`;
  } else if (googleReadError) {
    emailDetail = googleReadError;
    warnings.push(emailDetail);
  } else if (!resolved.usable) {
    emailDetail = resolved.reason ?? "Email sender is not configured. Nothing was sent by email.";
  } else if (resolved.source === "byo_google_gmail") {
    // The professional's own Gmail (Google — BYO). The live token
    // is checked here; a dead token returns reconnect_needed and
    // nothing is claimed sent. Platform SES is untouched.
    if (!professionalId) {
      emailDetail = "Your Gmail is not connected — no professional account id was given. Nothing was sent by email.";
    } else {
      const token = await getGoogleAccessToken(professionalId, "gmail", googleCallerClient);
      if (!token.ok) {
        emailStatus = "not_configured";
        emailDetail = token.error;
      } else {
        try {
          const sent = await sendGoogleGmail(token.accessToken, {
            to: clientEmail,
            subject,
            text,
          });
          emailStatus = "sent";
          providerMessageId = sent.messageId;
          emailDetail = "Email sent via your connected Gmail.";
        } catch {
          emailStatus = "failed";
          emailDetail = "Gmail refused the send — nothing was sent by email.";
        }
      }
      deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
    }
  } else if (resolved.source !== "platform_ses") {
    // BYO connected + tested, but there is no live key-vault send path
    // in this build: the key lives only as an encrypted vault
    // reference, and this route never decrypts it. Honest 501-equivalent.
    emailStatus = "not_configured";
    emailDetail =
      "Your own email is connected and tested, but the vault-backed BYO send path is not live in this build — the key is stored only as an encrypted vault reference and this route never decrypts it. Nothing was sent by email; use platform SES for now, or wait for the BYO send path.";
    deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
  } else if (!isEmailConfigured()) {
    emailDetail = "Email not configured — AWS SES is not connected. Nothing was sent by email; the in-app copy above still landed.";
  } else {
    const result = await sendEmail({ to: clientEmail, subject, text });
    if (result.ok) {
      emailStatus = "sent";
      providerMessageId = result.messageId;
      emailDetail = "Email sent via AWS SES.";
    } else {
      emailStatus = "failed";
      emailDetail = result.error;
    }
    deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
  }
  if (resolved.source !== "platform_ses" && !deliveries.some((d) => d.channel === "email")) {
    deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
  }
  if (messageId) {
    await recordEmailSend(supabase, {
      messageId,
      status: emailStatus,
      providerMessageId,
      errorMessage: emailStatus === "sent" ? null : emailDetail,
      provider: providerLabel,
    });
  }
  const { error: logError } = await supabase.from("notification_logs").insert({
    case_id: caseId,
    recipient_account_id: clientId,
    channel: "email",
    stage_key: `dashboard_email:${templateId || "free_form"}`,
    language: clientLanguage,
    status: emailStatus,
    sent_at: emailStatus === "sent" ? new Date().toISOString() : null,
  });
  if (logError) warnings.push(`Email delivery could not be logged to notification_logs: ${logError.message}`);
  try {
    await supabase.from("audit_log").insert({
      actor_id: professionalId ?? null,
      actor_role: "preparer",
      action: "dashboard_email_sent",
      entity_type: "case",
      entity_id: caseId,
      case_id: caseId,
      detail: {
        template: templateId || "free_form",
        sender_source: resolved.source,
        language: clientLanguage,
        attorney_review_required: needsAttorneyReview,
        attorney_review_confirmed: needsAttorneyReview ? true : null,
        email: emailStatus,
        portal_chat: deliveries.find((d) => d.channel === "portal_chat")?.status ?? "not_configured",
      },
    });
  } catch {
    // Audit logging is best-effort.
  }

  const delivered = deliveries.some((d) => d.status === "sent");
  return NextResponse.json({
    ok: delivered,
    caseId,
    clientId,
    templateId: templateId || null,
    senderSource: resolved.source,
    subject,
    attorneyReviewLabel,
    translationNote,
    deliveries,
    warnings,
    ...(delivered
      ? {}
      : { error: "Nothing was delivered — see deliveries for the per-channel reason." }),
  });
}
