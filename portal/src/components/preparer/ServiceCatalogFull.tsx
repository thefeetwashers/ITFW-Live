// Service Catalog (full) — Command Center Catalog tab.
// Renders buildCatalog(): every price on the platform, read at
// render time from the same locked price book Checkout charges
// from. One primary action: the link to the public pricing page.
"use client";

import { buildCatalog, type CatalogPriceRow } from "@/lib/serviceCatalogFull";
import { appPath } from "@/lib/apiPath";

/** cents -> "$X,XXX" when whole dollars, "$19.70" when not. */
export function formatMoney(cents: number): string {
  const dollars = cents / 100;
  return dollars % 1 === 0
    ? `$${Math.round(dollars).toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function PriceRow({ row }: { row: CatalogPriceRow }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-800">{row.label}</span>
      {row.offered ? (
        <span className="cc-num font-semibold text-slate-900">{formatMoney(row.amountCents)}</span>
      ) : (
        <span className="cc-chip cc-chip-founder">Not yet available</span>
      )}
    </li>
  );
}

export default function ServiceCatalogFull() {
  const catalog = buildCatalog();

  return (
    <section
      aria-labelledby="service-catalog-full-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="service-catalog-full-heading" className="text-xl font-bold">
        Service Catalog — every price on the platform, from the locked price book
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        This catalog reads the same locked price book the checkout charges from — a price
        cannot disagree here.
      </p>
      <p className="mt-3">
        <a
          href={appPath("/pricing")}
          className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
        >
          See the public pricing page
        </a>
      </p>

      <h3 className="mt-6 text-base font-semibold">Ways to Work</h3>
      <ul className="mt-1">
        {catalog.methods.map((m) => (
          <li key={m.key} className="border-b border-slate-100 py-2 last:border-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="text-slate-800">{m.label}</span>
              {m.offered ? (
                <span className="cc-num font-semibold text-slate-900">{formatMoney(m.amountCents)}</span>
              ) : (
                <span className="cc-chip cc-chip-founder">Not yet available</span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{m.note}</p>
          </li>
        ))}
      </ul>

      <h3 className="mt-6 text-base font-semibold">Bundles</h3>
      <p className="mt-1 text-xs text-slate-500">Every bundle is Pay in Full only.</p>
      <ul className="mt-1 space-y-3">
        {catalog.bundles.map((b) => (
          <li key={b.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-slate-800">{b.title}</span>
              {b.paths ? (
                <span className="text-xs font-medium text-slate-600">Priced per path — Pay in Full only</span>
              ) : (
                <span className="font-semibold text-slate-900">
                  {b.priceNote}
                  <span className="ml-2 text-xs font-medium text-slate-600">Pay in Full only</span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Forms: {b.forms.join(", ")}
              {b.paths ? "" : ` · ${b.billableCount} billable form(s)`}
            </p>
            {b.savingCents > 0 ? (
              <p className="mt-1 text-sm font-semibold text-green-700">
                You save {formatMoney(b.savingCents)} (full set only)
              </p>
            ) : null}
            {b.paths ? (
              <ul className="mt-1 space-y-1">
                {b.paths.map((p) => (
                  <li key={p.title} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="text-slate-700">
                      {p.title} · {p.billableCount} billable form(s)
                    </span>
                    <span className="cc-num font-semibold text-slate-900">
                      {p.priceNote ||
                        (p.priceCents !== null ? formatMoney(p.priceCents) : "Price not wired")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {b.note ? <p className="mt-1 text-xs text-slate-500">{b.note}</p> : null}
          </li>
        ))}
      </ul>

      <h3 className="mt-6 text-base font-semibold">Add-Ons &amp; Extras</h3>
      <ul className="mt-1">
        {catalog.addOns.map((r) => (
          <PriceRow key={r.key} row={r} />
        ))}
      </ul>

      <h3 className="mt-6 text-base font-semibold">Membership</h3>
      <ul className="mt-1">
        {catalog.memberships.map((r) => (
          <PriceRow key={r.key} row={r} />
        ))}
      </ul>

      <h3 className="mt-6 text-base font-semibold">Professional Rent</h3>
      <ul className="mt-1">
        {catalog.rent.map((r) => (
          <PriceRow key={r.key} row={r} />
        ))}
      </ul>
    </section>
  );
}
