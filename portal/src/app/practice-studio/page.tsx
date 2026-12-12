// /practice-studio — the Practice Filing Studio index (Dec 12,
// 2026, founder mandate).
//
// The Studio is NIPTEI's training environment: step-by-step
// rehearsals of the real filing flows (online and paper), built
// on OUR screens with a fictional EXAMPLE person, so a client can
// walk the whole filing — sign-in shape, form sections, uploads,
// review, signature, the payment STOP, and bringing the receipt
// number home to the tracker — before filing day.
//
// It is NOT USCIS, it connects to nothing, and no filing is made
// here. There is no USCIS demo account behind it and never will
// be: USCIS accounts are always the client's own (founder lock,
// Dec 11, 2026). Data: src/lib/practiceStudio.ts.
import type { Metadata } from "next";
import Link from "next/link";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import { PUBLIC_PAGE_META } from "@/lib/seo";
import {
  EXAMPLE_PERSON,
  GUIDED_DIY_RULE,
  PRACTICE_BANNER,
  STUDIO_LESSONS,
  STUDIO_PRODUCTION_QUEUE,
} from "@/lib/practiceStudio";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/practice-studio"].title,
  description: PUBLIC_PAGE_META["/practice-studio"].description,
};

const TRACK_LABEL: Record<string, string> = {
  setup: "Start here",
  online: "File online",
  paper: "File on paper",
};

export default function PracticeStudioIndexPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free to learn</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">Practice Filing Studio</h1>
      <p className="mt-3 text-slate-700">
        Rehearse your whole filing before filing day. Each lesson walks the real
        flow step by step — where every answer goes, what to upload, where you
        sign, where the payment step stops, and how your receipt number comes
        back here to your tracker — on training screens, with a made-up example
        person, at your own pace.
      </p>

      <div className="mt-4 rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3">
        <p className="font-black uppercase tracking-wide text-amber-900">{PRACTICE_BANNER}</p>
        <p className="mt-1 text-sm text-amber-900">
          {EXAMPLE_PERSON.note} We never create a USCIS account for you and never
          ask for your password — your account is yours (Lesson 0 shows you how
          to set it up yourself, safely).
        </p>
      </div>

      <section className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <h2 className="text-base font-bold text-niptei-navy">
          Not sure whether you should file this one yourself at all?
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          Grade your form first — honestly. The Honest Difficulty Grader asks a
          few plain questions about your situation and answers green, yellow, or
          red, with the trap or danger named. It never decides whether you
          qualify, and no answer is saved.{" "}
          <Link href="/do-it-yourself" className="font-semibold text-blue-700 underline">
            Can I file it myself? — take the free grader →
          </Link>
        </p>
      </section>

      <h2 className="mt-8 text-xl font-bold text-niptei-navy">Lessons ready now</h2>
      <div className="mt-3 space-y-3">
        {STUDIO_LESSONS.map((lesson) => (
          <Link
            key={lesson.id}
            href={`/practice-studio/${lesson.id}`}
            className="block rounded-lg border border-slate-300 bg-white p-4 shadow-sm transition hover:border-niptei-blue"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-niptei-navy px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
                {TRACK_LABEL[lesson.track]}
              </span>
              {lesson.formCode && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                  Form {lesson.formCode}
                </span>
              )}
              <span className="text-xs text-slate-500">
                {lesson.steps.length} steps · about {lesson.minutes} minutes
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                Video: being recorded
              </span>
            </span>
            <span className="mt-2 block text-base font-semibold text-niptei-navy">{lesson.title}</span>
            <span className="mt-1 block text-sm text-slate-600">
              {lesson.intro.split(". ")[0]}.
            </span>
          </Link>
        ))}
      </div>

      <section className="mt-10 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <h2 className="text-base font-bold text-niptei-navy">About the teaching videos</h2>
        <p className="mt-2 text-sm text-slate-700">
          Every lesson in this studio is also being produced as a narrated video,
          recorded from these training screens — never from the real USCIS site.
          {` ${GUIDED_DIY_RULE}`} Until a form&apos;s video is published, that
          form&apos;s Guided DIY level stays closed, and the free walkthrough
          above is the way to learn it.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-niptei-navy">Coming next — the production queue</h2>
        <p className="mt-2 text-sm text-slate-700">
          Lessons are built most-important-form first, in this order. A form
          joins the studio only when its walkthrough is complete — and its
          Guided DIY video only when the video truly exists.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-slate-700">
          {STUDIO_PRODUCTION_QUEUE.map((item) => (
            <li key={item.formCode}>
              <span className="font-semibold">{item.formCode}</span>{" "}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium uppercase tracking-wide text-slate-600">
                {item.status}
              </span>
              <span className="block text-sm text-slate-600">{item.note}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-10">
        <PageLeadCapture
          sourcePage="/practice-studio"
          sourceLabel="Practice Filing Studio"
          defaultService="other"
          defaultNeed="A question about practising my filing"
        />
      </div>
      <div className="mt-8">
        <AskNipteiChat context="storefront" />
      </div>
    </main>
  );
}
