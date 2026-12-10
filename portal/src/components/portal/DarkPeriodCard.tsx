// DarkPeriodCard — the "dark period" stage of the client journey
// (Dec 10, 2026 locked journey spine):
//   intake → documents → review → filed → DARK PERIOD → biometrics →
//   interview → decision → NVC / embassy → entry → after-arrival
//   deadlines.
// The dark period is the stretch after a packet is filed when the
// client hears nothing: mailed → delivered → payment cashed →
// receipt issued. This card names those 4 sub-steps so the silence
// has a shape.
//
// HONESTY: no live USCIS / carrier / bank feed is connected, and no
// case data is passed in by default, so every sub-step renders
// "Not started yet" and the card says tracking will appear here once
// the packet is filed. A parent MAY pass real sub-step states (from
// a real case record) via the `darkPeriod` prop — only states passed
// in are shown; nothing is invented here and no dates are guessed.

export type DarkPeriodStepState = "done" | "current" | "upcoming";

export interface DarkPeriodStep {
  id: "mailed" | "delivered" | "payment_cashed" | "receipt_issued";
  state: DarkPeriodStepState;
  /** A real date/note from the case record, shown verbatim. Never
   *  fabricate one — omit it when the record has none. */
  detail?: string;
}

const JOURNEY_STAGES = [
  "Intake",
  "Documents",
  "Review",
  "Filed",
  "Dark period",
  "Biometrics",
  "Interview",
  "Decision",
  "NVC / Embassy",
  "Entry",
  "After-arrival deadlines",
] as const;

const DARK_PERIOD_STEPS: {
  id: DarkPeriodStep["id"];
  label: string;
  what: string;
}[] = [
  {
    id: "mailed",
    label: "Mailed",
    what: "Your packet has been sent to USCIS (or the lockbox). Keep the mailing receipt — it is your proof of the mailing date.",
  },
  {
    id: "delivered",
    label: "Delivered",
    what: "The carrier shows the packet was delivered. Delivery is not acceptance — USCIS still has to open and process it.",
  },
  {
    id: "payment_cashed",
    label: "Payment cashed",
    what: "USCIS has taken the filing fee (check, money order, or card). A cashed payment usually means the packet passed the first intake check.",
  },
  {
    id: "receipt_issued",
    label: "Receipt issued",
    what: "USCIS mails the receipt notice (Form I-797C) with your receipt number. That number is how you check your case status from then on.",
  },
];

const STATE_MARK: Record<DarkPeriodStepState, string> = {
  done: "● Done",
  current: "◐ In progress",
  upcoming: "○ Not started yet",
};

export default function DarkPeriodCard({
  darkPeriod,
}: {
  /** Real sub-step states from the case record, when a parent has
   *  them. Omit for the honest not-filed-yet state. */
  darkPeriod?: DarkPeriodStep[];
}) {
  const stateFor = (id: DarkPeriodStep["id"]): DarkPeriodStep =>
    darkPeriod?.find((s) => s.id === id) ?? { id, state: "upcoming" };
  const anyStarted = (darkPeriod ?? []).some((s) => s.state !== "upcoming");

  return (
    <section
      aria-labelledby="dark-period-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="dark-period-heading" className="text-base font-semibold">
        After filing — the dark period
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Your whole journey: {JOURNEY_STAGES.join(" → ")}. The{" "}
        <strong>dark period</strong> is the quiet stretch right after
        filing, while your packet travels and USCIS opens it. Silence
        during these steps is normal — it does not mean something went
        wrong.
      </p>

      {anyStarted ? (
        <p className="mt-2 text-sm text-slate-600">
          Your dark-period tracking, from your case record:
        </p>
      ) : (
        <p className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Your tracking will appear here once your packet is filed.
          Nothing has been mailed for this case yet, so no step below
          has started — no dates are guessed for you.
        </p>
      )}

      <ol className="mt-3 space-y-2">
        {DARK_PERIOD_STEPS.map((step, i) => {
          const s = stateFor(step.id);
          return (
            <li
              key={step.id}
              className={`rounded border p-3 text-sm ${
                s.state === "done"
                  ? "border-green-400 bg-green-50"
                  : s.state === "current"
                    ? "border-amber-400 bg-amber-50"
                    : "border-slate-200 bg-slate-50"
              }`}
            >
              <p className="font-medium">
                {i + 1}. {step.label}{" "}
                <span className="text-xs font-semibold text-slate-500">
                  ({STATE_MARK[s.state]})
                </span>
              </p>
              <p className="mt-1 text-slate-700">{step.what}</p>
              {s.detail && (
                <p className="mt-1 text-xs text-slate-600">{s.detail}</p>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-slate-500">
        When the receipt notice arrives, keep it safe — the receipt
        number on it unlocks the USCIS case-status check, and the
        biometrics appointment letter follows after it.
      </p>
    </section>
  );
}
