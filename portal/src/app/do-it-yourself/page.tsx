// /do-it-yourself — the DIY Confidence Door (Dec 12, 2026,
// founder mandate: "add anything you feel important that is
// missing that will make people come and see to file they can do
// it themself, that they do not need anyone").
//
// One public door with three parts:
//   1. The Honest Difficulty Grader (src/lib/diyGrader.ts) — a
//      form + a few plain questions about YOUR situation → one of
//      three honest grades. Difficulty and danger only; it never
//      grades eligibility, and no answer is saved anywhere.
//   2. The free first taste — Lesson 0 and the I-90 / I-765
//      practice lessons, open with no account and no email gate.
//      (Verified Dec 12, 2026: the Studio pages are public server
//      pages with no auth gate — nothing needed ungating.)
//   3. The three grades, explained in plain words.
//
// The existing /diy route is the guided DIY filing flow itself —
// it is NOT this door, and this door does not replace it. The
// door lives at /do-it-yourself: one home, no duplicate.
//
// Protected lane first: the safety strip sits ABOVE the grader.
// VAWA / T / U cases are never graded — safety information is
// free and ungated, and the attorney / DOJ door leads.
import type { Metadata } from "next";
import Link from "next/link";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";
import DiyGrader from "@/components/diy-door/DiyGrader";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import { GRADER_COMING_FORM_CODES } from "@/lib/diyGrader";
import { STUDIO_LESSONS } from "@/lib/practiceStudio";
import { PUBLIC_PAGE_META } from "@/lib/seo";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/do-it-yourself"].title,
  description: PUBLIC_PAGE_META["/do-it-yourself"].description,
};

const DIY_DOLLARS = Math.round((LOCKED_PRICE_BY_KEY["diy_form"]?.amountCents ?? 2500) / 100);
const REVIEW_DOLLARS = Math.round((LOCKED_PRICE_BY_KEY["review_form"]?.amountCents ?? 15000) / 100);

const FREE_LESSON_IDS = [
  "lesson-0-account-setup",
  "i-90-online",
  "i-90-paper",
  "i-765-online",
  "i-765-paper",
];

export default function DoItYourselfPage() {
  const freeLessons = STUDIO_LESSONS.filter((l) => FREE_LESSON_IDS.includes(l.id));
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free to check</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Can you file it yourself? Find out honestly.
      </h1>
      <p className="mt-3 text-lg text-slate-700">
        Most people who come here can do this themselves. We&apos;ll show you —
        and we&apos;ll tell you honestly if yours is one of the few that
        shouldn&apos;t be.
      </p>
      <p className="mt-2 text-slate-700">
        Answer a few plain questions about your situation and get one of three
        honest grades for your form — green, yellow, or red — with the reason
        named in plain language. No account. No email. No charge. And nothing
        you answer is saved anywhere.
      </p>

      {/* Protected lane — above the grader, always. */}
      <section aria-label="Safety first" className="mt-6 rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3">
        <h2 className="font-bold text-amber-900">Unsafe at home, or a victim of abuse, trafficking, or a crime?</h2>
        <p className="mt-1 text-sm text-amber-900">
          Do not start with a grader. VAWA, T visa, and U visa cases are
          confidential by law, the safety information is always free, and an
          attorney or DOJ-accredited representative should lead.{" "}
          <Link href="/safety" className="font-semibold underline">
            Safety information →
          </Link>{" "}
          <Link href="/bundles/humanitarian-vawa" className="font-semibold underline">
            VAWA →
          </Link>{" "}
          <Link href="/bundles/t-visa" className="font-semibold underline">
            T visa →
          </Link>{" "}
          <Link href="/bundles/humanitarian-u-visa" className="font-semibold underline">
            U visa →
          </Link>
        </p>
      </section>

      {/* 1 · The grader */}
      <section aria-label="The Honest Difficulty Grader" className="mt-10">
        <h2 className="text-xl font-bold text-niptei-navy">The Honest Difficulty Grader</h2>
        <div className="mt-4">
          <DiyGrader />
        </div>
      </section>

      {/* The three grades, explained */}
      <section aria-label="The three grades" className="mt-12">
        <h2 className="text-xl font-bold text-niptei-navy">The three grades, in plain words</h2>
        <div className="mt-4 space-y-3">
          <div className="rounded-lg border-2 border-emerald-600 bg-emerald-50 p-4">
            <p className="font-bold text-emerald-900">GREEN — “You can do this yourself.”</p>
            <p className="mt-1 text-sm text-slate-700">
              Your situation carries none of the traps or dangers we know how to
              check for. Start with the free practice lesson, then file with the
              guided DIY for ${DIY_DOLLARS} if you want the form filled from
              your answers — or file completely on your own. We mean it: you do
              not need us for this one.
            </p>
          </div>
          <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4">
            <p className="font-bold text-amber-900">YELLOW — “You can do it yourself — with one trap to respect.”</p>
            <p className="mt-1 text-sm text-slate-700">
              You can still do it yourself — but your answers named a trap: a
              deadline window, an edition rule, a category choice. The grader
              names the trap before you file, not after a rejection. DIY stays
              fully open; the ${REVIEW_DOLLARS} Review — a human checking your
              finished packet — is the safety net we honestly recommend.
            </p>
          </div>
          <div className="rounded-lg border-2 border-red-600 bg-red-50 p-4">
            <p className="font-bold text-red-800">RED — “This one carries legal danger.”</p>
            <p className="mt-1 text-sm text-slate-700">
              Something in your answers — a removal order, an arrest, time
              without status where the law makes it matter, a missed deadline
              with narrow exceptions — can hurt your case if it is filed wrong.
              We say it plainly: do not DIY this one first. Talk to a licensed
              attorney or a DOJ-accredited representative. The DIY door stays
              open — a warning is not a lock — but the attorney door is the one
              we would take.
            </p>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          The grader grades difficulty and danger only. It never decides
          whether you qualify for a benefit — only USCIS decides that, and it
          is not legal advice. Every rule in it comes from the verified filing
          guides, checklists, and lessons already on this platform.
        </p>
      </section>

      {/* 2 · The free first taste */}
      <section aria-label="Free practice lessons" className="mt-12">
        <h2 className="text-xl font-bold text-niptei-navy">The free first taste — practice before you file</h2>
        <p className="mt-2 text-slate-700">
          These lessons are open right now: no account, no email, no charge.
          They rehearse the real filing on our training screens — never on
          USCIS, and never with your real information.
        </p>
        <div className="mt-4 space-y-3">
          {freeLessons.map((lesson) => (
            <Link
              key={lesson.id}
              href={`/practice-studio/${lesson.id}`}
              className="block rounded-lg border border-slate-300 bg-white p-4 shadow-sm transition hover:border-niptei-blue"
            >
              <span className="text-base font-semibold text-niptei-navy">{lesson.title} →</span>
              <span className="mt-1 block text-sm text-slate-600">
                {lesson.steps.length} steps · about {lesson.minutes} minutes · free, no sign-in
              </span>
            </Link>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-600">
          More lessons are in production, most important form first:{" "}
          <Link href="/practice-studio" className="font-semibold text-blue-700 underline">
            the Practice Filing Studio →
          </Link>
        </p>
      </section>

      {/* Grader coming — honest, no fake grades */}
      <section aria-label="More forms" className="mt-12">
        <h2 className="text-xl font-bold text-niptei-navy">Other forms</h2>
        <p className="mt-2 text-slate-700">
          The grader covers six forms today. For these, the grader is coming —
          start with the form&apos;s own page, its checklist, and its free
          filing guide instead of a grade we have not built yet:
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {GRADER_COMING_FORM_CODES.map((code) => (
            <li key={code}>
              <Link
                href={`/forms/${code}`}
                className="inline-block rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-niptei-navy"
              >
                Form {code} — grader coming →
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* After value is delivered — the optional capture, as today. */}
      <div className="mt-12">
        <PageLeadCapture
          sourcePage="/do-it-yourself"
          sourceLabel="DIY Confidence Door"
          defaultService="other"
          defaultNeed="A question about filing my form myself"
        />
      </div>
      <div className="mt-8">
        <AskNipteiChat context="storefront" />
      </div>
    </main>
  );
}
