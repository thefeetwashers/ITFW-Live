// /free-tools/sponsor-income — the full Sponsor Qualifier
// (Dec 3, 2026). Thin server wrapper: metadata + the qualifier UI
// (src/components/free-tools/SponsorQualifier.tsx), which runs the
// locked 2026 qualifier in the browser and never stores income or
// assets. One unified page with an instant EN/ES/HT switcher — not
// three pages. The sticky WhatsApp / SMS button is the office's
// public number only; the page adds bottom padding so it never
// covers calculator inputs.
import type { Metadata } from "next";
import Link from "next/link";
import BundleCta from "@/components/free-tools/BundleCta";
import ShareButtons from "@/components/free-tools/ShareButtons";
import SponsorQualifier from "@/components/free-tools/SponsorQualifier";
import StickyContactButton from "@/components/free-tools/StickyContactButton";
import {publicMetadata, PUBLIC_PAGE_META, SEO_DISCLAIMER, SEO_NO_RANKING_NOTE } from "@/lib/seo";

export const metadata: Metadata =
  publicMetadata("/free-tools/sponsor-income") ?? {
    title: PUBLIC_PAGE_META["/free-tools/sponsor-income"].title,
    description: PUBLIC_PAGE_META["/free-tools/sponsor-income"].description,
  };

export default function SponsorIncomePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 pb-24 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free tool</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Sponsor qualifier (Form I-864)
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-2 text-sm text-slate-700">
        The Affidavit of Support asks whether the sponsor&apos;s household
        income meets 125% of the Federal Poverty Guidelines (100% for
        active-duty military) — and, when income falls short, what assets
        can close the gap at 3× or 5×. This qualifier uses the locked 2026
        table from Form I-864P, effective March 1, 2026. Your income and
        assets stay in this browser — they are never stored or sent anywhere.
      </p>
      <div className="mt-6">
        <SponsorQualifier />
      </div>
      <BundleCta />
      <ShareButtons
        path="/free-tools/sponsor-income"
        title="Free sponsor qualifier (Form I-864) — Immigration with NIPTEI"
      />
      <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {SEO_NO_RANKING_NOTE}
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← All free tools
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/checklists" className="text-blue-600 underline">
          All checklists →
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-intake" className="text-blue-600 underline">
          Start intake &amp; upload →
        </Link>{" "}
        ·{" "}
        <Link href="/forms/I-864" className="text-blue-600 underline">
          Form I-864 →
        </Link>
      </p>
      <StickyContactButton lang="en" />
    </main>
  );
}
