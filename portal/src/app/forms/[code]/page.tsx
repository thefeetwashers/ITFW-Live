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
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildServiceJsonLd,
  SEO_DISCLAIMER,
  SEO_NO_RANKING_NOTE,
} from "@/lib/seo";
import {
  allFormPageCodes,
  formatCents,
  formPageFaqs,
  formRotation,
  resolveFormPage,
  FREE_REFERENCE_WHAT,
} from "@/lib/formPages";
import { UNLOCK_G28 } from "@/lib/uscisFilingGuides";
import { GUIDED_DIY_AVAILABLE_FORM_CODES } from "@/lib/stripePrices";
import { BUILT_IN_NEWS } from "@/lib/immigrationNews";
import type { ServiceRequested } from "@/lib/lifecycle";
import FormBuyBox from "@/components/forms/FormBuyBox";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";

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
    return {
      title: page.landing.title,
      description: page.landing.description,
      alternates: { canonical: `https://immigration.niptei.com/app/forms/${page.code}` },
    };
  }
  return {
    title: `Form ${page.code} — ${page.name}: documents needed, fees & help | Immigration with NIPTEI`,
    description:
      `Documents needed for Form ${page.code} (${page.name}), the government fee on its own line, and the preparation methods with real locked prices. ` +
      `Document-preparation help only — not a law firm, not affiliated with USCIS. ${SEO_DISCLAIMER}`,
    alternates: { canonical: `https://immigration.niptei.com/app/forms/${page.code}` },
  };
}

const cardClass =
  "mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm";

export default function FormLandingPage({ params }: { params: { code: string } }) {
  const page = resolveFormPage(params.code);
  if (!page) notFound();
  const landing = page.landing;
  const guide = page.guide;
  // Guided DIY availability for THIS form, from the per-form gate
  // (stripePrices.ts) as resolved into the page model — the prose
  // below follows it, so a form whose video verifies never needs a
  // copy edit here. The gate list is empty today: both flags are
  // false and the prose renders exactly as before the gate.
  const guidedDiyOffered =
    page.methods.find((m) => m.key === "guided_diy")?.offered === true;
  const anyGuidedDiyAvailable = GUIDED_DIY_AVAILABLE_FORM_CODES.length > 0;
  // Page-specific structured data (Dec 11, 2026, "Nothing Missing"
  // pass): the FAQ JSON-LD is built from THIS page's FAQs (rendered
  // visibly below), the breadcrumb is the page's real hierarchy,
  // and the Service offers are the page's real locked prices only.
  // No AggregateRating is ever emitted — no verified review
  // aggregate exists to publish.
  const pageFaqs = formPageFaqs(page);
  const faqJsonLd = buildFaqJsonLd(pageFaqs);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "All forms", path: "/forms" },
    { name: `Form ${page.code} — ${page.name}`, path: `/forms/${page.code}` },
  ]);
  const serviceOffers =
    page.buyKind === "ladder"
      ? page.methods
          .filter((m) => m.offered)
          .map((m) => ({ name: `${m.label} — Form ${page.code}`, priceCents: m.cents }))
      : page.buyPriceCents !== null
        ? [{ name: `Form ${page.code} preparation`, priceCents: page.buyPriceCents }]
        : [];
  const serviceJsonLd =
    serviceOffers.length > 0
      ? buildServiceJsonLd({
          name: `Form ${page.code} — ${page.name} preparation help`,
          description: `Document-preparation help for Form ${page.code} (${page.name}). Our fee and the USCIS fee are always on separate lines. Not a law firm, not affiliated with USCIS.`,
          path: `/forms/${page.code}`,
          offers: serviceOffers,
        })
      : null;
  const relatedNews = BUILT_IN_NEWS.filter((n) => n.forms.includes(page.code));
  const leadService: ServiceRequested = (
    ["I-130", "I-485", "N-400", "I-589", "I-821"] as string[]
  ).includes(page.code)
    ? (page.code as ServiceRequested)
    : "other";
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
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {serviceJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceJsonLd) }}
        />
      )}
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
          ) : page.buyKind === "reference" ? (
            <p className="text-sm text-slate-700">
              This is a free USCIS reference —{" "}
              {FREE_REFERENCE_WHAT[page.code] ??
                "an official USCIS reference"}
              . It is not a form we prepare or sell, and there is
              nothing to buy on this page: the reference itself is
              always free from USCIS, at the official link on this
              page. We only ever charge for our work on a real
              filing.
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
                <span className="font-semibold">{b.priceText}</span>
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
              45 minutes where we stand.{" "}
              {page.code === "I-589" &&
                "One exception — asylum: the extra half-hour charge never applies to Form I-589; the $450 covers the session, however long it takes together. "}
              Prepared For You also includes
              the Guided DIY video course for this form — yours the day
              it opens, at no extra charge;{" "}
              {guidedDiyOffered
                ? "this form's course is ready now."
                : anyGuidedDiyAvailable
                  ? "this form's course is not ready yet — it opens the day its own teaching videos are published."
                  : "no course exists for any form yet."}{" "}
              Prepared With You ($250) does not include the
              course — a client may buy both. DIY ($25) and Review ($150)
              stay as choices on every form — the method is yours to
              pick, never forced.{" "}
              {guidedDiyOffered ? (
                <>
                  Guided DIY ($75) — the video course alone, no live
                  human — is available for this form: its teaching
                  videos are ready, in the buy box above.
                </>
              ) : (
                <>
                  Guided DIY ($75) — the video course alone, no live
                  human — is not available yet: it opens for a form
                  only when that form&apos;s teaching videos are
                  ready.
                </>
              )}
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

      {/* Page FAQs — the same Q&A the FAQPage JSON-LD carries, so
          the structured data never claims content the page does
          not show. Answers come from this page's own data only. */}
      <section aria-label="Questions about this form" className={cardClass}>
        <h2 className="text-base font-semibold">
          Questions about Form {page.code}
        </h2>
        <div className="mt-2 space-y-3">
          {pageFaqs.map((f) => (
            <div key={f.question}>
              <h3 className="text-sm font-semibold">{f.question}</h3>
              <p className="mt-0.5 text-sm text-slate-700">{f.answer}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Internal links — the free tool and the news that actually
          relate to THIS form, never a generic link farm. */}
      <section aria-label="Keep learning" className={cardClass}>
        <h2 className="text-base font-semibold">Keep learning</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {guide && (
            <li>
              <Link
                href={`/free-tools/filing-guide/${page.code}`}
                className="font-semibold text-blue-700 underline"
              >
                Free filing guide for Form {page.code} — the questions USCIS asks →
              </Link>
            </li>
          )}
          {["I-90", "I-765", "N-400", "I-130", "I-485", "I-589"].includes(page.code) && (
            <li>
              <Link
                href={`/do-it-yourself?form=${page.code}`}
                className="font-semibold text-blue-700 underline"
              >
                Can you file Form {page.code} yourself? Take the free Honest Difficulty Grader →
              </Link>
            </li>
          )}
          {page.code === "I-864" && (
            <li>
              <Link
                href="/free-tools/sponsor-income"
                className="font-semibold text-blue-700 underline"
              >
                Free Sponsor Qualifier — check the sponsor&apos;s income and assets →
              </Link>
            </li>
          )}
          {page.code === "I-912" && (
            <li>
              <Link
                href="/fee-waiver"
                className="font-semibold text-blue-700 underline"
              >
                Fee waiver (Form I-912) — the checklist, not a decision →
              </Link>
            </li>
          )}
          {(page.code === "I-693" || page.code === "I-485") && (
            <li>
              <Link
                href="/free-tools/uscis-tools#find-a-doctor"
                className="font-semibold text-blue-700 underline"
              >
                Find a USCIS civil surgeon — the official doctor locator for the medical exam →
              </Link>
            </li>
          )}
          {page.code === "I-589" && (
            <li>
              <Link
                href="/free-tools/uscis-tools#asylum-ead-clock"
                className="font-semibold text-blue-700 underline"
              >
                The asylum work-permit clock — 150 days to apply, 180 days to be eligible →
              </Link>
            </li>
          )}
          {page.code === "I-765" && (
            <li>
              <Link
                href="/free-tools/uscis-tools#asylum-ead-clock"
                className="font-semibold text-blue-700 underline"
              >
                Filing on a pending asylum case? The 180-day asylum EAD clock, explained →
              </Link>
            </li>
          )}
          {page.code === "N-400" && (
            <li>
              <Link
                href="/free-tools/uscis-tools#find-a-class"
                className="font-semibold text-blue-700 underline"
              >
                Find a free English or citizenship class near you — USCIS&apos;s class locator →
              </Link>
            </li>
          )}
          {relatedNews.map((n) => (
            <li key={n.id}>
              <Link href="/news" className="font-semibold text-blue-700 underline">
                News that may affect Form {page.code}: {n.title} ({n.date}) →
              </Link>
            </li>
          ))}
          <li>
            <Link href="/book" className="font-semibold text-blue-700 underline">
              Book the free 15-minute call — help choosing, never a gate →
            </Link>
          </li>
        </ul>
      </section>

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

      <PageLeadCapture
        sourcePage={`/forms/${page.code}`}
        sourceLabel={`Form ${page.code} page`}
        defaultService={leadService}
        defaultNeed={`Help with Form ${page.code} — ${page.name}`}
      />

      <div className="mt-6">
        <AskNipteiChat context="storefront" />
      </div>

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
