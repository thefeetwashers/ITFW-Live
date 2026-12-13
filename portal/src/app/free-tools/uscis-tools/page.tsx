// /free-tools/uscis-tools — Official USCIS tools, taught (Dec 12, 2026).
//
// The USCIS gap audit found the platform taught its own tools well
// but left the GOVERNMENT's free tools — the civil-surgeon and
// class locators, the office locator, e-Request, the appointments
// rules, the asylum EAD clock, the new-immigrant guide, the
// multilingual center — linked nowhere and taught nowhere. This
// hub is the single home for them (no-duplicate rule): every entry
// is a plain-language walkthrough of what the client will need and
// what they will get, ending at the real tool on a .gov domain.
//
// Honest states only: nothing here embeds or imitates a USCIS
// tool, nothing shows live USCIS data, and every fact names the
// official USCIS page it was verified on (Dec 12, 2026). Free to
// read — education is never gated. Data: src/lib/uscisTools.ts.
import type { Metadata } from "next";
import Link from "next/link";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import { PUBLIC_PAGE_META } from "@/lib/seo";
import {
  USCIS_TOOLS_SECTIONS,
  USCIS_TOOLS_VERIFIED_DATE,
} from "@/lib/uscisTools";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/free-tools/uscis-tools"].title,
  description: PUBLIC_PAGE_META["/free-tools/uscis-tools"].description,
};

export default function UscisToolsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Official USCIS tools — free, straight from the government
      </h1>
      <p className="mt-3 text-slate-700">
        These are the U.S. government&apos;s own free tools — the same ones
        USCIS lists on its Tools and Resources page. We do not run them,
        we cannot see what they show you, and we never ask for your USCIS
        password. What this page does is teach you, in plain language,
        what each tool is for, what you will need before you click, and
        what you will get — then walk you to the real door at uscis.gov.
      </p>
      <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        Immigration with NIPTEI is not USCIS and is not affiliated with
        the U.S. government. Every fact below names the official
        government page it was checked against, on the date shown with
        its source. General information, not legal advice.
      </p>

      <nav aria-label="On this page" className="mt-6 text-sm">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {USCIS_TOOLS_SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="text-blue-700 underline">
                {section.heading}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {USCIS_TOOLS_SECTIONS.map((section) => (
        <section key={section.id} id={section.id} className="mt-10">
          <h2 className="text-xl font-bold text-niptei-navy">{section.heading}</h2>
          <p className="mt-2 text-slate-700">{section.intro}</p>
          <div className="mt-4 space-y-4">
            {section.entries.map((entry) => (
              <article
                key={entry.id}
                id={entry.id}
                className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
              >
                <h3 className="text-base font-semibold">{entry.name}</h3>
                <p className="mt-1 text-sm font-medium text-slate-800">{entry.what}</p>
                <div className="mt-2 space-y-2">
                  {entry.teach.map((para, i) => (
                    <p key={i} className="text-sm text-slate-700">
                      {para}
                    </p>
                  ))}
                </div>
                <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Have this ready before you click
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                    {entry.youllNeed.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                  <a
                    href={entry.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                  >
                    {entry.officialLabel}
                  </a>
                  {entry.alsoUrl && (
                    <a
                      href={entry.alsoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
                    >
                      {entry.alsoLabel}
                    </a>
                  )}
                </p>
                {entry.internalHref && entry.internalLabel && (
                  <p className="mt-2 text-sm">
                    <Link href={entry.internalHref} className="text-blue-700 underline">
                      {entry.internalLabel}
                    </Link>
                  </p>
                )}
                <p className="mt-3 text-xs text-slate-500">
                  Source:{" "}
                  <a
                    href={entry.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    {entry.sourceName}
                  </a>{" "}
                  — checked {entry.checkedDate ?? USCIS_TOOLS_VERIFIED_DATE}.
                </p>
              </article>
            ))}
          </div>
        </section>
      ))}

      <p className="mt-10 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        One boundary, stated plainly: no website — including this one —
        can show you USCIS&apos;s live internal view of your case, and
        anyone who claims they can is selling something. USCIS&apos;s own
        Case Status Online and your own USCIS online account are the
        real doors; our{" "}
        <Link href="/case-status" className="font-semibold underline">
          Case Tracker
        </Link>{" "}
        walks you to them and teaches you what you are looking at.
      </p>

      <div className="mt-8">
        <PageLeadCapture
          sourcePage="/free-tools/uscis-tools"
          sourceLabel="Official USCIS tools page"
          defaultService="other"
          defaultNeed="A question about a USCIS tool or my case"
        />
      </div>

      <div className="mt-8">
        <AskNipteiChat context="storefront" />
      </div>

      <p className="mt-6 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← All free tools
        </Link>
      </p>
    </main>
  );
}
