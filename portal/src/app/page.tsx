// /app home — mobile-first client landing (Dec 9, 2026 redesign,
// founder's full design turnover). Approved concept, in order:
// big readable brand, the promise, FREE CHECKS FIRST, the family
// bundle plainly (our fee only — government fees always separate),
// the choice of how to file, Pay in Full or Pay in 3, and the free
// 15-minute call as an offer (never a gate).
//
// Locked facts only: family bundle forms + the flat bundle price
// come from src/lib/bundles.ts FAMILY_ADJUSTMENT_BUNDLE
// (priceCents — ONE flat price, tiers abolished Dec 10, 2026);
// free-check cards from src/lib/freeTools.ts FREE_TOOLS. The hero
// ladder line and the Fla. Stat. § 501.1391 notice (FloridaNotice)
// come from the Dec 10, 2026 pricing restructure.
// The non-attorney disclosure below is the page's existing wording,
// kept verbatim. Signed-in access is preserved: My Portal (/portal),
// onboarding and login links all stay on this page.
//
// FRONTEND PHASE 1 (Dec 11, 2026 — founder approved Muse's
// frontend design, homepage first): a "find your form" situation
// picker now sits directly under the hero, routing by situation to
// pages that already exist (topic / form / free-tools routes — no
// new routes invented), and the Founder's Promise page (/promise)
// is linked from the hero area and the routes list. Everything
// below the picker is unchanged: free checks first, the family
// bundle, the choice of how to file, the free call.
import Link from "next/link";
import LanguagePicker from "@/components/LanguagePicker";
import { FAMILY_ADJUSTMENT_BUNDLE } from "@/lib/bundles";
import { freeToolById } from "@/lib/freeTools";
import { LANGUAGES } from "@/lib/i18n";
import {
  buildFaqJsonLd,
  buildOrganizationJsonLd,
  SEO_NO_RANKING_NOTE,
} from "@/lib/seo";
import FloridaNotice from "@/components/FloridaNotice";

const FREE_CHECK_IDS = ["changes_2026_check", "sponsor_income", "packet_health_check"] as const;

// Phase 1 situation picker — every href is a route that already
// exists at HEAD: /topics/family (topic landing), /forms/<code>
// (locked form catalog landings), /free-tools (the free-check hub).
const SITUATIONS: { href: string; title: string; oneLine: string }[] = [
  {
    href: "/topics/family",
    title: "Family or marriage",
    oneLine:
      "Petitions for a spouse or relative (Form I-130), adjusting status (Form I-485), and the sponsor's Affidavit of Support (Form I-864).",
  },
  {
    href: "/forms/I-765",
    title: "Work permit — Form I-765",
    oneLine:
      "Employment authorization — a first work permit or a renewal, with its checklist and both fees shown separately.",
  },
  {
    href: "/forms/N-400",
    title: "Citizenship — Form N-400",
    oneLine:
      "Naturalization: the form, the fees, and interview practice from the official civics questions.",
  },
  {
    href: "/forms/I-589",
    title: "Protection — asylum, VAWA, T or U",
    oneLine:
      "Asylum (Form I-589), VAWA self-petitions, and T / U visas. Safety information is always free — see below. A preparer gives clerical help only; an attorney or DOJ representative is recommended.",
  },
  {
    href: "/forms/I-90",
    title: "Renew or replace a green card — Form I-90",
    oneLine:
      "Replace a lost, stolen, damaged, or expiring green card, with the checklist for your situation.",
  },
  {
    href: "/free-tools",
    title: "Not sure? Start with the free checks",
    oneLine:
      "The free Packet Health Check and the Sponsor Qualifier — pay nothing to check where you stand.",
  },
];

const cardClass =
  "block rounded-lg border border-slate-300 bg-white p-4 shadow-sm hover:border-niptei-blue";
const ctaClass =
  "inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white";

export default function HomePage() {
  const orgJsonLd = buildOrganizationJsonLd();
  const faqJsonLd = buildFaqJsonLd();
  const freeChecks = FREE_CHECK_IDS.map((id) => freeToolById(id)).filter(
    (t): t is NonNullable<typeof t> => t !== null
  );
  const bundlePriceDollars = FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-10 cmd-scope rounded-2xl shadow-cmd">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      {/* Hero */}
      <p className="text-base font-semibold text-niptei-blue">Welcome</p>
      <h1 className="mt-1 text-4xl font-bold leading-tight text-niptei-navy sm:text-5xl">
        Immigration with NIPTEI
      </h1>
      <p className="mt-3 text-xl font-semibold text-slate-800">
        Tell us your situation. See your price. Start your case.
      </p>
      <p className="mt-3 text-slate-700">
        Immigration with NIPTEI is a document-preparation service, not a law
        firm, and is not affiliated with USCIS or the Department of State. We
        do not guarantee approval. Only a licensed attorney or a
        DOJ-Accredited Representative can give legal advice or represent you.
      </p>
      <p className="mt-3 text-slate-700">
        <strong>
          DIY $25 · Review $150 a form ($499 bundle) · Prepared With You $250 a form · Prepared For You $450 a form
        </strong>{" "}
        — USCIS government fees are always separate.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <LanguagePicker />
        <p className="text-sm text-slate-600">
          Help in: {LANGUAGES.map((l) => l.native).join(", ")}
        </p>
      </div>
      <p className="mt-4 flex flex-wrap gap-3">
        <Link href="/portal" className={ctaClass}>
          My Portal — already a client? →
        </Link>
        <Link
          href="/login"
          className="inline-block rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold"
        >
          Log In
        </Link>
      </p>
      <p className="mt-3 text-sm">
        <Link href="/promise" className="font-semibold text-blue-700 underline">
          Our Promise — one flat price, a human checks your documents, your file stays yours →
        </Link>
      </p>

      {/* FIND YOUR FORM — Phase 1 situation picker */}
      <section aria-labelledby="find-your-form" className="mt-10">
        <h2 id="find-your-form" className="text-2xl font-bold text-niptei-navy">
          What brings you here? Start with your situation
        </h2>
        <p className="mt-2 text-slate-700">
          You do not need to know a form number. Pick the situation closest to
          yours — each one opens the page for that case, with our fee and the
          government fee shown separately.
        </p>
        <ul className="mt-4 space-y-3">
          {SITUATIONS.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className={cardClass}>
                <span className="text-base font-semibold">{s.title} →</span>
                <span className="mt-1 block text-sm text-slate-700">{s.oneLine}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-slate-800">
          In danger, or unsafe at home? Safety information is always free — no
          sign-in, no charge.{" "}
          <Link href="/safety" className="font-semibold text-blue-700 underline">
            Safety information →
          </Link>
        </p>
      </section>

      {/* FREE CHECKS FIRST */}
      <section aria-labelledby="free-checks" className="mt-10">
        <h2 id="free-checks" className="text-2xl font-bold text-niptei-navy">
          Free checks first — pay nothing to check
        </h2>
        <ul className="mt-4 space-y-3">
          {freeChecks.map((tool) => (
            <li key={tool.id}>
              <Link href={tool.href} className={cardClass}>
                <span className="text-base font-semibold">{tool.title} →</span>
                <span className="mt-1 block text-sm text-slate-700">{tool.oneLine}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href="/do-it-yourself" className={cardClass}>
              <span className="text-base font-semibold">Can I file it myself? — the Honest Difficulty Grader →</span>
              <span className="mt-1 block text-sm text-slate-700">
                Most people can. Pick your form, answer a few plain questions, and get an honest grade — green, yellow, or red — with the trap or danger named. No answer is saved.
              </span>
            </Link>
          </li>
          <li>
            <Link href="/fee-waiver" className={cardClass}>
              <span className="text-base font-semibold">Fee waiver check (Form I-912) →</span>
              <span className="mt-1 block text-sm text-slate-700">
                Check if you may qualify to ask USCIS for a fee waiver before you pay a filing fee — only USCIS decides.
              </span>
            </Link>
          </li>
          <li>
            <Link href="/free-tools" className={cardClass}>
              <span className="text-base font-semibold">All free tools →</span>
              <span className="mt-1 block text-sm text-slate-700">
                See every free check in one place — the Visa Bulletin date checker, filing guides, and more.
              </span>
            </Link>
          </li>
        </ul>
      </section>

      {/* Family bundle, plainly */}
      <section aria-labelledby="family-bundle" className="mt-10">
        <h2 id="family-bundle" className="text-2xl font-bold text-niptei-navy">
          The family bundle — one price for the whole packet
        </h2>
        <p className="mt-2 text-slate-700">
          For a spouse or relative adjusting status inside the United States, the bundle covers these forms:{" "}
          {FAMILY_ADJUSTMENT_BUNDLE.forms.map((f, i) => (
            <span key={f}>
              {i > 0 ? ", " : ""}
              <Link href={`/forms/${f}`} className="text-blue-700 underline">
                Form {f}
              </Link>
            </span>
          ))}
          .
        </p>
        <div className="mt-4 space-y-3">
          <div className="rounded-lg border-2 border-niptei-blue bg-blue-50 p-4 shadow-sm">
            <p className="text-lg font-bold">
              Prepared With You — ${bundlePriceDollars.toLocaleString()} for the whole bundle
            </p>
            <p className="mt-1 text-sm text-slate-700">
              One flat price — there are no Basic / Standard / Premium tiers. Your document
              preparer works with you live: the complete document list, the forms completed
              from your exact answers with your preparer teaching beside you, the 4-Gate
              pre-filing check, and filing with you, step by step.
            </p>
          </div>
        </div>
        <p className="mt-3 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          These prices are OUR preparation fee only. Government (USCIS) filing fees are separate — they are paid to the U.S. government and are never added into our price.
        </p>
        <p className="mt-3 text-base font-semibold">The bundle is Pay in Full only.</p>
        <p className="mt-3">
          <Link href="/buy" className={ctaClass}>
            Pick your bundle, see your price, start today. →
          </Link>{" "}
          <Link
            href="/bundles/family-adjustment"
            className="font-semibold text-blue-700 underline"
          >
            See this bundle in full
          </Link>
        </p>
      </section>

      {/* Choice of how to file */}
      <section aria-labelledby="your-choice" className="mt-10">
        <h2 id="your-choice" className="text-2xl font-bold text-niptei-navy">
          Your case, your choice
        </h2>
        <ul className="mt-4 space-y-3">
          <li>
            <Link href="/diy" className={cardClass}>
              <span className="text-base font-semibold">Do it yourself — $25 per form →</span>
              <span className="mt-1 block text-sm text-slate-700">
                You can always file your own forms, guided step by step.
              </span>
            </Link>
          </li>
          <li>
            <Link href="/professionals" className={cardClass}>
              <span className="text-base font-semibold">Preparer, Attorney, or DOJ representative →</span>
              <span className="mt-1 block text-sm text-slate-700">
                Find a verified professional — a document preparer for clerical help, or a licensed attorney or DOJ-accredited representative for legal advice and representation.
              </span>
            </Link>
          </li>
          <li>
            <Link href="/buy" className={cardClass}>
              <span className="text-base font-semibold">Review $150 a form ($499 bundle) →</span>
              <span className="mt-1 block text-sm text-slate-700">
                Already prepared your packet? Get it checked before you file.
              </span>
            </Link>
          </li>
        </ul>
      </section>

      {/* Free 15-minute call — an offer, never a gate */}
      <section aria-labelledby="free-call" className="mt-10 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 id="free-call" className="text-xl font-bold text-niptei-navy">
          Not sure which bundle fits? Take a free 15-minute call.
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          The call is free and it is only an offer — you can pick your bundle and start online without it.
        </p>
        <p className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
          <a href="tel:+17729716129" className="rounded border border-slate-300 px-3 py-2">Call (772) 971-6129</a>
          <a href="sms:+17729716129" className="rounded border border-slate-300 px-3 py-2">Text (772) 971-6129</a>
          <a href="mailto:nipteiapp@gmail.com" className="rounded border border-slate-300 px-3 py-2">Email nipteiapp@gmail.com</a>
        </p>
      </section>

      {/* Existing routes, preserved */}
      <nav aria-label="More ways in" className="mt-10">
        <ul className="space-y-2 text-sm font-semibold">
          <li><Link href="/onboarding" className="text-blue-700 underline">Step 1 — Choose your role →</Link></li>
          <li><Link href="/leads" className="text-blue-700 underline">Get immigration help — tell us what you need →</Link></li>
          <li><Link href="/journey" className="text-blue-700 underline">Your Journey — first question to green card in hand →</Link></li>
          <li><Link href="/pricing" className="text-blue-700 underline">Pricing — every price, on one page →</Link></li>
          <li><Link href="/promise" className="text-blue-700 underline">Our Promise — how we work, in plain words →</Link></li>
          <li><Link href="/admin/verifications" className="text-blue-700 underline">Admin — Verification queue (Founder / Admin only) →</Link></li>
          <li><Link href="/admin/cheatsheet" className="text-blue-700 underline">Filing Bundles Cheatsheet — Owner (Founder / Admin only) →</Link></li>
        </ul>
      </nav>

      <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
        Example data on these screens is labelled EXAMPLE. The database and
        payments are connected. Email login codes are sent by email — sign
        in with your email and the 6-digit code we send you.
      </p>
      <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {SEO_NO_RANKING_NOTE}
      </p>
      <p className="mt-4 text-sm text-slate-600">
        Contact: nipteiapp@gmail.com · (772) 971-6129
      </p>
      <FloridaNotice />
    </main>
  );
}
