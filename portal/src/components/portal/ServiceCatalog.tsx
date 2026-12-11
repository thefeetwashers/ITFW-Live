// (a) Master Form & Service Bundle Catalog with auto-checklists.
// Extends lib/bundles.ts — no competing catalog. Selecting a service
// loads its required documents, family slots, and USCIS / NVC fee
// breakdown using ONLY locked prices / fees; unverifiable items are
// marked TO BE CONFIRMED, never invented.
// Locked bundle price: Family Adjustment Bundle $999 flat (one
// price, no tiers). $1,200 / $600 / $300 in pastes are EXAMPLE.
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BUNDLE_TEMPLATES,
  FAMILY_ADJUSTMENT_BUNDLE,
  SERVICE_CATALOG_ORDER,
} from "@/lib/bundles";
import {
  CATALOG_COUNT_NOTE,
  CATALOG_STANDALONE_FORM_COUNT,
} from "@/lib/catalogAudit";
import {
  LEVEL_MEANING,
  LEVEL_SHORT,
  LEVEL_ORDER,
  COMPLETENESS_PROMISE,
  type ServiceLevelKey,
} from "@/lib/tierDescriptions";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";
import { formPageExists } from "@/lib/formPages";
import RequestQuoteForm from "@/components/portal/RequestQuoteForm";

const LEVEL_LABEL: Record<ServiceLevelKey, string> = {
  diy: "DIY — $25 per form",
  review: "Review — $150 per form",
  we_file_it: "Prepared With You — $250 per form",
  for_you: "Prepared For You — $450 per form",
};

export default function ServiceCatalog() {
  const ordered = useMemo(
    () =>
      SERVICE_CATALOG_ORDER.map((code) =>
        BUNDLE_TEMPLATES.find((b) => b.formCode === code)
      ).filter((b): b is NonNullable<typeof b> => Boolean(b)),
    []
  );
  const [selected, setSelected] = useState(ordered[0]?.formCode ?? "I-130");
  const bundle = ordered.find((b) => b.formCode === selected) ?? ordered[0];

  if (!bundle) return null;

  return (
    <section
      aria-labelledby="service-catalog-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="service-catalog-heading" className="text-base font-semibold">
        Master Form &amp; Service Bundle Catalog
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Select a service to load its required documents, family slots, and
        fee breakdown. Only locked prices / fees are shown as locked;
        everything else is TO BE CONFIRMED. Family Adjustment Bundle
        (locked): ${(FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100).toLocaleString("en-US")} flat —{" "}
        {FAMILY_ADJUSTMENT_BUNDLE.forms.map((f, i) => (
          <span key={f}>
            {i > 0 ? ", " : ""}
            {formPageExists(f) ? (
              <Link href={`/forms/${f}`} className="text-blue-700 underline">
                {f}
              </Link>
            ) : (
              f
            )}
          </span>
        ))}
        . $1,200 / $600 / $300 figures in pastes are EXAMPLE, not
        locked prices.
      </p>
      <p className="mt-1 text-sm text-slate-600">
        Full form directory (audited Nov 19, 2026):{" "}
        <strong>{CATALOG_STANDALONE_FORM_COUNT} forms listed.</strong>{" "}
        {CATALOG_COUNT_NOTE}
      </p>

      {/* What each level means — flat model (Dec 10, 2026).
          Same wording as the public site (tierDescriptions.ts), so the
          two surfaces never disagree. No tiers, no badges: DIY $25 ·
          Review $150 · Prepared With You $250, flat per form. */}
      <div className="mt-4 rounded border border-slate-200 p-3">
        <h3 className="text-sm font-semibold">What each level means</h3>
        <ul className="mt-2 space-y-2 text-sm">
          {LEVEL_ORDER.map((level) => (
            <li key={level}>
              <span className="font-semibold">{LEVEL_LABEL[level]}</span>{" "}
              — {LEVEL_SHORT[level]}
              <span className="block text-slate-600">{LEVEL_MEANING[level]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm">
          Family Adjustment Bundle: $
          {(FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100).toLocaleString("en-US")} flat —{" "}
          {FAMILY_ADJUSTMENT_BUNDLE.forms.join(", ")}. I-130A is included
          with I-130 at no extra charge, and I-693 is a free medical-exam
          booking (the doctor&apos;s fee of $250–$500 is paid to the
          doctor). Need a household member&apos;s income to qualify? Form
          I-864A is an add-on for $150 — the household member signs it.
        </p>
        <p className="mt-2 text-sm">{COMPLETENESS_PROMISE}</p>
        <p className="mt-2 text-sm">
          Pay in Full, or Pay in 3 on single forms — no extra fee (bundles are Pay in Full only). Not sure which level? Free 15-minute
          call: <a href="tel:+17729716129" className="underline">(772) 971-6129</a>.
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Services">
        {ordered.map((b) => (
          <button
            key={b.formCode}
            type="button"
            onClick={() => setSelected(b.formCode)}
            aria-pressed={b.formCode === selected}
            className={`rounded px-3 py-1.5 text-sm font-semibold ${
              b.formCode === selected
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            {b.formCode}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded border border-slate-200 p-3">
        <h3 className="text-sm font-semibold">
          {formPageExists(bundle.formCode) ? (
            <Link
              href={`/forms/${bundle.formCode}`}
              className="text-blue-700 underline"
            >
              {bundle.formCode} — {bundle.name}
            </Link>
          ) : (
            <>
              {bundle.formCode} — {bundle.name}
            </>
          )}
        </h3>
        {formPageExists(bundle.formCode) && (
          <p className="mt-1 text-sm text-slate-600">
            Open the Form {bundle.formCode} page for the documents you
            need for this form and its full price.
          </p>
        )}
        <p className="mt-1 text-sm">
          <span className="font-semibold">Family slots: </span>
          {bundle.familySlots ?? "TO BE CONFIRMED"}
        </p>
        <p className="mt-1 text-sm">
          <span className="font-semibold">Clerical prep fee: </span>
          {bundle.serviceFee ? (
            <>${bundle.serviceFee.flat} (locked flat fee — Prepared With You)</>
          ) : (
            <span className="font-semibold text-amber-700">
              TO BE CONFIRMED — no locked service fee for this bundle yet.
            </span>
          )}
        </p>

        <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Fee breakdown (prep fee and government fees kept separate)
        </h4>
        {bundle.feeBreakdown ? (
          <ul className="mt-1 space-y-1 text-sm">
            {bundle.feeBreakdown.map((line) => (
              <li key={line.label} className="flex flex-wrap justify-between gap-2">
                <span>
                  {line.label}
                  {line.note ? (
                    <span className="block text-xs text-slate-500">
                      {line.note}
                    </span>
                  ) : null}
                </span>
                <span className={line.locked ? "" : "font-semibold text-amber-700"}>
                  {line.amount}
                  {line.locked ? " (locked)" : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm">{bundle.uscisFeeNote}</p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          USCIS fee note: {bundle.uscisFeeNote}
        </p>

        <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Required documents — auto-checklist
        </h4>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {bundle.checklist.map((c) => (
            <li key={c.label}>
              {c.label}{" "}
              {c.status === "to_be_confirmed" && (
                <span className="text-xs font-semibold text-amber-700">
                  (to be confirmed)
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* More ways to get help — the locked DIY / Review ladder.
          Prices read from the locked Stripe list (stripePrices.ts),
          never typed by hand. */}
      <div className="mt-4 rounded border border-slate-200 p-3">
        <h3 className="text-sm font-semibold">More ways to get help</h3>
        <ul className="mt-2 space-y-1 text-sm">
          <li>
            <strong>DIY — ${(LOCKED_PRICE_BY_KEY.diy_form.amountCents / 100).toFixed(0)} per form:</strong>{" "}
            do it yourself with our forms and checklists. The Preparer
            section stays blank — no assigned professional.
          </li>
          <li>
            <strong>DIY Bundle — ${(LOCKED_PRICE_BY_KEY.diy_bundle.amountCents / 100).toFixed(0)}:</strong>{" "}
            do it yourself for the whole bundle.
          </li>
          <li>
            <strong>Review — ${(LOCKED_PRICE_BY_KEY.review_form.amountCents / 100).toFixed(0)} per form:</strong>{" "}
            a preparer reviews your finished form once and shows you what
            to fix.
          </li>
          <li>
            <strong>Review Bundle — ${(LOCKED_PRICE_BY_KEY.review_bundle.amountCents / 100).toFixed(0)}:</strong>{" "}
            a preparer reviews your whole bundle once.
          </li>
          <li>
            <strong>Prepared With You — ${(LOCKED_PRICE_BY_KEY.we_file_it_form.amountCents / 100).toFixed(0)} per form:</strong>{" "}
            a live session — you fill in the form in your own account
            while your preparer teaches you live (AR-11 is the one
            exception at ${(LOCKED_PRICE_BY_KEY.ar11.amountCents / 100).toFixed(2)}).
          </li>
          <li>
            <strong>Prepared For You — ${(LOCKED_PRICE_BY_KEY.prepared_for_you_form.amountCents / 100).toFixed(0)} per form:</strong>{" "}
            we fill in the form for you on Zoom, inside your own
            account — first hour included, each extra half hour +$75.
          </li>
          <li>
            <strong>Member — ${(LOCKED_PRICE_BY_KEY.member_monthly.amountCents / 100).toFixed(0)}/month or ${(LOCKED_PRICE_BY_KEY.member_yearly.amountCents / 100).toFixed(0)}/year:</strong>{" "}
            membership on its own — it never includes preparation or
            USCIS fees.
          </li>
        </ul>
        <p className="mt-2 text-sm">{COMPLETENESS_PROMISE}</p>
      </div>

      {/* Unpriced forms — quoted individually, never priced by invention. */}
      <RequestQuoteForm />
    </section>
  );
}
