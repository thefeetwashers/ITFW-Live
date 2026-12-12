// Standalone bundle pages — /bundles/<slug> (Dec 11, 2026).
//
// Founder directive (Dec 11, 2026 ~2:10 PM EST): every bundle stands
// alone, with its own pricing, separate from the one-by-one forms —
// and every bundle page explains, powerfully and in plain language,
// WHY its forms are filed together. Page design (locked):
//   1. Bundle name + ONE price at the top, Pay in Full only. Only
//      the Family Bundle shows a saving (the real one: $999 vs the
//      $1,250 one-by-one total); no other bundle claims a saving.
//   2. "Why these forms travel together" — the locked explanation
//      copy in src/lib/bundlePages.ts, honesty lines intact (no
//      approval is ever promised).
//   3. The stages drawn as a path, from the locked cheatsheet data.
//   4. The cart-format price block: the bundle line carrying its
//      method (Prepared With You), "Our preparation fees" subtotal,
//      one government-fee line per form from the site's verified fee
//      data (fallback text where the data states no confirmed
//      figure — never an invented fee), the government-fee subtotal,
//      and the full total.
//   5. "Your personal checklist starts with…" — a checklist section
//      for EVERY form in the bundle (founder addition, Dec 11, 2026
//      ~2:21 PM EST), built from the site's real per-form checklist
//      data; the first items show free and the full checklists open
//      with membership or with the purchase (the locked access
//      model).
//   6. The method note: bundles are Prepared With You; Prepared For
//      You is not sold on bundles.
//
// All figures resolve from src/lib/bundlePages.ts (which resolves
// from bundlePrices / bundleCheatsheet / stripePrices). Nothing is
// re-typed here. Unknown slug → 404 (nothing invented).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BUNDLE_PAGES,
  bundlePageDef,
  resolveBundlePage,
  formatDollars,
  type ResolvedBundlePage,
} from "@/lib/bundlePages";
import {
  ATTORNEY_RECOMMENDED_LABEL,
  CLERICAL_BOUNDARY,
  ASYLUM_ONE_YEAR_WARNING,
} from "@/lib/bundleCheatsheet";
import {
  SEO_DISCLAIMER,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildServiceJsonLd,
  type SeoFaq,
} from "@/lib/seo";
import { formPageExists } from "@/lib/formPages";
import {
  buildBundleSelectionModel,
  validateBundleSelection,
} from "@/lib/bundleSelection";
import CheckoutButton from "@/components/CheckoutButton";
import BundleSelectorBlock from "@/components/bundles/BundleSelectorBlock";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";

/** The form code a display code belongs to — display codes may
 *  carry suffixes ("I-693 (Part 1)"); the link uses the underlying
 *  form code, and only when that form has its own /forms page. */
function baseFormCode(displayCode: string): string {
  return displayCode.replace(/ \(Part 1\)$/, "");
}

export function generateStaticParams() {
  return BUNDLE_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const def = bundlePageDef(params.slug);
  if (!def) return { title: "Bundle not found — Immigration with NIPTEI" };
  return {
    title: `${def.title} bundle | Immigration with NIPTEI`,
    description: def.metaDescription,
  };
}

function PriceBlock({ page }: { page: ResolvedBundlePage }) {
  const { def } = page;
  const isSupporting = def.bundleId === "universal-supporting";
  return (
    <section
      aria-label="Price breakdown"
      className="mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold">
        The price, line by line
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Each line carries its method. Our fee and the government fees
        are always on separate lines — the full total shows before you
        pay.
      </p>

      <div className="mt-3 space-y-2 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <span>
            <span className="font-semibold">
              {def.title} — Prepared With You
            </span>
            <span className="block text-slate-600">
              {isSupporting
                ? "Included with any case"
                : "Live session · your hands, our voice · Pay in Full only"}
            </span>
          </span>
          <span className="font-semibold">
            {isSupporting ? "$0" : formatDollars(page.priceCents)}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2">
          <span className="font-semibold">Our preparation fees</span>
          <span className="font-semibold">
            {isSupporting ? "$0" : formatDollars(page.priceCents)}
          </span>
        </div>

        {page.feeLines.map((line) => (
          <div
            key={`${line.code}-${line.label}`}
            className="flex items-baseline justify-between gap-4"
          >
            <span>
              Government fee — {line.code}
              <span className="block text-slate-600">
                {line.paidToNote} · {line.requirementLabel}
                {line.condition ? ` — ${line.condition}` : ""}
              </span>
            </span>
            <span className="text-right">{line.feeText}</span>
          </div>
        ))}

        <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2">
          <span className="font-semibold">Government fees</span>
          <span className="text-right font-semibold">
            {page.uscisComplete
              ? formatDollars(page.uscisKnownCents)
              : page.uscisKnownCents > 0
                ? `${formatDollars(page.uscisKnownCents)} for the priced lines, plus the confirmed amounts for the rest`
                : "Confirmed before you pay"}
          </span>
        </div>

        {page.priceNote && (
          <p className="text-xs text-slate-500">{page.priceNote}</p>
        )}

        <div className="flex items-baseline justify-between gap-4 border-t-2 border-slate-200 pt-2">
          <span className="font-bold">Total</span>
          <span className="text-right font-bold">
            {isSupporting
              ? "$0 — included with any case"
              : page.uscisComplete
                ? formatDollars(page.priceCents + page.uscisKnownCents)
                : `${formatDollars(page.priceCents)} (our fee) + government fees — the full total is always shown before you pay`}
          </span>
        </div>
      </div>

      {!isSupporting && (
        <p className="mt-3 text-sm text-slate-700">
          Bundles are <strong>Prepared With You</strong> — a live
          session where you fill in the forms in your own account
          while we teach you, step by step.{" "}
          <strong>Prepared For You is not sold on bundles</strong> — if
          you pick it, this bundle is Prepared With You, and we say so
          before you pay. Government fees are paid to the government,
          never to us, and are never combined into our fee.
        </p>
      )}

      {page.priceId && (
        <div className="mt-4">
          <CheckoutButton
            priceId={page.priceId}
            plan="full"
            label={`Buy the ${def.title} bundle — ${formatDollars(page.priceCents)} (Pay in Full)`}
          />
          <p className="mt-2 text-xs text-slate-500">
            Pay in Full only — no Pay in 3 on bundles. Not sure yet?
            The 15-minute choosing call is free and is never a gate:{" "}
            <a href="tel:+17729716129" className="underline">
              (772) 971-6129
            </a>
            .
          </p>
        </div>
      )}
      {isSupporting && (
        <p className="mt-3 text-sm text-slate-700">
          These forms carry no preparation fee and no USCIS fee — they
          are included at $0 with any case, and the forms themselves
          are always free from USCIS. We only ever charge for our work.
        </p>
      )}
    </section>
  );
}

export default function BundlePage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams?: { forms?: string };
}) {
  const def = bundlePageDef(params.slug);
  if (!def) notFound();
  const page = resolveBundlePage(def);
  const isSupporting = def.bundleId === "universal-supporting";
  // Select-your-forms model (Dec 11, 2026): every bundle except
  // the Asylum fixed package and the $0 Supporting bundle carries
  // the selector; its price is the client's selection, recomputed
  // server-side at checkout.
  const selectionModel = buildBundleSelectionModel(def);

  // Homepage handoff (Dec 12, 2026): the static homepage's bundle
  // selector sends the client's ticked forms as ?forms=I-130,I-485,…
  // The codes are validated against the SAME locked model the
  // checkout uses (validateBundleSelection recomputes everything
  // server-side); a valid list becomes the selector's starting
  // selection, and anything absent, malformed, or invalid falls
  // back to the page's normal defaults — a handed-off selection is
  // a starting point for the client to review, never a charge.
  const handedOffCodes: string[] | undefined = (() => {
    if (!selectionModel || !searchParams?.forms) return undefined;
    const codes = searchParams.forms
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!codes.length) return undefined;
    const v = validateBundleSelection(def.slug, codes);
    return v.ok ? v.billableCodes : undefined;
  })();

  // Page-specific structured data + visible FAQs (Dec 11, 2026,
  // "Nothing Missing" pass) — built from this bundle's own resolved
  // data only: its real price, its real form list, its real fee
  // lines. No AggregateRating is ever emitted.
  const bundleFaqs: SeoFaq[] = [
    {
      question: `How much is the ${def.title} bundle?`,
      answer: isSupporting
        ? "This bundle is included at $0 with any case — its forms carry no preparation fee and no USCIS fee."
        : selectionModel
          ? selectionModel.basePriceCents > 0
            ? `${formatDollars(selectionModel.basePriceCents)} all-in for Stage 1 — the I-589 preparation plus your personal statement report, together. Stage 2 forms (the I-765 work permit, when its time comes) are $250 each, only if your case needs them. Pay in Full only. Bundles are Prepared With You — a live session where you fill in the forms in your own account while we teach you.`
            : selectionModel.isFamily
              ? `$999 for the full set of all ${selectionModel.billableCodes.length} billable forms — the one approved saving, $251 less than the $1,250 one-by-one total. A smaller selection is $250 per form, with no saving. Pay in Full only. Bundles are Prepared With You — a live session where you fill in the forms in your own account while we teach you.`
              : selectionModel.isTrack
                ? `$250 per form — the core form is locked in, and Stage 2 forms are $250 each, only if your case needs them. There is no flat bundle price. Pay in Full only. Bundles are Prepared With You — a live session where you fill in the forms in your own account while we teach you.`
                : `$250 per form — you build the bundle: required forms are locked in, and you tick the optional forms your case needs. The full set of ${selectionModel.billableCodes.length} billable form${selectionModel.billableCodes.length === 1 ? "" : "s"} is ${formatDollars(selectionModel.fixedPriceCents ?? selectionModel.billableCodes.length * selectionModel.perFormCents)}. Pay in Full only. Bundles are Prepared With You — a live session where you fill in the forms in your own account while we teach you.`
          : `${formatDollars(page.priceCents)}, Pay in Full only. Bundles are Prepared With You — a live session where you fill in the forms in your own account while we teach you.`,
      source: "This page's own data (bundlePages.ts) — locked bundle prices",
    },
    {
      question: `Which forms are in the ${def.title} bundle?`,
      answer: page.stages
        .flatMap((s) => s.forms.map((f) => `${f.code} — ${f.label}`))
        .join("; ") + ".",
      source: "This page's own data (bundlePages.ts) — bundle stages",
    },
    {
      question: "Are government fees included in the bundle price?",
      answer:
        "No. Our preparation fee and the government fees are always on separate lines — the price block on this page lists one government-fee line per form, and government fees are paid to the government, never to us.",
      source: "This page's own data (bundlePages.ts) — fee lines",
    },
    ...(isSupporting
      ? []
      : [
          {
            question: "Can I buy Prepared For You on a bundle?",
            answer:
              "No — Prepared For You is not sold on bundles. If you pick it, this bundle is Prepared With You, and we say so before you pay.",
            source: "This page's own data (bundlePages.ts) — method note",
          } as SeoFaq,
        ]),
  ];
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Pricing", path: "/pricing" },
    { name: def.title, path: `/bundles/${def.slug}` },
  ]);
  const serviceJsonLd = buildServiceJsonLd({
    name: `${def.title} bundle — Prepared With You`,
    description: def.metaDescription,
    path: `/bundles/${def.slug}`,
    offers: [
      {
        name: selectionModel
          ? selectionModel.basePriceCents > 0
            ? `${def.title} — Prepared With You (Stage 1 all-in)`
            : selectionModel.isFamily
              ? `${def.title} — Prepared With You (full set of ${selectionModel.billableCodes.length} forms)`
              : `${def.title} — Prepared With You ($250 per form — build your bundle)`
          : `${def.title} — Prepared With You`,
        priceCents: isSupporting
          ? 0
          : selectionModel
            ? selectionModel.basePriceCents > 0
              ? selectionModel.basePriceCents
              : selectionModel.isFamily
                ? (selectionModel.fixedPriceCents ?? page.priceCents)
                : selectionModel.perFormCents
            : page.priceCents,
      },
    ],
  });

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildFaqJsonLd(bundleFaqs)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceJsonLd) }}
      />
      <p className="text-sm font-semibold text-niptei-blue">
        Immigration with NIPTEI — Bundles
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        {def.title}
      </h1>

      <p className="mt-3 text-lg">
        {isSupporting ? (
          <>
            One price: <strong>$0 — included with any case</strong>.
          </>
        ) : selectionModel ? (
          selectionModel.basePriceCents > 0 ? (
            <>
              Stage 1:{" "}
              <strong>
                {formatDollars(selectionModel.basePriceCents)} all-in
              </strong>{" "}
              — the petition and your personal statement, together.
              Add Stage 2 forms at $250 each only if your case needs
              them. Pay in Full only.
            </>
          ) : selectionModel.isFamily ? (
            <>
              The full set of {selectionModel.billableCodes.length}{" "}
              forms is{" "}
              <strong>
                {formatDollars(selectionModel.fixedPriceCents ?? 99900)}{" "}
                (save {formatDollars(selectionModel.familySavingCents)})
              </strong>{" "}
              — or build a smaller bundle at $250 per form. Pay in
              Full only.
            </>
          ) : (
            <>
              Build your bundle:{" "}
              <strong>$250 per form</strong> — required forms are
              locked in, tick only what your case needs. Pay in Full
              only.
            </>
          )
        ) : (
          <>
            One price: <strong>{formatDollars(page.priceCents)}</strong>{" "}
            — Pay in Full only.
          </>
        )}
      </p>
      {page.savingCents > 0 && !selectionModel && (
        <p className="mt-1 text-slate-700">
          Buying these forms one by one would cost{" "}
          {formatDollars(page.formsTotalCents)} — the bundle saves you{" "}
          {formatDollars(page.savingCents)}.
        </p>
      )}
      <p className="mt-2 text-slate-700">{page.sequence}</p>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>

      {page.extraNotes.length > 0 && (
        <div className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {page.extraNotes.map((note) => (
            <p key={note} className="mt-1 first:mt-0">
              {note}
            </p>
          ))}
        </div>
      )}

      <section
        aria-label="Why these forms travel together"
        className="mt-6 rounded border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">
          Why these forms travel together
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-800">{def.why}</p>
      </section>

      {def.pathId === "asylum" && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {ASYLUM_ONE_YEAR_WARNING}
        </p>
      )}
      {page.hasClericalOnly && (
        <div className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p>{CLERICAL_BOUNDARY}</p>
          <p className="mt-1 font-semibold">{ATTORNEY_RECOMMENDED_LABEL}</p>
        </div>
      )}

      <section
        aria-label="The path"
        className="mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">The path</h2>
        <div className="mt-3 space-y-3">
          {page.stages.map((stage, i) => (
            <div key={stage.title}>
              {i > 0 && (
                <p aria-hidden="true" className="pb-3 text-center text-slate-400">
                  ↓ then
                </p>
              )}
              <div className="rounded border border-slate-100 bg-slate-50 p-3">
                <h3 className="text-sm font-semibold">
                  {page.stages.length > 1 ? `Stage ${i + 1} — ` : ""}
                  {stage.title}
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {stage.forms.map((f) => (
                    <li key={`${f.code}-${f.label}`}>
                      {formPageExists(baseFormCode(f.code)) ? (
                        <Link
                          href={`/forms/${baseFormCode(f.code)}`}
                          className="font-semibold text-blue-700 underline"
                        >
                          {f.code}
                        </Link>
                      ) : (
                        <span className="font-semibold">{f.code}</span>
                      )}{" "}
                      — {f.label}
                      {f.requirement === "conditional" && f.condition
                        ? ` (${f.condition})`
                        : f.requirement === "optional"
                          ? " (optional)"
                          : ""}
                      {f.note && (
                        <span className="block text-xs text-slate-500">
                          {f.note}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {selectionModel ? (
        <BundleSelectorBlock
          model={selectionModel}
          priceNote={page.priceNote}
          initialSelectedCodes={handedOffCodes}
        />
      ) : (
        <PriceBlock page={page} />
      )}

      <section
        aria-label="Your personal checklist"
        className="mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">
          Your personal checklist starts with…
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Every form in this bundle has its own checklist. The first
          items for each form are below, free. The full checklist for
          every form opens with{" "}
          <Link href="/pricing" className="text-blue-700 underline">
            membership
          </Link>{" "}
          or when you buy the bundle — a client who paid for a case
          never pays again to see their own checklist.
        </p>
        {page.formChecklists.map((fc) => (
          <div key={fc.code} className="mt-4">
            <h3 className="text-sm font-semibold">
              {formPageExists(baseFormCode(fc.code)) ? (
                <Link
                  href={`/forms/${baseFormCode(fc.code)}`}
                  className="text-blue-700 underline"
                >
                  {fc.code} — {fc.label}
                </Link>
              ) : (
                <>
                  {fc.code} — {fc.label}
                </>
              )}{" "}
              <span className="font-normal text-slate-500">
                ({fc.requirementLabel}
                {fc.condition ? ` — ${fc.condition}` : ""})
              </span>
            </h3>
            {fc.freeItems.length > 0 ? (
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {fc.freeItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-600">
                The checklist for this form is part of your personal
                checklist — it opens free with membership, or is
                included when you buy this bundle.
              </p>
            )}
            {fc.totalItems > fc.freeItems.length && (
              <p className="mt-1 text-sm text-slate-600">
                …and {fc.totalItems - fc.freeItems.length} more items
                on the full {fc.code} checklist.
              </p>
            )}
          </div>
        ))}
        {page.alsoGather.total > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold">
              Also on your list for this bundle
            </h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {page.alsoGather.items.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            {page.alsoGather.total > page.alsoGather.items.length && (
              <p className="mt-1 text-sm text-slate-600">
                …and {page.alsoGather.total - page.alsoGather.items.length}{" "}
                more items on the full bundle checklist.
              </p>
            )}
          </div>
        )}
        {page.sheet.proofToGather && (
          <p className="mt-3 text-xs text-slate-500">
            Proof to gather: {page.sheet.proofToGather}
          </p>
        )}
      </section>

      {/* Bundle FAQs — the same Q&A the FAQPage JSON-LD carries. */}
      <section
        aria-label="Questions about this bundle"
        className="mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold">Questions about this bundle</h2>
        <div className="mt-2 space-y-3">
          {bundleFaqs.map((f) => (
            <div key={f.question}>
              <h3 className="text-sm font-semibold">{f.question}</h3>
              <p className="mt-0.5 text-sm text-slate-700">{f.answer}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-6">
        <Link
          href={page.sheet.href}
          className="inline-block rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
        >
          {page.sheet.hrefLabel} →
        </Link>{" "}
        <Link
          href="/pricing"
          className="inline-block rounded border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800"
        >
          See all prices →
        </Link>
      </p>

      <PageLeadCapture
        sourcePage={`/bundles/${def.slug}`}
        sourceLabel={`${def.title} bundle page`}
        defaultService={def.slug === "family-adjustment" ? "family_bundle" : "other"}
        defaultNeed={`Help with the ${def.title} bundle`}
      />

      <div className="mt-6">
        <AskNipteiChat context="storefront" />
      </div>

      <p className="mt-4 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
    </main>
  );
}
