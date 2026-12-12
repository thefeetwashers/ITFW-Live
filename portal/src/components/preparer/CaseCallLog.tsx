"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

// Case call log (back-office #11, Dec 12, 2026) — the case
// workspace's call history, beside the messages.
//
// Two taps to log: who was called + the outcome (the time
// defaults to now and can be adjusted). The office side writes;
// everyone on the case reads — the client sees the calls logged
// about their own case, like the thread. Until migration 0069
// runs, the section says so and saves nothing. Click-to-call
// stays a plain tel: link — this component never dials.

interface CallRow {
  id: string;
  logged_by: string;
  called_at: string;
  who_label: string;
  outcome: string;
}

interface CallLogResponse {
  ok: boolean;
  calls: CallRow[];
  canWrite: boolean;
  migrationPending?: boolean;
  note?: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: CallLogResponse };

export default function CaseCallLog({
  caseId,
  clientPhone,
}: {
  caseId: string;
  /** When known, renders the tel: click-to-call link (connect-
   *  don't-build — the phone app dials, never this page). */
  clientPhone?: string | null;
}) {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [who, setWho] = useState("Client");
  const [outcome, setOutcome] = useState("");
  const [calledAt, setCalledAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchCalls = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setLoad({ kind: "error", message: "Supabase is not connected in this build, so the call log cannot be read." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLoad({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl(`/api/cases/call-log?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as CallLogResponse | { error?: string } | null;
      if (!res.ok || !json || !("ok" in json)) {
        setLoad({ kind: "error", message: (json && "error" in json && json.error) || "The call log could not be read." });
        return;
      }
      setLoad({ kind: "ready", data: json as CallLogResponse });
    } catch {
      setLoad({ kind: "error", message: "The call log could not be read." });
    }
  }, [caseId]);

  useEffect(() => {
    void fetchCalls();
  }, [fetchCalls]);

  async function logCall() {
    const sb = getSupabase();
    if (!sb) return;
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    if (!who.trim() || !outcome.trim()) {
      setNotice("Add who was called and the outcome — two taps, both needed.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl("/api/cases/call-log"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId,
          whoLabel: who.trim(),
          outcome: outcome.trim(),
          calledAt: calledAt ? new Date(calledAt).toISOString() : undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setNotice(json?.error ?? "The call could not be logged.");
      } else {
        setOutcome("");
        setCalledAt("");
        await fetchCalls();
      }
    } catch {
      setNotice("The call could not be logged — the route could not be reached.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="Call log" className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Call log</h2>
        {clientPhone && (
          <a href={`tel:${clientPhone.replace(/[^+\d]/g, "")}`} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-blue-700">
            Call {clientPhone}
          </a>
        )}
      </div>

      {load.kind === "loading" && <p className="mt-2 text-sm text-slate-500">Loading calls…</p>}
      {load.kind === "signed_out" && <p className="mt-2 text-sm text-slate-500">Sign in to see the call log.</p>}
      {load.kind === "error" && <p className="mt-2 text-sm text-red-700">{load.message}</p>}

      {load.kind === "ready" && (
        <>
          {load.data.migrationPending ? (
            <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              The call log turns on when migration 0069 is run (founder, Sitting A). Calls cannot
              be saved until then.
            </p>
          ) : load.data.calls.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No calls logged on this case yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {load.data.calls.map((c) => (
                <li key={c.id} className="py-2 text-sm">
                  <p className="text-slate-800">
                    <span className="font-semibold">{c.who_label}</span>{" "}
                    <span className="text-xs text-slate-500">
                      · {new Date(c.called_at).toLocaleString()}
                    </span>
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{c.outcome}</p>
                </li>
              ))}
            </ul>
          )}

          {load.data.canWrite && !load.data.migrationPending && (
            <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
              <label className="text-xs font-medium text-slate-600">
                Who was called
                <input
                  type="text"
                  value={who}
                  onChange={(e) => setWho(e.target.value)}
                  className="mt-0.5 block w-36 rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <label className="flex-1 text-xs font-medium text-slate-600">
                Outcome
                <input
                  type="text"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="Reached her — she will upload the passport Friday."
                  className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                When
                <input
                  type="datetime-local"
                  value={calledAt}
                  onChange={(e) => setCalledAt(e.target.value)}
                  className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <button
                type="button"
                onClick={() => void logCall()}
                disabled={busy}
                className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Saving…" : "Log call"}
              </button>
            </div>
          )}
          {notice && <p role="status" className="mt-2 text-sm font-semibold text-amber-800">{notice}</p>}
        </>
      )}
    </section>
  );
}
