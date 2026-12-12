// /free-tools/filing-guide — index of every USCIS filing guide
// (Dec 4, 2026). Lists all 105 catalog forms grouped by guide status:
// full (verified against uscis.gov), partial (USCIS page could not be
// loaded), pending (not built yet — named, never silently dropped).
// DS-260 and DS-160 are Department of State forms, not USCIS forms —
// they are covered in the Consular Journey, linked below.
import type { Metadata } from "next";
import Link from "next/link";
import {
  allFilingGuideCodes,
  getFilingGuide,
  guideCoverage,
  FILING_GUIDE_DISCLAIMER,
} from "@/lib/uscisFilingGuides";

export const metadata: Metadata = {
  title: "USCIS Filing Guides — Immigration with NIPTEI",
  description:
    "Plain-English questions from the official USCIS instructions for every form in our catalog — what USCIS asks, where to file, and the edition to use. Free.",
};

export default function FilingGuideIndexPage() {
  const coverage = guideCoverage();
  const full = coverage.full.map((c) => getFilingGuide(c)!);
  const partial = coverage.partial.map((c) => getFilingGuide(c)!);
  const pending = coverage.pending.map((c) => getFilingGuide(c)!);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        USCIS filing guides — every form, in plain English
      </h1>
      <p className="mt-3 text-slate-700">
        Each guide asks the questions from the official USCIS instructions
        for that form — what USCIS asks, where to file, and which edition
        to use. The guides are free, and your answers stay on the page:
        they are not saved or sent anywhere.
      </p>
      <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        Coverage: <strong>{coverage.full.length} full guides</strong>{" "}
        (verified against uscis.gov on Dec 4, 2026),{" "}
        <strong>{coverage.partial.length} partial</strong> (the USCIS page
        could not be loaded — built from our verified facts), and{" "}
        <strong>{coverage.pending.length} pending</strong> (not built yet —
        named below, never silently dropped). Total:{" "}
        {coverage.total} forms in the catalog.
      </p>

      <section aria-label="Full guides" className="mt-6">
        <h2 className="text-lg font-semibold">
          Full guides ({full.length})
        </h2>
        <ul className="mt-3 space-y-2">
          {full.map((g) => (
            <li key={g.formCode} className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
              <Link
                href={`/free-tools/filing-guide/${g.formCode}`}
                className="font-semibold text-blue-700 underline"
              >
                Form {g.formCode} — {g.title}
              </Link>
              <p className="mt-1 text-xs text-slate-600">
                Edition {g.edition} · {g.questions.length} questions ·{" "}
                {g.filingMethods.map((m) => (m === "online" ? "Online" : "By mail")).join(" or ")}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {partial.length > 0 && (
        <section aria-label="Partial guides" className="mt-6">
          <h2 className="text-lg font-semibold">
            Partial guides ({partial.length})
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            The USCIS page could not be loaded for these forms on Dec 4,
            2026, so the guide is built from our verified facts only.
            Verify the edition date and filing address on uscis.gov
            before filing.
          </p>
          <ul className="mt-3 space-y-2">
            {partial.map((g) => (
              <li key={g.formCode} className="rounded-lg border border-amber-300 bg-amber-50 p-3 shadow-sm">
                <Link
                  href={`/free-tools/filing-guide/${g.formCode}`}
                  className="font-semibold text-blue-700 underline"
                >
                  Form {g.formCode} — {g.title}
                </Link>
                <p className="mt-1 text-xs text-slate-600">
                  {g.questions.length} questions · verify at uscis.gov
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Pending guides" className="mt-6">
        <h2 className="text-lg font-semibold">
          Guides coming soon ({pending.length})
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          These forms do not have a guide yet. Use the official USCIS page
          for each form — do not file from this page.
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {pending.map((g) => (
            <li key={g.formCode} className="rounded border border-slate-200 bg-white p-2 text-sm">
              <a
                href={g.uscisUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-blue-700 underline"
              >
                {g.formCode}
              </a>
              <span className="block text-xs text-slate-600">{g.title}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        DS-260 (immigrant visa application) and DS-160 (nonimmigrant visa
        application) are Department of State forms, not USCIS forms — they
        are covered step by step in the{" "}
        <Link href="/portal/consular-journey" className="font-semibold text-blue-700 underline">
          Consular Journey
        </Link>
        , not here.
      </p>
      <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {FILING_GUIDE_DISCLAIMER}
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← Back to free tools
        </Link>
      </p>
    </main>
  );
}
