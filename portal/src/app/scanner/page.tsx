// /scanner — public, free Instant Eligibility & Savings Scanner
// (Dec 3, 2026, Phase 1). Thin server wrapper: metadata + the scanner UI
// (src/components/scanner/Scanner.tsx). No account needed; answers stay
// in the visitor's browser. Every result is labelled ESTIMATE, never a
// promise, and never legal advice.
import type { Metadata } from "next";
import Link from "next/link";
import BundleCta from "@/components/free-tools/BundleCta";
import ShareButtons from "@/components/free-tools/ShareButtons";
import Scanner from "@/components/scanner/Scanner";
import { PUBLIC_PAGE_META, SEO_DISCLAIMER, SEO_NO_RANKING_NOTE } from "@/lib/seo";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/scanner"].title,
  description: PUBLIC_PAGE_META["/scanner"].description,
};

export default function ScannerPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free tool</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Instant Eligibility &amp; Savings Scanner
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-2 text-sm text-slate-700">
        Six quick questions. The scanner estimates your USCIS fee (fee waiver $0,
        reduced fee $380, or the standard $710 online / $760 paper), works out
        the earliest date you may file Form N-400, and flags the traps most
        applicants miss — a long trip, a credit freeze, a medical condition,
        or a recent visitor entry. Every result is an ESTIMATE, not a promise,
        and it never decides whether you are eligible. No account needed, and
        nothing you type here is stored.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        Fees checked against uscis.gov on Dec 3, 2026. A DHS proposal from
        June 23, 2026 would raise the N-400 fee and end the reduced fee and
        fee waivers, but it is not final — the current fees still apply.
      </p>
      <div className="mt-6">
        <Scanner />
      </div>
      <BundleCta />
      <ShareButtons
        path="/scanner"
        title="Free USCIS Eligibility & Savings Scanner — Immigration with NIPTEI"
      />
      <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {SEO_NO_RANKING_NOTE}
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← All free tools
        </Link>{" "}
        ·{" "}
        <Link href="/p/ernaj" className="text-blue-600 underline">
          Erna Julien, document preparer →
        </Link>
      </p>
    </main>
  );
}
