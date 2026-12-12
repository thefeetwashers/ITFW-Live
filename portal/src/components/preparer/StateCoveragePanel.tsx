// State Coverage — owner-only panel (Owner view, Dec 12, 2026,
// the state geo-gate). Real checkout state decisions only, from
// GET /api/owner-panels: which states clients actually arrive
// from, against the Dec 10 research tiers (lib/stateGate.ts) —
// so the research map completes itself from real traffic, and
// the unresearched states with real clients are named for the
// next research round. Counts only; no client detail exists in
// the log to show. Until migration 0064 runs, the panel says
// logging has not started instead of drawing an empty map.
"use client";

import { useEffect, useState } from "react";
import {
  fetchOwnerPanels,
  type OwnerPanelsState,
} from "@/components/preparer/ownerPanels";
import { stateName } from "@/lib/stateGate";

const TIER_LABEL: Record<string, string> = {
  "1": "Tier 1 — open",
  "2": "Tier 2 — rider pending signature",
  "3": "Tier 3 — attorney/DOJ only",
  unresearched: "Not yet researched",
};

export default function StateCoveragePanel() {
  const [state, setState] = useState<OwnerPanelsState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void fetchOwnerPanels().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section
      aria-labelledby="state-coverage-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="state-coverage-heading" className="text-xl font-bold">
        State coverage — where preparer clients actually are
      </h2>

      {state.status === "loading" ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading the checkout state log…
        </p>
      ) : state.status === "forbidden" ? (
        <p
          role="status"
          className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
        >
          This is the owner&apos;s view — state coverage is computed from real
          checkout records and is shown to the founder and admin only.
        </p>
      ) : state.status === "error" ? (
        <p
          role="alert"
          className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {state.message}
        </p>
      ) : !state.data.stateCoverage ? (
        <p className="mt-3 text-sm text-slate-600">
          The state coverage report is not in this build&apos;s answer —
          nothing is shown as if it were real.
        </p>
      ) : !state.data.stateCoverage.loggingActive ? (
        <p className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          {state.data.stateCoverage.note}
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm text-slate-700">
            <span className="cc-num font-semibold text-slate-900">
              {state.data.stateCoverage.totalDecisions}
            </span>{" "}
            preparer-service checkout decisions logged.{" "}
            {state.data.stateCoverage.note}
          </p>
          {state.data.stateCoverage.byState.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No preparer-service checkout has stated a state yet — the map
              fills itself in as real orders arrive.
            </p>
          ) : (
            <ul className="mt-3 space-y-1 text-sm text-slate-700">
              {state.data.stateCoverage.byState.map((row) => (
                <li
                  key={row.state}
                  className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-1 last:border-0"
                >
                  <span>
                    <span className="font-semibold text-slate-900">
                      {row.state}
                    </span>{" "}
                    — {stateName(row.state)} ·{" "}
                    {TIER_LABEL[row.tier] ?? row.tier}
                  </span>
                  <span className="cc-num">
                    {row.proceeded} proceeded
                    {row.blocked > 0 ? ` · ${row.blocked} refused (Tier 3)` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {state.data.stateCoverage.unresearchedStates.length > 0 && (
            <p className="mt-3 rounded border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-900">
              Real clients have arrived from states the Dec 10 research has
              not covered yet:{" "}
              <strong>
                {state.data.stateCoverage.unresearchedStates.join(", ")}
              </strong>
              . Those checkouts proceeded (the launch posture) — these are
              the states to research next.
            </p>
          )}
        </>
      )}
    </section>
  );
}
