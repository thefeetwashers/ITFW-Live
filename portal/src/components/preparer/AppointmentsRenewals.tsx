// Appointments + renewal reminders — preparer dashboard.
// Booking calendar is NOT connected: consultation requests are
// collected, not auto-booked — the preparer confirms the time by
// message. The professional answers each request here: Accept /
// Propose another time / Decline (GET + PATCH /api/bookings).
// The list is loaded from the database on mount (Dec 3, 2026): the
// signed-in professional's own preparer_appointments rows, Bearer-
// verified server-side — no example row stands in for real requests.
// Renewal reminders are example rows, local only, until
// case_renewals is connected.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import InterviewMedicalCard from "@/components/portal/InterviewMedicalCard";
import { apiUrl } from "@/lib/apiPath";
import {
  CONSULTATION_30_MIN_LABEL,
  CONSULTATION_MODE_LABEL,
  TIME_PREFERENCE_LABEL,
  type BookingDecision,
  type ConsultationMode,
  type TimePreference,
} from "@/lib/booking";
import {
  deriveRenewals,
  RENEWAL_FORM_TO_FILE,
  RENEWAL_TYPE_LABEL,
  type RenewalInput,
} from "@/lib/renewals";

interface LocalRequest {
  id: string;
  name: string;
  mode: ConsultationMode;
  lengthMinutes: 15 | 30;
  timePreference: TimePreference;
  language: string;
  timezone: string;
  when: string;
  decision: BookingDecision;
  proposedTime: string | null;
}

// The bookings list is Bearer-verified server-side (Dec 3, 2026):
// the route returns the signed-in professional's own requests, so
// this panel carries the session token (same pattern as
// CaseStatusSync and DashboardEmailComposer).
async function sessionToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

type AppointmentRow = {
  id: string;
  requester_name: string | null;
  requester_email: string | null;
  consultation_type: string | null;
  consultation_mode: string | null;
  preferred_time: string | null;
  time_preference: string | null;
  language: string | null;
  timezone: string | null;
  price_cents: number | null;
  decision: string | null;
  proposed_time: string | null;
};

/** Map a preparer_appointments row to the panel's LocalRequest.
 *  price_cents is the length signal (0 → free 15-min, 9900 → 30-min
 *  $99); consultation_mode is the real mode, consultation_type only
 *  ever holds phone/video (0012 CHECK). */
function rowToRequest(row: AppointmentRow): LocalRequest {
  const mode =
    row.consultation_mode === "phone" ||
    row.consultation_mode === "video" ||
    row.consultation_mode === "in_person"
      ? row.consultation_mode
      : row.consultation_type === "phone"
        ? "phone"
        : "video";
  const decision =
    row.decision === "accepted" ||
    row.decision === "proposed" ||
    row.decision === "declined"
      ? row.decision
      : "pending";
  const timePreference =
    row.time_preference === "weekday" ||
    row.time_preference === "evening" ||
    row.time_preference === "weekend" ||
    row.time_preference === "any"
      ? row.time_preference
      : "any";
  return {
    id: row.id,
    name: row.requester_name ?? "Unnamed requester",
    mode,
    lengthMinutes: row.price_cents === 9900 ? 30 : 15,
    timePreference,
    language: row.language ?? "en",
    timezone: row.timezone ?? "America/New_York",
    when: row.preferred_time ?? "",
    decision,
    proposedTime: row.proposed_time ?? null,
  };
}

export default function AppointmentsRenewals({
  liveRenewals = [],
}: {
  /** Real case_renewals rows (migration 0014, types widened in 0017).
   *  Empty = no real renewal dates on file. */
  liveRenewals?: RenewalInput[];
}) {
  // Real requests only: loaded from GET /api/bookings on mount.
  // No example row seeds this list — an empty list honestly says
  // "no requests yet" instead of showing a made-up client as if
  // they were a real one.
  const [requests, setRequests] = useState<LocalRequest[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await sessionToken();
      if (cancelled) return;
      if (!token) {
        setLoadState("error");
        setLoadError("Sign in first — your consultation requests could not be loaded without a signed-in session.");
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/bookings"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json().catch(() => ({}))) as {
          requests?: AppointmentRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setLoadState("error");
          setLoadError((data.error as string) || "Your consultation requests could not be loaded.");
          return;
        }
        setRequests((data.requests ?? []).map(rowToRequest));
        setLoadState("ready");
      } catch {
        if (cancelled) return;
        setLoadState("error");
        setLoadError("Your consultation requests could not be loaded — the bookings service is not reachable.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const renewalsComingUp = deriveRenewals(liveRenewals);
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [mode, setMode] = useState<ConsultationMode>("video");
  const [lengthMinutes, setLengthMinutes] = useState<15 | 30>(15);
  const [timePreference, setTimePreference] = useState<TimePreference>("any");
  const [language, setLanguage] = useState("en");
  const [timezone, setTimezone] = useState("America/New_York");
  const [proposedFor, setProposedFor] = useState<string | null>(null);
  const [proposedTime, setProposedTime] = useState("");
  const [proposedStartsAt, setProposedStartsAt] = useState("");
  const [acceptFor, setAcceptFor] = useState<string | null>(null);
  const [acceptStartsAt, setAcceptStartsAt] = useState("");
  const [result, setResult] = useState<string | null>(null);

  // Calendar result copy (Dec 4, 2026, part E): the PATCH response
  // says what actually happened — a real event, no event because
  // the calendar is not connected, or no time picked. Never a
  // hard-coded "no calendar event was created" line.
  function calendarResultText(
    calendar: {
      created?: boolean;
      reason?: string;
      notRecorded?: string;
      emailSent?: boolean;
      htmlLink?: string | null;
    } | null
  ): string {
    if (!calendar) return "No calendar event was created — confirm the time by message.";
    if (calendar.created) {
      const parts = ["A real calendar event was created on your connected Google Calendar."];
      if (calendar.emailSent) parts.push("The client was emailed the booking.");
      else if (calendar.emailSent === false) parts.push("The client email could not be sent — confirm the time by message.");
      if (calendar.notRecorded) parts.push(calendar.notRecorded);
      return parts.join(" ");
    }
    if (calendar.reason === "not_connected") {
      return "Booking calendar NOT connected — this form collects your request instead. No booking is made and no calendar event is created; the professional confirms the time with you directly. Connect Google Calendar in Settings → Integrations to book real events.";
    }
    if (calendar.reason === "reconnect_needed") {
      return "Your Google Calendar needs reconnecting (Settings → Integrations) — no calendar event was created. Confirm the time by message.";
    }
    if (typeof calendar.reason === "string" && calendar.reason.startsWith("invalid_time")) {
      return "That date and time are not valid — no calendar event was created. Pick a future date and time.";
    }
    return "No calendar event was created — confirm the time by message.";
  }

  const decide = async (
    id: string,
    decision: BookingDecision,
    proposed?: string,
    startsAt?: string
  ) => {
    setResult(null);
    // Optimistic local update; the PATCH below confirms it (or the
    // error replaces it). Every row here is real — the example row
    // is gone (Dec 3, 2026), so there is no local-only branch.
    setRequests((rs) =>
      rs.map((r) =>
        r.id === id
          ? { ...r, decision, proposedTime: decision === "proposed" ? (proposed ?? null) : null }
          : r
      )
    );
    try {
      // PATCH is caller-authenticated (Dec 4, 2026, part E): the
      // session Bearer token goes with the decision, exactly like
      // the POST below. Without it the route 401s.
      const token = await sessionToken();
      if (!token) {
        setResult("Sign in first — the decision could not be saved without a signed-in session.");
        return;
      }
      const res = await fetch(apiUrl("/api/bookings"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          id,
          decision,
          proposedTime: proposed ?? undefined,
          startsAt: startsAt?.trim() ? startsAt.trim() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      setResult(
        res.ok
          ? `Decision saved: ${decision}. ${calendarResultText((data as { calendar?: Parameters<typeof calendarResultText>[0] }).calendar ?? null)}`
          : (data.error as string) || "Decision was NOT saved. Nothing was stored."
      );
    } catch {
      setResult("Decision was NOT saved — the bookings service is not reachable. Nothing was stored.");
    }
    setProposedFor(null);
    setProposedTime("");
    setProposedStartsAt("");
    setAcceptFor(null);
    setAcceptStartsAt("");
  };

  const logRequest = async () => {
    if (!name.trim()) return;
    setResult(null);
    // The request is recorded under the verified caller: the session
    // Bearer token goes with the POST and NO account id is sent —
    // the route derives the professional from the token (Dec 3,
    // 2026). The old hardcoded fake id is gone: it matched no
    // account, so the insert always failed.
    const token = await sessionToken();
    if (!token) {
      setResult("Sign in first — the request could not be logged without a signed-in session.");
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/bookings"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          requesterName: name.trim(),
          mode,
          lengthMinutes,
          preferredTime: when.trim() || null,
          timePreference,
          language,
          timezone,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRequests((rs) => [
          ...rs,
          {
            id: (data.id as string) ?? `local-${rs.length + 1}`,
            name: name.trim(),
            mode,
            lengthMinutes,
            timePreference,
            language,
            timezone,
            when: when.trim(),
            decision: "pending",
            proposedTime: null,
          },
        ]);
        setResult("Request collected — no calendar event was created. Confirm the time by message.");
      } else {
        setResult((data.error as string) || "Request was NOT stored. Nothing was booked.");
      }
    } catch {
      setResult("Request was NOT stored — the bookings service is not reachable. Nothing was booked.");
    }
    setName("");
    setWhen("");
  };

  return (
    <section
      aria-labelledby="appointments-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="appointments-heading" className="text-lg font-semibold">
        Appointment Booking &amp; Renewal Reminders
      </h2>
      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
        Booking calendar NOT connected — consultation requests are collected,
        not auto-booked. A client who asks for a phone / video / in-person
        consultation gets a request logged here; you confirm the time
        yourself by message. Price up front: free 15-min call ($0) or
        30-min consultation $99 — not legal advice unless from a licensed
        attorney.
      </p>

      <h3 className="mt-4 text-sm font-semibold">Consultation requests</h3>
      {loadState === "loading" ? (
        <p className="mt-2 text-sm text-slate-600">Loading your consultation requests…</p>
      ) : loadState === "error" ? (
        <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {loadError ?? "Your consultation requests could not be loaded."}
        </p>
      ) : requests.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">
          No consultation requests yet — new requests from your storefront
          and the /book page appear here.
        </p>
      ) : (
      <ul className="mt-2 space-y-2">
        {requests.map((r) => (
          <li key={r.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <p>
              <strong>{r.name}</strong> — {CONSULTATION_MODE_LABEL[r.mode]} consultation,{" "}
              {r.lengthMinutes === 15 ? "free 15-min ($0)" : "30-min ($99)"}, time preference{" "}
              {TIME_PREFERENCE_LABEL[r.timePreference]}, language {r.language}, timezone {r.timezone}
              {r.when ? `, preferred time “${r.when}”` : ", no time given"}.
            </p>
            <p className="mt-1">
              Status:{" "}
              <strong>
                {r.decision === "pending"
                  ? "Awaiting your decision"
                  : r.decision === "accepted"
                    ? "Accepted — confirm the time by message (a calendar event is created only when you accept with a date and time on a connected calendar)"
                    : r.decision === "proposed"
                      ? `You proposed ${r.proposedTime ?? "another time"} — awaiting the client`
                      : "Declined"}
              </strong>
            </p>
            {r.decision === "pending" && (
              <span className="mt-2 flex flex-wrap gap-2">
                {acceptFor === r.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <input
                      type="datetime-local"
                      value={acceptStartsAt}
                      onChange={(e) => setAcceptStartsAt(e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                      aria-label="Date and time for the consultation"
                    />
                    <button
                      type="button"
                      onClick={() => void decide(r.id, "accepted", undefined, acceptStartsAt || undefined)}
                      className="rounded bg-green-700 px-3 py-1 text-xs font-semibold text-white"
                    >
                      {acceptStartsAt ? "Accept & add to calendar" : "Accept (no time yet)"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAcceptFor(null);
                        setAcceptStartsAt("");
                      }}
                      className="rounded border border-slate-300 px-3 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAcceptFor(r.id)}
                    className="rounded bg-green-700 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Accept
                  </button>
                )}
                {proposedFor === r.id ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={proposedTime}
                      onChange={(e) => setProposedTime(e.target.value)}
                      placeholder="Proposed time, e.g. Wed 4pm"
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                    <input
                      type="datetime-local"
                      value={proposedStartsAt}
                      onChange={(e) => setProposedStartsAt(e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                      aria-label="Date and time to propose"
                    />
                    <button
                      type="button"
                      onClick={() => void decide(r.id, "proposed", proposedTime.trim() || undefined, proposedStartsAt || undefined)}
                      disabled={!proposedTime.trim()}
                      className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Send proposal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProposedFor(null);
                        setProposedTime("");
                        setProposedStartsAt("");
                      }}
                      className="rounded border border-slate-300 px-3 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setProposedFor(r.id)}
                    className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Propose another time
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void decide(r.id, "declined")}
                  className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold"
                >
                  Decline
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      )}

      <h3 className="mt-4 text-sm font-semibold">Log a consultation request</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Client name"
          aria-label="Client name"
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <input
          type="text"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          placeholder="Preferred time, e.g. Tue 2pm"
          aria-label="Preferred time"
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as ConsultationMode)}
          aria-label="Consultation mode"
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          <option value="phone">Phone</option>
          <option value="video">Video</option>
          <option value="in_person">In person</option>
        </select>
        <select
          value={lengthMinutes}
          onChange={(e) => setLengthMinutes(Number(e.target.value) as 15 | 30)}
          aria-label="Consultation length and price"
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          <option value={15}>Free 15-min ($0)</option>
          <option value={30}>30-min — $99</option>
        </select>
        <select
          value={timePreference}
          onChange={(e) => setTimePreference(e.target.value as TimePreference)}
          aria-label="Time preference"
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          <option value="any">Any time</option>
          <option value="weekday">Weekday</option>
          <option value="evening">Evening</option>
          <option value="weekend">Weekend</option>
        </select>
        <input
          type="text"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          placeholder="Language, e.g. es"
          aria-label="Language"
          className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <input
          type="text"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          placeholder="Timezone"
          aria-label="Timezone"
          className="w-40 rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={() => void logRequest()}
          className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white"
        >
          Log request
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {CONSULTATION_30_MIN_LABEL}. Clients request a consultation from
        your public page. Appointment reminders are queued, not sent —
        Twilio / Resend are NOT connected.
      </p>
      {result && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {result}
        </p>
      )}

      <h3 className="mt-5 text-sm font-semibold">Renewals coming up</h3>
      {renewalsComingUp.length === 0 ? (
        <p className="mt-1 text-sm text-slate-600">
          No renewals coming up — no real renewal dates are on file for your
          cases yet. Add a green card, EAD, TPS, or passport expiry date to
          a case and the reminder is worked out from it here.
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {renewalsComingUp.map((r) => (
            <li key={r.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              {RENEWAL_TYPE_LABEL[r.type]} — file {RENEWAL_FORM_TO_FILE[r.type]}.
              Expiry / eligibility {r.eligibilityOrExpiryDate}; reminder window
              opens {r.remindOn};{" "}
              {r.status === "done"
                ? "done."
                : r.isDue
                  ? "due — nudge queued every 48h in the client's language (queued only, nothing sent)."
                  : `${r.daysUntilDue} day(s) until the date.`}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-5 text-sm font-semibold">Renewal reminders (example)</h3>
      <ul className="mt-2 space-y-1 text-sm">
        <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          Example Client C — TPS (I-821) renewal window opens in 2027 (example
          — confirm the current TPS dates at uscis.gov before telling a
          client anything).
        </li>
        <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          Example Client D — Green card renewal (I-90) due before expiry
          (example — check the card&apos;s expiry date, never guess it).
        </li>
      </ul>

      <h3 className="mt-5 text-sm font-semibold">Interview prep</h3>
      <p className="mt-1 text-sm text-slate-600">
        Interview readiness checklist lives in the Command Center tab
        (InterviewReadinessTracker). Packet readiness must be 100% before a
        packet is generated — see{" "}
        <Link href="/portal/packet-audit" className="font-semibold text-blue-700 underline">
          Packet Audit
        </Link>
        . Packet output is always a DRAFT for review — never auto-filed.
        Templates come from uscis.gov; field mappings are unverified and
        unfilled fields are listed, never silently skipped.
      </p>

      <div className="mt-5">
        <InterviewMedicalCard appointment={null} />
      </div>
    </section>
  );
}
