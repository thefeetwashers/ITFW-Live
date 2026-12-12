import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  getDraftTemplate,
  renderDraft,
  type DraftVars,
} from "@/lib/draftedEmails";
import type { LanguageCode } from "@/lib/i18n";
import {
  resolveDashboardEmailCaseAccess,
  validateComposerInput,
} from "@/lib/dashboardEmail";
import { writeAuditLog } from "@/lib/auditLog";
import { vaAiDraftingStatus } from "@/lib/virtualAssistant";

// VA drafting (office side). Two paths, both honest:
//  - Template drafting (works today): renders an approved template in
//    the client's language and stores it as a draft in
//    dashboard_email_drafts. A human edits and sends it from the
//    composer — the VA never sends a draft, and attorney-review
//    templates keep their review gate.
//  - AI drafting: rides the SAME OpenRouter gate as Ask NIPTEI. No
//    second AI wiring exists in this codebase, so until the founder
//    sets OPENROUTER_API_KEY in Vercel and a model is chosen, this
//    answers 501 not_configured and creates nothing.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. Drafting is unavailable." },
      { status: 503 },
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const callerId = caller.accountId;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const mode = typeof body.mode === "string" ? body.mode : "template";
  if (mode === "ai") {
    return NextResponse.json(
      {
        ok: false,
        code: "ai_not_configured",
        error:
          "AI drafting is not configured yet. The founder sets OPENROUTER_API_KEY in Vercel and chooses a model; until then, template drafting works and a human writes anything with judgment.",
        ai: vaAiDraftingStatus(),
      },
      { status: 501 },
    );
  }

  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  const templateId = typeof body.templateId === "string" ? body.templateId : "";
  if (!caseId || !templateId) {
    return NextResponse.json(
      { ok: false, error: "caseId and templateId are required." },
      { status: 400 },
    );
  }

  const { data: caseData } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, form_code, package_name")
    .eq("id", caseId)
    .maybeSingle();
  const caseRow = caseData as {
    id: string;
    client_id: string;
    assigned_provider_id: string | null;
    form_code: string | null;
    package_name: string | null;
  } | null;
  if (!caseRow) {
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }
  const access = resolveDashboardEmailCaseAccess(caseRow, callerId, true);
  if (!access.ok) {
    if (access.reason === "not_assigned") {
      return NextResponse.json(
        {
          ok: false,
          error: "Only the professional assigned to this case can draft for it.",
        },
        { status: 403 },
      );
    }
    return NextResponse.json({ ok: false, error: "Case not found." }, { status: 404 });
  }

  const { data: clientData } = await admin
    .from("accounts")
    .select("full_name, preferred_language")
    .eq("id", caseRow.client_id)
    .maybeSingle();
  const clientRow = clientData as {
    full_name: string | null;
    preferred_language: string | null;
  } | null;

  const rawVars = (body.vars ?? {}) as Partial<DraftVars>;
  const vars: DraftVars = {
    // DraftVars.firstName is required; an empty string makes
    // renderDraft answer its honest "first name is required"
    // error rather than inventing a name.
    firstName:
      rawVars.firstName ??
      (clientRow?.full_name ? clientRow.full_name.split(" ")[0] : ""),
    form: rawVars.form ?? (caseRow.form_code || caseRow.package_name || undefined),
    missingItems: rawVars.missingItems,
    deadline: rawVars.deadline,
    appointmentDate: rawVars.appointmentDate,
    appointmentLocation: rawVars.appointmentLocation,
    portalUrl: rawVars.portalUrl,
  };

  const langRaw = clientRow?.preferred_language ?? "en";
  const language = (
    ["en", "es", "ht", "fr", "pt", "zh", "ar"].includes(langRaw) ? langRaw : "en"
  ) as LanguageCode;
  const rendered = renderDraft(templateId, vars, language);
  if (!rendered.draft) {
    return NextResponse.json(
      { ok: false, error: rendered.error ?? "That template could not be rendered." },
      { status: 400 },
    );
  }
  const draftContent = rendered.draft;

  const guard = validateComposerInput({
    subject: draftContent.subject,
    body: draftContent.body,
  });
  if (!guard.ok) {
    return NextResponse.json(
      { ok: false, error: `Draft blocked by the composer guard: ${guard.error}` },
      { status: 400 },
    );
  }

  const { data: inserted, error: insertError } = await admin
    .from("dashboard_email_drafts")
    .insert({
      case_id: caseId,
      professional_id: callerId,
      template_id: templateId,
      sender_source: "platform_ses",
      subject: draftContent.subject,
      body: draftContent.body,
      status: "draft",
    })
    .select("id, subject, body, status, created_at")
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      { ok: false, error: insertError?.message ?? "Could not save the draft." },
      { status: 500 },
    );
  }
  const draft = inserted as { id: string };

  await writeAuditLog(admin, {
    actorId: callerId,
    action: "va_draft_created",
    entityType: "dashboard_email_draft",
    entityId: draft.id,
    caseId,
    detail: { template: templateId, automation: "reply_drafting" },
  });

  return NextResponse.json({
    ok: true,
    draft: inserted,
    needsAttorneyReview: getDraftTemplate(templateId)?.needsAttorneyReview ?? false,
    attorneyReviewLabel: draftContent.attorneyReviewLabel,
    note: "Draft saved. A human edits and sends it from the composer — the assistant never sends a draft.",
  });
}

export async function GET(req: Request) {
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not connected. The draft queue cannot be read." },
      { status: 503 },
    );
  }
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ ok: false, error: caller.error }, { status: caller.status });
  }
  const { data } = await admin
    .from("dashboard_email_drafts")
    .select("id, case_id, template_id, subject, status, created_at")
    .eq("professional_id", caller.accountId)
    .eq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(25);
  const drafts = (data ?? []) as Array<{ id: string; template_id: string | null }>;

  let vaIds = new Set<string>();
  if (drafts.length > 0) {
    const { data: auditRows } = await admin
      .from("audit_log")
      .select("entity_id")
      .eq("action", "va_draft_created")
      .in(
        "entity_id",
        drafts.map((d) => d.id),
      );
    vaIds = new Set(
      ((auditRows ?? []) as Array<{ entity_id: string }>).map((r) => r.entity_id),
    );
  }

  return NextResponse.json({
    ok: true,
    drafts: drafts.map((d) => ({
      ...d,
      vaCreated: vaIds.has(d.id),
      needsAttorneyReview: d.template_id
        ? (getDraftTemplate(d.template_id)?.needsAttorneyReview ?? false)
        : false,
    })),
  });
}
