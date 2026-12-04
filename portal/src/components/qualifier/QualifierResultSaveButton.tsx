// QualifierResultSaveButton — the standalone save component for
// the sponsor qualifier / scanner result (Dec 3, 2026, Stream A).
//
// MOUNT (one line — the qualifier coordinator owns the qualifier
// UI; this component is NOT mounted anywhere by Stream A):
//   <QualifierResultSaveButton result={result} />
// where `result` is the QualifierResultInput for the result on
// screen (see src/lib/qualifierResults.ts). Optional props:
//   caseId — attach at save time (must be a case the caller owns)
//   sourcePage — defaults to the current path
//   className — extra classes for the wrapper
// Full mount-point instructions + the exact props shape the
// qualifier build should pass are in
// portal/docs/stay-return-result-to-case-2026-12-03.md §4.
//
// WHAT IT DOES:
//   * Signed in → POST /api/qualifier-results with the session
//     Bearer <redacted> The server recomputes the headline numbers and
//     stores the result under the caller's account. On success it
//     shows the saved state + one-tap links: guided intake
//     (/intake?qr=<id>, result attached) and, when a case exists,
//     the case itself.
//   * Signed out → the result is HELD, never lost: it is stored in
//     this browser (localStorage, key
//     niptei.pendingQualifierResult.v1) and the visitor is offered
//     sign-in first (/login?returnTo=<this page>) or register. After
//     sign-in the visitor lands back on this page and this
//     component — mounted on the result screen — resumes the
//     pending save automatically, once, then clears the key and
//     shows the saved state. No result is ever lost because the
//     visitor was signed out.
//   * Saving is OPT-IN: nothing is sent until the visitor taps
//     the button. The qualifier's default still stands — answers
//     stay in the browser unless the visitor chooses to save.
//
// The component never edits the qualifier UI and never reads the
// qualifier's internal state: it receives the finished result as
// a prop. No DOB / A-Number / SSN / passport number is ever in a
// result (validateQualifierResultInput rejects such payloads).
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  PENDING_QUALIFIER_STORAGE_KEY,
  parsePendingQualifierResult,
  safeReturnTo,
  serializePendingQualifierResult,
  validateQualifierResultInput,
  type QualifierResultInput,
  type QualifierResultSummary,
} from "@/lib/qualifierResults";

type SaveState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "signed-out" }
  | { kind: "saving" }
  | { kind: "saved"; summary: QualifierResultSummary }
  | { kind: "error"; message: string };

function currentPath(): string {
  if (typeof window === "undefined") return "/free-tools/sponsor-income";
  const path = `${window.location.pathname}${window.location.search}`;
  return safeReturnTo(path) ?? "/free-tools/sponsor-income";
}

export default function QualifierResultSaveButton({
  result,
  caseId = null,
  sourcePage,
  className = "",
}: {
  /** The finished result on screen (validated again before send). */
  result: QualifierResultInput;
  /** Attach at save time — must be a case the caller owns. */
  caseId?: string | null;
  /** Page the result came from; defaults to the current path. */
  sourcePage?: string;
  className?: string;
}) {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const resumeAttempted = useRef(false);

  const save = useCallback(
    async (input: QualifierResultInput): Promise<void> => {
      setState({ kind: "saving" });
      const validated = validateQualifierResultInput(input);
      if (!validated.ok) {
        setState({ kind: "error", message: validated.error });
        return;
      }
      const sb = getSupabase();
      if (!sb) {
        setState({
          kind: "error",
          message: "Your result could not be saved — the portal is not connected yet (Supabase is not configured). Nothing was sent.",
        });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        // Signed out mid-flow: hold the result and offer sign-in.
        try {
          window.localStorage.setItem(
            PENDING_QUALIFIER_STORAGE_KEY,
            serializePendingQualifierResult(validated.value, currentPath())
          );
        } catch {
          // Storage unavailable (private mode): say so honestly —
          // the result stays on screen, nothing is lost silently.
          setState({
            kind: "error",
            message:
              "Sign in to save this result — but this browser could not hold it while you sign in (storage is unavailable). Keep this tab open, sign in in another tab, then come back and tap save again.",
          });
          return;
        }
        setState({ kind: "signed-out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/qualifier-results"), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...validated.value,
            caseId: caseId ?? validated.value.caseId ?? null,
            sourcePage: sourcePage ?? currentPath(),
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          summary?: QualifierResultSummary;
        };
        if (!res.ok || !body.ok || !body.summary) {
          if (res.status === 401) {
            try {
              window.localStorage.setItem(
                PENDING_QUALIFIER_STORAGE_KEY,
                serializePendingQualifierResult(validated.value, currentPath())
              );
            } catch {
              // Fall through to the error below.
            }
            setState({ kind: "signed-out" });
            return;
          }
          setState({
            kind: "error",
            message: body.error ?? `Your result could not be saved (HTTP ${res.status}). Nothing was stored.`,
          });
          return;
        }
        try {
          window.localStorage.removeItem(PENDING_QUALIFIER_STORAGE_KEY);
        } catch {
          // Non-fatal: the key is re-validated on resume and a
          // saved result is never re-saved twice without a tap.
        }
        setState({ kind: "saved", summary: body.summary });
      } catch {
        setState({
          kind: "error",
          message: "Could not reach the server — nothing was saved. Try again.",
        });
      }
    },
    [caseId, sourcePage]
  );

  // Signed-out round trip, resumed: if this browser holds a result
  // the visitor asked to save before signing in, and the visitor is
  // now signed in, complete that save once — then clear the key.
  // This runs only when a pending result exists (explicit earlier
  // intent), never for a fresh visit.
  useEffect(() => {
    if (resumeAttempted.current) return;
    resumeAttempted.current = true;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(PENDING_QUALIFIER_STORAGE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    const parsed = parsePendingQualifierResult(raw);
    if (!parsed.ok) {
      // Stored JSON failed re-validation: drop it rather than
      // saving something the visitor never entered.
      try {
        window.localStorage.removeItem(PENDING_QUALIFIER_STORAGE_KEY);
      } catch {
        // Ignore.
      }
      return;
    }
    const sb = getSupabase();
    if (!sb) return;
    setState({ kind: "checking" });
    void sb.auth.getSession().then(({ data }) => {
      if (!data.session?.access_token) {
        // Still signed out: leave the pending result held and show
        // the sign-in offer.
        setState({ kind: "signed-out" });
        return;
      }
      void save(parsed.pending.input);
    });
  }, [save]);

  const returnTo = currentPath();
  const loginHref = `/login?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <div className={className}>
      {state.kind === "saved" && state.summary ? (
        <div className="rounded border border-green-600 bg-green-50 p-3">
          <p className="text-sm font-semibold text-green-900">
            Saved to your account — this result is now part of your case file.
          </p>
          <p className="mt-1 text-sm text-green-900">{state.summary.summaryLine}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={state.summary.intakeUrl}
              className="rounded bg-green-700 px-3 py-2 text-sm font-semibold text-white"
            >
              Continue to guided intake →
            </Link>
            {state.summary.caseUrl ? (
              <Link
                href={state.summary.caseUrl}
                className="rounded border border-green-700 px-3 py-2 text-sm font-semibold text-green-800"
              >
                Open my case →
              </Link>
            ) : null}
            <Link
              href="/today"
              className="rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
            >
              See it on Today →
            </Link>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Estimate only — not a USCIS decision. Your provider sees the same
            line on your case.
          </p>
        </div>
      ) : state.kind === "signed-out" ? (
        <div className="rounded border border-blue-700 bg-blue-50 p-3">
          <p className="text-sm font-semibold text-blue-900">
            Sign in to save this result to your account.
          </p>
          <p className="mt-1 text-sm text-blue-900">
            Your result is held in this browser — it will attach to your
            account as soon as you sign in, and you will land back here.
            Nothing is lost.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href={loginHref}
              className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white"
            >
              Sign in to save →
            </Link>
            <Link
              href="/register"
              className="rounded border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-800"
            >
              Create an account →
            </Link>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            New here? Register first — your result stays held in this browser.
            Sign in afterwards and return to this page: the save completes
            on its own.
          </p>
        </div>
      ) : (
        <div className="rounded border border-slate-200 p-3">
          <p className="text-sm font-semibold">Save this result to your account</p>
          <p className="mt-1 text-sm text-slate-700">
            Your result becomes part of your case file — your shortfall,
            assets and fee-waiver line travel with you into guided intake
            and your document checklist. Saving is your choice: without
            it, your answers stay in this browser only.
          </p>
          <button
            type="button"
            onClick={() => void save(result)}
            disabled={state.kind === "saving" || state.kind === "checking"}
            className="mt-2 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {state.kind === "saving"
              ? "Saving…"
              : state.kind === "checking"
                ? "Checking your saved result…"
                : "Save my result to my account"}
          </button>
          {state.kind === "error" ? (
            <p className="mt-2 text-sm text-red-800">{state.message}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
