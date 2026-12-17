// POST /api/leads — public lead capture (Lead Generator funnel).
// GET  /api/leads?preparerId=<account id> — list a preparer's leads.
//
// UPDATES MODE (Dec 17, 2026): a body with { updatesSignup: true }
// is the homepage immigration-news & deadline-alerts signup (name +
// email, phone optional) — see handleUpdatesSignup below. Same
// store, same founder default, same suppression law; its own
// validation (validateUpdatesSignup) and all-time dedupe.
//
// POST: a real person filled in the intake form (name, phone, email,
// language, service needed, inside/outside US, documents ready,
// interview date, urgency). The server validates, prices from the
// LOCKED prices only (resolveQuotedFee), scores transparently
// (scoreLead — every point has its reason), and inserts ONE row into
// preparer_leads (0010 + 0017 referral columns + 0021 scoring columns).
// pipeline_stage starts at 'new_lead'. No lead is ever invented, no
// list is bought, nothing is scraped, no SSN is asked for or stored.
//
// The preparer must be identified by the link the visitor used:
// providerSlug (/p/[slug]) or referralCode (/r/[code]). Without
// either, the lead goes to the FOUNDER (src/lib/founder.ts — Erna
// Julien, slug 'ernaj'): she is the named default for provider-less
// intake, never a guessed preparer. The route still refuses with 400
// when the founder's own profile cannot be found (fail closed), and
// when a slug / code is given but matches nothing. Returns 501 /
// notConfigured when Supabase env vars are missing, and creates
// NOTHING then.
//
// GET: returns only rows visible to the caller's session (the request's
// Authorization header is forwarded to the anon client, so RLS
// applies as that user). With no session the list is empty — never a
// service-role bypass. Empty list returns [] with an honest empty
// state, never invented rows.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  validateLeadCapture,
  validateUpdatesSignup,
  UPDATES_LEAD_SOURCE,
  UPDATES_SERVICE_LABEL,
  scoreLead,
  defaultFollowUpDate,
  followUpStatus,
} from "@/lib/leadScoring";
import { resolveQuotedFee } from "@/lib/lifecycle";
import { isFounderExempt } from "@/lib/founderExemption";
import { listingTierForStatus } from "@/lib/trial";
import {
  checkRateLimit,
  PUBLIC_INTAKE_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";
import { isCheckViolationError, isMissingSchemaError, safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";
import { resolveDiyCaller } from "@/lib/diy";
import {
  FOUNDER_ACCOUNT_ID,
  FOUNDER_ROUTED_NOTE,
  FOUNDER_SLUG,
} from "@/lib/founder";
import {
  deliverLeadFirstResponse,
  formCodeFromSourcePage,
  type LeadFirstResponseResult,
} from "@/lib/leadFirstResponse";

export const runtime = "nodejs";

/** FREE LISTING (Dec 4, 2026, founder approved): a free-listed
 *  professional takes no new leads — no new paying clients, no
 *  messaging, until they subscribe again. The founder is exempt
 *  (her row is active by exemption, never a free listing). A
 *  professional with no published profile counts as not taking
 *  leads either. */
async function isNotTakingLeads(
  admin: SupabaseClient,
  accountId: string
): Promise<boolean> {
  if (isFounderExempt(accountId)) return false;
  const { data } = await admin
    .from("professional_profiles")
    .select("subscription_status, is_published")
    .eq("account_id", accountId)
    .maybeSingle();
  const row = (data ?? {}) as {
    subscription_status?: unknown;
    is_published?: unknown;
  };
  return (
    listingTierForStatus({
      isPublished: row.is_published === true,
      subscriptionStatus:
        typeof row.subscription_status === "string"
          ? row.subscription_status
          : "none",
      isVerifiedOrPreparer: true,
    }) !== "full"
  );
}

const FREE_LISTING_LEAD_ERROR =
  "This professional is on the free listing and is not taking new clients until they subscribe again.";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function notConfigured() {
  return NextResponse.json(
    {
      error:
        "Lead capture not configured — NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set. No lead was saved.",
      notConfigured: true,
    },
    { status: 501 }
  );
}

type PreparerResolution =
  | {
      ok: true;
      preparerId: string;
      referrerAccountId: string | null;
      /** True only when the lead was routed to the founder because
       *  no provider slug or referral code was given. */
      routedToFounder?: boolean;
    }
  | { ok: false; error: string };

/** Resolve the preparer for a lead. The route passes the service
 *  client; the smoke test drives the POST handler itself with a
 *  stubbed fetch, so this stays internal to the route module (Next.js
 *  route files may only export handlers). */
async function resolvePreparer(
  admin: SupabaseClient,
  providerSlug: string | null,
  referralCode: string | null
): Promise<PreparerResolution> {
  if (providerSlug) {
    const { data, error } = await admin
      .from("professional_profiles")
      .select("account_id")
      .eq("slug", providerSlug)
      .maybeSingle();
    if (error) return { ok: false, error: "Could not look up the professional. Try again." };
    const row = data as { account_id: string } | null;
    if (!row) return { ok: false, error: `No professional profile with slug "${providerSlug}".` };
    if (await isNotTakingLeads(admin, row.account_id)) {
      return { ok: false, error: FREE_LISTING_LEAD_ERROR };
    }
    return { ok: true, preparerId: row.account_id, referrerAccountId: null };
  }
  if (referralCode) {
    // 1. A professional's own referral code.
    const { data: profiles, error: profileError } = await admin
      .from("professional_profiles")
      .select("account_id")
      .eq("referral_code", referralCode)
      .limit(1);
    if (profileError) {
      return { ok: false, error: "Could not resolve the referral code. Try again." };
    }
    const profile = (profiles as { account_id: string }[] | null)?.[0];
    if (profile) {
      if (await isNotTakingLeads(admin, profile.account_id)) {
        return { ok: false, error: FREE_LISTING_LEAD_ERROR };
      }
      return { ok: true, preparerId: profile.account_id, referrerAccountId: profile.account_id };
    }
    // 2. A client's account-level code: the referrer stays the client,
    //    and the lead goes to that client's latest case provider.
    const { data: accounts, error: accountError } = await admin
      .from("accounts")
      .select("id")
      .eq("referral_code", referralCode)
      .limit(1);
    if (accountError) {
      return { ok: false, error: "Could not resolve the referral code. Try again." };
    }
    const referrer = (accounts as { id: string }[] | null)?.[0];
    if (!referrer) {
      return { ok: false, error: `No referral code "${referralCode}" matches a professional or a client.` };
    }
    const { data: cases, error: caseError } = await admin
      .from("cases")
      .select("assigned_provider_id")
      .eq("client_id", referrer.id)
      .order("created_at", { ascending: false })
      .limit(1);
    if (caseError) {
      return { ok: false, error: "Could not find the referrer's provider. Try again." };
    }
    const latest = (cases as { assigned_provider_id: string | null }[] | null)?.[0];
    if (!latest?.assigned_provider_id) {
      return {
        ok: false,
        error:
          "The referrer has no case with an assigned provider yet, so this lead cannot be routed. Ask the referrer for their professional's link.",
      };
    }
    if (await isNotTakingLeads(admin, latest.assigned_provider_id)) {
      return { ok: false, error: FREE_LISTING_LEAD_ERROR };
    }
    return {
      ok: true,
      preparerId: latest.assigned_provider_id,
      referrerAccountId: referrer.id,
    };
  }
  // Founder default (Dec 3, 2026): no slug and no referral code
  // means the lead goes straight to the founder — she is the named
  // default, never a guessed preparer. Fail closed: the founder's
  // own profile must exist in professional_profiles, otherwise the
  // lead is refused (400) and nothing is saved.
  const { data: founder, error: founderError } = await admin
    .from("professional_profiles")
    .select("account_id")
    .eq("slug", FOUNDER_SLUG)
    .maybeSingle();
  if (founderError) {
    return { ok: false, error: "Could not look up the founder's profile. Try again." };
  }
  const founderRow = founder as { account_id: string } | null;
  if (!founderRow || founderRow.account_id !== FOUNDER_ACCOUNT_ID) {
    return {
      ok: false,
      error:
        "The founder's profile could not be found, so this lead cannot be routed. Nothing was saved.",
    };
  }
  return {
    ok: true,
    preparerId: FOUNDER_ACCOUNT_ID,
    referrerAccountId: null,
    routedToFounder: true,
  };
}

/** Notes block for an updates-signup row: what the founder's queue
 *  reads. The phone itself lives in its own column, never in notes. */
function updatesSignupNotes(smsOptIn: boolean, hasPhone: boolean): string {
  return [
    "Signed up on the homepage for immigration news & deadline alerts (source: homepage_updates). The signup itself is the email consent; the opt-out list still wins at send time.",
    smsOptIn
      ? "Text updates: OPTED IN (the visitor ticked the text box)."
      : hasPhone
        ? "Text updates: not opted in — the phone was given as a contact number only."
        : "Text updates: not opted in — no phone given.",
  ].join(" ");
}

/**
 * Homepage updates signup (Dec 17, 2026, founder request): name +
 * email, phone optional — a news/alerts list, NOT the intake funnel
 * (no service, no quote, no case, no follow-up date). The row lands
 * in the SAME preparer_leads store with lead_source
 * 'homepage_updates', routed to the founder by the same default as
 * provider-less intake, and the welcome rides the same
 * deliverLeadFirstResponse suppression law as every lead (an
 * opted-out address is recorded "suppressed" and nothing sends).
 *
 * No-duplicate rule for this path: the intake dedupe only merges
 * same-service submits inside 10 minutes, which cannot hold a
 * mailing list — so here an existing updates lead with the same
 * email (any age) is UPDATED in place (name, language, phone when
 * given, consent lines) and no second record or second welcome is
 * created. A person who also has a separate enquiry lead keeps it:
 * different purpose, the platform's standing convention.
 */
async function handleUpdatesSignup(
  admin: SupabaseClient,
  body: unknown
): Promise<NextResponse> {
  let input;
  try {
    input = validateUpdatesSignup(body);
  } catch (e) {
    return NextResponse.json(
      { error: `Validation failed: ${e instanceof Error ? e.message : "invalid signup."} Nothing was saved.` },
      { status: 400 }
    );
  }

  const resolved = await resolvePreparer(admin, null, null);
  if (!resolved.ok) {
    return NextResponse.json(
      { error: `${resolved.error} Nothing was saved.` },
      { status: 400 }
    );
  }

  const { data: existing } = await admin
    .from("preparer_leads")
    .select("id, notes")
    .eq("preparer_id", resolved.preparerId)
    .ilike("email", input.email)
    .eq("lead_source", UPDATES_LEAD_SOURCE)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const row = existing as { id: string; notes: string | null };
    const stamp = new Date().toISOString().slice(0, 10);
    const update: Record<string, unknown> = {
      full_name: input.fullName,
      preferred_language: input.preferredLanguage,
      updated_at: new Date().toISOString(),
      notes: [
        row.notes ?? "",
        `Updates signup refreshed on ${stamp}. ${updatesSignupNotes(input.smsOptIn, input.phone !== null)}`,
      ]
        .filter((n) => n !== "")
        .join(" "),
    };
    if (input.phone) update.phone = input.phone;
    const { error: updateError } = await admin
      .from("preparer_leads")
      .update(update)
      .eq("id", row.id);
    if (updateError) {
      return NextResponse.json(
        {
          error: safeDbError(
            "Your signup could not be updated. Nothing was changed.",
            undefined,
            updateError
          ),
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        updatesSignup: true,
        leadId: row.id,
        deduplicated: true,
        firstResponse: {
          status: "skipped_duplicate",
          language: input.preferredLanguage,
          detail:
            "This email was already on the updates list — the existing lead was refreshed instead of creating a second record, and no second welcome was sent.",
          recorded: false,
        } satisfies LeadFirstResponseResult,
        preparerId: resolved.preparerId,
        routedToFounder: true,
        pipelineStage: "new_lead",
        note: "Already subscribed — your existing updates signup was refreshed. No second record was created.",
      },
      { status: 200 }
    );
  }

  const { data: inserted, error: insertError } = await admin
    .from("preparer_leads")
    .insert({
      preparer_id: resolved.preparerId,
      full_name: input.fullName,
      email: input.email,
      phone: input.phone,
      preferred_language: input.preferredLanguage,
      lead_source: UPDATES_LEAD_SOURCE,
      service_interested: UPDATES_SERVICE_LABEL,
      quoted_fee_cents: null,
      pipeline_stage: "new_lead",
      follow_up_date: null,
      notes: updatesSignupNotes(input.smsOptIn, input.phone !== null),
    })
    .select("id")
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: safeDbError(
          "Your signup could not be saved. Nothing was saved.",
          undefined,
          insertError ?? undefined
        ),
      },
      { status: 500 }
    );
  }
  const leadId = (inserted as { id: string }).id;

  await writeAuditLog(admin, {
    actorId: resolved.preparerId,
    action: "lead_saved",
    entityType: "preparer_leads",
    entityId: leadId,
    detail: { pipeline_stage: "new_lead", lead_source: UPDATES_LEAD_SOURCE },
  });

  const firstResponse = await deliverLeadFirstResponse(admin, {
    leadId,
    preparerId: resolved.preparerId,
    fullName: input.fullName,
    email: input.email,
    preferredLanguage: input.preferredLanguage,
    serviceRequested: "other",
    formCode: null,
    updatesSignup: true,
  });

  return NextResponse.json(
    {
      ok: true,
      updatesSignup: true,
      leadId,
      deduplicated: false,
      firstResponse,
      preparerId: resolved.preparerId,
      routedToFounder: true,
      pipelineStage: "new_lead",
      note: "Saved — you are on the updates list. No case exists and no fee is due.",
    },
    { status: 201 }
  );
}

export async function POST(req: Request) {
  // Public intake route: a bot must not be able to spam lead capture.
  // 10/minute per IP, honest 429, never a fake success.
  const limited = checkRateLimit(
    rateLimitKey("leads", req),
    PUBLIC_INTAKE_LIMIT.limit,
    PUBLIC_INTAKE_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "lead submissions");
  }

  const admin = serviceClient();
  if (!admin) return notConfigured();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  // Updates signup (Dec 17, 2026): the homepage news & deadline
  // alerts form posts { updatesSignup: true, ... } to this same
  // route — one lead store, one queue, its own validation and
  // dedupe (see handleUpdatesSignup above).
  if ((body as Record<string, unknown> | null)?.updatesSignup === true) {
    return handleUpdatesSignup(admin, body);
  }

  let input;
  try {
    input = validateLeadCapture(body);
  } catch (e) {
    return NextResponse.json(
      { error: `Validation failed: ${e instanceof Error ? e.message : "invalid lead."} Nothing was saved.` },
      { status: 400 }
    );
  }

  const resolved = await resolvePreparer(admin, input.providerSlug, input.referralCode);
  if (!resolved.ok) {
    return NextResponse.json(
      { error: `${resolved.error} Nothing was saved.` },
      { status: 400 }
    );
  }
  const routedToFounder = resolved.routedToFounder === true;

  const quote = resolveQuotedFee(input.serviceRequested, input.serviceTier);
  const score = scoreLead({
    documentsReady: input.documentsReady,
    interviewDate: input.interviewDate || null,
    urgency: input.urgency,
    serviceRequested: input.serviceRequested,
    viaReferral: input.referralCode !== null,
  });

  // Base row: migration 0010 columns + 0017 referral columns.
  const baseInsert: Record<string, unknown> = {
    preparer_id: resolved.preparerId,
    full_name: input.fullName,
    email: input.email,
    phone: input.phone,
    preferred_language: input.preferredLanguage,
    lead_source: input.referralCode ? "Referral" : "public-intake",
    service_interested: input.serviceRequested,
    quoted_fee_cents: quote.amountCents,
    pipeline_stage: "new_lead",
    follow_up_date: defaultFollowUpDate(),
    notes: [
      `Beneficiary location: ${input.beneficiaryLocation ?? "not stated"}.`,
      quote.amountCents === null
        ? "Quote: TO BE CONFIRMED — no locked price for this service."
        : `Quoted prep fee: $${(quote.amountCents / 100).toLocaleString("en-US")} (${input.serviceTier}). Government fees separate.`,
      `Lead score ${score.score} (${score.bandLabel}).`,
      // Free-tool follow-up (Nov 28, 2026): the tool id lives in the
      // notes too, so the arrival is recorded even before migration
      // 0033 (tool_used column) has run. Never a guessed tool.
      input.toolUsed ? `Arrived via free tool: ${input.toolUsed}.` : null,
      // Page capture (Dec 11, 2026, "Nothing Missing" pass): the
      // source page, the visitor's own need, and the nurture
      // opt-in live in the notes — preparer_leads has no columns
      // for them yet, and a lead record must carry source +
      // language + need (language is its own column).
      input.sourcePage ? `Source page: ${input.sourcePage}.` : null,
      input.needSummary ? `Need (their words): ${input.needSummary}` : null,
      input.nurtureOptIn
        ? "Nurture emails: OPTED IN (drafts only — sending stays behind approval)."
        : "Nurture emails: not opted in.",
      // Founder default (Dec 3, 2026): mark the lead so the
      // founder's pipeline shows it arrived with no provider link.
      routedToFounder ? FOUNDER_ROUTED_NOTE : null,
    ]
      .filter((n): n is string => n !== null)
      .join(" "),
  };
  if (input.referralCode) {
    baseInsert.referral_source = "Referral";
    baseInsert.referral_code = input.referralCode;
    baseInsert.referrer_account_id = resolved.referrerAccountId;
  }

  // Full row adds the migration 0021 scoring columns + 0028 arrival
  // channel + 0033 tool_used. If a migration has not been run yet the
  // insert fails on an unknown column — retry without them and say so
  // honestly instead of failing the lead. A CHECK violation (23514,
  // e.g. a tool id a newer migration has not added to the tool_used
  // CHECK yet — migration 0042 adds 'scanner') retries the same way:
  // the base insert carries no tool_used column, so the lead still
  // saves and the tool id survives in the notes.
  const fullInsert: Record<string, unknown> = {
    ...baseInsert,
    beneficiary_location: input.beneficiaryLocation,
    documents_ready: input.documentsReady,
    interview_date: input.interviewDate || null,
    urgency: input.urgency,
    lead_score: score.score,
    lead_score_reasons: score.reasons,
    arrival_channel: input.arrivalChannel ?? (input.toolUsed ? "other" : null),
    tool_used: input.toolUsed,
  };

  // No duplicates (founder rule, Dec 11, 2026): the same person
  // asking the same preparer for the same service inside 10
  // minutes is one lead — a double-tap or a retried submit returns
  // the existing lead instead of inserting a twin. A genuinely new
  // enquiry (different service, or after the window) still saves.
  let duplicateLeadId: string | null = null;
  if (input.email) {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: dupLead } = await admin
      .from("preparer_leads")
      .select("id")
      .eq("preparer_id", resolved.preparerId)
      .ilike("email", input.email)
      .eq("service_interested", input.serviceRequested)
      .gte("created_at", since)
      .limit(1)
      .maybeSingle();
    if (dupLead) duplicateLeadId = (dupLead as { id: string }).id;
  }

  let leadId: string | null = duplicateLeadId;
  let migration0021Pending = false;
  const { data: fullRow, error: fullError } = duplicateLeadId
    ? { data: null, error: null }
    : await admin
        .from("preparer_leads")
        .insert(fullInsert)
        .select("id")
        .single();
  if (fullError) {
    // Missing-column detection by Postgres error CODE (42P01/42703),
    // not by matching the message text — the message can name the
    // schema and must not reach the caller. A CHECK violation (23514)
    // retries the same way: see the fullInsert comment above.
    if (isMissingSchemaError(fullError) || isCheckViolationError(fullError)) {
      migration0021Pending = true;
      const { data: baseRow, error: baseError } = await admin
        .from("preparer_leads")
        .insert(baseInsert)
        .select("id")
        .single();
      if (baseError || !baseRow) {
        return NextResponse.json(
          {
            error: safeDbError(
              "Lead could not be saved. Nothing was saved.",
              undefined,
              baseError ?? undefined
            ),
          },
          { status: 500 }
        );
      }
      leadId = (baseRow as { id: string }).id;
    } else {
      return NextResponse.json(
        {
          error: safeDbError(
            "Lead could not be saved. Nothing was saved.",
            undefined,
            fullError
          ),
        },
        { status: 500 }
      );
    }
  } else if (fullRow) {
    leadId = (fullRow as { id: string }).id;
  }

  // Audit: a lead capture is a money-adjacent write (a quoted fee is
  // attached). Log ids/status only — no name, email, phone, or amount.
  if (leadId && !duplicateLeadId) {
    await writeAuditLog(admin, {
      actorId: resolved.preparerId,
      action: "lead_saved",
      entityType: "preparer_leads",
      entityId: leadId,
      detail: { pipeline_stage: "new_lead" },
    });
  }

  // Instant first response (Magnet Engine, Dec 12, 2026): the lead
  // is answered the moment it is saved — an in-platform audit
  // record plus the acknowledgment email leg through the platform
  // SES sender behind the opt-out suppression law
  // (lib/leadFirstResponse.ts). It never blocks or un-saves the
  // lead, and it never claims a send that did not happen: with the
  // sender unconnected the recorded state is "not_configured". A
  // deduplicated re-submit is NOT answered twice — the first
  // submission already got the response.
  let firstResponse: LeadFirstResponseResult;
  if (leadId && !duplicateLeadId) {
    firstResponse = await deliverLeadFirstResponse(admin, {
      leadId,
      preparerId: resolved.preparerId,
      fullName: input.fullName,
      email: input.email,
      preferredLanguage: input.preferredLanguage,
      serviceRequested: input.serviceRequested,
      formCode: formCodeFromSourcePage(input.sourcePage),
    });
  } else {
    firstResponse = {
      status: "skipped_duplicate",
      language: input.preferredLanguage,
      detail:
        "This enquiry matched a lead saved minutes ago — the first submission already received the instant response, so nothing was sent twice.",
      recorded: false,
    };
  }

  return NextResponse.json(
    {
      ok: true,
      leadId,
      deduplicated: duplicateLeadId !== null,
      firstResponse,
      preparerId: resolved.preparerId,
      routedToFounder,
      pipelineStage: "new_lead",
      followUpDate: defaultFollowUpDate(),
      quotedFeeCents: quote.amountCents,
      quotedFeeNote: quote.note,
      leadScore: score.score,
      leadScoreBand: score.bandLabel,
      leadScoreReasons: score.reasons,
      migration0021Pending,
      note: migration0021Pending
        ? "Saved, but a newer migration has not been run yet (0021 scoring, 0028 arrival channel, or 0033 tool_used), so those fields were kept in notes only. Run the pending migration to store them as columns."
        : "Saved as a new lead. No case exists yet and no fee is due.",
    },
    { status: 201 }
  );
}

export async function GET(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return notConfigured();
  const params = new URL(req.url).searchParams;
  const preparerId = params.get("preparerId");
  if (!preparerId) {
    return NextResponse.json(
      { error: "preparerId query parameter is required." },
      { status: 400 }
    );
  }
  // Forward the caller's session so RLS applies as that user. No
  // service-role read: a caller only ever sees their own leads.
  const authHeader = req.headers.get("authorization") ?? undefined;
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: authHeader ? { headers: { Authorization: authHeader } } : undefined,
  });
  const { data, error } = await client
    .from("preparer_leads")
    .select(
      "id, full_name, email, phone, preferred_language, lead_source, referral_source, service_interested, quoted_fee_cents, pipeline_stage, follow_up_date, quote_expires_at, lost_reason, notes, case_id, lead_score, lead_score_reasons, beneficiary_location, documents_ready, interview_date, urgency, created_at"
    )
    .eq("preparer_id", preparerId)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json(
      {
        error: safeDbError(
          "Could not list leads. No leads were returned.",
          "Migration 0010 / 0021 may not have run yet.",
          error
        ),
      },
      { status: 500 }
    );
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  return NextResponse.json({
    ok: true,
    leads: rows.map((r) => ({
      ...r,
      followUp: followUpStatus(
        typeof r.follow_up_date === "string" ? r.follow_up_date : null,
        {
          converted: r.pipeline_stage === "converted",
          lost: r.pipeline_stage === "lost",
        }
      ),
    })),
    emptyState:
      rows.length === 0
        ? "No leads yet — share your referral link to bring in your first enquiry."
        : null,
  });
}

// ---------------------------------------------------------------------------
// PATCH /api/leads — the owning preparer updates their own lead from
// the follow-up queue (back-office #3, Dec 12, 2026): follow-up date,
// quote expiry, pipeline stage and lost reason. Before this handler
// the queue UI (LeadFollowUp) was local example state — the fields
// existed in preparer_leads (0010) but no route would write them.
//
// Auth: Bearer session -> resolveDiyCaller -> the lead's preparer_id
// must equal the caller's account id, else 403. The write uses the
// service client only AFTER that ownership check (the same pattern
// as POST). 'converted' is refused here — conversion goes through
// POST /api/leads/convert so a real case is always attached (a case
// is never invented). A stage change is written to lead_activity
// (migration 0071) best-effort: until 0071 runs, the update still
// succeeds and the response says activityPending instead of
// pretending the history row exists.
// ---------------------------------------------------------------------------

const PATCHABLE_STAGES = [
  "new_lead",
  "quote_sent",
  "payment_pending",
  "lost",
] as const;

function isDateOnlyString(value: unknown): value is string {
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

export async function PATCH(req: Request) {
  const admin = serviceClient();
  if (!admin) return notConfigured();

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
  const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
  if (!leadId) {
    return NextResponse.json({ error: "leadId is required." }, { status: 400 });
  }

  const { data: lead, error: leadError } = await admin
    .from("preparer_leads")
    .select("id, preparer_id, pipeline_stage")
    .eq("id", leadId)
    .maybeSingle();
  if (leadError) {
    return NextResponse.json(
      { error: safeDbError("Could not look up the lead. Nothing was changed.", undefined, leadError) },
      { status: 500 }
    );
  }
  const row = lead as { id: string; preparer_id: string; pipeline_stage: string } | null;
  if (!row) {
    return NextResponse.json({ error: "No lead with that id. Nothing was changed." }, { status: 404 });
  }
  if (row.preparer_id !== caller.accountId) {
    return NextResponse.json(
      { error: "That lead belongs to another preparer. Nothing was changed." },
      { status: 403 }
    );
  }

  const update: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if ("followUpDate" in body) {
    if (body.followUpDate !== null && !isDateOnlyString(body.followUpDate)) {
      return NextResponse.json(
        { error: "followUpDate must be a YYYY-MM-DD date or null." },
        { status: 400 }
      );
    }
    update.follow_up_date = body.followUpDate;
  }
  if ("quoteExpiresAt" in body) {
    if (body.quoteExpiresAt !== null) {
      if (typeof body.quoteExpiresAt !== "string" || Number.isNaN(Date.parse(body.quoteExpiresAt))) {
        return NextResponse.json(
          { error: "quoteExpiresAt must be an ISO date/time or null." },
          { status: 400 }
        );
      }
    }
    update.quote_expires_at = body.quoteExpiresAt;
  }

  let stageChanged = false;
  if ("pipelineStage" in body) {
    const stage = body.pipelineStage;
    if (stage === "converted") {
      return NextResponse.json(
        {
          error:
            "A lead converts only through the convert action, which attaches a real case. Nothing was changed.",
        },
        { status: 400 }
      );
    }
    if (typeof stage !== "string" || !(PATCHABLE_STAGES as readonly string[]).includes(stage)) {
      return NextResponse.json({ error: "Unknown pipeline stage." }, { status: 400 });
    }
    update.pipeline_stage = stage;
    stageChanged = stage !== row.pipeline_stage;
    if (stage === "lost") {
      const reason = typeof body.lostReason === "string" ? body.lostReason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { error: "A lost lead needs its reason (the 0010 check requires it). Nothing was changed." },
          { status: 400 }
        );
      }
      update.lost_reason = reason.slice(0, 300);
    } else {
      // The 0010 check: lost_reason may only be set while lost.
      update.lost_reason = null;
    }
  } else if ("lostReason" in body) {
    return NextResponse.json(
      { error: "lostReason changes only together with the lost stage. Nothing was changed." },
      { status: 400 }
    );
  }

  const { error: updateError } = await admin
    .from("preparer_leads")
    .update(update)
    .eq("id", leadId);
  if (updateError) {
    return NextResponse.json(
      { error: safeDbError("The lead could not be updated. Nothing was changed.", undefined, updateError) },
      { status: 500 }
    );
  }

  // Best-effort history: a stage change belongs on the lead's
  // timeline (0071). Until that migration runs, say so — never
  // pretend the row was written.
  let activityPending = false;
  if (stageChanged) {
    const toStage = String(update.pipeline_stage);
    const lostNote =
      toStage === "lost" && typeof update.lost_reason === "string"
        ? ` Lost reason: ${update.lost_reason}.`
        : "";
    const { error: activityError } = await admin.from("lead_activity").insert({
      lead_id: leadId,
      preparer_id: row.preparer_id,
      kind: "stage_change",
      body: `Stage changed from ${row.pipeline_stage} to ${toStage}.${lostNote}`,
      created_by: caller.accountId,
    });
    if (activityError) {
      if (isMissingSchemaError(activityError)) activityPending = true;
    }
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "lead_updated",
    entityType: "preparer_leads",
    entityId: leadId,
    detail: {
      pipeline_stage:
        typeof update.pipeline_stage === "string" ? update.pipeline_stage : row.pipeline_stage,
    },
  });

  return NextResponse.json({
    ok: true,
    leadId,
    pipelineStage:
      typeof update.pipeline_stage === "string" ? update.pipeline_stage : row.pipeline_stage,
    activityPending,
    note: activityPending
      ? "Saved. The contact-history row could not be written because migration 0071 has not been run yet."
      : "Saved.",
  });
}
