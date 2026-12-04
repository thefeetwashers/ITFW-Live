// Client preferred-language picker (Dec 4, 2026, prof-missing-pieces
// build, part F).
//
// A client picks a preferred language at registration / intake, but
// nothing ever updated it afterwards — and nothing read it. This
// picker lets a signed-in client change it from the portal home
// (PATCH /api/me, caller-only). The portal + the invoice / paid /
// booking emails in this build follow it: EN / ES / HT full, FR /
// PT / ZH / AR get the English body + a review-pending note. The
// original is always shown for quotes, contracts, prices and
// deadlines, and numbers / dates / prices are never altered by
// translation.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { LANGUAGES } from "@/lib/i18n";

export default function PreferredLanguagePicker() {
  const [current, setCurrent] = useState<string>("en");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token ?? "";
        if (!token) return;
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = await res.json().catch(() => ({}));
        if (res.ok && typeof out?.preferredLanguage === "string") {
          setCurrent(out.preferredLanguage);
        }
      } catch {
        // Picker stays on the default — the portal still works.
      }
      setLoaded(true);
    }
    load();
  }, []);

  async function change(value: string) {
    setSaving(true);
    setMessage(null);
    try {
      const sb = getSupabase();
      if (!sb) {
        setMessage("Supabase is not connected in this build — your language could not be saved.");
        setSaving(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      const res = await fetch(apiUrl("/api/me"), {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ preferredLanguage: value }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(String(out?.error ?? "Your language could not be saved."));
        setSaving(false);
        return;
      }
      setCurrent(value);
      setMessage("Saved — your emails and notices will use this language where a translation exists.");
    } catch {
      setMessage("Your language could not be saved. Nothing was changed.");
    }
    setSaving(false);
  }

  if (!loaded) return null;

  return (
    <section className="rounded border p-4">
      <h2 className="font-semibold">Your preferred language</h2>
      <p className="mt-1 text-sm text-slate-600">
        Your emails and notices use this language where a translation
        exists. Quotes, contracts, prices and deadlines are always shown
        in the original as well.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => change(l.code)}
            disabled={saving || current === l.code}
            className={`rounded border px-3 py-1.5 text-sm ${
              current === l.code
                ? "border-emerald-700 bg-emerald-50 font-semibold text-emerald-900"
                : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            {l.native}
          </button>
        ))}
      </div>
      {message ? <p className="mt-2 text-sm text-slate-700">{message}</p> : null}
    </section>
  );
}
