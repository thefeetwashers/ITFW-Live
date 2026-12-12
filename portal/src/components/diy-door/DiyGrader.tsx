"use client";

// DiyGrader — the Honest Difficulty Grader, rendered on the DIY
// Confidence Door (/do-it-yourself).
//
// Answers live in this component's state and NOWHERE else: no
// fetch, no storage, no analytics. When the visitor leaves the
// page, the answers leave with them. The page says so, in plain
// words, above the first question.
//
// The engine is src/lib/diyGrader.ts — every rule there traces to
// a verified fact elsewhere in this repo. This component only
// asks, collects, and renders the grade with its doors:
//   GREEN  → the free practice lesson + the DIY offer, no pressure
//   YELLOW → DIY fully open + Review recommended as a safety net
//   RED    → attorney / DOJ door first; DIY stays open (a warning,
//            not a lock — the unlock rule)
// I-589 (protected lane) shows the safety block BEFORE the first
// question and again at the top of its result: safety first,
// attorney / DOJ door first.

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  FORM_GRADERS,
  GRADE_HEADLINES,
  gradeAnswers,
  type FormGrader,
  type GraderAnswer,
} from "@/lib/diyGrader";
import { getStudioLesson } from "@/lib/practiceStudio";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";

const DIY_DOLLARS = Math.round((LOCKED_PRICE_BY_KEY["diy_form"]?.amountCents ?? 2500) / 100);
const REVIEW_DOLLARS = Math.round((LOCKED_PRICE_BY_KEY["review_form"]?.amountCents ?? 15000) / 100);

function AttorneyDoors({ formCode }: { formCode: string }) {
  return (
    <div className="space-y-2">
      <Link
        href="/professionals?role=attorney"
        className="block rounded-lg border-2 border-red-700 bg-red-700 px-4 py-3 font-semibold text-white"
      >
        Find a licensed immigration attorney →
      </Link>
      <Link
        href="/professionals?role=nonprofit"
        className="block rounded-lg border-2 border-red-700 bg-white px-4 py-3 font-semibold text-red-800"
      >
        Find a DOJ-accredited nonprofit — free or low-cost legal help →
      </Link>
      <Link
        href="/book"
        className="block rounded-lg border border-slate-300 bg-white px-4 py-3 font-semibold text-niptei-navy"
      >
        Or take the free 15-minute call first — help choosing, never a gate →
      </Link>
      <p className="text-sm text-slate-600">
        Form {formCode} stays open to file yourself — the DIY door below is not
        locked. This grade is a warning, not a lock: the danger named above is
        real, and an attorney or DOJ-accredited representative is the door we
        would take first.
      </p>
    </div>
  );
}

function SafetyBlock() {
  return (
    <div className="rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3">
      <p className="font-bold text-amber-900">Safety first — before any form.</p>
      <p className="mt-1 text-sm text-amber-900">
        If you are unsafe at home, or your case involves abuse, trafficking, or
        being the victim of a crime, stop here: safety information on this
        platform is always free and never gated, and VAWA, T, and U cases are
        confidential by law.{" "}
        <Link href="/safety" className="font-semibold underline">
          Read the safety page →
        </Link>{" "}
        An attorney or DOJ-accredited representative should lead a case like
        yours —{" "}
        <Link href="/professionals?role=attorney" className="font-semibold underline">
          find one here
        </Link>
        .
      </p>
    </div>
  );
}

function GraderInner() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("form") ?? "";
  const [formCode, setFormCode] = useState<string>(
    FORM_GRADERS.some((g) => g.formCode === initialCode) ? initialCode : "",
  );
  const [answers, setAnswers] = useState<Record<string, GraderAnswer>>({});
  const [submitted, setSubmitted] = useState(false);

  const form: FormGrader | null = useMemo(
    () => FORM_GRADERS.find((g) => g.formCode === formCode) ?? null,
    [formCode],
  );

  const allAnswered =
    form !== null && form.questions.every((q) => answers[q.id] !== undefined);
  const result = form && submitted ? gradeAnswers(form, answers) : null;

  function pickForm(code: string) {
    setFormCode(code);
    setAnswers({});
    setSubmitted(false);
  }

  function answer(id: string, value: GraderAnswer) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setSubmitted(false);
  }

  return (
    <div>
      <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        <strong>Your answers stay on this page.</strong> Nothing you answer here
        is saved, sent, or stored — not on our servers, not anywhere. Close the
        page and they are gone. This grader judges how hard a form is to file
        safely by yourself. It does <strong>not</strong> decide whether you
        qualify for anything — only USCIS decides that, and an attorney can
        advise you about your case.
      </p>

      <div className="mt-5">
        <label htmlFor="grader-form" className="text-sm font-semibold text-niptei-navy">
          1 · Pick your form
        </label>
        <select
          id="grader-form"
          value={formCode}
          onChange={(e) => pickForm(e.target.value)}
          className="mt-1 block w-full rounded border border-slate-300 bg-white px-3 py-2"
        >
          <option value="">Choose a form…</option>
          {FORM_GRADERS.map((g) => (
            <option key={g.formCode} value={g.formCode}>
              Form {g.formCode} — {g.formName}
            </option>
          ))}
        </select>
      </div>

      {form && (
        <div className="mt-6">
          {form.protectedLane && <SafetyBlock />}
          {form.baselineNote && (
            <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {form.baselineNote}
            </p>
          )}
          <p className="text-sm font-semibold text-niptei-navy">
            2 · Answer honestly — there are no wrong answers, only useful ones
          </p>
          <div className="mt-3 space-y-4">
            {form.questions.map((q) => (
              <fieldset key={q.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <legend className="px-1 text-sm font-medium text-slate-800">{q.text}</legend>
                <div className="mt-2 flex gap-2">
                  {(["yes", "no"] as GraderAnswer[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => answer(q.id, v)}
                      aria-pressed={answers[q.id] === v}
                      className={
                        answers[q.id] === v
                          ? "rounded bg-niptei-navy px-4 py-1.5 text-sm font-semibold text-white"
                          : "rounded border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-700"
                      }
                    >
                      {v === "yes" ? "Yes" : "No"}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="button"
            disabled={!allAnswered}
            onClick={() => setSubmitted(true)}
            className="mt-5 rounded bg-niptei-navy px-5 py-2.5 font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {allAnswered ? "See my honest grade" : "Answer every question to see your grade"}
          </button>

          {result && (
            <section
              aria-live="polite"
              className={
                result.grade === "red"
                  ? "mt-6 rounded-lg border-2 border-red-600 bg-red-50 p-5"
                  : result.grade === "yellow"
                    ? "mt-6 rounded-lg border-2 border-amber-400 bg-amber-50 p-5"
                    : "mt-6 rounded-lg border-2 border-emerald-600 bg-emerald-50 p-5"
              }
            >
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Form {form.formCode} — your grade
              </p>
              <h3 className="mt-1 text-2xl font-bold text-niptei-navy">
                {GRADE_HEADLINES[result.grade]}
              </h3>

              {form.protectedLane && (
                <div className="mt-4">
                  <SafetyBlock />
                </div>
              )}

              {result.dangers.map((q) => (
                <div key={q.id} className="mt-4 rounded border border-red-300 bg-white px-4 py-3">
                  <p className="font-bold text-red-800">{q.headline}</p>
                  <p className="mt-1 text-sm text-slate-700">{q.explanation}</p>
                </div>
              ))}
              {result.traps.map((q) => (
                <div key={q.id} className="mt-4 rounded border border-amber-300 bg-white px-4 py-3">
                  <p className="font-bold text-amber-900">{q.headline}</p>
                  <p className="mt-1 text-sm text-slate-700">{q.explanation}</p>
                </div>
              ))}

              {result.grade === "green" && form.greenNote && (
                <p className="mt-4 text-sm text-slate-700">{form.greenNote}</p>
              )}
              {form.standingNotes.map((note) => (
                <p key={note.slice(0, 32)} className="mt-3 text-sm text-slate-700">
                  {note}
                </p>
              ))}

              <div className="mt-5 space-y-2">
                {result.grade === "red" && <AttorneyDoors formCode={form.formCode} />}
                {result.grade !== "red" && (
                  <>
                    {form.practiceLessonIds.map((id) => {
                      const lesson = getStudioLesson(id);
                      if (!lesson) return null;
                      return (
                        <Link
                          key={id}
                          href={`/practice-studio/${id}`}
                          className="block rounded-lg border-2 border-emerald-700 bg-emerald-700 px-4 py-3 font-semibold text-white"
                        >
                          Start the free practice lesson — Form {form.formCode},{" "}
                          {lesson.track === "paper" ? "on paper" : "online"} →
                        </Link>
                      );
                    })}
                    <Link
                      href={`/diy?form=${form.formCode}`}
                      className="block rounded-lg border-2 border-niptei-navy bg-white px-4 py-3 font-semibold text-niptei-navy"
                    >
                      File it yourself with the guided DIY — ${DIY_DOLLARS} for this form →
                    </Link>
                    <Link
                      href={`/forms/${form.formCode}`}
                      className="block rounded-lg border border-slate-300 bg-white px-4 py-3 font-semibold text-niptei-navy"
                    >
                      See Form {form.formCode} — the checklist, the fees, and every way to file →
                    </Link>
                  </>
                )}
                {result.grade === "yellow" && (
                  <p className="rounded border border-amber-300 bg-white px-4 py-3 text-sm text-slate-700">
                    <strong>Our honest recommendation:</strong> file it yourself —
                    and add the <strong>${REVIEW_DOLLARS} Review</strong> before you
                    mail. A human checks your finished packet against the trap
                    named above. DIY alone stays fully open; the Review is a
                    safety net, not a requirement.{" "}
                    <Link href={`/forms/${form.formCode}`} className="font-semibold text-blue-700 underline">
                      Add it from the Form {form.formCode} page →
                    </Link>
                  </p>
                )}
                {result.grade === "red" && (
                  <Link
                    href={`/diy?form=${form.formCode}`}
                    className="block rounded-lg border border-slate-300 bg-white px-4 py-3 font-semibold text-niptei-navy"
                  >
                    The DIY door for Form {form.formCode} — open, with the warning above →
                  </Link>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function DiyGrader() {
  return (
    <Suspense
      fallback={<p className="text-sm text-slate-600">Loading the grader…</p>}
    >
      <GraderInner />
    </Suspense>
  );
}
