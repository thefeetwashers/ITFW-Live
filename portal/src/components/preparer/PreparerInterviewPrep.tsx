// Interview prep — your cases (Dec 11, 2026, Interview School
// Part 4). The preparer back-office view of Interview School
// practice for the cases assigned to the signed-in professional.
//
// Fetches /api/preparer-interview-prep with the session token (the
// AssignedCasesSection pattern): the server scopes the list to
// cases assigned to this account only (Two-House Law), so this
// component never chooses whose cases it sees. Not signed in → an
// honest sign-in note. No assigned cases → an honest empty state.
// A case with no practice rows says "No practice recorded yet" —
// NEVER example data presented as real, never an invented count,
// session, or score.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import type { PracticeSummary } from "@/lib/preparerInterviewPrep";

type InterviewPrepCase = {
  caseId: string;
  forms: string[];
  status: string;
  statusLabel: string;
  trackId: string | null;
  trackLabel: string;
  practice: PracticeSummary;
  documents: {
    total: number;
    accepted: number;
    underReview: number;
    retakeRequested: number;
    uploaded: number;
  };
  readiness: {
    audited: boolean;
    score: number | null;
    blockingCount: number;
    readyToFile: boolean;
  };
  readinessLine: string;
};

function formatPracticeDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

function practiceLine(practice: PracticeSummary): string {
  if (!practice || practice.sessions <= 0) {
    return "No practice recorded yet";
  }
  const sessionWord = practice.sessions === 1 ? "session" : "sessions";
  const last = practice.lastPracticedAt
    ? `, last ${formatPracticeDate(practice.lastPracticedAt)}`
    : "";
  return `${practice.sessions} ${sessionWord}${last} — ${practice.totalCorrect} of ${practice.totalQuestions} correct`;
}

function documentsLine(c: InterviewPrepCase): string {
  const d = c.documents;
  const counts =
    d.total === 0
      ? "No documents on file yet"
      : `${d.total} document${d.total === 1 ? "" : "s"} on file — ${d.accepted} accepted, ${d.underReview} under review, ${d.uploaded} uploaded, ${d.retakeRequested} retake requested`;
  const readiness = c.readiness.audited
    ? `Packet readiness: ${c.readiness.score}%${c.readiness.blockingCount > 0 ? ` (${c.readiness.blockingCount} blocking)` : ""}`
    : "Packet not audited yet — no readiness score";
  return `${counts}. ${readiness}.`;
}

export default function PreparerInterviewPrep() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "signed_out" }
    | { kind: "error"; message: string }
    | { kind: "ready"; cases: InterviewPrepCase[] }
  >({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setState({
            kind: "error",
            message:
              "Supabase is not connected in this build, so interview prep cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setState({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/preparer-interview-prep"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          cases?: InterviewPrepCase[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setState({
            kind: "error",
            message: body.error ?? "Interview prep could not be read.",
          });
          return;
        }
        setState({ kind: "ready", cases: body.cases ?? [] });
      } catch {
        if (!cancelled)
          setState({
            kind: "error",
            message: "Interview prep could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") {
    return (
      <section aria-label="Interview prep — your cases">
        <p className="text-sm text-slate-600">
          Loading interview prep for your cases…
        </p>
      </section>
    );
  }
  if (state.kind === "signed_out") {
    return (
      <section
        aria-label="Interview prep — your cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <p className="text-sm text-slate-600">
          Sign in to see interview prep for the cases assigned to you.{" "}
          <Link href="/login" className="font-semibold text-blue-700 underline">
            Sign in →
          </Link>
        </p>
      </section>
    );
  }
  if (state.kind === "error") {
    return (
      <section
        aria-label="Interview prep — your cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <p className="text-sm text-slate-600">{state.message}</p>
      </section>
    );
  }
  if (state.cases.length === 0) {
    return (
      <section
        aria-label="Interview prep — your cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <p className="text-sm text-slate-600">
          No cases assigned to you yet, so there is no interview prep to
          show. Practice appears here when a client on one of your cases
          finishes a scored practice run — nothing here is example data.
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Interview prep — your cases">
      <div className="space-y-4">
        {state.cases.map((c) => (
          <article
            key={c.caseId}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h3 className="text-base font-semibold">
              {c.forms.length > 0 ? c.forms.join(", ") : "Case"} —{" "}
              {c.statusLabel}
            </h3>
            <p className="mt-1 text-sm text-slate-700">
              Track: {c.trackLabel}
            </p>
            <p className="mt-1 text-sm text-slate-700">
              Practice: {practiceLine(c.practice)}
            </p>
            <p className="mt-1 text-sm text-slate-700">
              What to bring / documents: {documentsLine(c)}
            </p>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {c.readinessLine}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
