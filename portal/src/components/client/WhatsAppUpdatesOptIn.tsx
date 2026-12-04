// WhatsApp case updates — client opt-in toggle (migration 0048).
//
// Mounted on a client's own case in the portal (RealCasesSection).
// The client opts in EXPLICITLY, per case, in their language —
// and can turn it off at any time (revoke). No WhatsApp update is
// ever sent without an active consent row (the dispatcher checks
// it server-side; this toggle only records the choice).
//
// WhatsApp also needs a text-permitting notification preference
// ('sms' | 'all'). When the client opts in and their preference is
// 'email' or 'in-app only', the toggle offers one checkbox —
// "Also allow text messages" — which widens the preference to
// 'all' on their explicit ask. It never narrows a preference.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import { apiUrl } from "@/lib/apiPath";

async function getToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function WhatsAppUpdatesOptIn({
  caseId,
  caseLabel,
}: {
  caseId: string;
  caseLabel: string;
}) {
  const [loading, setLoading] = useState(true);
  const [optedIn, setOptedIn] = useState(false);
  const [phone, setPhone] = useState("");
  const [phoneEditing, setPhoneEditing] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [textAllowed, setTextAllowed] = useState(true);
  const [allowText, setAllowText] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          apiUrl(`/api/whatsapp-case-updates/consent?caseId=${encodeURIComponent(caseId)}`),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const body = (await res.json()) as {
          ok?: boolean;
          optedIn?: boolean;
          consent?: { phone?: string; language?: string } | null;
          textAllowed?: boolean;
          accountPhone?: string;
          accountLanguage?: string;
        };
        if (cancelled) return;
        if (res.ok && body.ok) {
          setOptedIn(body.optedIn ?? false);
          setTextAllowed(body.textAllowed ?? true);
          setAllowText(!(body.textAllowed ?? true));
          const lang = body.consent?.language ?? body.accountLanguage ?? "en";
          setLanguage(
            (LANGUAGES as readonly { code: string }[]).some((l) => l.code === lang)
              ? (lang as LanguageCode)
              : "en"
          );
          setPhone(body.consent?.phone ?? body.accountPhone ?? "");
        }
      } catch {
        // Consent state could not be loaded — the toggle stays off
        // and the error below says so; nothing is assumed.
        if (!cancelled) setError("WhatsApp updates could not be loaded. Try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  async function save(nextOptedIn: boolean) {
    setSaving(true);
    setError(null);
    setSavedAt(null);
    const token = await getToken();
    if (!token) {
      setSaving(false);
      setError("Sign in first — your WhatsApp choice could not be saved.");
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/whatsapp-case-updates/consent"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          caseId,
          optedIn: nextOptedIn,
          phone: phone.trim() || undefined,
          language,
          allowTextMessages: nextOptedIn && !textAllowed ? allowText : undefined,
        }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; textAllowed?: boolean };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Your WhatsApp choice could not be saved. Try again.");
        setSaving(false);
        return;
      }
      setOptedIn(nextOptedIn);
      setTextAllowed(body.textAllowed ?? textAllowed);
      setSavedAt(new Date().toISOString().slice(0, 10));
    } catch {
      setError("Your WhatsApp choice could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mt-3 rounded border border-slate-200 bg-white p-3">
        <p className="text-sm text-slate-600">Loading WhatsApp updates…</p>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded border border-green-600 bg-green-50 p-3">
      <p className="text-sm font-semibold text-green-900">
        Case updates on WhatsApp — {caseLabel}
      </p>
      <p className="mt-1 text-sm text-green-900">
        Get your case updates on WhatsApp, in your language — when your
        case moves, when a deadline is near, when a document is missing.
        You can turn this off at any time. We never send your Social
        Security number, A-Number, or passport number in a message.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-sm text-green-900" htmlFor={`wa-lang-${caseId}`}>
          Language:
        </label>
        <select
          id={`wa-lang-${caseId}`}
          value={language}
          onChange={(e) => setLanguage(e.target.value as LanguageCode)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </select>
        {phoneEditing ? (
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1…"
            className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
            aria-label="WhatsApp number"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPhoneEditing(true)}
            className="text-sm font-semibold text-blue-700 underline"
          >
            {phone ? `WhatsApp: ${phone}` : "Add a WhatsApp number"}
          </button>
        )}
      </div>
      {!textAllowed && !optedIn && (
        <label className="mt-2 flex items-start gap-2 text-sm text-green-900">
          <input
            type="checkbox"
            checked={allowText}
            onChange={(e) => setAllowText(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Also allow text messages — WhatsApp updates need text
            messages allowed on your account. (Your notifications are
            currently set to email / in-app only.)
          </span>
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={saving || (optedIn && !textAllowed && !allowText)}
          onClick={() => void save(!optedIn)}
          className="rounded bg-green-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving
            ? "Saving…"
            : optedIn
              ? "Turn WhatsApp updates off"
              : "Turn WhatsApp updates on"}
        </button>
        {optedIn && (
          <span className="text-sm font-semibold text-green-900">
            On — you will get case updates on WhatsApp.
          </span>
        )}
        {savedAt && (
          <span className="text-sm text-green-900">Saved {savedAt}.</span>
        )}
      </div>
      {optedIn && !textAllowed && !allowText && (
        <p className="mt-2 text-sm font-semibold text-amber-900">
          WhatsApp updates are on, but your notifications are set to
          email / in-app only — check “Also allow text messages” above
          so the updates can reach you.
        </p>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
