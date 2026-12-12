"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

// The Missing-Document Autopilot switch (back-office #6,
// Dec 12, 2026) — lives directly above the per-document state
// panel in the preparer dashboard.
//
// The switch is per house and OFF by default. Beside it, the
// surface shows the gates that decide whether ON can actually
// send, because ON must never look stronger than it is:
//   * the switch storage itself (migration 0067 — until it runs,
//     the switch cannot be stored and reads OFF);
//   * the suppression list (migration 0063 — email reminders are
//     fail-closed without it);
//   * SES configuration (no SES, no email — attempts are logged
//     'not_configured', never claimed sent).
// Flipping the switch sends nothing by itself; the daily runner
// is the only sender, and decideAutopilotSend() still gates
// every message.

interface AutopilotState {
  ok: boolean;
  accountId: string;
  enabled: boolean;
  settingsPending: boolean;
  suppression: "ready" | "missing" | "error";
  emailConfigured: boolean;
  note: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: AutopilotState };

export default function AutopilotSwitch() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setLoad({ kind: "error", message: "Supabase is not connected in this build, so the switch cannot be read." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLoad({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/autopilot"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as AutopilotState | { error?: string } | null;
      if (!res.ok || !json || !("ok" in json)) {
        setLoad({ kind: "error", message: (json && "error" in json && json.error) || "The switch state could not be read." });
        return;
      }
      setLoad({ kind: "ready", data: json as AutopilotState });
    } catch {
      setLoad({ kind: "error", message: "The switch state could not be read." });
    }
  }, []);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  async function flip(enabled: boolean) {
    const sb = getSupabase();
    if (!sb) return;
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(apiUrl("/api/autopilot"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; note?: string } | null;
      if (!res.ok) {
        setNotice(json?.error ?? "The switch could not be changed.");
      } else {
        setNotice(json?.note ?? null);
        await fetchState();
      }
    } catch {
      setNotice("The switch could not be changed — the route could not be reached.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="Missing-document autopilot switch" className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Autopilot sending — your house</h3>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-600">
            When ON, the daily runner may send the missing-document reminders below for YOUR
            cases — the gentle/firmer template messages only, in the client&apos;s language,
            never anything that needs judgment. Every attempt is logged. OFF is the default,
            and flipping the switch sends nothing by itself.
          </p>
        </div>
        {load.kind === "ready" && (
          <button
            type="button"
            role="switch"
            aria-checked={load.data.enabled}
            disabled={busy || load.data.settingsPending}
            onClick={() => void flip(!load.data.enabled)}
            className={`rounded-full px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${
              load.data.enabled ? "bg-emerald-600" : "bg-slate-500"
            }`}
          >
            {busy ? "Saving…" : load.data.enabled ? "ON — tap to turn off" : "OFF — tap to turn on"}
          </button>
        )}
      </div>

      {load.kind === "loading" && <p className="mt-3 text-sm text-slate-500">Reading the switch…</p>}
      {load.kind === "signed_out" && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Sign in to see your autopilot switch.
        </p>
      )}
      {load.kind === "error" && (
        <p className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{load.message}</p>
      )}
      {load.kind === "ready" && (
        <div className="mt-3 space-y-1.5 text-xs">
          <p className={load.data.settingsPending ? "font-semibold text-amber-800" : "text-slate-600"}>
            Switch storage:{" "}
            {load.data.settingsPending
              ? "not switched on yet — migration 0067 (founder, Sitting A) creates it. Until then the switch reads OFF and nothing can be sent."
              : "ready."}
          </p>
          <p className={load.data.suppression !== "ready" ? "font-semibold text-amber-800" : "text-slate-600"}>
            Suppression list (who must never be emailed):{" "}
            {load.data.suppression === "ready"
              ? "answering — opted-out clients are excluded before any email."
              : load.data.suppression === "missing"
                ? "not answering yet — migration 0063 (founder, Sitting A). Email reminders stay BLOCKED until it answers (fail-closed); SMS/WhatsApp still follow each client's stored preference."
                : "could not be checked — email reminders stay BLOCKED (fail-closed)."}
          </p>
          <p className={load.data.emailConfigured ? "text-slate-600" : "font-semibold text-amber-800"}>
            Platform email (SES):{" "}
            {load.data.emailConfigured
              ? "configured."
              : "not configured yet (Sitting C) — email attempts are logged 'not_configured' and nothing is claimed sent."}
          </p>
          <p className="text-slate-600">{load.data.note}</p>
        </div>
      )}
      {notice && (
        <p role="status" className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          {notice}
        </p>
      )}
    </section>
  );
}
