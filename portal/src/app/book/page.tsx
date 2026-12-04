// Provider-less booking page — /book.
// A visitor requests a consultation with NO provider link: the
// request POSTs to /api/bookings with no preparerId, so the API's
// founder default routes it to Erna Julien (slug 'ernaj') and stores
// it in preparer_appointments — the canonical table for booking
// requests (NOT consultation_requests, which nothing writes to).
// ?provider=<slug> is also accepted and passed through as
// providerSlug (?slug=<slug> is accepted as a fallback for the same
// value): the API resolves it server-side and 400s when the
// slug matches no profile, never silently falling back to the founder.
//
// Honest copy throughout: the booking calendar is NOT connected —
// this form COLLECTS the request only, no booking is made and no
// calendar event is created; the professional confirms the time
// directly by message. Prices are locked (bookingPriceCents):
// free 15-min ($0) or 30-min ($99). On failure the honest error is
// shown and the request is NEVER claimed collected.
"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import {
  bookingPriceCents,
  CONSULTATION_MODE_LABEL,
  TIME_PREFERENCE_LABEL,
  type ConsultationMode,
  type TimePreference,
} from "@/lib/booking";
import { FOUNDER_PREPARER_NAME, FOUNDER_PROFILE_PATH } from "@/lib/founder";

import { apiUrl } from "@/lib/apiPath";
const inputCls =
  "mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm";

function BookInner() {
  const searchParams = useSearchParams();
  // A provider slug from a professional's link (?provider=<slug>,
  // or ?slug=<slug> as a fallback — professional slug links use
  // ?slug=). Passed straight through to /api/bookings — the API
  // resolves it server-side. Absent = no provider link = founder
  // default. ?provider= wins when both are given.
  const providerSlug =
    searchParams.get("provider")?.trim() || searchParams.get("slug")?.trim() || null;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [mode, setMode] = useState<ConsultationMode>("video");
  const [lengthMinutes, setLengthMinutes] = useState<15 | 30>(15);
  const [timePreference, setTimePreference] = useState<TimePreference>("any");
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [timezone, setTimezone] = useState("America/New_York");
  const [when, setWhen] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [wasOk, setWasOk] = useState(false);

  const priceCents = bookingPriceCents(lengthMinutes);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResult(null);
    setWasOk(false);
    if (!name.trim() || !email.trim()) return;
    setSending(true);
    try {
      const res = await fetch(apiUrl("/api/bookings"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requesterName: name.trim(),
          requesterEmail: email.trim(),
          requesterPhone: phone.trim() || null,
          mode,
          lengthMinutes,
          timePreference,
          preferredTime: when.trim() || null,
          language,
          timezone: timezone.trim() || "America/New_York",
          // Provider-less when no slug was given: no preparerId and
          // no providerSlug, so the API routes to the founder.
          ...(providerSlug ? { providerSlug } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const note =
          typeof data.note === "string" && data.note
            ? ` ${data.note}`
            : "";
        setResult(
          `Request collected: ${name.trim()} — ${CONSULTATION_MODE_LABEL[mode]} consultation (${lengthMinutes} min, ${priceCents === 0 ? "free" : "$99"}), time preference ${TIME_PREFERENCE_LABEL[timePreference]}, preferred time "${when.trim() || "not given"}" (${timezone.trim() || "America/New_York"}). The booking calendar is NOT connected, so no booking was made and no calendar event was created; the professional confirms the time with you directly.${note}`
        );
        setWasOk(true);
        setName("");
        setEmail("");
        setPhone("");
        setWhen("");
      } else {
        // Honest failure: nothing was stored, so nothing is claimed.
        setResult(
          (typeof data.error === "string" && data.error) ||
            "Request was NOT stored. Nothing was collected — please try again or contact the professional directly."
        );
      }
    } catch {
      setResult(
        "Request was NOT stored — the bookings service is not reachable. Nothing was collected."
      );
    }
    setSending(false);
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">Book a consultation</h1>
      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
        Booking calendar NOT connected — this form collects your request
        instead. No booking is made and no calendar event is created; the
        professional confirms the time with you directly. A 30-minute
        consultation is $99 (not legal advice unless from a licensed
        attorney); the 15-minute consultation is free.
      </p>
      {providerSlug ? (
        <p className="mt-3 text-sm text-slate-600">
          You came from a professional&apos;s booking link — your request
          goes to that professional. No provider link?{" "}
          <Link href="/book" className="font-semibold text-blue-700 underline">
            Request with no provider
          </Link>{" "}
          and it goes to the founder, {FOUNDER_PREPARER_NAME}.
        </p>
      ) : (
        <p className="mt-3 text-sm text-slate-600">
          No professional link was used — your request goes to the founder,{" "}
          {FOUNDER_PREPARER_NAME} (
          <Link href={FOUNDER_PROFILE_PATH} className="font-semibold text-blue-700 underline">
            her storefront
          </Link>
          ). Looking for someone else?{" "}
          <Link href="/professionals" className="font-semibold text-blue-700 underline">
            See the verified directory
          </Link>
          .
        </p>
      )}

      <form onSubmit={submit} className="mt-6 rounded border border-slate-300 bg-white p-5">
        <label className="block text-sm">
          <span className="font-medium">Your full name *</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Your email *</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Your phone</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Consultation type</span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as ConsultationMode)}
            className={inputCls}
          >
            <option value="video">Video consultation</option>
            <option value="phone">Phone consultation</option>
            <option value="in_person">In-person consultation</option>
          </select>
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Length — price up front</span>
          <select
            value={lengthMinutes}
            onChange={(e) => setLengthMinutes(Number(e.target.value) as 15 | 30)}
            className={inputCls}
          >
            <option value={15}>Free 15-minute consultation — $0</option>
            <option value={30}>
              30-minute consultation — $99 (not legal advice unless from a licensed attorney)
            </option>
          </select>
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Time preference</span>
          <select
            value={timePreference}
            onChange={(e) => setTimePreference(e.target.value as TimePreference)}
            className={inputCls}
          >
            <option value="any">Any time</option>
            <option value="weekday">Weekday</option>
            <option value="evening">Evening</option>
            <option value="weekend">Weekend</option>
          </select>
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className={inputCls}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.native}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Timezone</span>
          <input
            type="text"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="e.g. America/New_York"
            className={inputCls}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="font-medium">Preferred time (your request — not a booking)</span>
          <input
            type="text"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            placeholder="e.g. weekday afternoons"
            className={inputCls}
          />
        </label>
        <button
          type="submit"
          disabled={sending}
          className="mt-4 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {sending ? "Sending…" : "Collect call request (no booking made)"}
        </button>
        {result && (
          <p
            className={
              "mt-3 rounded border px-3 py-2 text-sm " +
              (wasOk
                ? "border-green-300 bg-green-50 text-green-800"
                : "border-amber-300 bg-amber-50 text-amber-800")
            }
          >
            {result}
          </p>
        )}
      </form>

      <p className="mt-4 text-sm text-slate-600">
        Immigration with NIPTEI is a document-preparation service, not a law
        firm, not affiliated with USCIS. Only a licensed attorney or
        DOJ-accredited representative gives legal advice. Preparers give
        clerical help only.
      </p>
    </main>
  );
}

export default function BookPage() {
  return (
    <Suspense
      fallback={
        <p className="mx-auto max-w-3xl px-4 py-8 text-sm text-slate-600">
          Loading the booking form…
        </p>
      }
    >
      <BookInner />
    </Suspense>
  );
}
