// Missing-Document Autopilot — preparer per-document state panel
// (Dec 10, 2026, founder spec). A read-only view over
// lib/missingDocAutopilot.ts panel rows: for each missing
// document — plain item name, client, state chip (requested /
// sent / opened / uploaded / checked / approved), countdown,
// escalation stage, and the human-call-task indicator once the
// ladder reaches it.
//
// HONESTY RULES (do not weaken):
//   * "Opened" is shown ONLY when the row's channel honestly
//     supports it (row.openedSupported). Email pixels and
//     WhatsApp read receipts are not guaranteed, so for every
//     current channel the step renders "—" — an opened state is
//     never faked.
//   * Props-driven. The dashboard has no live missing-items hook
//     today (MissingItemsTracker is local example state), so with
//     no `rows` prop this panel renders EXAMPLE-labelled demo
//     rows from the lib and says so. Nothing here is presented
//     as a real client.
//   * This panel sends nothing. Sending decisions live in
//     decideAutopilotSend() (lib/missingDocAutopilot.ts).
"use client";

import {
  exampleAutopilotRows,
  type AutopilotPanelRow,
  type AutopilotSlotStatus,
} from "@/lib/missingDocAutopilot";

const STEPS: { key: AutopilotSlotStatus; label: string }[] = [
  { key: "requested", label: "Requested" },
  { key: "sent", label: "Sent" },
  { key: "opened", label: "Opened" },
  { key: "uploaded", label: "Uploaded" },
  { key: "checked", label: "Checked" },
  { key: "approved", label: "Approved" },
];

const STEP_INDEX: Record<AutopilotSlotStatus, number> = {
  requested: 0,
  sent: 1,
  opened: 2,
  uploaded: 3,
  checked: 4,
  approved: 5,
};

const STAGE_LABEL: Record<AutopilotPanelRow["stage"], string> = {
  gentle: "Gentle reminders",
  firmer: "Firmer reminders",
  call_task: "Reminders stopped — human call",
};

function countdownLabel(days: number): string {
  if (days > 1) return `${days} days left`;
  if (days === 1) return "1 day left";
  if (days === 0) return "Due today";
  return `${Math.abs(days)} day(s) past the date`;
}

export default function MissingDocAutopilotPanel({
  rows,
}: {
  /** Live rows when a caller has them; omit for the labelled
   *  EXAMPLE demo rows. */
  rows?: AutopilotPanelRow[];
}) {
  const demo = rows === undefined;
  const data = rows ?? exampleAutopilotRows();

  return (
    <section
      aria-labelledby="missing-doc-autopilot-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="missing-doc-autopilot-heading" className="text-lg font-semibold">
        Missing-Document Autopilot — Per-Document State
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        One row per missing document: what was asked, where it is, how long
        is left, and when reminders hand off to a human call.
        {demo && (
          <span className="font-semibold text-amber-800">
            {" "}
            EXAMPLE data — demo rows only, not real clients. Live rows appear
            here once the dashboard is wired to real missing-item records.
          </span>
        )}
      </p>

      <ul className="mt-3 space-y-2">
        {data.map((row) => {
          const current = STEP_INDEX[row.status];
          return (
            <li
              key={row.id}
              className="rounded border border-slate-200 bg-slate-50 p-3 text-sm"
            >
              <p>
                <strong>{row.plainName}</strong>{" "}
                <span className="text-xs text-slate-500">
                  · {row.clientName}
                  {row.channel ? ` · via ${row.channel}` : " · no channel"}
                  {" "}· due {row.dueDate.slice(0, 10)} ·{" "}
                  {countdownLabel(row.countdownDays)}
                </span>
              </p>
              <div
                className="mt-2 flex flex-wrap items-center gap-1"
                aria-label={`State for ${row.plainName}: ${row.status}`}
              >
                {STEPS.map((step, i) => {
                  if (step.key === "opened" && !row.openedSupported) {
                    // No current channel guarantees an opened signal —
                    // show the honest dash, never a state.
                    return (
                      <span
                        key={step.key}
                        className="rounded border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-400"
                        title="Opened is not reported by this channel — email pixels and WhatsApp read receipts are not guaranteed."
                      >
                        Opened: —
                      </span>
                    );
                  }
                  const reached = i <= current;
                  const isCurrent = i === current;
                  return (
                    <span
                      key={step.key}
                      className={
                        isCurrent
                          ? "rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white"
                          : reached
                            ? "rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-900"
                            : "rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500"
                      }
                    >
                      {step.label}
                    </span>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Escalation: <strong>{STAGE_LABEL[row.stage]}</strong>
                {row.callTask && (
                  <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                    Human call task — {row.callTask.label} (due{" "}
                    {row.callTask.due})
                  </span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">
        Reminders stop the moment a document arrives, when the client opts
        out (STOP), and at the near-date threshold — where a person calls
        instead. Decisions: decideAutopilotSend() in
        lib/missingDocAutopilot.ts. This panel sends nothing.
      </p>
    </section>
  );
}
