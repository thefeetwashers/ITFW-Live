// Booking API — /api/bookings
// Consultation requests are COLLECTED, not auto-booked: the calendar
// is NOT connected and no calendar event is ever created here.
// GET — the caller's OWN requests. No preparerId: the list is the
//      signed-in professional's (Bearer token, resolveDiyCaller).
//      A preparerId that is present must be the caller's own account
//      — anyone else's list is never served (admins use the admin
//      read views). Reads with the service-role client: the RLS
//      policy (preparer_id = current_account_id()) makes the anon
//      client return zero rows for every list, so an anon read here
//      would be a blind empty list, not a real one. No token → 401.
// POST — a client requests a consultation: { preparerId?, providerSlug?,
//      requesterName, requesterEmail?, requesterPhone?, mode
//      (phone/video/in_person), lengthMinutes (15 free / 30 $99),
//      preferredTime?, timePreference (weekday/evening/weekend/any),
//      language?, timezone? }.
//      The professional is identified ONE way, in this precedence:
//      providerSlug (a storefront slug, resolved server-side against
//      professional_profiles — the same lookup /api/leads uses) beats
//      preparerId (an account id, sent by a storefront that already
//      has the profile row). If BOTH are given and they resolve to
//      different accounts the request is refused (400) — a present
//      slug/provider is never overridden, and a conflict is never
//      silently resolved in favour of one side. A slug that matches
//      NO profile is refused (400) — it NEVER silently falls back to
//      When NEITHER is given the request goes to the FOUNDER
//      (src/lib/founder.ts — Erna Julien, slug 'ernaj'), the named
//      default for provider-less intake (Dec 3, 2026), and the
//      response says so (routedToFounder: true) — EXCEPT when the
//      caller sends a session Bearer token: a signed-in
//      professional logging a request from their own dashboard
//      (AppointmentsRenewals "Log request") has it recorded under
//      their own verified account, never the founder. A token that
//      is present but does not verify fails closed (401) — never a
//      silent founder fallback. Guests (/book, storefront) send no
//      token and keep the founder default.
//      Canonical table: preparer_appointments (0012 + decision
//      columns from 0017). consultation_requests (0017) is a separate
//      table that nothing writes to — do NOT create a second write
//      path. Phone: preparer_appointments has NO phone column
//      (0012/0017/0036), so a supplied requesterPhone is kept in the
//      free-text preferred_time as "Phone: <number>" where the
//      professional reads it — a later migration adding
//      requester_phone should store it cleanly and drop this fold-in.
//      Price is locked: 15 min = $0, 30 min = $99. The 30-min
//      consultation is NOT legal advice unless it comes from a
//      licensed attorney. POST is rate-limited like /api/leads
//      (10/minute per IP, honest 429, never a fake success).
// PATCH — the professional answers: { id, decision: accepted |
//      proposed | declined, proposedTime?, declinedReason? }.
//      Accepting records the decision only — the professional confirms
//      the time with the client by message; nothing claims a sync.
// Until Supabase env vars are set this route returns 501 and stores
// nothing. If migration 0017 has not run, the insert fails on the
// missing decision columns and the error says so plainly.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { bookingPriceCents, type ConsultationMode, type TimePreference } from "@/lib/booking";
import { resolveVideoMeeting } from "@/lib/expertTools";
import { FOUNDER_ACCOUNT_ID, FOUNDER_BOOKING_NOTE } from "@/lib/founder";
import {
  checkRateLimit,
  PUBLIC_INTAKE_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

function notConfigured() {
  return NextResponse.json(
    {
      error:
        "Booking not configured — Supabase env vars are not set, so no request was stored. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, and run migrations 0012 + 0017 first.",
    },
    { status: 501 }
  );
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

const MODES: ConsultationMode[] = ["phone", "video", "in_person"];
const TIME_PREFERENCES: TimePreference[] = ["weekday", "evening", "weekend", "any"];

type SlugResolution =
  | { ok: true; preparerId: string }
  | { ok: false; error: string };

/** Resolve a storefront slug to its professional's account id — the
 *  same slug lookup /api/leads uses (professional_profiles.slug).
 *  A slug that matches NO profile fails closed (400): the caller is
 *  told the slug is unknown and nothing is stored, never silently
 *  re-routed to the founder. */
async function resolvePreparerBySlug(
  admin: SupabaseClient,
  providerSlug: string
): Promise<SlugResolution> {
  const { data, error } = await admin
    .from("professional_profiles")
    .select("account_id")
    .eq("slug", providerSlug)
    .maybeSingle();
  if (error) return { ok: false, error: "Could not look up the professional. Try again." };
  const row = data as { account_id: string } | null;
  if (!row) return { ok: false, error: `No professional profile with slug "${providerSlug}".` };
  return { ok: true, preparerId: row.account_id };
}

export async function GET(req: Request) {
  const preparerId = new URL(req.url).searchParams.get("preparerId");
  const admin = serviceClient();
  if (!admin) return notConfigured();
  // The list is always scoped to the verified caller — never to an
  // id from the query alone. No preparerId means "my own requests".
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (preparerId && preparerId !== caller.accountId) {
    return NextResponse.json(
      { error: "That booking list belongs to another account." },
      { status: 403 }
    );
  }
  const { data, error } = await admin
    .from("preparer_appointments")
    .select("*")
    .eq("preparer_id", caller.accountId)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: `Could not read booking requests: ${error.message}. Migrations 0012 + 0017 may not have run yet.` },
      { status: 500 }
    );
  }
  return NextResponse.json({ requests: data ?? [] });
}

export async function POST(req: Request) {
  // Public booking route: a bot must not be able to spam booking
  // requests. 10/minute per IP, honest 429, never a fake success —
  // same limit /api/leads uses.
  const limited = checkRateLimit(
    rateLimitKey("bookings", req),
    PUBLIC_INTAKE_LIMIT.limit,
    PUBLIC_INTAKE_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "booking requests");
  }

  const admin = serviceClient();
  if (!admin) return notConfigured();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // Professional resolution, in precedence order (see the file
  // header): providerSlug (resolved server-side) > preparerId >
  // verified Bearer caller > founder default. A present
  // slug/provider is never overridden; a slug that matches nothing
  // 400s; a slug/preparerId conflict 400s.
  const rawPreparerId =
    typeof body.preparerId === "string" && body.preparerId.trim()
      ? body.preparerId.trim()
      : null;
  const rawProviderSlug =
    typeof body.providerSlug === "string" && body.providerSlug.trim()
      ? body.providerSlug.trim()
      : null;
  // Signed-in caller (dashboard "Log request"): when no slug and no
  // id were given, a session Bearer token identifies the professional
  // the request belongs to — verified here, never taken from the
  // body. A token that is present but does not verify fails closed
  // (401). Guests send no token and keep the founder default below.
  let callerId: string | null = null;
  if (!rawPreparerId && !rawProviderSlug) {
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const caller = await resolveDiyCaller(req);
      if (!caller.ok) {
        return NextResponse.json({ error: caller.error }, { status: caller.status });
      }
      callerId = caller.accountId;
    }
  }
  let preparerId: string;
  if (rawProviderSlug) {
    const resolved = await resolvePreparerBySlug(admin, rawProviderSlug);
    if (!resolved.ok) {
      return NextResponse.json(
        { error: `${resolved.error} Nothing was saved.` },
        { status: 400 }
      );
    }
    if (rawPreparerId && rawPreparerId !== resolved.preparerId) {
      return NextResponse.json(
        {
          error: `providerSlug "${rawProviderSlug}" and preparerId do not match the same professional. Nothing was saved.`,
        },
        { status: 400 }
      );
    }
    preparerId = resolved.preparerId;
  } else if (rawPreparerId) {
    preparerId = rawPreparerId;
  } else {
    preparerId = callerId ?? FOUNDER_ACCOUNT_ID;
  }
  const routedToFounder =
    callerId === null && rawPreparerId === null && rawProviderSlug === null;
  const requesterName = typeof body.requesterName === "string" ? body.requesterName.trim() : "";
  const mode = body.mode as string | undefined;
  const lengthMinutes = body.lengthMinutes as number | undefined;
  if (!requesterName) {
    return NextResponse.json({ error: "requesterName is required." }, { status: 400 });
  }
  if (!mode || !MODES.includes(mode as ConsultationMode)) {
    return NextResponse.json({ error: "mode must be phone, video, or in_person." }, { status: 400 });
  }
  if (lengthMinutes !== 15 && lengthMinutes !== 30) {
    return NextResponse.json({ error: "lengthMinutes must be 15 (free) or 30 ($99)." }, { status: 400 });
  }
  const timePreference =
    typeof body.timePreference === "string" && TIME_PREFERENCES.includes(body.timePreference as TimePreference)
      ? (body.timePreference as TimePreference)
      : "any";
  // Phone: preparer_appointments has NO phone column (migrations
  // 0012/0017/0036), so a supplied phone is kept in the free-text
  // preferred_time where the professional reads it — see the file
  // header. Never dropped silently: a phone consultation needs a
  // number to call back on.
  const requesterPhone =
    typeof body.requesterPhone === "string" && body.requesterPhone.trim()
      ? body.requesterPhone.trim()
      : null;
  const preferredTimeRaw =
    typeof body.preferredTime === "string" ? body.preferredTime.trim() : "";
  const preferredTimeParts: string[] = [];
  if (preferredTimeRaw) preferredTimeParts.push(preferredTimeRaw);
  if (requesterPhone) preferredTimeParts.push(`Phone: ${requesterPhone}`);
  const preferredTime =
    preferredTimeParts.length > 0 ? preferredTimeParts.join(" — ") : null;
  const { data, error } = await admin
    .from("preparer_appointments")
    .insert({
      preparer_id: preparerId,
      requester_name: requesterName,
      requester_email: typeof body.requesterEmail === "string" ? body.requesterEmail : null,
      consultation_type: mode === "in_person" ? "video" : mode, // 0012 CHECK allows phone/video only; the real mode is in consultation_mode (0017)
      consultation_mode: mode,
      time_preference: timePreference,
      language: typeof body.language === "string" ? body.language : "en",
      timezone: typeof body.timezone === "string" ? body.timezone : "America/New_York",
      price_cents: bookingPriceCents(lengthMinutes),
      preferred_time: preferredTime,
      decision: "pending",
      status: "request_collected",
    })
    .select("id")
    .single();
  if (error) {
    return NextResponse.json(
      { error: `Request was NOT stored: ${error.message}. Migration 0017 may not have run yet.` },
      { status: 500 }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      id: data.id,
      preparerId,
      routedToFounder,
      note: routedToFounder
        ? `${FOUNDER_BOOKING_NOTE} Request collected — no calendar event was created. The founder confirms the time by message.`
        : "Request collected — no calendar event was created. The professional confirms the time by message.",
    },
    { status: 201 }
  );
}

export async function PATCH(req: Request) {
  const admin = serviceClient();
  if (!admin) return notConfigured();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = body.id as string | undefined;
  const decision = body.decision as string | undefined;
  if (!id || !decision) {
    return NextResponse.json({ error: "id and decision are required." }, { status: 400 });
  }
  if (!["accepted", "proposed", "declined"].includes(decision)) {
    return NextResponse.json({ error: "decision must be accepted, proposed, or declined." }, { status: 400 });
  }
  if (decision === "proposed" && typeof body.proposedTime !== "string") {
    return NextResponse.json(
      { error: "Proposing another time requires proposedTime." },
      { status: 400 }
    );
  }
  // Video link (migration 0033): the professional's own pasted link
  // only. Google Meet is NOT connected, so no Meet link is ever
  // generated here — resolveVideoMeeting() validates the paste and
  // refuses anything that is not a valid https URL.
  let videoLinkPatch: { video_link: string; video_link_source: "manual" } | {} = {};
  if (typeof body.manualVideoLink === "string" && body.manualVideoLink.trim()) {
    const resolved = resolveVideoMeeting({
      googleCalendarConnected: false,
      googleMeetLinkFromEvent: null,
      manualLink: body.manualVideoLink as string,
    });
    if (resolved.source !== "manual" || !resolved.link) {
      return NextResponse.json({ error: resolved.note }, { status: 400 });
    }
    videoLinkPatch = { video_link: resolved.link, video_link_source: "manual" };
  }
  const { error } = await admin
    .from("preparer_appointments")
    .update({
      decision,
      proposed_time: decision === "proposed" ? (body.proposedTime as string) : null,
      declined_reason: decision === "declined" && typeof body.declinedReason === "string" ? body.declinedReason : null,
      status: decision === "accepted" ? "confirmed_by_preparer" : decision === "declined" ? "cancelled" : "request_collected",
      ...videoLinkPatch,
    })
    .eq("id", id);
  if (error) {
    return NextResponse.json({ error: `Decision was NOT saved: ${error.message}` }, { status: 500 });
  }
  return NextResponse.json({ ok: true, decision });
}
