// /portal/consular-journey — the Consular Journey in the client
// dashboard, per case (Dec 4, 2026).
//
// Loads the client's OWN cases from GET /api/my-cases (the same
// endpoint the dashboard uses), keeps only the consular-track cases
// (I-130, I-129F, I-864, DS-260, I-601A, I-212, I-360), and renders
// the journey for the selected case from its stored data only
// (forms, status, created date). Interview date, entry date, and
// immigrant-fee flag are not returned by /api/my-cases, so they are
// honestly "not on file" here until the portal's case view supplies
// them — the journey says so instead of inventing them. No case ->
// the honest empty state.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ConsularJourneyView from "@/components/consular-journey/ConsularJourney";
import {
  buildConsularJourney,
  isConsularCase,
  type ConsularJourney,
} from "@/lib/consularJourney";

interface MyCaseRow {
  id: string;
  forms?: string[] | null;
  status?: string | null;
  created_at?: string | null;
}

export default function ConsularJourneyPage() {
  const [cases, setCases] = useState<MyCaseRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/my-cases");
        if (!res.ok) {
          if (!cancelled) setLoadError("Your cases could not be loaded. Try again, or open the Client Portal.");
          return;
        }
        const data = await res.json();
        const rows: MyCaseRow[] = Array.isArray(data?.cases) ? data.cases : [];
        if (cancelled) return;
        const consular = rows.filter((r) => isConsularCase(r.forms ?? []));
        setCases(consular);
        if (consular.length > 0) setSelectedId(consular[0].id);
      } catch {
        if (!cancelled) setLoadError("Your cases could not be loaded. Try again, or open the Client Portal.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = cases?.find((c) => c.id === selectedId) ?? null;
  const journey: ConsularJourney | null = selected
    ? buildConsularJourney({
        caseId: selected.id,
        forms: selected.forms ?? [],
        status: selected.status ?? "",
        createdAt: selected.created_at ?? "",
        // /api/my-cases does not return interview date, entry date, or
        // the immigrant-fee flag — honestly "not on file" here.
        interviewDate: null,
        immigrantFeePaid: false,
        usEntryAt: null,
        missingItems: [],
      })
    : null;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Your consular journey</h1>
        <p className="mt-1 text-sm text-slate-600">
          The full path to a green card for overseas cases — NVC, the
          Department of State, the embassy, the interview, the visa,
          travel, and the green card — step by step, for your own case.
        </p>
      </header>

      {loadError && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          {loadError}
        </p>
      )}

      {cases === null && !loadError && (
        <p className="mt-4 text-sm text-slate-600">Loading your cases…</p>
      )}

      {cases !== null && cases.length === 0 && (
        <div className="mt-4">
          <ConsularJourneyView journey={null} />
        </div>
      )}

      {cases !== null && cases.length > 0 && (
        <>
          {cases.length > 1 && (
            <div className="mt-4">
              <label htmlFor="consular-case" className="text-sm font-semibold">
                Choose a case:
              </label>
              <select
                id="consular-case"
                value={selectedId ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm"
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {(c.forms ?? []).join(", ") || "Case"} —{" "}
                    {(c.created_at ?? "").slice(0, 10)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="mt-4">
            <ConsularJourneyView journey={journey} />
          </div>
          <p className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Interview date, U.S. entry date, and the $235 USCIS Immigrant
            Fee are recorded from your own letters and receipts by your
            provider — until they are on file, this page honestly shows
            them as not recorded yet. No date is ever promised here.
          </p>
        </>
      )}

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/client-dashboard" className="text-blue-600 underline">
          ← Back to My Cases
        </Link>{" "}
        ·{" "}
        <Link href="/portal" className="text-blue-600 underline">
          Client Portal
        </Link>
      </footer>
    </main>
  );
}
