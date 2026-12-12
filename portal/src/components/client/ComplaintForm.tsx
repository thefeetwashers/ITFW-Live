"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

// File a complaint (back-office #13, Dec 12, 2026) — the client
// side of the complaints store (migration 0070).
//
// Mounted in the client's case workspace: the complaint attaches
// to THIS case, and the house is derived from the case on the
// server — the client never names a provider in data. The words
// are the client's own, recorded exactly. Talking to a human is
// free: the phone number is printed right here, and filing is
// never the only door. Until migration 0070 runs, the API
// answers honestly and this form says the complaint was NOT
// saved — with the phone number as the working door.

export default function ComplaintForm({ caseId }: { caseId: string }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function submit() {
    const sb = getSupabase();
    if (!sb) {
      setNotice({ kind: "error", text: "This page is not connected right now. Please call (772) 971-6129 — a person will take your complaint." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setNotice({ kind: "error", text: "Sign in first, then file — or call (772) 971-6129 any time." });
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setNotice({ kind: "error", text: "Add a subject and tell us what happened, in your own words." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl("/api/complaints"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, subject: subject.trim(), body: body.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; note?: string } | null;
      if (!res.ok) {
        setNotice({ kind: "error", text: json?.error ?? "The complaint could not be filed. Please call (772) 971-6129." });
      } else {
        setSubject("");
        setBody("");
        setNotice({ kind: "ok", text: json?.note ?? "Your complaint is filed." });
      }
    } catch {
      setNotice({ kind: "error", text: "The complaint could not be filed. Please call (772) 971-6129 — a person will take it." });
    }
    setBusy(false);
  }

  return (
    <section aria-label="File a complaint" className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">Something wrong? Tell us.</h2>
      <p className="mt-1 text-sm text-slate-600">
        Talking to a human is free — call{" "}
        <a href="tel:+17729716129" className="font-semibold text-blue-700 underline">
          (772) 971-6129
        </a>
        . Or file a written complaint here: it goes to the owner of Immigration with NIPTEI,
        recorded exactly as you write it.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
        >
          File a written complaint about this case
        </button>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-medium text-slate-600">
            Subject
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
              placeholder="What is the complaint about?"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            What happened
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
              placeholder="In your own words — dates and details help."
            />
          </label>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Filing…" : "File the complaint"}
          </button>
        </div>
      )}
      {notice && (
        <p
          role="status"
          className={`mt-3 rounded border px-3 py-2 text-sm ${
            notice.kind === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
              : "border-amber-300 bg-amber-50 font-semibold text-amber-800"
          }`}
        >
          {notice.text}
        </p>
      )}
    </section>
  );
}
