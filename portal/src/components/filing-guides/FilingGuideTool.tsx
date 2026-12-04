// Filing Guide tool — the generic USCIS-question tool (Dec 4, 2026).
//
// One component renders ANY guide from src/lib/uscisFilingGuides.ts:
// the questions, the where-to-file box, the unlock note, the warnings,
// the verified fee note, and the USCIS link. Answers are kept in
// local component state only — they are NOT saved, NOT sent anywhere,
// and NOT stored. This is a preparation checklist, not an intake and
// not a filing. It never decides eligibility and never promises an
// outcome (see FILING_GUIDE_DISCLAIMER).
"use client";

import { useMemo, useState } from "react";
import {
  FILING_GUIDE_DISCLAIMER,
  TRANSLATION_NOTE,
  FEE_CONFIRM_NOTE,
  type FilingGuide,
} from "@/lib/uscisFilingGuides";

const STATUS_LABEL: Record<FilingGuide["status"], string> = {
  full: "Full guide — verified against uscis.gov",
  partial: "Partial guide — verify at uscis.gov before filing",
  pending: "Guide coming soon — not built yet",
};

export default function FilingGuideTool({ guide }: { guide: FilingGuide }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const answeredCount = useMemo(
    () =>
      guide.questions.filter(
        (q) => answers[q.id] !== undefined && answers[q.id] !== ""
      ).length,
    [answers, guide.questions]
  );

  function setAnswer(id: string, value: string) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  const methods =
    guide.filingMethods.length === 0
      ? "Not confirmed yet — check the USCIS page linked below."
      : guide.filingMethods
          .map((m) => (m === "online" ? "Online" : "By mail"))
          .join(" or ");

  return (
    <div>
      <p className="mt-2 inline-block rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
        {STATUS_LABEL[guide.status]}
      </p>

      {guide.edition && (
        <p className="mt-3 text-sm text-slate-700">
          <strong>Form edition:</strong> {guide.edition}
          {guide.verifiedDate
            ? ` (verified ${guide.verifiedDate})`
            : ""}
          . Use this edition — USCIS rejects other editions.
        </p>
      )}

      <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700">
        <strong>How to file:</strong> {methods}
      </p>

      <section aria-label="Where to file" className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
        <h2 className="text-base font-semibold">Where to file</h2>
        <p className="mt-1 text-sm text-slate-700">{guide.whereToFile}</p>
        <p className="mt-2 text-sm">
          <a
            href={guide.uscisUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-blue-700 underline"
          >
            Official USCIS page for Form {guide.formCode} →
          </a>
        </p>
      </section>

      <section aria-label="Your rights" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Your rights — the unlock rule</h2>
        <p className="mt-1 text-sm text-slate-700">{guide.unlockNote}</p>
      </section>

      {guide.warnings.length > 0 && (
        <section aria-label="Warnings" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-base font-semibold">Read this first</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
            {guide.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      {guide.status === "pending" ? (
        <section aria-label="Guide pending" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold">This guide is not built yet</h2>
          <p className="mt-1 text-sm text-slate-700">
            The questions for Form {guide.formCode} have not been verified
            against the official USCIS instructions yet. Do not file from
            this page — use the official USCIS page linked above, and check
            back. The full list of built and pending guides is on the{" "}
            <a href="/free-tools/filing-guide" className="font-semibold text-blue-700 underline">
              filing guides index
            </a>
            .
          </p>
        </section>
      ) : (
        <section aria-label="Questions" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold">
            Questions from the USCIS instructions
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {answeredCount} of {guide.questions.length} answered. Your
            answers stay on this page — they are not saved or sent anywhere.
          </p>
          <ol className="mt-3 space-y-4">
            {guide.questions.map((q, idx) => (
              <li key={q.id} className="rounded border border-slate-200 p-3">
                <p className="text-sm font-semibold">
                  {idx + 1}. {q.text}
                  {q.required ? (
                    <span className="ml-1 text-xs font-normal text-red-700">
                      (required)
                    </span>
                  ) : null}
                </p>
                {q.help && (
                  <p className="mt-1 text-xs text-slate-600">{q.help}</p>
                )}
                {q.warning && (
                  <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
                    {q.warning}
                  </p>
                )}
                <div className="mt-2">
                  {q.kind === "yes_no" && (
                    <div className="flex gap-2">
                      {["Yes", "No"].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswer(q.id, opt)}
                          aria-pressed={answers[q.id] === opt}
                          className={
                            answers[q.id] === opt
                              ? "rounded bg-slate-900 px-3 py-1 text-sm font-semibold text-white"
                              : "rounded border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-800"
                          }
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                  {q.kind === "select" && q.options && (
                    <select
                      value={answers[q.id] ?? ""}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-2 text-sm"
                      aria-label={q.text}
                    >
                      <option value="">Choose…</option>
                      {q.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}
                  {q.kind === "date" && (
                    <input
                      type="date"
                      value={answers[q.id] ?? ""}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-2 text-sm"
                      aria-label={q.text}
                    />
                  )}
                  {q.kind === "text" && (
                    <input
                      type="text"
                      value={answers[q.id] ?? ""}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-2 text-sm"
                      aria-label={q.text}
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Government fee" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Government fee</h2>
        <p className="mt-1 text-sm text-slate-700">
          {guide.feeNote ?? FEE_CONFIRM_NOTE}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          The USCIS government fee is separate from any preparation fee —
          never combined into one total.
        </p>
      </section>

      <p className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        {guide.sourceNote}
      </p>
      <p className="mt-2 text-xs text-slate-500">{TRANSLATION_NOTE}</p>
      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {FILING_GUIDE_DISCLAIMER}
      </p>
    </div>
  );
}
