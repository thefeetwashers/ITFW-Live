// Filing Companion panel — one form's walkthrough (Dec 4, 2026).
//
// A presentational client component: it renders the steps the lib
// built (src/lib/filingCompanion.ts) and lets the client tick each
// step off as they do it. The ticks live in the browser only
// (localStorage, per case + form) — they are a checklist for the
// client, never a filing record, and they are never sent to USCIS
// or to the server.
//
// No credential field exists here, anywhere. The only link to USCIS
// is a plain anchor to myaccount.uscis.gov on the sign-in step,
// opened by the client in a new tab — the client signs in
// themselves. This component never calls any USCIS host.
"use client";

import { useEffect, useState } from "react";
import {
  MYUSCIS_URL,
  MYUSCIS_ACCOUNT_LABEL,
  type CompanionFormPlan,
  type CompanionStep,
} from "@/lib/filingCompanion";

function methodBadge(plan: CompanionFormPlan): string {
  if (plan.attorneyOnly) return "Attorney / DOJ only";
  if (plan.filingMethod === "paper") return "Paper — mail to a lockbox";
  if (plan.filingMethod === "online_or_paper")
    return "Online in your myUSCIS account — or on paper";
  return "How to file — not verified yet";
}

function storageKey(caseId: string, formCode: string): string {
  return `filing-companion-v1:${caseId}:${formCode}`;
}

function loadChecked(caseId: string, formCode: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey(caseId, formCode));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map(String).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function StepBlock({
  step,
  checked,
  onToggle,
}: {
  step: CompanionStep;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <li className="rounded border border-slate-200 bg-white p-3">
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-1 h-4 w-4 shrink-0"
          aria-label={`Mark step done: ${step.title}`}
        />
        <span>
          <span
            className={
              checked
                ? "text-sm font-semibold text-slate-500 line-through"
                : "text-sm font-semibold text-slate-900"
            }
          >
            {step.title}
          </span>
          <span className="mt-1 block text-sm text-slate-700">{step.body}</span>
          {step.myuscisLink ? (
            <a
              href={MYUSCIS_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block rounded bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"
            >
              Open {MYUSCIS_ACCOUNT_LABEL} in a new tab — sign in yourself
            </a>
          ) : null}
          {step.bullets && step.bullets.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {step.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          ) : null}
          {step.answers && step.answers.length > 0 ? (
            <dl className="mt-2 space-y-2 rounded bg-slate-50 p-2 text-sm">
              {step.answers.map((answer) => (
                <div key={answer.key}>
                  <dt className="font-semibold text-slate-800">
                    {answer.label}
                  </dt>
                  <dd
                    className={
                      answer.masked
                        ? "text-slate-500 italic"
                        : "text-slate-900"
                    }
                  >
                    {answer.display}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {step.answers && step.answers.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No prepared answers are saved for this form yet. Answer the
              intake questions for this form first, then come back here.
            </p>
          ) : null}
        </span>
      </label>
    </li>
  );
}

export default function FilingCompanionPanel({
  plan,
  caseId,
}: {
  plan: CompanionFormPlan;
  caseId: string;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setChecked(loadChecked(caseId, plan.code));
    setLoaded(true);
  }, [caseId, plan.code]);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(
        storageKey(caseId, plan.code),
        JSON.stringify(checked)
      );
    } catch {
      // A full or blocked store never breaks the walkthrough.
    }
  }, [checked, loaded, caseId, plan.code]);

  const doneCount = plan.steps.filter((s) => checked.includes(s.id)).length;

  return (
    <section
      aria-label={`Filing companion — ${plan.code}`}
      className="rounded-lg border border-slate-300 bg-slate-50 p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">
          {plan.code} — {plan.label}
        </h2>
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
          {methodBadge(plan)}
        </span>
      </div>
      {plan.requirement ? (
        <p className="mt-1 text-xs text-slate-500">
          {plan.requirement === "required"
            ? "Required for this case."
            : plan.requirement === "optional"
              ? "Optional — only if it applies to you and you want it."
              : "Conditional — only if it applies to you."}
        </p>
      ) : null}
      {plan.note ? (
        <p className="mt-1 text-sm text-slate-600">{plan.note}</p>
      ) : null}
      {plan.feeLine ? (
        <p className="mt-1 text-sm text-slate-700">
          Government fee: {plan.feeLine}
        </p>
      ) : null}
      {plan.attorneyOnly ? (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {plan.note}
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-600">
            {doneCount} of {plan.steps.length} steps done
            {doneCount === plan.steps.length && plan.steps.length > 0
              ? " — this form is ready to file."
              : "."}
          </p>
          <ol className="mt-3 space-y-3">
            {plan.steps.map((step) => (
              <StepBlock
                key={step.id}
                step={step}
                checked={checked.includes(step.id)}
                onToggle={() =>
                  setChecked((prev) =>
                    prev.includes(step.id)
                      ? prev.filter((id) => id !== step.id)
                      : [...prev, step.id]
                  )
                }
              />
            ))}
          </ol>
          <button
            type="button"
            onClick={() => setChecked([])}
            className="mt-3 text-sm text-slate-500 underline"
          >
            Reset the ticks for this form
          </button>
        </>
      )}
    </section>
  );
}
