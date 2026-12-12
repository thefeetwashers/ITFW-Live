// /promise — the Founder's Promise page (Frontend Phase 1,
// Dec 11, 2026; founder approved Muse's frontend design,
// homepage first).
//
// Text-led by design: no photo of the founder exists in this
// codebase, and none is invented or stock-photographed. Every
// statement below is one of the platform's locked promises —
// the flat-price constitution, the human-check rule, the
// never-hold-a-USCIS-password rule, the your-file-is-yours rule,
// the free-to-talk rule, the 1-business-day first human touch,
// the not-USCIS / no-approval-promise boundary, and the
// crisis-information-is-always-free rule. No new claim, price,
// or quote is introduced here. The Florida § 501.1391 notice is
// rendered with the same FloridaNotice component the site footer
// and homepage use (EN verbatim + the locked ES/HT drafts).
import type { Metadata } from "next";
import Link from "next/link";
import { publicMetadata, PUBLIC_PAGE_META } from "@/lib/seo";
import FloridaNotice from "@/components/FloridaNotice";

export const metadata: Metadata = publicMetadata("/promise") ?? {
  title: PUBLIC_PAGE_META["/promise"].title,
  description: PUBLIC_PAGE_META["/promise"].description,
};

const PROMISES: { title: string; text: string }[] = [
  {
    title: "One flat price per service",
    text: "Every service has one price, and the price you see is the price you pay. There are no tiers, no hourly billing, and no surprise charges added later.",
  },
  {
    title: "Our fee and the government fee are always separate",
    text: "Our preparation fee and the USCIS government filing fee are always shown as two separate amounts — never combined into one total. Government fees are paid to the U.S. government.",
  },
  {
    title: "A human checks your documents",
    text: "Before the government sees your packet, a human being checks it — the right form edition, the signatures, the payment form, and the translations. That is the 4-Gate pre-filing check, and it is part of how we work, not an extra.",
  },
  {
    title: "We never ask for your USCIS password",
    text: "Your USCIS account is yours. We will never ask you to give us your USCIS password or hand over your account — uploads into USCIS or CEAC happen in your own account, with our guidance.",
  },
  {
    title: "Your file is yours",
    text: "You can download your complete file free, at any time. Paying us never locks your own documents away from you.",
  },
  {
    title: "Talking to a human is free — a human's work is paid",
    text: "The 15-minute choosing call is always free, and it is never a gate: you can start online without it. When a human does work on your case, that work has one stated price, shown before you pay.",
  },
  {
    title: "A human reaches out within 1 business day",
    text: "On every paid order, a human being — not only an automated message — makes first contact within 1 business day.",
  },
  {
    title: "We are not USCIS, and we cannot promise approval",
    text: "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS or the Department of State. Only USCIS decides your case. Anyone who promises you an approval is not telling you the truth.",
  },
  {
    title: "Crisis information is always free",
    text: "Safety information for VAWA, T visa, and U visa cases is never behind a payment and never requires an account. If you are in danger, start there — not with a purchase.",
  },
];

export default function PromisePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-base font-semibold text-niptei-blue">Our Promise</p>
      <h1 className="mt-1 text-4xl font-bold leading-tight text-niptei-navy sm:text-5xl">
        How we work, in plain words
      </h1>
      <p className="mt-3 text-slate-700">
        From <strong>Erna Julien</strong>, Founder — The Feet Washers, Inc.
        dba NIPTEI (Immigration with NIPTEI), Fort Pierce, Florida.
      </p>
      <p className="mt-3 text-slate-700">
        These are the promises this platform is built on. They are not
        advertising lines — they are the rules the prices, the portal, and
        our work follow. If we ever fall short of one, tell us and we will
        make it right.
      </p>

      <section aria-label="The promises" className="mt-8 space-y-3">
        {PROMISES.map((p) => (
          <div
            key={p.title}
            className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
          >
            <h2 className="text-lg font-bold text-niptei-navy">{p.title}</h2>
            <p className="mt-1 text-sm text-slate-700">{p.text}</p>
          </div>
        ))}
      </section>

      <p className="mt-6 text-slate-700">
        In danger, or unsafe at home?{" "}
        <Link href="/safety" className="font-semibold text-blue-700 underline">
          Safety information — always free →
        </Link>
      </p>
      <p className="mt-3 flex flex-wrap gap-3">
        <Link
          href="/pricing"
          className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          See every price, on one page →
        </Link>
        <Link
          href="/"
          className="inline-block rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold"
        >
          Back to the homepage →
        </Link>
      </p>

      <p className="mt-6 text-sm text-slate-600">
        Contact: nipteiapp@gmail.com · (772) 971-6129
      </p>
      <div className="mt-4">
        <FloridaNotice />
      </div>
    </main>
  );
}
