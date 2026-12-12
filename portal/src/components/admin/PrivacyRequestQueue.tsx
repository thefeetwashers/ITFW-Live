// Privacy Request Queue (Dec 12, 2026 — Expert Additions Round 2,
// item 5). The founder's side of the client's privacy door: every
// request, waiting first, from GET /api/admin/privacy-requests
// (owner-gated). Deciding = writing the answer the client will
// read on their own door; the API refuses a decision with no
// answer, and for a deletion the answer must say what was deleted,
// what was kept, and why. NOTHING is deleted from this page — the
// decision is recorded here; any deletion itself is a manual,
// verified process outside it, and this page says so.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import type { PrivacyQueueRow } from "@/lib/privacyRequests";
import OwnerViewSwitch from "@/components/owner/OwnerViewSwitch";

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; queue: PrivacyQueueRow[] };

const PILL =
  "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400";
const PILL_ACTIVE =
  "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white";

function QueueItem({
  row,
  token,
  onDecided,
}: {
  row: PrivacyQueueRow;
  token: string;
  onDecided: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(apiUrl("/api/admin/privacy-requests"), {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requestId: row.id, responseNote: answer }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setError(out.error ?? "The decision could not be recorded.");
        return;
      }
      onDecided();
    } catch {
      setError("The decision could not be recorded — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold text-slate-900">
          {row.requestType === "deletion"
            ? "Delete my account and my file"
            : "Send me a copy of my file"}
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
            row.status === "answered"
              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
              : "border-amber-300 bg-amber-50 text-amber-800"
          }`}
        >
          {row.status === "answered" ? "Answered" : "Waiting for your answer"}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {row.requesterName || "A client"}
        {row.requesterEmail ? ` · ${row.requesterEmail}` : ""} ·{" "}
        {new Date(row.createdAt).toLocaleString()}
      </p>
      {row.note ? (
        <p className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {row.note}
        </p>
      ) : null}
      {row.status === "answered" ? (
        <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <p className="font-medium text-slate-900">Your recorded answer</p>
          <p className="mt-1 text-slate-700">{row.responseNote}</p>
        </div>
      ) : (
        <div className="mt-3">
          <label className="block text-sm font-medium text-slate-700">
            Your answer to the client (required — for a deletion: what
            was deleted, what was kept, and why)
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              rows={4}
              maxLength={4000}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </label>
          {error ? (
            <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy || !answer.trim()}
            onClick={() => void decide()}
            className="mt-2 rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Recording…" : "Record my answer"}
          </button>
          <p className="mt-2 text-xs text-slate-500">
            Recording an answer deletes nothing. If the request is a
            deletion, do the deletion by hand first (or as part of
            answering), and let the answer say exactly what was done.
          </p>
        </div>
      )}
    </li>
  );
}

export default function PrivacyRequestQueue() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [token, setToken] = useState("");

  const loadQueue = useCallback(async (bearer: string) => {
    const res = await fetch(apiUrl("/api/admin/privacy-requests"), {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    const out = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      queue?: PrivacyQueueRow[];
      error?: string;
    };
    if (!res.ok || !out.ok) {
      setLoad({
        kind: "error",
        message: out.error ?? "The privacy queue could not be read.",
      });
      return;
    }
    setLoad({ kind: "ready", queue: out.queue ?? [] });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so the privacy queue cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const bearer = data.session?.access_token ?? "";
      if (!bearer) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      if (cancelled) return;
      setToken(bearer);
      try {
        await loadQueue(bearer);
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The privacy queue could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadQueue]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Privacy requests</h1>
        <p className="mt-1 text-sm text-slate-600">
          Clients asking for a copy of their file, or for their
          account and file to be deleted. Every request is decided by
          you, by hand — nothing here deletes anything, and a
          decision cannot be recorded without the answer the client
          will read.
        </p>
      </header>

      <div className="mb-6">
        <OwnerViewSwitch active="owner" />
      </div>

      <nav aria-label="Owner tools" className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/admin" className={PILL}>
          Owner
        </Link>
        <Link href="/admin/verifications" className={PILL}>
          Verifications
        </Link>
        <Link href="/admin/clients" className={PILL}>
          Clients
        </Link>
        <Link href="/admin/payments" className={PILL}>
          Payments
        </Link>
        <Link href="/admin/launch-readiness" className={PILL}>
          Launch readiness
        </Link>
        <Link href="/admin/shop-scorecard" className={PILL}>
          Shop scorecard
        </Link>
        <span className={PILL_ACTIVE} aria-current="page">
          Privacy requests
        </span>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Reading the queue…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Sign in first — this queue only answers the founder&apos;s own
          login or the admin account.{" "}
          <a className="font-semibold text-blue-700 underline" href={appPath("/login")}>
            Go to sign in
          </a>
        </p>
      )}
      {load.kind === "error" && (
        <p className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">
          {load.message}
        </p>
      )}
      {load.kind === "ready" && (
        <>
          {load.queue.length === 0 ? (
            <p className="text-sm text-slate-600">
              No privacy requests yet. When a client asks for their
              file or for deletion, the request lands here.
            </p>
          ) : (
            <ul className="space-y-3">
              {load.queue.map((row) => (
                <QueueItem
                  key={row.id}
                  row={row}
                  token={token}
                  onDecided={() => void loadQueue(token)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
