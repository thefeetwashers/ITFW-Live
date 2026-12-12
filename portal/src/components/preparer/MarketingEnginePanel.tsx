// Marketing Engine — owner-only panel (Command Center Marketing
// tab). Real lead records only, from GET /api/owner-panels: where
// leads found us, in what language, and which forms they ask about.
// NO traffic or ranking numbers are shown anywhere — none are
// measured, so none are claimed.
"use client";

import { useEffect, useState } from "react";
import { fetchOwnerPanels, type OwnerPanelsState, type OwnerLeadGroup } from "@/components/preparer/ownerPanels";

function GroupList({ title, groups }: { title: string; groups: OwnerLeadGroup[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {groups.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">Nothing on file yet.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm text-slate-700">
          {groups.map((g) => (
            <li key={g.key} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
              <span>{g.key}</span>
              <span className="cc-num font-semibold text-slate-900">{g.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MarketingEnginePanel() {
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
      aria-labelledby="marketing-engine-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="marketing-engine-heading" className="text-xl font-bold">
        Marketing Engine — clients who find you for free
      </h2>

      {state.status === "loading" ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading the real lead records…
        </p>
      ) : state.status === "forbidden" ? (
        <p role="status" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          This is the owner&apos;s view — the marketing engine is computed from real lead
          records and is shown to the founder and admin only.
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
          <p className="mt-3 text-sm text-slate-700">
            <span className="cc-num text-4xl font-extrabold text-slate-900">{state.data.marketing.indexablePages}</span>{" "}
            indexable pages live — every one a door a client can find
          </p>
          <p className="mt-2 text-sm text-slate-700">
            <span className="cc-num font-semibold text-slate-900">{state.data.marketing.leads.total}</span> leads on
            file · <span className="cc-num font-semibold text-slate-900">{state.data.marketing.leads.thisMonth}</span>{" "}
            this month ·{" "}
            <span className="cc-num font-semibold text-slate-900">{state.data.marketing.leads.nurtureOptIns}</span>{" "}
            leads opted in to follow-up messages
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <GroupList title="Where leads found us — by page" groups={state.data.marketing.leads.bySourcePage} />
            <GroupList title="Leads by language" groups={state.data.marketing.leads.byLanguage} />
            <GroupList title="Top forms & services leads ask about" groups={state.data.marketing.leads.byService} />
            <GroupList title="Leads by source" groups={state.data.marketing.leads.byLeadSource} />
          </div>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <h3 className="text-sm font-semibold">Magnet scoreboard</h3>
            <p className="mt-1 text-sm text-slate-700">
              <span className="cc-num font-semibold text-slate-900">{state.data.marketing.registrations.total}</span>{" "}
              professional registrations ·{" "}
              <span className="cc-num font-semibold text-slate-900">{state.data.marketing.registrations.thisMonth}</span>{" "}
              this month (registrations carry no marketing-source tag, so they are
              grouped by role — the honest grouping the records support)
            </p>
            <div className="mt-2">
              <GroupList title="Registrations by role" groups={state.data.marketing.registrations.byRole} />
            </div>
            <p className="mt-3 text-sm text-slate-700">
              First response:{" "}
              <span className="cc-num font-semibold text-slate-900">{state.data.marketing.firstResponse.responded}</span>{" "}
              lead(s) answered the moment they were saved ·{" "}
              <span className="cc-num font-semibold text-slate-900">{state.data.marketing.firstResponse.sent}</span>{" "}
              acknowledgment(s) actually emailed
              {state.data.marketing.firstResponse.lastStatus
                ? ` · latest state: ${state.data.marketing.firstResponse.lastStatus}`
                : " · no lead has been answered yet"}
            </p>
          </div>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <h3 className="text-sm font-semibold">Follow-up (nurture)</h3>
            {state.data.marketing.nurture.draftsReady ? (
              <p className="mt-1 text-sm text-slate-700">
                Nurture drafts ready: {state.data.marketing.nurture.sequenceSteps.join(" → ")}
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-700">No nurture drafts are ready yet.</p>
            )}
            <p className="mt-1 text-sm text-slate-700">
              <span className="cc-num font-semibold text-slate-900">{state.data.marketing.nurture.stepsSent}</span>{" "}
              nurture step(s) actually sent so far
            </p>
            {state.data.marketing.nurture.armed ? (
              <p className="mt-2 text-sm text-emerald-800">
                Follow-up is ON: the sending switch is armed — the SES sender is
                connected and the opt-out check passes, so the timed sequence
                sends itself and stops on opt-out, reply-STOP, booking, or
                conversion. Unsubscribe is live: {state.data.marketing.nurture.unsubscribeUrl}
                {state.data.marketing.nurture.optOutsRecorded !== null
                  ? ` · ${state.data.marketing.nurture.optOutsRecorded} opt-out(s) recorded so far`
                  : ""}
                .
              </p>
            ) : (
              <>
                <p role="alert" className="mt-2 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
                  {state.data.marketing.nurture.blocker}
                </p>
                {state.data.marketing.nurture.gateReasons.length > 1 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
                    {state.data.marketing.nurture.gateReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
            <p className="mt-2 text-sm italic text-slate-600">{state.data.marketing.nurture.honestyLine}</p>
          </div>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <h3 className="text-sm font-semibold">Stripe payment reconciliation</h3>
            <p className="mt-1 text-sm text-slate-700">
              The daily sweep compares what Stripe says was paid against what the platform
              recorded. Every mismatch is written to the audit log — nothing is silent.
            </p>
            {state.data.reconcile.warningCount === null ? (
              <p role="alert" className="mt-2 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
                The reconciliation warnings could not be read just now, so the count is
                unknown — it is not shown as zero.
              </p>
            ) : state.data.reconcile.warningCount === 0 ? (
              <p className="mt-2 text-sm text-emerald-800">
                No mismatches on record — Stripe and the platform agree on every payment
                the sweep has checked.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm text-slate-700">
                  <span className="cc-num font-semibold text-slate-900">{state.data.reconcile.warningCount}</span>{" "}
                  mismatch warning(s) on record. Most recent:
                </p>
                <ul className="mt-1 space-y-1 text-sm text-slate-700">
                  {state.data.reconcile.recent.map((w, i) => (
                    <li key={`${w.sessionId ?? w.invoiceId ?? "row"}-${w.kind}-${i}`} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
                      <span>
                        {w.kind} · {w.repaired ? "repaired by the sweep" : "not repaired — needs a look"}
                      </span>
                      <span className="text-slate-500">{w.at ? w.at.slice(0, 10) : ""}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <h3 className="text-sm font-semibold">USCIS drift watch</h3>
            {state.data.marketing.driftWatch ? (
              <p className="mt-1 text-sm text-slate-700">
                USCIS drift watch: last run{" "}
                {new Date(state.data.marketing.driftWatch.lastRunAt).toLocaleDateString("en-US")},{" "}
                {state.data.marketing.driftWatch.driftCount} drift,{" "}
                {state.data.marketing.driftWatch.unverifiedCount} unverified,{" "}
                {state.data.marketing.driftWatch.matchCount} matching.
                {state.data.marketing.driftWatch.driftedCodes
                  ? ` Drifted: ${state.data.marketing.driftWatch.driftedCodes}.`
                  : ""}{" "}
                Drift is reported, never auto-applied — the founder decides.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-700">
                USCIS drift watch: has not run yet. The weekly check compares the stored USCIS
                fees and edition dates against the live USCIS pages and reports drift — it never
                changes a fee or an edition on its own.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
