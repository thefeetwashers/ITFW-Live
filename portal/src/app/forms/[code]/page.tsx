// Per-form landing pages — /forms/<code>.
// Every form, full page (Dec 11, 2026, Part 1): pages now exist for
// the full catalog — all 105 CATALOG_FORM_CODES plus the existing
// BUNDLE_TEMPLATES codes (combo codes like "I-130+NVC" keep
// working). The page model resolves in src/lib/formPages.ts from
// the locked data only: filing guides (uscisFilingGuides.ts),
// checklist templates (formChecklists.ts), the bundles.ts catalog,
// bundle membership (bundlePrices.ts / bundlePages.ts), the locked
// Stripe prices (stripePrices.ts) and the quoted-form states
// (quotedForms.ts). No invented fees, prices, or checklist items;
// our fee and the USCIS fee are always on separate lines.
//
// Flow (founder): the documents you need for the form (your
// personal checklist) → method choice → calculation → add to cart.
// Clicking a form name anywhere on the site lands here, where the
// checklist tells the client the documents needed for that form.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  buildFaqJsonLd,
  SEO_DISCLAIMER,
  SEO_NO_RANKING_NOTE,
} from "@/lib/seo";
import {
  allFormPageCodes,
  formatCents,
  formRotation,
  resolveFormPage,
} from "@/lib/formPages";
import { UNLOCK_G28 } from "@/lib/uscisFilingGuides";
import FormBuyBox from "@/components/forms/FormBuyBox";

import {
  LEVEL_MEANING,
  LEVEL_SHORT,
  LEVEL_ORDER,
  COMPLETENESS_PROMISE,
  type ServiceLevelKey,
} from "@/lib/tierDescriptions";

const LEVEL_LABEL: Record<ServiceLevelKey, string> = {
  diy: "DIY — $25 per form",
  review: "Review — $150 per form",
  we_file_it: "Prepared With You — $250 per form",
  for_you: "Prepared For You — $450 per form",
};

export function generateStaticParams() {
  return allFormPageCodes().map((code) => ({ code }));
}

export async function generateMetadata({
  params,
}: {
  params: { code: string };
}): Promise<Metadata> {
  const page = resolveFormPage(params.code);
  if (!page) return { title: "Form not found — Immigration with NIPTEI" };
  if (page.landing) {
    return { title: page.landing.title, description: page.landing.description };
  }
  return {
    title: `Form ${page.code} — ${page.name} | Immigration with NIPTEI`,
    description:
      `Immigration with NIPTEI prepares Form ${page.code} (${page.name}) as a document-preparation service — not a law firm, not affiliated with USCIS. ` +
      `The documents you need for this form, the method ladder, and both fees shown separately. ${SEO_DISCLAIMER}`,
  };
}

const cardClass =
  "mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm";

export default function FormLandingPage({ params }: { params: { code: string } }) {
  const page = resolveFormPage(params.code);
  if (!page) notFound();
  const landing = page.landing;
  const guide = page.guide;
  const faqJsonLd = buildFaqJsonLd();
  // Rotation (Dec 11, 2026, Part 5): walk the catalog one form at a
  // time, in catalog order, wrapping at the ends — add each form to
  // the cart as you go and file several together without a bundle.
  const rotation = formRotation(page.code);
  const prevPage = rotation ? resolveFormPage(rotation.prevCode) : null;
  const nextPage = rotation ? resolveFormPage(rotation.nextCode) : null;
  const rotationNav = rotation && (
    <nav
      aria-label="Form rotation"
      className="mt-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
    >
      <div className="flex items-baseline justify-between gap-3">
        <Link
          href={`/forms/${rotation.prevCode}`}
          className="font-semibold text-blue-700 underline"
        >
          ← Form {rotation.prevCode}
          {prevPage ? ` — ${prevPage.name}` : ""}
        </Link>
        <span className="whitespace-nowrap text-slate-500">
          Form {rotation.position} of {rotation.total}
        </span>
        <Link
          href={`/forms/${rotation.nextCode}`}
          className="text-right font-semibold text-blue-700 underline"
        >
          Form {rotation.nextCode}
          {nextPage ? ` — ${nextPage.name}` : ""} →
        </Link>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Walk through the forms one by one and add each one you want to
        file together.{" "}
        <Link href="/forms" className="text-blue-700 underline">
          See all forms
        </Link>
      </p>
    </nav>
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <p className="text-sm font-semibold text-niptei-blue">
        Immigration with NIPTEI
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Form {page.code} — {page.name}
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>

      {page.deadlineChip && (
        <p className="mt-4 inline-block rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900">
          Deadline: {page.deadlineChip}
        </p>
      )}

      {rotationNav}

      {/* The documents you need for this form — your personal
          checklist. Items come only from the form's checklist
          template or the bundles.ts catalog; a form with no
          checklist data anywhere says so plainly. */}
      <section aria-label="Documents you need" className={cardClass}>
        <h2 className="text-base font-semibold">
          Your personal checklist starts with…
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          These are the documents you need for Form {page.code}. The
          first items are below, free. The full checklist opens with{" "}
          <Link href="/pricing" className="text-blue-700 underline">
            membership
          </Link>
          , or free for the forms in your purchased case — a client
          who paid for a case never pays again to see their own
          checklist.
        </p>
        {page.checklist.source === "none" ? (
          <p className="mt-2 text-sm text-slate-700">
            The documents you need for this form open with your
            personal checklist when you start, built from the official
            USCIS instructions for Form {page.code}.
          </p>
        ) : (
          <>
            {page.checklist.sharedTemplate && page.checklist.templateName && (
              <p className="mt-2 text-xs text-slate-500">
                This checklist comes from the shared template:{" "}
                {page.checklist.templateName}.
              </p>
            )}
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {page.checklist.freeItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {page.checklist.hiddenCount > 0 && (
              <p className="mt-2 text-sm text-slate-600">
                +{page.checklist.hiddenCount} more — the full
                checklist opens with membership, or free for the
                forms in your purchased case.
              </p>
            )}
          </>
        )}
        {landing && (
          <p className="mt-2 text-xs text-slate-500">
            This is the checklist from the locked form catalog. Your
            provider confirms which items apply to your case — nothing is
            filed until you have read every draft and signed it.
          </p>
        )}
      </section>

      {/* Method choice → calculation → add to cart (or the form's
          locked no-sale state). */}
      <section aria-label="Price and checkout" className={cardClass}>
        <h2 className="text-base font-semibold">
          The price, line by line
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Our preparation fee and the USCIS fee are always on
          separate lines — never combined into one charge.
        </p>
        <div className="mt-3">
          {page.buyKind === "ladder" ||
          page.buyKind === "ar11" ||
          page.buyKind === "flat" ? (
            <>
              {page.buyKind === "flat" && (
                <p className="mb-3 text-sm text-slate-700">
                  Form {page.code} carries its own locked flat
                  preparation price —{" "}
                  <strong>
                    {page.buyPriceCents !== null
                      ? formatCents(page.buyPriceCents)
                      : ""}
                  </strong>{" "}
                  — instead of the per-method ladder.
                </p>
              )}
              {page.buyKind === "ar11" && (
                <p className="mb-3 text-sm text-slate-700">
                  Form AR-11 is the one per-form exception: a single
                  price of{" "}
                  <strong>
                    {page.buyPriceCents !== null
                      ? formatCents(page.buyPriceCents)
                      : ""}
                  </strong>
                  , with no method ladder.
                </p>
              )}
              <FormBuyBox
                formCode={page.code}
                buyKind={page.buyKind}
                methods={page.methods}
                govFeeLines={page.govFeeLines}
                uscisKnownCents={page.uscisKnownCents}
                uscisComplete={page.uscisComplete}
                perMethodButtons={page.code !== "I-589"}
                buyPriceKey={page.buyPriceKey}
                buyPriceCents={page.buyPriceCents}
              />
            </>
          ) : page.buyKind === "quoted" && page.unpriced ? (
            <div className="text-sm">
              <p>
                <strong>{page.unpriced.pricingState}</strong>
              </p>
              <p className="mt-1 text-slate-700">{page.unpriced.nextStep}</p>
              <p className="mt-3">
                <Link
                  href="/leads"
                  className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Request a pricing quote →
                </Link>
              </p>
            </div>
          ) : page.buyKind === "medical" && page.unpriced ? (
            <div className="text-sm">
              <p>
                <strong>{page.unpriced.pricingState}</strong>
              </p>
              <p className="mt-1 text-slate-700">
                The medical exam itself is completed, signed, and
                sealed by a USCIS-designated civil surgeon — we never
                touch the surgeon&apos;s sections. We prepare only
                Part 1 (your own information) when this form rides
                with a case.
              </p>
              <p className="mt-1 text-slate-700">{page.unpriced.nextStep}</p>
              <p className="mt-3">
                <Link
                  href="/leads"
                  className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
                >
                  Ask for help arranging the exam →
                </Link>
              </p>
            </div>
          ) : page.buyKind === "attorney_only" ? (
            <div className="text-sm">
              <p>
                <strong>{UNLOCK_G28}</strong>
              </p>
              <p className="mt-1 text-slate-700">
                A document preparer never sells Form {page.code}. If
                you are filing your own case, you do not need this
                form — it is how an attorney or DOJ-accredited
                representative tells USCIS they represent you.
              </p>
              <p className="mt-3">
                <Link
                  href="/professionals"
                  className="inline-block rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
                >
                  Find a verified professional →
                </Link>
              </p>
            </div>
          ) : page.buyKind === "included" ? (
            <p className="text-sm text-slate-700">
              This is a supporting form — it carries no preparation
              fee and no USCIS fee. It is included at $0 with any
              case, and the form itself is always free from USCIS.
              We only ever charge for our work.
            </p>
          ) : (
            <p className="text-sm text-slate-700">
              This is a combined bundle — forms filed together, and
              the method ladder applies to each form in it. The
              combined bundle price is <strong>TO BE CONFIRMED</strong>{" "}
              — no combined price has been set yet, so nothing is
              charged for the bundle as a whole. Ask for a quote
              below and your written quote confirms the price before
              you pay anything.
            </p>
          )}
        </div>
        {page.code === "I-589" && (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            There is also an all-in asylum bundle: Form I-589
            preparation plus the personal statement report for $850
            all-in.{" "}
            <Link href="/bundles/humanitarian-asylum" className="font-semibold underline">
              See the asylum bundle in full →
            </Link>
          </p>
        )}
      </section>

      {page.usuallyFiledWith.length > 0 && (
        <section aria-label="Usually filed with" className={cardClass}>
          <h2 className="text-base font-semibold">Usually filed with</h2>
          <p className="mt-1 text-sm text-slate-600">
            Form {page.code} is often filed together with other
            forms in a bundle. A bundle is a suggestion, never an
            automatic switch — you choose.
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {page.usuallyFiledWith.map((b) => (
              <li
                key={b.slug}
                className="flex items-baseline justify-between gap-4"
              >
                <span>
                  {b.title}{" "}
                  <Link
                    href={`/bundles/${b.slug}`}
                    className="font-semibold text-blue-700 underline"
                  >
                    See this bundle in full
                  </Link>
                </span>
                <span className="font-semibold">
                  {b.priceCents > 0 ? formatCents(b.priceCents) : "Included — $0"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {landing && (
        <section
          aria-label="Fees"
          className="mt-6 rounded border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="text-base font-semibold">Fees — shown separately</h2>
          <p className="mt-2 text-sm">
            Preparation fee: <strong>{landing.serviceFeeText}</strong>
            {landing.feeLocked
              ? ""
              : " — no locked service fee for this form yet; your written quote confirms it before you pay anything."}
          </p>
          <p className="mt-1 text-sm text-slate-700">
            Government fee: {landing.governmentFeeNote}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Our preparation fee and the USCIS / government fee are always
            separate — never combined into one total.
          </p>
        </section>
      )}

      {landing && (
        <section
          aria-label="What each level means"
          className={cardClass}
        >
          <h2 className="text-base font-semibold">What each level means</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {LEVEL_ORDER.map((level) => (
              <li key={level}>
                <span className="font-semibold">{LEVEL_LABEL[level]}</span>{" "}
                — {LEVEL_SHORT[level]}
                <span className="block text-slate-600">
                  {LEVEL_MEANING[level]}
                </span>
              </li>
            ))}
          </ul>
          {landing.feeLocked ? (
            <p className="mt-2 text-sm">
              You choose how this form is prepared. Prepared With You
              ($250) is a live session — you fill in the form in your own
              account while your preparer teaches you live. Prepared For
              You ($450) is our hands start to finish — we fill it in for
              you on Zoom inside your own account; the first hour is
              included, and if we go past it together, each extra half
              hour is $75, the same for every form, and we tell you at
              45 minutes where we stand. DIY ($25) and Review ($150)
              stay as choices on every form — the method is yours to
              pick, never forced. Guided DIY ($75) — the video course
              alone, no live human — is not available yet: it opens for
              a form only when that form&apos;s teaching videos are
              ready.
            </p>
          ) : (
            <p className="mt-2 text-sm">
              This is a combined bundle — forms filed together, and the levels
              above apply to each form in it. The combined bundle price is{" "}
              <strong>TO BE CONFIRMED</strong> — no combined price has been set
              yet, so nothing is charged for the bundle as a whole. Ask for a
              quote below and your written quote confirms the price before you
              pay anything.
            </p>
          )}
          <p className="mt-2 text-sm">{COMPLETENESS_PROMISE}</p>
          <p className="mt-2 text-sm">
            Pay in Full, or Pay in 3 on single forms — no extra fee (bundles are Pay in Full only). Not sure which level? Free 15-minute call:{" "}
            <a href="tel:+17729716129" className="underline">
              (772) 971-6129
            </a>
            .
          </p>
        </section>
      )}

      {guide && (
        <section aria-label="Filing facts" className={cardClass}>
          <h2 className="text-base font-semibold">
            Filing facts — from the official USCIS guide data
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {guide.edition && (
              <li>
                <span className="font-semibold">Edition:</span>{" "}
                {guide.edition}
                {guide.verifiedDate
                  ? ` (verified ${guide.verifiedDate})`
                  : ""}
              </li>
            )}
            {guide.filingMethods.length > 0 && (
              <li>
                <span className="font-semibold">How it is filed:</span>{" "}
                {guide.filingMethods
                  .map((m) => (m === "online" ? "Online" : "Paper"))
                  .join(" · ")}
              </li>
            )}
            <li>
              <span className="font-semibold">Where to file:</span>{" "}
              {guide.whereToFile}
            </li>
            {guide.feeNote && (
              <li>
                <span className="font-semibold">USCIS fee note:</span>{" "}
                {guide.feeNote}
              </li>
            )}
          </ul>
          {guide.warnings.length > 0 && (
            <div className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {guide.warnings.map((w) => (
                <p key={w} className="mt-1 first:mt-0">
                  {w}
                </p>
              ))}
            </div>
          )}
          <p className="mt-3 text-sm text-slate-700">{guide.unlockNote}</p>
          <p className="mt-2 text-sm">
            <a
              href={guide.uscisUrl}
              className="font-semibold text-blue-700 underline"
              target="_blank"
              rel="noreferrer"
            >
              Official USCIS page for Form {page.code} →
            </a>
          </p>
          <p className="mt-2 text-xs text-slate-500">{guide.sourceNote}</p>
        </section>
      )}

      <p className="mt-6">
        <Link
          href="/leads"
          className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          Ask for help with Form {page.code} →
        </Link>{" "}
        <Link
          href="/professionals"
          className="inline-block rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
        >
          Find a verified professional →
        </Link>
      </p>

      {rotationNav}

      <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {SEO_NO_RANKING_NOTE}
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
    </main>
  );
}
