// Updates signup — the compact immigration news & deadline alerts
// form (Dec 17, 2026, founder request). The portal twin of the
// homepage section: same POST /api/leads updates mode
// ({ updatesSignup: true }), same lead store (preparer_leads,
// lead_source 'homepage_updates'), same founder routing, same
// first-response suppression law. Name + email required; the phone
// is optional and texts need their own ticked box — a number alone
// is never text consent. Fail-honest: a rejected or unreachable
// submit says so and points to email — never a fake success.
"use client";

import { useState } from "react";
import { apiUrl } from "@/lib/apiPath";

const LANGUAGE_OPTIONS = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "ht", label: "Kreyòl Ayisyen" },
] as const;

export default function UpdatesSignup() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [language, setLanguage] = useState<string>("en");
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function submit() {
    setNotice(null);
    if (!fullName.trim() || !email.trim()) {
      setNotice("Name and email are both required — nothing is submitted without them.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/leads"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          updatesSignup: true,
          fullName,
          email,
          phone: phone.trim() || null,
          preferredLanguage: language,
          smsOptIn,
        }),
      });
      const data = (await res.json()) as { error?: string; deduplicated?: boolean };
      if (!res.ok) {
        setNotice(
          data.error ??
            "We could not save that — nothing was recorded. Please email nipteiapp@gmail.com instead."
        );
        return;
      }
      setSubmitted(true);
      setNotice(
        data.deduplicated
          ? "You were already on the list — we refreshed your signup. No second record was created."
          : "Thank you — you are on the list. The first update comes when there is news to share."
      );
    } catch {
      setNotice(
        "We could not reach the server — nothing was submitted. Please email nipteiapp@gmail.com instead."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls = "mt-1 w-full rounded border border-slate-300 p-2";

  return (
    <section
      aria-label="Immigration news and deadline alerts"
      className="mt-6 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold">
        Get immigration news &amp; deadline alerts — free
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Immigration rules and deadlines change. Add your name and email
        and we will send updates when there is news — no spam, and you
        can unsubscribe at any time.
      </p>
      {submitted ? (
        <p
          role="status"
          className="mt-4 rounded border border-green-400 bg-green-50 p-3 text-sm font-medium text-green-900"
        >
          {notice}
        </p>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">Full name *</span>
              <input
                className={inputCls}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Email *</span>
              <input
                type="email"
                className={inputCls}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Phone (optional)</span>
              <input
                type="tel"
                className={inputCls}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Your language</span>
              <select
                className={inputCls}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={smsOptIn}
              onChange={(e) => setSmsOptIn(e.target.checked)}
            />
            <span>
              Also text me the updates (optional — only if you added a
              phone number). Message rates may apply; reply STOP to end
              texts.
            </span>
          </label>
          {notice && (
            <p
              role="status"
              className="rounded border border-amber-400 bg-amber-50 p-3 text-sm font-medium text-amber-900"
            >
              {notice}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Sign me up — free"}
          </button>
        </form>
      )}
    </section>
  );
}
