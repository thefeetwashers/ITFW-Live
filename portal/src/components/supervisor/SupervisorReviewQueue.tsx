// SupervisorReviewQueue — the supervising attorney (or DOJ-accredited
// representative) reviews student drafts: Approve, or Return with
// notes (Stream D addition, Dec 3, 2026). Mounted on the attorney and
// DOJ dashboards.
//
// FOUNDER'S RULE: a law student drafts a packet; it CANNOT be exported
// or filed until the supervising attorney (or DOJ-accredited
// representative) clicks "Approve". The approval is recorded here —
// who, when, what version — and unlocks export for THAT version only.
// A return, or a newer submission, invalidates the previous approval.
// A return REQUIRES notes, so the student knows what to fix. The
// student never signs G-28; this queue creates no G-28 path.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

type QueueItem = {
  id: string;
  caseId: string;
  studentAccountId: string;
  version: number;
  status: "submitted";
  submittedAt: string;
  studentName: string;
  studentEmail: string | null;
  forms: string[];
  caseStatus: string | null;
};

export default function SupervisorReviewQueue() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "ready"; queue: QueueItem[] }
    | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [returnNotes, setReturnNotes] = useState("");

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setState({
        kind: "error",
        message: "Supabase is not connected in this build, so the review queue cannot be read.",
      });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setState({ kind: "error", message: "Sign in first to see the review queue." });
      return;
    }
    let res: Response;
    try {
      res = await fetch(apiUrl("/api/supervisor-signoff?queue=submitted"), {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      setState({ kind: "error", message: "Could not reach the sign-off service. Try again." });
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      setState({
        kind: "error",
        message: `The review queue could not be read (${res.status}). Try again.`,
      });
      return;
    }
    if (!res.ok) {
      setState({
        kind: "error",
        message:
          typeof body.error === "string"
            ? body.error
            : `The review queue could not be read (${res.status}).`,
      });
      return;
    }
    setState({ kind: "ready", queue: (body.queue as QueueItem[]) ?? [] });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function review(item: QueueItem, decision: "approved" | "returned") {
    if (decision === "returned" && !returnNotes.trim()) {
      setNotice("Returning a draft requires notes — the student needs to know what to fix. Nothing was recorded.");
      return;
    }
    setBusyId(item.id);
    setNotice(null);
    const sb = getSupabase();
    if (!sb) {
      setNotice("Supabase is not connected in this build, so nothing was recorded.");
      setBusyId(null);
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setNotice("Sign in first — your session expired. Sign in again and retry.");
      setBusyId(null);
      return;
    }
    let res: Response;
    try {
      res = await fetch(apiUrl("/api/supervisor-signoff/review"), {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          signoffId: item.id,
          decision,
          notes: decision === "returned" ? returnNotes.trim() : "",
        }),
      });
    } catch {
      setNotice("Could not reach the sign-off service. Nothing was recorded — try again.");
      setBusyId(null);
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      setNotice(`The decision could not be confirmed (${res.status}). Check the queue below before retrying.`);
      setBusyId(null);
      await load();
      return;
    }
    if (!res.ok) {
      setNotice(
        typeof body.error === "string"
          ? body.error
          : `The decision could not be recorded (${res.status}). Nothing was recorded.`
      );
      setBusyId(null);
      return;
    }
    setNotice(
      decision === "approved"
        ? `Version ${item.version} for case ${item.caseId.slice(0, 8)}… approved — the packet can now be exported. The student was notified.`
        : `Version ${item.version} for case ${item.caseId.slice(0, 8)}… returned with notes. The student was notified and will resubmit as a new version.`
    );
    setReturningId(null);
    setReturnNotes("");
    setBusyId(null);
    await load();
  }

  return (
    <div className="mt-3">
      <p className="text-sm text-slate-600">
        Student drafts waiting for your review. A packet cannot be exported until you approve
        its latest version — approval unlocks that version only. The student never signs a
        G-28 and never appears in the public directory.
      </p>
      {state.kind === "loading" && <p className="mt-2 text-sm">Loading the review queue…</p>}
      {state.kind === "error" && <p className="mt-2 text-sm text-red-700">{state.message}</p>}
      {state.kind === "ready" && state.queue.length === 0 && (
        <p className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
          No student drafts waiting for your review. A draft appears here once a law student
          you supervise submits it.
        </p>
      )}
      {state.kind === "ready" && state.queue.length > 0 && (
        <ul className="mt-2 space-y-2">
          {state.queue.map((item) => (
            <li key={item.id} className="rounded border border-slate-200 px-3 py-2 text-sm">
              <p className="font-medium">
                Case {item.caseId.slice(0, 8)}… — {item.forms.length > 0 ? item.forms.join(", ") : "No forms on file"}
              </p>
              <p className="text-slate-600">
                Student: {item.studentName}
                {item.caseStatus ? ` · Case status: ${item.caseStatus}` : ""} · Version{" "}
                {item.version} · Submitted{" "}
                {new Date(item.submittedAt).toLocaleDateString("en-US")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void review(item, "approved")}
                  disabled={busyId === item.id || returningId === item.id}
                  className="rounded bg-green-700 px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyId === item.id ? "Recording…" : "Approve version " + item.version}
                </button>
                {returningId === item.id ? (
                  <>
                    <textarea
                      value={returnNotes}
                      onChange={(e) => setReturnNotes(e.target.value)}
                      rows={3}
                      maxLength={5000}
                      placeholder="What must the student fix? (required — the student sees these notes)"
                      className="w-full rounded border border-slate-300 px-2 py-1"
                    />
                    <button
                      type="button"
                      onClick={() => void review(item, "returned")}
                      disabled={busyId === item.id || !returnNotes.trim()}
                      className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busyId === item.id ? "Recording…" : "Return with these notes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReturningId(null);
                        setReturnNotes("");
                      }}
                      className="rounded border border-slate-300 px-3 py-1.5"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReturningId(item.id);
                      setReturnNotes("");
                    }}
                    disabled={busyId === item.id}
                    className="rounded border border-amber-600 px-3 py-1.5 font-semibold text-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Return with notes…
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="mt-2 text-sm text-slate-700">{notice}</p>}
    </div>
  );
}
