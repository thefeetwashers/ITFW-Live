// PracticeStudioPlayer — the Studio's step-by-step walkthrough
// player (Dec 12, 2026).
//
// Renders one StudioLesson (src/lib/practiceStudio.ts) as a
// sequence of NIPTEI training screens. Design rules, all locked:
//   * The PRACTICE banner renders above EVERY screen, always —
//     it is part of this component's frame, not step data, so no
//     lesson can lose it.
//   * The training screen wears NIPTEI's identity and a training
//     chrome that names itself a training copy. It never shows a
//     browser address bar and never uses USCIS branding, seals,
//     or .gov styling — a client must never be able to mistake
//     this room for the government.
//   * Every field is a disabled input holding an EXAMPLE value.
//     Nothing typed here goes anywhere; there is nothing to type
//     into — rehearsal is reading and understanding, not data
//     entry.
//   * The payment-stop step renders NO input of any kind. Its
//     pay button is a disabled teaching prop that does nothing,
//     on purpose, labelled as such.
//   * The receipt step holds no receipt field of its own: its
//     buttons link OUT to the real receipt field (RECEIPT_ENTRY
//     in the lib — RecordUscisStatusForm on /case-status, and the
//     same field on the client's case in /portal).
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  PAYMENT_STOP_TEXT,
  PRACTICE_BANNER,
  PRACTICE_SUBLINE,
  RECEIPT_ENTRY,
  type StudioLesson,
  type StudioStep,
} from "@/lib/practiceStudio";

const KIND_LABEL: Record<StudioStep["kind"], string> = {
  teach: "Know this",
  screen: "Training screen",
  upload: "Evidence",
  review: "Review",
  sign: "Sign",
  "payment-stop": "Payment — stop point",
  receipt: "Receipt number",
  paper: "Training copy",
  finish: "What happens next",
};

function FieldRow({ label, example, kind }: { label: string; example: string; kind: string }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between gap-2 text-sm font-medium text-slate-800">
        <span>{label}</span>
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
          Example
        </span>
      </span>
      {kind === "long" ? (
        <textarea
          disabled
          value={example}
          rows={2}
          className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700"
        />
      ) : (
        <input
          disabled
          value={example}
          className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700"
        />
      )}
    </label>
  );
}

function StepBody({ step }: { step: StudioStep }) {
  if (step.kind === "payment-stop") {
    return (
      <div>
        <div className="flex items-start gap-4 rounded-lg border-2 border-red-300 bg-red-50 p-4">
          <div
            aria-hidden
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-600 text-sm font-black uppercase text-white"
          >
            Stop
          </div>
          <div>
            <h3 className="text-lg font-bold text-red-900">{step.title}</h3>
            <p className="mt-1 text-sm font-medium text-red-900">{PAYMENT_STOP_TEXT}</p>
          </div>
        </div>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-700">
          {step.teach
            .filter((t) => t !== PAYMENT_STOP_TEXT)
            .map((t, i) => (
              <li key={i}>{t}</li>
            ))}
        </ul>
        <div className="mt-5 rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded bg-slate-300 px-5 py-2 font-semibold text-slate-500"
          >
            Pay the USCIS fee
          </button>
          <p className="mt-2 text-xs text-slate-500">
            Teaching prop only — this button does nothing, on purpose. On the real
            USCIS screen, in your own account, this is where YOU pay with YOUR OWN
            card or bank account.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h3 className="text-lg font-bold text-niptei-navy">{step.title}</h3>
      <p className="mt-1 text-sm italic text-slate-500">{step.screenCaption}</p>

      {step.fields && step.fields.length > 0 && (
        <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          {step.fields.map((f) => (
            <FieldRow key={f.label} label={f.label} example={f.example} kind={f.kind} />
          ))}
        </div>
      )}

      <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-700">
        {step.teach.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>

      {(step.uploadGood || step.uploadBad) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {step.uploadGood && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">
              {step.uploadGood}
            </div>
          )}
          {step.uploadBad && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
              {step.uploadBad}
            </div>
          )}
        </div>
      )}

      {step.mistake && (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="font-bold">Common mistake: </span>
          {step.mistake}
        </div>
      )}

      {step.kind === "receipt" && (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Link
            href={RECEIPT_ENTRY.href}
            className="rounded bg-niptei-blue px-4 py-2 text-center font-semibold text-white"
          >
            {RECEIPT_ENTRY.label}
          </Link>
          <Link
            href={RECEIPT_ENTRY.portalHref}
            className="rounded border border-niptei-blue px-4 py-2 text-center font-semibold text-niptei-blue"
          >
            {RECEIPT_ENTRY.portalLabel}
          </Link>
        </div>
      )}
    </div>
  );
}

export default function PracticeStudioPlayer({ lesson }: { lesson: StudioLesson }) {
  const [index, setIndex] = useState(0);
  const step = lesson.steps[index];
  const total = lesson.steps.length;

  return (
    <div>
      {/* The banner is part of the frame: it renders on every
          step, above every screen, and cannot be paged away. */}
      <div className="rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3">
        <p className="font-black uppercase tracking-wide text-amber-900">{PRACTICE_BANNER}</p>
        <p className="mt-1 text-sm text-amber-900">{PRACTICE_SUBLINE}</p>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
        <span>
          Step {index + 1} of {total} · {KIND_LABEL[step.kind]}
        </span>
        <span>{lesson.shortTitle}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-slate-200" aria-hidden>
        <div
          className="h-full bg-niptei-blue transition-all"
          style={{ width: `${((index + 1) / total) * 100}%` }}
        />
      </div>

      {/* Training screen frame: NIPTEI chrome, self-labelled.
          Deliberately NOT a browser window and NOT a government
          page — no address bar, no seals, no .gov styling. */}
      <section className="mt-4 overflow-hidden rounded-xl border border-slate-300 shadow-sm">
        <div className="flex items-center justify-between bg-niptei-navy px-4 py-2">
          <span className="text-sm font-bold text-white">NIPTEI Practice Filing Studio</span>
          <span className="rounded bg-white/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
            Training screen — not a real website
          </span>
        </div>
        <div className="bg-white p-4 sm:p-6">
          <StepBody step={step} />
        </div>
      </section>

      <div className="mt-5 flex items-center justify-between">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="rounded border border-slate-300 px-4 py-2 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ← Back
        </button>
        <div className="flex gap-1.5" aria-hidden>
          {lesson.steps.map((s, i) => (
            <span
              key={s.id}
              className={`h-2 w-2 rounded-full ${i === index ? "bg-niptei-blue" : "bg-slate-300"}`}
            />
          ))}
        </div>
        {index < total - 1 ? (
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(total - 1, i + 1))}
            className="rounded bg-niptei-blue px-4 py-2 font-semibold text-white"
          >
            Next step →
          </button>
        ) : (
          <Link
            href="/practice-studio"
            className="rounded bg-niptei-blue px-4 py-2 font-semibold text-white"
          >
            Finish — back to the Studio
          </Link>
        )}
      </div>
    </div>
  );
}
