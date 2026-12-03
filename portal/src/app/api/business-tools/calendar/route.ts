// GET /api/business-tools/calendar?providerId=<account id>
// Professional calendar view — merged from the THREE canonical tables
// (no second calendar table is invented):
//   * appointments (0001) — confirmed appointments
//   * preparer_appointments (0012 + decision columns 0017) — requests
//   * consultation_requests (0017) — requests, locked $0 / $99 prices
// When the professional's Google Calendar is connected, the response
// says calendarConnected: true. Returns 501 when Supabase is not
// configured. No client DOB / A-Number / SSN / passport number is
// ever returned — only names, times and statuses.
//
// POST /api/business-tools/calendar — sync ONE confirmed appointment
// to the signed-in professional's own Google Calendar. Body:
// { appointmentId }. The caller is Bearer-verified and must be the
// appointment's provider. The event summary carries the appointment
// type + case reference only — never a document, never a passport
// number. Video appointments get a Google Meet link (conferenceData).
// The Google event id is stored on the appointment
// (appointments.google_event_id, migration 0040); a second sync
// returns the stored id instead of creating a duplicate event.
// When Google Calendar is not connected this returns 501 /
// not_configured — never a fake event id.
//
// Booking requests are NOT auto-synced: a request has no confirmed
// time (preferred_time / proposed_time are free text until the
// professional and client agree one). The professional confirms the
// time by message, the appointment is recorded in `appointments`,
// and then this POST syncs it to Google Calendar.
import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { resolveDiyCaller } from "@/lib/diy";
import {
  CALENDAR_CONNECTED,
  CALENDAR_NOT_CONNECTED,
  mergeCalendarEvents,
  type AppointmentRowInput,
  type ConsultationRequestRowInput,
  type PreparerAppointmentRowInput,
} from "@/lib/businessTools";
import {
  createGoogleCalendarEvent,
  getBearerToken,
  getGoogleAccessToken,
  googleAuthenticatedClient,
  googleServiceClient,
  loadGoogleConnectionRows,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const providerId = new URL(req.url).searchParams.get("providerId");
  if (!providerId) {
    return NextResponse.json({ error: "providerId is required." }, { status: 400 });
  }
  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Calendar not configured — Supabase env vars are not set, so no appointments were read.",
        calendarConnected: false,
        calendarNote: CALENDAR_NOT_CONNECTED,
        events: [],
      },
      { status: 501 }
    );
  }
  const [appts, prep, consults] = await Promise.all([
    supabase
      .from("appointments")
      .select("id,case_id,client_id,provider_id,type,status,starts_at,ends_at,location_or_link,google_event_id")
      .eq("provider_id", providerId)
      .order("starts_at", { ascending: true }),
    supabase
      .from("preparer_appointments")
      .select("id,case_id,requester_name,consultation_type,preferred_time,status,decision,proposed_time,created_at")
      .eq("preparer_id", providerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("consultation_requests")
      .select("id,requester_name,mode,duration_minutes,price_cents,requested_time_text,proposed_starts_at,status,created_at")
      .eq("professional_id", providerId)
      .order("created_at", { ascending: false }),
  ]);
  if (appts.error || prep.error || consults.error) {
    return NextResponse.json(
      {
        error: `Could not read calendar records: ${appts.error?.message ?? prep.error?.message ?? consults.error?.message}. Migrations 0001, 0012 and 0017 may not have run yet.`,
        calendarConnected: false,
        calendarNote: CALENDAR_NOT_CONNECTED,
        events: [],
      },
      { status: 500 }
    );
  }
  const events = mergeCalendarEvents({
    appointments: (appts.data ?? []) as AppointmentRowInput[],
    preparerAppointments: (prep.data ?? []) as PreparerAppointmentRowInput[],
    consultationRequests: (consults.data ?? []) as ConsultationRequestRowInput[],
  });
  // Real connection state (not a claim): a 'connected' calendar row
  // for this provider. A read failure here never blocks the list —
  // it just reports not connected.
  let calendarConnected = false;
  const service = googleServiceClient();
  if (service) {
    try {
      const rows = await loadGoogleConnectionRows(service, providerId);
      calendarConnected = rows.some((r) => r.product === "calendar" && r.status === "connected");
    } catch {
      calendarConnected = false;
    }
  }
  return NextResponse.json({
    calendarConnected,
    calendarNote: calendarConnected ? CALENDAR_CONNECTED : CALENDAR_NOT_CONNECTED,
    events,
    isEmpty: events.length === 0,
    emptyMessage:
      events.length === 0
        ? "No appointments or consultation requests yet. Requests from your storefront will appear here."
        : undefined,
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  let body: { appointmentId?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const appointmentId = typeof body.appointmentId === "string" ? body.appointmentId : "";
  if (!appointmentId) {
    return NextResponse.json({ error: "appointmentId is required." }, { status: 400 });
  }
  const supabase = googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Google Calendar is not connected — Supabase is not connected, so the appointment could not be read. Nothing was booked.",
        calendarConnected: false,
      },
      { status: 501 }
    );
  }
  const { data: appt, error: apptError } = await supabase
    .from("appointments")
    .select("id, case_id, client_id, provider_id, type, status, starts_at, ends_at, timezone, location_or_link, google_event_id")
    .eq("id", appointmentId)
    .maybeSingle();
  if (apptError || !appt) {
    return NextResponse.json({ error: "That appointment was not found." }, { status: 404 });
  }
  const row = appt as {
    id: string;
    case_id: string;
    client_id: string;
    provider_id: string;
    type: string;
    status: string;
    starts_at: string;
    ends_at: string;
    timezone: string;
    location_or_link: string | null;
    google_event_id: string | null;
  };
  if (row.provider_id !== caller.accountId) {
    return NextResponse.json(
      { error: "That appointment is not yours to sync to Google Calendar." },
      { status: 403 }
    );
  }
  if (row.google_event_id) {
    return NextResponse.json({
      ok: true,
      alreadySynced: true,
      googleEventId: row.google_event_id,
      note: "This appointment is already on your Google Calendar — the stored event is returned, no duplicate was created.",
    });
  }
  // The token rows are read AS THE CALLER (owner-only RLS
  // policy), so the Calendar sync does not depend on the service
  // key (Dec 3, 2026 — same reason as the status read). The
  // appointment read above stays on the service client: it is a
  // cross-table read, not the caller's own token rows.
  const token = await getGoogleAccessToken(
    caller.accountId,
    "calendar",
    googleAuthenticatedClient(getBearerToken(req))
  );
  if (!token.ok) {
    return NextResponse.json(
      { error: token.error, code: token.code, calendarConnected: false },
      { status: token.code === "not_configured" ? 501 : 403 }
    );
  }
  try {
    const event = await createGoogleCalendarEvent(token.accessToken, {
      summary: `Immigration with NIPTEI — ${row.type} appointment`,
      description: `Immigration with NIPTEI appointment. Case ${row.case_id}.` +
        (row.location_or_link ? ` Location / link: ${row.location_or_link}` : ""),
      startIso: row.starts_at,
      endIso: row.ends_at,
      timeZone: row.timezone || "America/New_York",
      video: row.type === "video",
    });
    await supabase
      .from("appointments")
      .update({ google_event_id: event.eventId })
      .eq("id", row.id);
    return NextResponse.json({
      ok: true,
      alreadySynced: false,
      googleEventId: event.eventId,
      eventLink: event.htmlLink,
      meetLink: event.meetLink,
      note: "Appointment added to your Google Calendar.",
    });
  } catch {
    return NextResponse.json(
      { error: "Google Calendar refused the event — nothing was booked." },
      { status: 502 }
    );
  }
}
