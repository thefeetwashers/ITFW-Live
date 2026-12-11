// /interview-prep — Interview Preparation (paid content).
//
// The page NEVER imports src/lib/interviewPrep.ts. It fetches the
// question banks from /api/interview-prep, which serves them only
// after a server-side paid-access check. An unpaid visitor sees the
// honest "pay first" state (PaywallLocked) and no question data.
// Video scripts are labelled "Video script — not a finished video"
// on every script — no videos have been produced yet.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import PaywallLocked from "@/components/paywall/PaywallLocked";
import { apiUrl } from "@/lib/apiPath";
import InterviewSchool, {
  type InterviewSchoolPayload,
} from "@/components/interview/InterviewSchool";

// The payload type lives with the InterviewSchool component (it mirrors
// the /api/interview-prep response, including the Interview School
// additions: tracks, extraBanks, civics, videoLessonsHonestLine).
type InterviewPrepPayload = InterviewSchoolPayload;

type LoadState =
  | { kind: "checking" }
  | { kind: "no-session" }
  | { kind: "not-configured" }
  | { kind: "locked"; reason: string; unlockPriceKey: string | null }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: InterviewPrepPayload };

export default function InterviewPrepPage() {
  const [state, setState] = useState<LoadState>({ kind: "checking" });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setState({ kind: "not-configured" });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setState({ kind: "no-session" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/interview-prep"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json().catch(() => ({}))) as Partial<InterviewPrepPayload> & {
          error?: string;
          unlockPriceKey?: string | null;
        };
        if (cancelled) return;
        if (res.status === 501) {
          setState({ kind: "not-configured" });
          return;
        }
        if (res.status === 403) {
          setState({
            kind: "locked",
            reason: body.error ?? "Pay first to unlock interview preparation.",
            unlockPriceKey: body.unlockPriceKey ?? "member_monthly",
          });
          return;
        }
        if (!res.ok || !body.banks) {
          setState({
            kind: "error",
            message: body.error ?? `Could not load interview preparation (${res.status}).`,
          });
          return;
        }
        setState({ kind: "ready", data: body as InterviewPrepPayload });
      } catch {
        if (!cancelled) {
          setState({ kind: "error", message: "Could not reach the interview-prep service. Check your connection and try again." });
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Interview Preparation</h1>
        <p className="mt-1 text-sm text-slate-600">
          Mock questions, what to bring, how to conduct yourself, and what
          immigration is looking for — so you know what to expect and how
          to pass your interview to get your green card. Immigration with
          NIPTEI is not USCIS and cannot promise an outcome.
        </p>
        <p className="mt-1 text-sm text-slate-600">
          <Link href="/portal" className="text-blue-700 underline">
            ← Back to the Client Portal
          </Link>
        </p>
      </header>

      {state.kind === "checking" && (
        <p className="mt-6 text-sm text-slate-600">Checking your payment status…</p>
      )}

      {state.kind === "no-session" && (
        <div className="mt-6 space-y-4">
          <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Sign in first — interview preparation is paid content, and
            access is checked against the payment records for your account.{" "}
            <Link href="/login" className="font-semibold text-blue-700 underline">
              Sign in →
            </Link>
          </p>
          <PaywallLocked
            surfaceLabel="Interview Preparation"
            unlockPriceKey="member_monthly"
            reason="Pay first to unlock interview preparation — Member $10/mo, or any paid order. Nothing is shown until your payment is confirmed in our records."
          />
        </div>
      )}

      {state.kind === "not-configured" && (
        <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Payment records are not connected yet, so your payment status
          cannot be verified. Nothing is unlocked until they are connected
          and your payment is confirmed.
        </p>
      )}

      {state.kind === "locked" && (
        <div className="mt-6">
          <PaywallLocked
            surfaceLabel="Interview Preparation"
            unlockPriceKey={state.unlockPriceKey}
            reason={state.reason}
          />
        </div>
      )}

      {state.kind === "error" && (
        <p className="mt-6 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.message}
        </p>
      )}

      {state.kind === "ready" && (
        <div className="mt-6">
          <InterviewSchool payload={state.data} />
        </div>
      )}
    </main>
  );
}
