// StudentSignoffPanel — the law student submits a packet draft for
// supervisor review, and sees the decision (Stream D addition, Dec 3,
// 2026). Mounted on the student dashboard, one panel per assigned case.
//
// FOUNDER'S RULE: a student-drafted packet CANNOT be exported or filed
// until the supervising attorney (or DOJ-accredited representative)
// clicks "Approve". This panel is the student's half: submit, see the
// latest version's status, resubmit after a return. Approval unlocks
// export for THAT version only — a new version needs a fresh approval.
// The student never signs G-28 and never appears in the public
// directory; this panel creates no G-28 path.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

type Signoff = {
  id: string;
  caseId: string;
  version: number;
  status: "submitted" | "approved" | "returned";
  decision: "approved" | "returned" | null;
  notes: string | null;
  submittedAt: string;
  reviewedAt: string | null;
};

type Gate = {
  studentDrafted: boolean;
  unlocked: boolean;
  currentVersion: number;
  latestStatus: string | null;
  reason: string;
};

export default function StudentSignoffPanel({
  caseId,
  caseLabel,
  supervisorName,
}: {
  caseId: string;
  caseLabel: string;
  supervisorName: string | null;
}) {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "ready"; signoffs: Signoff[]; gate: Gate | null }
    | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setState({
        kind: "error",
        message: "Supabase is not connected in this build, so sign-off status cannot be read.",
      });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setState({ kind: "error", message: "Sign in first to see sign-off status." });
      return;
    }
    let res: Response;
    try {
      res = await fetch(
        `/api/supervisor-signoff?caseId=${encodeURIComponent(caseId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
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
        message: `Sign-off status could not be read (${res.status}). Try again.`,
      });
      return;
    }
    if (!res.ok) {
      setState({
        kind: "error",
        message: typeof body.error === "string" ? body.error : `Sign-off status could not be read (${res.status}).`,
      });
      return;
    }
    setState({
      kind: "ready",
      signoffs: (body.signoffs as Signoff[]) ?? [],
      gate: (body.gate as Gate) ?? null,
    });
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    setBusy(true);
    setNotice(null);
    const sb = getSupabase();
    if (!sb) {
      setNotice("Supabase is not connected in this build, so nothing was submitted.");
      setBusy(false);
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setNotice("Sign in first — your session expired. Sign in again and retry.");
      setBusy(false);
      return;
    }
    let res: Response;
    try {
      res = await fetch(apiUrl("/api/supervisor-signoff"), {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ caseId }),
      });
    } catch {
      setNotice("Could not reach the sign-off service. Nothing was submitted — try again.");
      setBusy(false);
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      setNotice(`Submission could not be confirmed (${res.status}). Check the status below before retrying.`);
      setBusy(false);
      await load();
      return;
    }
    if (!res.ok) {
      const err = typeof body.error === "string" ? body.error : `Submission failed (${res.status}). Nothing was recorded.`;
      const invitePath = typeof body.invitePath === "string" ? body.invitePath : null;
      if (invitePath) {
        setNotice(`${err} Your supervisor invites you from the legal back office — ask them to send the invitation, then accept it before submitting.`);
      }
      setBusy(false);
      return;
    }
    const signoff = body.signoff as { version?: number } | undefined;
    setNotice(
      `Version ${signoff?.version ?? ""} submitted for supervisor review. The packet cannot be exported until your supervisor approves this version.`
    );
    setBusy(false);
    await load();
  }

  const latest = state.kind === "ready" && state.signoffs.length > 0 ? state.signoffs[0] : null;
  const pending = latest?.status === "submitted";

  return (
    <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="font-semibold">Supervisor sign-off — {caseLabel}</p>
      <p className="mt-1 text-slate-600">
        {supervisorName
          ? `Your supervisor: ${supervisorName}.`
          : "No supervisor is linked to your account yet."}{" "}
        A draft cannot be exported until your supervisor approves it.
      </p>
      {state.kind === "loading" && <p className="mt-1">Loading sign-off status…</p>}
      {state.kind === "error" && <p className="mt-1 text-red-700">{state.message}</p>}
      {state.kind === "ready" && (
        <>
          {!latest && (
            <p className="mt-1">No draft submitted yet for this case.</p>
          )}
          {latest && latest.status === "submitted" && (
            <p className="mt-1">
              Version {latest.version} is waiting for your supervisor&apos;s review
              (submitted {new Date(latest.submittedAt).toLocaleDateString("en-US")}).
            </p>
          )}
          {latest && latest.status === "approved" && (
            <p className="mt-1">
              Version {latest.version} APPROVED
              {latest.reviewedAt
                ? ` on ${new Date(latest.reviewedAt).toLocaleDateString("en-US")}`
                : ""}
              {" "}— the packet can now be exported. A new version needs a fresh approval.
            </p>
          )}
          {latest && latest.status === "returned" && (
            <div className="mt-1">
              <p>
                Version {latest.version} was RETURNED by your supervisor
                {latest.reviewedAt
                  ? ` on ${new Date(latest.reviewedAt).toLocaleDateString("en-US")}`
                  : ""}
                . Fix what the notes ask for, then resubmit — the resubmission becomes a new
                version and needs a fresh approval.
              </p>
              {latest.notes && (
                <p className="mt-1 whitespace-pre-wrap rounded border border-amber-300 bg-amber-50 px-2 py-1">
                  Supervisor&apos;s notes: {latest.notes}
                </p>
              )}
            </div>
          )}
          {state.gate && !state.gate.unlocked && (
            <p className="mt-1 text-slate-600">Export status: {state.gate.reason}</p>
          )}
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || pending || state.kind === "loading"}
          className="rounded bg-blue-700 px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Submitting…"
            : pending
              ? "Waiting for supervisor review…"
              : latest?.status === "returned"
                ? "Resubmit draft for review"
                : "Submit draft for supervisor review"}
        </button>
        {!supervisorName && (
          <Link href="/legal-back-office" className="font-semibold text-blue-700 underline">
            Open the legal back office (supervisor invite) →
          </Link>
        )}
      </div>
      {notice && <p className="mt-2 text-sm text-slate-700">{notice}</p>}
    </div>
  );
}
