"use client";
// Client-for-Life Milestones card (Dec 12, 2026 — Expert Additions #5).
// Renders ONLY milestones handed in from a scoped route (/api/client-home
// for clients, /api/preparer-dashboard for the office brief). With no
// provable milestone the client card renders NOTHING (honest absence —
// no placeholder, no invented date); the professional variant shows its
// honest empty line because the office brief is a working list.
import { nearestFutureMilestone, type ClientMilestone } from "@/lib/clientMilestones";

export function ClientMilestoneCard({ milestones, todayIso }: { milestones: ClientMilestone[]; todayIso?: string }) {
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  const next = nearestFutureMilestone(milestones ?? [], today);
  if (!next) return null;
  return (
    <section aria-label="Your next milestone" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 shadow-sm">
      <h2 className="text-base font-semibold">Your next milestone</h2>
      <p className="mt-1 text-sm text-slate-700">{next.copy}</p>
      <p className="mt-1 text-sm text-slate-600">Counted from your approval date on file: {next.basisDate}.</p>
      <p className="mt-2 text-sm">{next.nextStep}</p>
    </section>
  );
}

export function OfficeMilestonesSection({ milestones, caseLabels, error }: {
  milestones: ClientMilestone[];
  caseLabels?: Record<string, string>;
  error?: string | null;
}) {
  return (
    <section aria-label="Client milestones — next 90 days" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold">Client milestones — next 90 days</h2>
      {error ? (
        <p role="status" className="mt-3 rounded border border-amber-400 bg-amber-50 px-3 py-3 text-sm text-amber-900">{error}</p>
      ) : (milestones ?? []).length === 0 ? (
        <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
          No client milestone falls in the next 90 days from the approval dates on file. No date is guessed.
        </p>
      ) : (
        <ul className="mt-2 space-y-2 text-sm">
          {milestones.map((m) => (
            <li key={`${m.caseId}-${m.kind}-${m.date}`} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <strong>{m.date}</strong>{caseLabels?.[m.caseId] ? ` — ${caseLabels[m.caseId]}` : ""}: {m.copy}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
