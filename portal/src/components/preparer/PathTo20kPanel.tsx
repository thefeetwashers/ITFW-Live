// Path to $20K a Month — owner-only panel (Command Center Revenue
// tab). Every number comes from GET /api/owner-panels, computed
// server-side from real records: paid invoices (service fees only),
// active memberships, active professional rent. Plan figures are
// labelled as the plan — a target, never dressed as actuals.
"use client";

import { useEffect, useState } from "react";
import { fetchOwnerPanels, type OwnerPanelsState, type OwnerRevenueLine } from "@/components/preparer/ownerPanels";
import { formatMoney } from "@/components/preparer/ServiceCatalogFull";

function RevenueLine({ title, line, planText }: { title: string; line: OwnerRevenueLine; planText: string }) {
  return (
    <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-slate-800">{title}</span>
        {line.mode === "actual" ? (
          <span className="cc-chip cc-chip-ready">
            <span className="cc-num">{formatMoney(line.actualCents)} / month</span> — actual
          </span>
        ) : (
          <span className="cc-chip cc-chip-pending">the plan — a target, not actuals</span>
        )}
      </div>
      {line.mode === "actual" ? null : <p className="mt-1 text-sm text-slate-600">{planText}</p>}
    </li>
  );
}

export default function PathTo20kPanel() {
  const [state, setState] = useState<OwnerPanelsState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void fetchOwnerPanels().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <section
      aria-labelledby="path-to-20k-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="path-to-20k-heading" className="text-xl font-bold">
        Path to $20K a Month
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Computed only from real records — paid invoices (our service fees only; USCIS
        government fees are never counted), active memberships, and active professional
        rent. Nothing here is a projection dressed as revenue.
      </p>

      {state.status === "loading" ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading the real records…
        </p>
      ) : state.status === "forbidden" ? (
        <p role="status" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          This is the owner&apos;s view — the platform&apos;s path to $20,000 a month is
          computed from real orders, members and rent, and is shown to the founder and
          admin only.
        </p>
      ) : state.status === "error" ? (
        <div className="mt-3">
          <p role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            {state.message}
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-400"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs font-medium text-slate-500">Run-rate now</p>
              <p className="cc-num mt-1 text-4xl font-extrabold text-slate-900">{formatMoney(state.data.revenue.runRateCents)}</p>
              <p className="text-xs text-slate-500">per month, from real records</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs font-medium text-slate-500">Gap to {formatMoney(state.data.revenue.targetCents)}</p>
              <p className="cc-num mt-1 text-4xl font-extrabold text-slate-900">{formatMoney(state.data.revenue.gapCents)}</p>
              <p className="text-xs text-slate-500">per month still to close</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-xs font-medium text-slate-500">Clients still needed</p>
              <p className="cc-num mt-1 text-4xl font-extrabold text-slate-900">{state.data.revenue.clientsNeeded}</p>
              <p className="text-xs text-slate-500">
                at the real average order of {formatMoney(state.data.revenue.averageOrderCents)} (
                {state.data.revenue.averageBasis})
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2">
            <RevenueLine title="Members" line={state.data.revenue.lines.members} planText="350 members × $10" />
            <RevenueLine
              title="Professional rent"
              line={state.data.revenue.lines.rent}
              planText="50 preparers × $49 + 6 attorneys × $99"
            />
            <RevenueLine
              title="Services"
              line={state.data.revenue.lines.services}
              planText="$13,500 ≈ 30 cases + reviews & add-ons"
            />
          </ul>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <h3 className="text-sm font-semibold">How this math works</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {state.data.revenue.mathLines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
