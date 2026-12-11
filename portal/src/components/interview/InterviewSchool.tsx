// Interview School — the practice experience for /interview-prep.
//
// "use client" component. Its ONLY data source is the payload served
// by GET /api/interview-prep AFTER the server-side paid-access check.
// This file deliberately does NOT import src/lib/interviewSchool.ts or
// src/lib/civicsBanks.ts: those modules hold question-bank data, and
// bundling them here would leak paid content into the public page
// bundle (the same rule the page has always followed for
// src/lib/interviewPrep.ts — type-only imports from it are erased at
// compile time and are safe). The civics test cutoff and pass rules
// arrive in the payload; the small which-test comparison below uses
// the payload's cutoff value.
//
// HONESTY RULES (locked, do not weaken):
//   * Everything here is PRACTICE / EDUCATION. Prep teaches truthful
//     answers, consistent with what the client filed. It never
//     promises approval — only USCIS (or the consulate) decides.
//   * No fake videos: a lesson whose status is "recording" shows the
//     honest line from the payload and NO video element / iframe. A
//     video renders only when a real videoUrl exists.
//   * No simulated USCIS data: mock runs are scored by
//     POST /api/interview-simulator against the real banks, and the
//     result is labelled practice-only.
//   * Read-aloud uses the browser's built-in speechSynthesis with
//     SPEECH_LANG_TAG from src/lib/readAloud.ts. Haitian Creole has no
//     standard voice on ordinary devices — when HT is chosen, the
//     lib's own fallback note is shown, never a claim of a Kreyòl
//     voice.
"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  NO_KREYOL_VOICE_NOTE,
  SPEECH_LANG_TAG,
} from "@/lib/readAloud";
import type { LanguageCode } from "@/lib/i18n";
import type {
  InterviewBank,
  InterviewQuestion,
  VideoScript,
  WhatToBringGuide,
} from "@/lib/interviewPrep";

// ---------------------------------------------------------------------------
// Payload shape (mirrors the contracts for civicsBanks / interviewSchool)
// ---------------------------------------------------------------------------

export interface CivicsQuestionShape {
  n: number;
  section: string;
  question: string;
  answers: string[];
  sixtyFiveTwenty: boolean;
  variesNote?: string;
}

export interface VocabGroup {
  group: string;
  words: string[];
}

export interface InterviewTrackVideoLesson {
  id: string;
  trackId: string;
  order: number;
  title: string;
  status: "recording" | "available";
  videoUrl?: string;
}

export interface InterviewTrack {
  id: "green-card" | "n400" | "consular" | "k1" | "asylum";
  title: string;
  shortLabel: string;
  howItWorks: { heading: string; body: string }[];
  officerFocus: string[];
  bankIds: string[];
  bringGuide: WhatToBringGuide;
  afterInterview: { heading: string; body: string }[];
  videoLessons: InterviewTrackVideoLesson[];
}

export interface InterviewSchoolPayload {
  banks: InterviewBank[];
  whatToBring: WhatToBringGuide[];
  conduct: { heading: string; points: string[] };
  whatOfficerLooksFor: { heading: string; points: string[] };
  delayDenialReasons: {
    heading: string;
    intro: string;
    reasons: { reason: string; whatItMeans: string; whatToDo: string }[];
  };
  videoScripts: VideoScript[];
  counts: { total: number; officialCivics: number; practice: number };
  noGuaranteeNotice: string;
  tracks?: InterviewTrack[];
  extraBanks?: { k1: InterviewQuestion[]; asylum: InterviewQuestion[] };
  civics?: {
    test2008: CivicsQuestionShape[];
    test2025: CivicsQuestionShape[];
    cutoff: string;
    passRules: {
      test2008: { asked: number; pass: number };
      test2025: { asked: number; pass: number };
      sixtyFiveTwenty: { asked: number; pass: number };
    };
    readingVocabulary: VocabGroup[];
    writingVocabulary: VocabGroup[];
  };
  videoLessonsHonestLine?: string | null;
}

const USCIS_STUDY_URL =
  "https://www.uscis.gov/citizenship/find-study-materials-and-resources/study-for-the-test";

const CIVICS_SOURCE = {
  label: "USCIS — official civics questions",
  url: USCIS_STUDY_URL,
  basedOn: "USCIS official civics study list (M-1778 / 100 questions)",
};

const FALLBACK_VIDEO_LINE =
  "This video lesson is being recorded — no video is available yet. The written lesson below is the full lesson for now.";

type ListenLang = "en" | "es" | "ht";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

function speakQuestion(text: string, lang: ListenLang) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SPEECH_LANG_TAG[lang as LanguageCode];
  synth.speak(utterance);
}

/** Which civics test applies, from the N-400 filing date and the
 *  payload cutoff (2025-10-20): filed BEFORE the cutoff → 2008 test;
 *  filed ON OR AFTER it → 2025 test; no date → unknown. Mirrors
 *  whichCivicsTest() in src/lib/civicsBanks.ts, computed here from the
 *  payload so no bank data is bundled into the page. */
function whichTestForFilingDate(
  filedOn: string,
  cutoff: string
): "2008" | "2025" | "unknown" {
  if (!filedOn) return "unknown";
  return filedOn < cutoff ? "2008" : "2025";
}

function civicsToPracticeQuestions(
  list: CivicsQuestionShape[],
  bankId: string
): InterviewQuestion[] {
  return list.map((q) => ({
    id: `${bankId}-q${q.n}`,
    bankId,
    kind: "official_civics" as const,
    question: q.question,
    answer: q.answers.length > 0 ? q.answers.join("; ") : (q.variesNote ?? ""),
    source: CIVICS_SOURCE,
  }));
}

// ---------------------------------------------------------------------------
// Listen button
// ---------------------------------------------------------------------------

function ListenButton({
  text,
  lang,
}: {
  text: string;
  lang: ListenLang;
}) {
  const supported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={() => speakQuestion(text, lang)}
      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
    >
      Listen
    </button>
  );
}

// ---------------------------------------------------------------------------
// One-at-a-time self-marked practice
// ---------------------------------------------------------------------------

function PracticeRunner({
  title,
  intro,
  questions,
  lang,
  mockBankId,
  trackId,
  caseId,
}: {
  title: string;
  intro?: string;
  questions: InterviewQuestion[];
  lang: ListenLang;
  mockBankId?: string;
  trackId?: string;
  caseId?: string | null;
}) {
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [marks, setMarks] = useState<Record<string, "knew" | "learning">>({});
  const finished = index >= questions.length;
  const current = finished ? null : questions[index];
  const knewCount = Object.values(marks).filter((m) => m === "knew").length;

  function mark(kind: "knew" | "learning") {
    if (!current) return;
    setMarks((prev) => ({ ...prev, [current.id]: kind }));
    setShowAnswer(false);
    setIndex((i) => i + 1);
  }

  function restart() {
    setIndex(0);
    setShowAnswer(false);
    setMarks({});
  }

  if (questions.length === 0) return null;

  return (
    <div className="mt-4 rounded border border-slate-200 p-3">
      <h4 className="text-sm font-semibold">{title}</h4>
      {intro && <p className="mt-1 text-sm text-slate-600">{intro}</p>}
      {!finished && current ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-slate-500">
            Question {index + 1} of {questions.length} — practice only, not
            the real interview
          </p>
          <p className="mt-2 text-sm font-medium">
            {current.question}{" "}
            <span
              className={`ml-1 inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${
                current.kind === "official_civics"
                  ? "bg-green-100 text-green-900"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              {current.kind === "official_civics"
                ? "Official USCIS civics question"
                : "Practice question — not official"}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <ListenButton text={current.question} lang={lang} />
            {!showAnswer ? (
              <button
                type="button"
                onClick={() => setShowAnswer(true)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Show answer
              </button>
            ) : null}
          </div>
          {showAnswer && (
            <div className="mt-2 rounded bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {current.answer && (
                <p>
                  <span className="font-semibold">Answer: </span>
                  {current.answer}
                </p>
              )}
              {current.answerNote && <p className="mt-1">{current.answerNote}</p>}
              {!current.answer && !current.answerNote && (
                <p>
                  There is no fixed answer — the officer wants YOUR true
                  answer, consistent with your application and your
                  documents.
                </p>
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => mark("knew")}
              className="rounded bg-green-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-800"
            >
              I knew it
            </button>
            <button
              type="button"
              onClick={() => mark("learning")}
              className="rounded bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700"
            >
              Still learning
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Source:{" "}
            <a
              href={current.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 underline"
            >
              {current.source.label}
            </a>{" "}
            — {current.source.basedOn}
          </p>
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-sm text-slate-700">
            Bank finished — you marked {knewCount} of {questions.length} as
            “I knew it” and {questions.length - knewCount} as “Still
            learning”. This is self-marked practice only; it is not a
            score and it does not predict your real interview.
          </p>
          <button
            type="button"
            onClick={restart}
            className="mt-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Practice this bank again
          </button>
          {mockBankId && (
            <MockRun bankId={mockBankId} trackId={trackId} caseId={caseId} />
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Timed mock run — GET a plan, answer against the clock, POST for a score
// ---------------------------------------------------------------------------

interface MockPlanQuestion {
  id: string;
  kind: string;
  question: string;
  timeLimitSeconds: number;
}
interface MockPlan {
  runLength: number;
  questions: MockPlanQuestion[];
  beforeYouStart: string;
  practiceLabel: string;
  noPredictionNotice: string;
}
interface MockResult {
  totalQuestions: number;
  answeredCount: number;
  civicsCorrect?: number;
  civicsOutOf?: number;
  bandPlainEnglish: string;
  whatToImprove: string[];
  practiceLabel: string;
  noPredictionNotice: string;
}

function MockRun({
  bankId,
  trackId,
  caseId,
}: {
  bankId: string;
  trackId?: string;
  caseId?: string | null;
}) {
  const [phase, setPhase] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | {
        kind: "running";
        plan: MockPlan;
        index: number;
        answers: {
          questionId: string;
          answerText: string;
          secondsTaken: number;
          matchesApplication?: boolean;
          namedSupportingDocument?: boolean;
        }[];
        startedAt: number;
      }
    | { kind: "scoring"; plan: MockPlan }
    | { kind: "done"; result: MockResult; recorded: boolean }
  >({ kind: "idle" });
  const [draft, setDraft] = useState("");
  const [matches, setMatches] = useState(false);
  const [namedDoc, setNamedDoc] = useState(false);

  async function start() {
    setPhase({ kind: "loading" });
    const token = await authToken();
    if (!token) {
      setPhase({ kind: "error", message: "Sign in first to run a timed mock." });
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch(
        apiUrl(`/api/interview-simulator?bank=${encodeURIComponent(bankId)}&date=${today}`),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const body = (await res.json().catch(() => ({}))) as {
        plan?: MockPlan;
        error?: string;
      };
      if (!res.ok || !body.plan) {
        setPhase({
          kind: "error",
          message: body.error ?? `Could not start the mock run (${res.status}).`,
        });
        return;
      }
      setDraft("");
      setMatches(false);
      setNamedDoc(false);
      setPhase({
        kind: "running",
        plan: body.plan,
        index: 0,
        answers: [],
        startedAt: Date.now(),
      });
    } catch {
      setPhase({ kind: "error", message: "Could not reach the mock-run service." });
    }
  }

  async function next() {
    if (phase.kind !== "running") return;
    const q = phase.plan.questions[phase.index];
    const secondsTaken = Math.max(
      1,
      Math.round((Date.now() - phase.startedAt) / 1000)
    );
    const answers = [
      ...phase.answers,
      {
        questionId: q.id,
        answerText: draft,
        secondsTaken,
        ...(q.kind === "practice"
          ? { matchesApplication: matches, namedSupportingDocument: namedDoc }
          : {}),
      },
    ];
    setDraft("");
    setMatches(false);
    setNamedDoc(false);
    if (phase.index + 1 < phase.plan.questions.length) {
      setPhase({ ...phase, index: phase.index + 1, answers, startedAt: Date.now() });
      return;
    }
    // Score it.
    setPhase({ kind: "scoring", plan: phase.plan });
    const token = await authToken();
    if (!token) {
      setPhase({ kind: "error", message: "Sign in first to score the mock run." });
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/interview-simulator"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          bankId,
          trackId: trackId ?? undefined,
          caseId: caseId ?? undefined,
          mode: "timed_mock",
          answers,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        result?: MockResult;
        recorded?: boolean;
        error?: string;
      };
      if (!res.ok || !body.result) {
        setPhase({
          kind: "error",
          message: body.error ?? `Could not score the mock run (${res.status}).`,
        });
        return;
      }
      setPhase({ kind: "done", result: body.result, recorded: body.recorded === true });
    } catch {
      setPhase({ kind: "error", message: "Could not reach the scoring service." });
    }
  }

  return (
    <div className="mt-4 rounded border border-blue-200 bg-blue-50 p-3">
      <h5 className="text-sm font-semibold">Score a timed mock run</h5>
      <p className="mt-1 text-sm text-slate-600">
        A short timed run from this bank, scored by the practice
        simulator. PRACTICE ONLY — it does not predict your real
        interview.
      </p>
      {phase.kind === "idle" && (
        <button
          type="button"
          onClick={() => void start()}
          className="mt-2 rounded bg-blue-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Start timed mock run
        </button>
      )}
      {phase.kind === "loading" && (
        <p className="mt-2 text-sm text-slate-600">Preparing your run…</p>
      )}
      {phase.kind === "error" && (
        <div className="mt-2">
          <p className="text-sm text-red-800">{phase.message}</p>
          <button
            type="button"
            onClick={() => void start()}
            className="mt-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
          >
            Try again
          </button>
        </div>
      )}
      {phase.kind === "running" && (
        <div className="mt-2">
          <p className="text-xs font-medium text-slate-500">
            {phase.plan.practiceLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Question {phase.index + 1} of {phase.plan.questions.length} —
            time limit {phase.plan.questions[phase.index].timeLimitSeconds}{" "}
            seconds per question
          </p>
          <p className="mt-2 text-sm font-medium">
            {phase.plan.questions[phase.index].question}
          </p>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            className="mt-2 w-full rounded border border-slate-300 px-2 py-1 text-sm"
            placeholder="Type your answer in your own words…"
          />
          {phase.plan.questions[phase.index].kind === "practice" && (
            <div className="mt-2 space-y-1 text-sm text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={matches}
                  onChange={(e) => setMatches(e.target.checked)}
                />
                My answer matched what is on my application
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={namedDoc}
                  onChange={(e) => setNamedDoc(e.target.checked)}
                />
                I named (or could show) the document that backs this answer
              </label>
            </div>
          )}
          <button
            type="button"
            onClick={() => void next()}
            className="mt-2 rounded bg-blue-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {phase.index + 1 < phase.plan.questions.length
              ? "Next question"
              : "Finish and score my run"}
          </button>
        </div>
      )}
      {phase.kind === "scoring" && (
        <p className="mt-2 text-sm text-slate-600">Scoring your practice run…</p>
      )}
      {phase.kind === "done" && (
        <div className="mt-2 text-sm text-slate-700">
          <p className="font-semibold">{phase.result.bandPlainEnglish}</p>
          <p className="mt-1">
            Answered {phase.result.answeredCount} of{" "}
            {phase.result.totalQuestions} questions.
            {phase.result.civicsCorrect !== undefined && (
              <>
                {" "}
                Civics: {phase.result.civicsCorrect} correct of{" "}
                {phase.result.civicsOutOf}.
              </>
            )}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {phase.result.whatToImprove.map((point) => (
              <li key={point.slice(0, 48)}>{point}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            {phase.result.noPredictionNotice}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {phase.recorded
              ? "This practice run was saved to your account record."
              : "This practice run could not be saved to your account record — the score above is still yours to use."}
          </p>
          <button
            type="button"
            onClick={() => void start()}
            className="mt-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700"
          >
            Run it again
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// What-to-bring checklist (platform pattern: check-first line, items, source)
// ---------------------------------------------------------------------------

function BringGuide({ guide }: { guide: WhatToBringGuide }) {
  if (!guide) return null;
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">
        What to bring — {guide.interviewType}
      </h4>
      <p className="mt-1 text-sm font-medium text-amber-800">{guide.checkFirst}</p>
      <ul className="mt-2 space-y-2">
        {guide.items.map((item) => (
          <li key={item.item} className="flex gap-2 text-sm">
            <input type="checkbox" className="mt-1" aria-label={item.item} />
            <span>
              <span className="font-medium">{item.item}</span> — {item.why}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-slate-500">
        Source:{" "}
        <a
          href={guide.source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline"
        >
          {guide.source.label}
        </a>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// N-400 civics: which test, full-bank practice, 65/20, reading/writing vocab
// ---------------------------------------------------------------------------

function VocabCards({ title, groups }: { title: string; groups: VocabGroup[] }) {
  if (!groups || groups.length === 0) return null;
  return (
    <div className="mt-4">
      <h5 className="text-sm font-semibold">{title}</h5>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.group} className="rounded border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {g.group}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {g.words.map((w) => (
                <span
                  key={w}
                  className="rounded bg-slate-100 px-2 py-0.5 text-sm text-slate-800"
                >
                  {w}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CivicsSection({
  civics,
  lang,
  trackId,
  caseId,
}: {
  civics: NonNullable<InterviewSchoolPayload["civics"]>;
  lang: ListenLang;
  trackId?: string;
  caseId?: string | null;
}) {
  const [filedOn, setFiledOn] = useState("");
  const [selectedTest, setSelectedTest] = useState<"2008" | "2025">("2008");
  const [sixtyFiveTwenty, setSixtyFiveTwenty] = useState(false);
  const which = whichTestForFilingDate(filedOn, civics.cutoff);

  useEffect(() => {
    if (which !== "unknown") setSelectedTest(which);
  }, [which]);

  const bankId = `civics-${selectedTest}${sixtyFiveTwenty ? "-6520" : ""}`;
  const fullList = selectedTest === "2008" ? civics.test2008 : civics.test2025;
  const pool = sixtyFiveTwenty
    ? fullList.filter((q) => q.sixtyFiveTwenty)
    : fullList;
  const questions = useMemo(
    () => civicsToPracticeQuestions(pool, bankId),
    [pool, bankId]
  );
  const rules = sixtyFiveTwenty
    ? civics.passRules.sixtyFiveTwenty
    : selectedTest === "2008"
      ? civics.passRules.test2008
      : civics.passRules.test2025;

  return (
    <div className="mt-6 rounded border border-slate-200 p-3">
      <h4 className="text-sm font-semibold">Civics test — which test will YOU take?</h4>
      <p className="mt-1 text-sm text-slate-600">
        The civics test changed on October 20, 2025. Which test you take
        depends on the date you filed your N-400 — not on your interview
        date.
      </p>
      <label className="mt-3 block text-sm font-medium">
        The date you filed (or will file) your N-400
        <input
          type="date"
          value={filedOn}
          onChange={(e) => setFiledOn(e.target.value)}
          className="ml-2 rounded border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      {which === "unknown" && (
        <p className="mt-2 text-sm text-slate-700">
          Enter your filing date to see your test. Filed before October
          20, 2025 → the 2008 test. Filed on or after October 20, 2025 →
          the 2025 test.
        </p>
      )}
      {which === "2008" && (
        <p className="mt-2 rounded bg-green-50 px-3 py-2 text-sm text-green-900">
          You take the <strong>2008 test</strong>: 100 possible questions,
          the officer asks 10, and 6 correct passes. Study the full list
          of 100 — the officer draws from all of them.
        </p>
      )}
      {which === "2025" && (
        <p className="mt-2 rounded bg-green-50 px-3 py-2 text-sm text-green-900">
          You take the <strong>2025 test</strong>: 128 possible questions,
          the officer asks 20, and 12 correct passes. Study the full list
          of 128 — the officer draws from all of them.
        </p>
      )}
      <p className="mt-2 text-sm text-slate-600">
        Official study materials:{" "}
        <a
          href={USCIS_STUDY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-blue-700 underline"
        >
          USCIS — Study for the Test
        </a>
        . The cutoff is October 20, 2025 ({civics.cutoff}).
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedTest("2008")}
          className={`rounded px-3 py-1.5 text-sm font-semibold ${
            selectedTest === "2008"
              ? "bg-blue-700 text-white"
              : "border border-slate-300 bg-white text-slate-700"
          }`}
        >
          Practice the 2008 bank (100 questions)
        </button>
        <button
          type="button"
          onClick={() => setSelectedTest("2025")}
          className={`rounded px-3 py-1.5 text-sm font-semibold ${
            selectedTest === "2025"
              ? "bg-blue-700 text-white"
              : "border border-slate-300 bg-white text-slate-700"
          }`}
        >
          Practice the 2025 bank (128 questions)
        </button>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={sixtyFiveTwenty}
            onChange={(e) => setSixtyFiveTwenty(e.target.checked)}
          />
          65/20 study list only (age 65+ with 20+ years as a permanent
          resident — the officer asks 10, 6 correct passes)
        </label>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        This practice bank asks from {pool.length} questions. In a timed
        mock run the simulator asks {rules.asked} and {rules.pass} correct
        reaches the real test&apos;s pass mark — practice only, not a
        prediction.
      </p>

      <PracticeRunner
        key={bankId}
        title={`Civics practice — ${selectedTest} test${sixtyFiveTwenty ? " (65/20 list)" : ""}`}
        questions={questions}
        lang={lang}
        mockBankId={bankId}
        trackId={trackId}
        caseId={caseId}
      />

      <VocabCards title="Reading test — vocabulary to study" groups={civics.readingVocabulary} />
      <VocabCards title="Writing test — vocabulary to study" groups={civics.writingVocabulary} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function InterviewSchool({
  payload,
}: {
  payload: InterviewSchoolPayload;
}) {
  const tracks = payload.tracks ?? [];
  const [activeTrackId, setActiveTrackId] = useState<string>(
    tracks[0]?.id ?? ""
  );
  const [lang, setLang] = useState<ListenLang>("en");
  const [caseId, setCaseId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const c = new URLSearchParams(window.location.search).get("case");
      setCaseId(c && c.trim() ? c : null);
    }
  }, []);

  const activeTrack =
    tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null;
  const honestLine = payload.videoLessonsHonestLine ?? FALLBACK_VIDEO_LINE;

  function practiceBanksForTrack(track: InterviewTrack) {
    const out: { id: string; title: string; intro?: string; questions: InterviewQuestion[] }[] = [];
    for (const bankId of track.bankIds) {
      if (bankId.startsWith("civics-")) continue; // handled by CivicsSection
      const bank = payload.banks.find((b) => b.id === bankId);
      if (bank) {
        out.push({ id: bank.id, title: bank.title, intro: bank.intro, questions: bank.questions });
        continue;
      }
      if (bankId === "k1" && payload.extraBanks?.k1?.length) {
        out.push({
          id: "k1",
          title: "K-1 Fiancé(e) Interview — practice questions",
          intro:
            "Practice questions written by the platform from the topics the consulate checks for a K-1 case. They are NOT official questions. Answer truthfully — and never rehearse a story together.",
          questions: payload.extraBanks.k1,
        });
        continue;
      }
      if (bankId === "asylum" && payload.extraBanks?.asylum?.length) {
        out.push({
          id: "asylum",
          title: "Asylum Interview — practice questions",
          intro:
            "Practice questions written by the platform from the topics an asylum officer checks. They are NOT official questions. This is education only — your true, detailed account is what matters, and an attorney or DOJ-accredited representative can help you prepare it.",
          questions: payload.extraBanks.asylum,
        });
      }
    }
    return out;
  }

  return (
    <div className="space-y-8">
      <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {payload.noGuaranteeNotice}
      </p>
      <p className="text-sm text-slate-600">
        {payload.counts.total} questions in the original banks —{" "}
        {payload.counts.officialCivics} official USCIS civics questions and{" "}
        {payload.counts.practice} practice questions written by the
        platform. Every question cites its uscis.gov source below it.
        Interview School is PRACTICE and education: the right answer is
        always your true answer, consistent with what you filed.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-slate-700">Listen language:</span>
        {(["en", "es", "ht"] as ListenLang[]).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            className={`rounded px-2 py-1 text-xs font-semibold ${
              lang === l
                ? "bg-blue-700 text-white"
                : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            {l === "en" ? "English" : l === "es" ? "Español" : "Kreyòl"}
          </button>
        ))}
        {lang === "ht" && (
          <p className="w-full rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {NO_KREYOL_VOICE_NOTE}
          </p>
        )}
      </div>

      {tracks.length === 0 ? (
        <div className="space-y-6">
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            The Interview School tracks are being prepared. The original
            question banks are below — all of it is practice only.
          </p>
          {payload.banks.map((bank) => (
            <section
              key={bank.id}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <PracticeRunner
                title={bank.title}
                intro={bank.intro}
                questions={bank.questions}
                lang={lang}
                mockBankId={bank.id}
                caseId={caseId}
              />
            </section>
          ))}
        </div>
      ) : (
        <>
          <nav aria-label="Interview tracks" className="flex flex-wrap gap-2">
            {tracks.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => setActiveTrackId(track.id)}
                className={`rounded px-3 py-1.5 text-sm font-semibold ${
                  activeTrack?.id === track.id
                    ? "bg-blue-700 text-white"
                    : "border border-slate-300 bg-white text-slate-700"
                }`}
              >
                {track.shortLabel}
              </button>
            ))}
          </nav>

          {activeTrack && (
            <section
              key={activeTrack.id}
              aria-labelledby={`track-${activeTrack.id}`}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 id={`track-${activeTrack.id}`} className="text-lg font-semibold">
                {activeTrack.title}
              </h2>

              {activeTrack.howItWorks.map((s) => (
                <div key={s.heading} className="mt-4">
                  <h3 className="text-sm font-semibold">{s.heading}</h3>
                  <p className="mt-1 text-sm text-slate-700">{s.body}</p>
                </div>
              ))}

              {activeTrack.officerFocus.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-sm font-semibold">What the officer focuses on</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                    {activeTrack.officerFocus.map((point) => (
                      <li key={point.slice(0, 48)}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4">
                <h3 className="text-sm font-semibold">Practice — one question at a time</h3>
                {practiceBanksForTrack(activeTrack).map((bank) => (
                  <PracticeRunner
                    key={`${activeTrack.id}-${bank.id}`}
                    title={bank.title}
                    intro={bank.intro}
                    questions={bank.questions}
                    lang={lang}
                    mockBankId={bank.id}
                    trackId={activeTrack.id}
                    caseId={caseId}
                  />
                ))}
                {activeTrack.id === "n400" && payload.civics && (
                  <CivicsSection
                    civics={payload.civics}
                    lang={lang}
                    trackId={activeTrack.id}
                    caseId={caseId}
                  />
                )}
              </div>

              <BringGuide guide={activeTrack.bringGuide} />

              {activeTrack.videoLessons.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold">Video lessons</h3>
                  <ol className="mt-2 space-y-3">
                    {[...activeTrack.videoLessons]
                      .sort((a, b) => a.order - b.order)
                      .map((lesson) => (
                        <li key={lesson.id} className="rounded border border-slate-200 p-3">
                          <p className="text-sm font-medium">
                            {lesson.order}. {lesson.title}
                          </p>
                          {lesson.status === "available" && lesson.videoUrl ? (
                            <video
                              controls
                              src={lesson.videoUrl}
                              className="mt-2 w-full max-w-md rounded"
                            />
                          ) : (
                            <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              {honestLine}
                            </p>
                          )}
                        </li>
                      ))}
                  </ol>
                </div>
              )}

              {activeTrack.afterInterview.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold">After the interview</h3>
                  {activeTrack.afterInterview.map((s) => (
                    <div key={s.heading} className="mt-3">
                      <h4 className="text-sm font-semibold">{s.heading}</h4>
                      <p className="mt-1 text-sm text-slate-700">{s.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Platform-wide sections (not track content) — kept from the
          original page, rendered from the same payload fields. */}
      <section
        aria-labelledby="bring-all-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="bring-all-heading" className="text-lg font-semibold">
          What to bring
        </h2>
        {payload.whatToBring.map((guide) => (
          <BringGuide key={guide.interviewType} guide={guide} />
        ))}
      </section>

      <section
        aria-labelledby="conduct-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="conduct-heading" className="text-lg font-semibold">
          {payload.conduct.heading}
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-700">
          {payload.conduct.points.map((point) => (
            <li key={point.slice(0, 40)}>{point}</li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="looking-for-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="looking-for-heading" className="text-lg font-semibold">
          {payload.whatOfficerLooksFor.heading}
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-700">
          {payload.whatOfficerLooksFor.points.map((point) => (
            <li key={point.slice(0, 40)}>{point}</li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="delay-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="delay-heading" className="text-lg font-semibold">
          {payload.delayDenialReasons.heading}
        </h2>
        <p className="mt-1 text-sm text-slate-600">{payload.delayDenialReasons.intro}</p>
        <ul className="mt-3 space-y-3">
          {payload.delayDenialReasons.reasons.map((r) => (
            <li key={r.reason} className="rounded border border-slate-200 p-3 text-sm">
              <p className="font-semibold">{r.reason}</p>
              <p className="mt-1 text-slate-700">{r.whatItMeans}</p>
              <p className="mt-1 text-slate-700">
                <span className="font-medium">What to do: </span>
                {r.whatToDo}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="attorney-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="attorney-heading" className="text-lg font-semibold">
          When to talk to an attorney first
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          This preparation is education, not legal advice. If anything in
          your past is unclear — an arrest or charge, a prior refusal, an
          overstay, a removal order, or a fact you are not sure how to
          answer — talk to a licensed immigration attorney or a
          DOJ-accredited representative BEFORE your interview. Do not
          guess at the interview, and never answer with anything that is
          not true and consistent with what you filed.
        </p>
      </section>

      <section
        aria-labelledby="videos-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="videos-heading" className="text-lg font-semibold">
          Interview videos — scripts ready for production
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          No videos have been produced yet. Each script below is a full
          60-second, 9:16 vertical storyboard (title, scenes, exact
          on-screen text, narration) ready for the video team to shoot.
          Founder video standard: 60 seconds, 9:16, website name big
          and readable top and bottom in every scene.
        </p>
        {payload.videoScripts.map((script) => (
          <article key={script.id} className="mt-4 rounded border border-slate-200 p-3">
            <h3 className="text-sm font-semibold">{script.title}</h3>
            <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
              {script.status}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {script.purpose} Length: {script.lengthSeconds} seconds. {script.format}.
            </p>
            <ol className="mt-3 space-y-3">
              {script.scenes.map((scene) => (
                <li key={scene.scene} className="rounded border border-slate-200 p-3 text-sm">
                  <p className="font-semibold">
                    Scene {scene.scene} — {scene.time}
                  </p>
                  <p className="mt-1">
                    <span className="font-medium">Visual: </span>
                    {scene.visual}
                  </p>
                  <p className="mt-1">
                    <span className="font-medium">On screen: </span>
                    {scene.onScreenText}
                  </p>
                  <p className="mt-1">
                    <span className="font-medium">Narration: </span>“{scene.narration}”
                  </p>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>
    </div>
  );
}
