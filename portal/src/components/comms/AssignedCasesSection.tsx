// Your assigned cases — real rows from /api/my-cases, inside a
// professional back office. Fetches with the signed-in session
// token; the server scopes the list to cases assigned to this
// account only. Not signed in → an honest sign-in note, never
// another professional's cases. No cases assigned → an honest
// empty state, never example data presented as a real case.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import RealCasesSection from "@/components/portal/RealCasesSection";

export default function AssignedCasesSection() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "signed_out" }
    | { kind: "error"; message: string }
    | { kind: "ready"; role: string; cases: MyCaseSummary[] }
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
              "Supabase is not connected in this build, so assigned cases cannot be read.",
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
        const res = await fetch("/api/my-cases", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          role?: string;
          cases?: MyCaseSummary[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setState({
            kind: "error",
            message:
              body.error ?? "Your assigned cases could not be read.",
          });
          return;
        }
        setState({
          kind: "ready",
          role: body.role ?? "",
          cases: body.cases ?? [],
        });
      } catch {
        if (!cancelled)
          setState({
            kind: "error",
            message: "Your assigned cases could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") {
    return (
      <section aria-label="Your assigned cases">
        <p className="text-sm text-slate-600">Loading your assigned cases…</p>
      </section>
    );
  }
  if (state.kind === "signed_out") {
    return (
      <section
        aria-label="Your assigned cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">Your assigned cases</h2>
        <p className="mt-1 text-sm text-slate-600">
          Sign in to see the cases assigned to you.{" "}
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
        aria-label="Your assigned cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">Your assigned cases</h2>
        <p className="mt-1 text-sm text-slate-600">{state.message}</p>
      </section>
    );
  }
  if (state.cases.length === 0) {
    return (
      <section
        aria-label="Your assigned cases"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">Your assigned cases</h2>
        <p className="mt-1 text-sm text-slate-600">
          {state.role === "law_student"
            ? "No cases assigned to you yet — cases come only when your supervisor assigns them. Nothing here is example data."
            : "No cases assigned to you yet. New cases appear here when a client is matched to you — nothing here is example data."}
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Your assigned cases">
      <RealCasesSection
        cases={state.cases}
        role={state.role}
        onShowExample={() => {}}
        showExampleButton={false}
      />
    </section>
  );
}
