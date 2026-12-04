// Real Google Calendar event creation for consultation bookings
// (Dec 4, 2026, prof-missing-pieces build, part E).
//
// The free 15-minute call is NEVER a required step, and no booking is
// ever claimed when none was made. Today PATCH /api/bookings records
// the decision ONLY. This helper creates a real event on the
// professional's connected Google Calendar (Google connections UI +
// migration 0040 already exist; tokens live in google_connections.enc_tokens
// and are decrypted inside getGoogleAccessToken — this file never sees
// a refresh token) and returns the event id + htmlLink + Meet link.
//
// When the calendar is NOT connected, getGoogleAccessToken returns
// code 'not_connected' and this helper returns { ok: false, code:
// 'not_connected' } — the caller keeps the honest form wording
// ("Booking calendar NOT connected — this form collects your request
// instead. No booking is made and no calendar event is created; the
// professional confirms the time with you directly.") and never
// invents an event. A dead refresh token returns 'reconnect_needed'
// (same honest fallback, plus the professional must reconnect).
//
// Event times are validated server-side: startsAt must parse, be in
// the future, and be within 365 days. Free-text preferred_time is
// NEVER parsed into an event — only a concrete ISO startsAt the
// professional picks (datetime-local in the back office).
import {
  getBearerToken,
  getGoogleAccessToken,
  googleAuthenticatedClient,
} from "./googleOAuth";

export interface CalendarEventInput {
  /** The professional whose calendar the event goes on. */
  accountId: string;
  /** The incoming Request — the caller's Bearer token reads their own row. */
  req: Request;
  summary: string;
  description: string;
  /** Concrete ISO start the professional picked — never free text. */
  startsAtIso: string;
  /** Concrete ISO end. */
  endsAtIso: string;
  /** IANA timezone label shown in the event. */
  timeZone: string;
  /** Client email to invite — the client gets the Google invite. */
  attendeeEmail: string | null;
  /** True for a video consultation — a Meet link is created. */
  requestMeetLink: boolean;
}

export type CalendarEventResult =
  | {
      ok: true;
      eventId: string;
      htmlLink: string;
      meetLink: string | null;
    }
  | {
      ok: false;
      code:
        | "not_connected"
        | "reconnect_needed"
        | "not_configured"
        | "read_error"
        | "invalid_time"
        | "google_error";
      error: string;
    };

const CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

export async function createGoogleCalendarEvent(
  input: CalendarEventInput
): Promise<CalendarEventResult> {
  const starts = new Date(input.startsAtIso);
  const ends = new Date(input.endsAtIso);
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
    return { ok: false, code: "invalid_time", error: "The date and time are not valid." };
  }
  if (ends.getTime() <= starts.getTime()) {
    return { ok: false, code: "invalid_time", error: "The end time must be after the start time." };
  }
  if (starts.getTime() <= Date.now()) {
    return { ok: false, code: "invalid_time", error: "The time must be in the future." };
  }
  if (starts.getTime() - Date.now() > 365 * 24 * 60 * 60 * 1000) {
    return { ok: false, code: "invalid_time", error: "The time must be within the next year." };
  }

  const client = googleAuthenticatedClient(getBearerToken(input.req));
  const token = await getGoogleAccessToken(input.accountId, "calendar", client);
  if (!token.ok) {
    return { ok: false, code: token.code, error: token.error };
  }

  const requestId = `itfw-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const body: Record<string, unknown> = {
    summary: input.summary,
    description: input.description,
    start: { dateTime: starts.toISOString(), timeZone: input.timeZone },
    end: { dateTime: ends.toISOString(), timeZone: input.timeZone },
  };
  if (input.attendeeEmail) {
    body.attendees = [{ email: input.attendeeEmail }];
  }
  if (input.requestMeetLink) {
    body.conferenceData = {
      createRequest: {
        requestId,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }
  const url = input.requestMeetLink
    ? `${CALENDAR_API}?conferenceDataVersion=1`
    : CALENDAR_API;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, code: "google_error", error: "Google Calendar could not be reached. No event was created." };
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return {
      ok: false,
      code: "google_error",
      error: `Google Calendar refused the event (${res.status}). No event was created.${detail ? ` ${detail.slice(0, 200)}` : ""}`,
    };
  }
  const out = (await res.json().catch(() => ({}))) as {
    id?: string;
    htmlLink?: string;
    conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
  };
  if (!out.id) {
    return { ok: false, code: "google_error", error: "Google Calendar did not return an event id. No event was recorded." };
  }
  const meetLink =
    out.conferenceData?.entryPoints?.find(
      (p) => p.entryPointType === "video" && p.uri
    )?.uri ?? null;
  return {
    ok: true,
    eventId: out.id,
    htmlLink: out.htmlLink ?? "",
    meetLink,
  };
}
