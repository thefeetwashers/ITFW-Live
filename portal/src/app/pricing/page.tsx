// /pricing — the complete public pricing sheet (founder request,
// Dec 10, 2026: "Create a page for it in the Web app").
//
// Every figure on this page is transcribed from the locked pricing
// sheet (pricing-sheet-all.md, all prices locked December 10, 2026;
// the method ladder — Prepared With You $250 / Prepared For You
// $450 — locked December 11, 2026 and added the same day).
// Nothing here is computed from Stripe or the catalog at runtime —
// the page is the sheet, rendered. If a price ever changes, the
// sheet and this page change together, in the same commit.
//
// Guided DIY is listed with its honest note and is NOT linked to any
// purchase: it opens PER FORM when that form's teaching videos are
// ready — its row below reads the per-form gate in stripePrices.ts
// (GUIDED_DIY_AVAILABLE_FORM_CODES), so the day a form's video
// verifies, this page names it with no copy edit here. The list is
// empty today, so the row keeps its launch wording. The Florida
// § 501.1391 notice is NOT duplicated here — the root layout renders
// it in the site footer on every page, including this one.
import type { Metadata } from "next";
import Link from "next/link";
import { publicMetadata, PUBLIC_PAGE_META } from "@/lib/seo";
import { formPageExists } from "@/lib/formPages";
import { GUIDED_DIY_AVAILABLE_FORM_CODES } from "@/lib/stripePrices";

export const metadata: Metadata = publicMetadata("/pricing") ?? {
  title: PUBLIC_PAGE_META["/pricing"].title,
  description: PUBLIC_PAGE_META["/pricing"].description,
};

const LEVELS: { service: string; price: string; what: string }[] = [
  {
    service: "DIY",
    price: "$25 / form ($99 DIY bundle)",
    what: "The client fills and files their own forms with our checklists and tools",
  },
  {
    service: "Guided DIY",
    price: "$75 / form",
    what:
      GUIDED_DIY_AVAILABLE_FORM_CODES.length === 0
        ? "Section-by-section teaching + filing walkthrough — opens when the teaching videos are ready. Not available to buy yet."
        : `Section-by-section teaching + filing walkthrough — available now for ${GUIDED_DIY_AVAILABLE_FORM_CODES.map((c) => `Form ${c}`).join(", ")}; every other form opens when its own teaching videos are ready.`,
  },
  {
    service: "Document Review",
    price: "$150 / form",
    what: "A human checks the client's completed packet before they file",
  },
  {
    service: "Review Bundle",
    price: "$499",
    what: "Review of the entire case, all forms — one price",
  },
  {
    service: "Prepared With You",
    price: "$250 / form",
    what: "A live session on the phone or on Zoom: you fill in the form in your own account while we teach you, step by step — your hands, our voice. The video course is not included (that is Guided DIY, separate).",
  },
  {
    service: "Prepared For You",
    price: "$450 / form",
    what: "We fill in the form for you, on Zoom, inside your own account — you just answer our questions and watch it get done. Our hands, start to finish. First hour included — if we go past it together, each extra half hour is $75, the same for every form, and we tell you at 45 minutes where we stand. Includes the Guided DIY video course for this form — yours the day it opens, at no extra charge. No course exists for any form yet. A separate Prepared With You session is not stacked on top — the For You session is itself the live session.",
  },
  {
    service: "AR-11 Change of Address",
    price: "$19.70",
    what: "The one exception to the $250 Prepared With You flat price (USCIS fee: $0)",
  },
];

const BUNDLES: {
  bundle: string;
  slug: string;
  forms: string;
  /** The bundle's individual forms (lib/bundlePrices.ts forms[]) —
   *  each links to its own /forms page where one exists. */
  formCodes: string[];
  oneByOne: string;
  price: string;
  save: string;
}[] = [
  { bundle: "Family Adjustment", slug: "family-adjustment", forms: "5 (I-130, I-485, I-864, I-765, I-131)", formCodes: ["I-130", "I-485", "I-864", "I-765", "I-131"], oneByOne: "$1,250", price: "$999 — full set of 5 forms (smaller selections: $250 per form)", save: "$251 (full set only)" },
  { bundle: "K-1 Fiancé", slug: "k1-fiance", forms: "6", formCodes: ["I-129F", "I-134", "I-485", "I-864", "I-765", "I-131"], oneByOne: "$1,500", price: "$250 per form — build your bundle (full set $1,500)", save: "—" },
  { bundle: "Employment-Based", slug: "employment-based", forms: "4 (I-907 counts $0)", formCodes: ["I-140", "I-485", "I-765", "I-131"], oneByOne: "$1,000", price: "$250 per form — build your bundle (full set $1,000)", save: "—" },
  { bundle: "TPS", slug: "tps", forms: "3", formCodes: ["I-821", "I-765", "I-131"], oneByOne: "$750", price: "$250 per form — build your bundle (full set $750)", save: "—" },
  { bundle: "Cuban Adjustment", slug: "cuban-adjustment", forms: "3", formCodes: ["I-485", "I-693", "I-765", "I-131"], oneByOne: "$750", price: "$250 per form — build your bundle (full set $750)", save: "—" },
  { bundle: "Humanitarian — VAWA", slug: "humanitarian-vawa", forms: "1 core + Stage 2", formCodes: ["I-360", "I-485", "I-131"], oneByOne: "$250 a form", price: "$250 per form — I-360 core $250; Stage 2 forms $250 each", save: "—" },
  { bundle: "Consular Family", slug: "consular-family", forms: "2", formCodes: ["I-130", "I-130A", "I-864"], oneByOne: "$500", price: "$250 per form — build your bundle (full set $500)", save: "—" },
  { bundle: "DACA Renewal", slug: "daca-renewal", forms: "2", formCodes: ["I-821D", "I-765"], oneByOne: "$500", price: "$250 per form — build your bundle (full set $500)", save: "—" },
  { bundle: "Humanitarian Parole", slug: "humanitarian-parole", forms: "2", formCodes: ["I-131", "I-134", "I-765"], oneByOne: "$500", price: "$250 per form — build your bundle (full set $500)", save: "—" },
  { bundle: "Remove Conditions (I-751)", slug: "remove-conditions", forms: "1", formCodes: ["I-751"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "Citizenship (N-400)", slug: "citizenship", forms: "1", formCodes: ["N-400"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "Green Card Renewal (I-90)", slug: "green-card-renewal", forms: "1", formCodes: ["I-90"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "Humanitarian — Asylum (I-589)", slug: "humanitarian-asylum", forms: "1 + personal statement report", formCodes: ["I-589"], oneByOne: "$250", price: "$850", save: "—" },
  { bundle: "Humanitarian — U Visa (I-918)", slug: "humanitarian-u-visa", forms: "1", formCodes: ["I-918"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "T Visa (I-914)", slug: "t-visa", forms: "1", formCodes: ["I-914"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "Extend / Change Status (I-539)", slug: "extend-change-status", forms: "1–4 — you choose", formCodes: ["I-539", "I-539A", "I-134", "I-765"], oneByOne: "$250 a form", price: "$250 per form — select your forms ($250–$1,000)", save: "—" },
  { bundle: "Inadmissibility Waivers (I-601A)", slug: "inadmissibility-waivers", forms: "1", formCodes: ["I-601A", "I-601", "I-212"], oneByOne: "$250", price: "$250", save: "—" },
  { bundle: "Universal Supporting", slug: "universal-supporting", forms: "0", formCodes: ["G-1450", "G-1650", "G-1145", "G-639", "AR-11", "G-28"], oneByOne: "—", price: "Included", save: "—" },
];

const SPEED: { addon: string; price: string }[] = [
  { addon: "Rush Processing", price: "+$199 / case" },
  {
    addon: "24-Hour Express",
    price: "+$499 / case (our preparation time — never a promise about USCIS speed)",
  },
];

const AFTER_FILING: { service: string; price: string }[] = [
  { service: "RFE / NOID Response — Simple", price: "$50" },
  { service: "RFE / NOID Response — Mid", price: "$150" },
  { service: "RFE / NOID Response — Complex", price: "$250" },
  {
    service: "RFE Decoder (plain-language explanation; credited in full toward response help)",
    price: "$39",
  },
  { service: "Expedite Package", price: "$150" },
  { service: "Stuck-Case Package", price: "$99" },
  { service: "Packet Rescue", price: "$199" },
  { service: "Letter to USCIS", price: "$120 / letter" },
  { service: "Notice Explainer (human-checked)", price: "$39 / notice" },
  { service: "Mock Interview", price: "$199" },
  {
    service: "Consultation (30 min — credited in full toward an order within 7 days)",
    price: "$99",
  },
];

const DOCUMENTS: { service: string; price: string }[] = [
  { service: "Certified Translation", price: "$60 / page" },
  { service: "Sponsor Handling — “Do It For Me” (I-864 case)", price: "$75 / case" },
  {
    service: "Post-Filing Upload Handling (in the client's own USCIS/CEAC account, guided)",
    price: "$49 / submission",
  },
  { service: "Extra Printed Packet Copy", price: "$35 + actual postage" },
  { service: "I-864A — household member contract add-on", price: "$150" },
  { service: "I-864 Household Member Add-on", price: "$350" },
  { service: "FBI Rap Sheet Preparation", price: "$149" },
  { service: "FOIA Request Preparation", price: "$149" },
  { service: "Disposition Retrieval — Basic", price: "$199" },
  { service: "Disposition Retrieval — Complex", price: "$599" },
  { service: "Disposition Retrieval — Deep Search and Archival", price: "$1,050" },
  { service: "Foreign Police Clearance", price: "$179" },
  { service: "Sponsor Qualifier + document list", price: "FREE" },
  { service: "Sponsor's own uploads via secure link", price: "FREE" },
];

const RENT: { who: string; monthly: string; yearly: string }[] = [
  { who: "Document Preparer", monthly: "$49", yearly: "$490" },
  { who: "Attorney", monthly: "$99", yearly: "$990" },
  { who: "Law Student", monthly: "$35", yearly: "$350" },
  { who: "Employer", monthly: "$49", yearly: "$490" },
  {
    who: "DOJ accredited representative (nonprofit)",
    monthly: "half — $49.50 / $24.50",
    yearly: "$495 / $245",
  },
];

const HUMAN: { what: string; price: string }[] = [
  { what: "15-minute call to help you choose", price: "FREE — never a gate" },
  { what: "Check-ins on an active case", price: "FREE" },
  { what: "Members: one 30-minute human call per quarter", price: "FREE" },
  {
    what: "Full consultation",
    price: "$99 (see §4 — credited toward an order within 7 days)",
  },
];

function PriceTable({
  head,
  rows,
  boldCols,
}: {
  head?: string[];
  rows: string[][];
  /** Column indexes rendered semibold (default: every column but the first). */
  boldCols?: number[];
}) {
  const bold = (i: number) =>
    boldCols ? boldCols.includes(i) : i > 0;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        {head ? (
          <thead>
            <tr className="border-b border-slate-200">
              {head.map((h) => (
                <th key={h} className="py-1 pr-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((r) => (
            <tr key={r.join("|")} className="border-b border-slate-100">
              {r.map((c, i) => (
                <td
                  key={i}
                  className={
                    bold(i) ? "py-1 pr-2 font-semibold" : "py-1 pr-2"
                  }
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id={id} className="text-base font-semibold text-niptei-navy">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function PricingPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">
        Immigration with NIPTEI
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Pricing — every price, on one page
      </h1>
      <p className="mt-3 text-slate-700">
        <strong>
          DIY $25 · Review $150 a form ($499 bundle) · Prepared With You
          $250 a form · Prepared For You $450 a form
        </strong>{" "}
        — USCIS government fees are always separate.
      </p>
      <p className="mt-3 text-slate-700">
        All prices locked December 10, 2026 — the method ladder
        (Prepared With You / Prepared For You) locked December 11,
        2026. These are our service fees
        only — USCIS government fees are always separate and always shown
        side by side, never combined. Nothing is ever pre-selected for
        you: you choose every item, and you are charged exactly what you
        chose.
      </p>
      <ul className="mt-6 space-y-3">
        <li>
          <Link
            href="/intake"
            className="block rounded border border-slate-300 bg-white px-4 py-3 font-semibold hover:border-niptei-blue"
          >
            Start intake — tell us what you need →
          </Link>
        </li>
        <li>
          <Link
            href="/book"
            className="block rounded border border-slate-300 bg-white px-4 py-3 font-semibold hover:border-niptei-blue"
          >
            Book the free 15-minute call — help choosing, never a gate →
          </Link>
        </li>
      </ul>

      <Section id="levels" title="1. Client service levels (per form)">
        <PriceTable
          head={["Service", "Price", "What it is"]}
          rows={LEVELS.map((l) => [l.service, l.price, l.what])}
        />
      </Section>

      <Section
        id="bundles"
        title="2. Bundles — one price, Pay in Full only (no Pay in 3 on bundles)"
      >
        <p className="mt-2 text-sm text-slate-700">
          Price = billable forms × $250 (Prepared With You), minus an approved saving. Only
          the Family Bundle has an approved saving so far: Family
          Adjustment is $1,250 one-by-one → $999 as a bundle, save $251.
          Asylum is the one all-in exception: $850, including the personal
          statement report.
        </p>
        <PriceTable
          head={["Bundle", "Forms counted", "One-by-one", "Bundle price", "You save"]}
          boldCols={[3, 4]}
          rows={BUNDLES.map((b) => [
            b.bundle,
            b.forms,
            b.oneByOne,
            b.price,
            b.save,
          ])}
        />
        <p className="mt-3 text-sm text-slate-600">
          Counting rules: I-130A is free with I-130 · I-693 is prepared
          with the packet, not counted · I-907 counts $0.
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {BUNDLES.map((b) => (
            <li key={b.slug}>
              {b.bundle} —{" "}
              <Link
                href={`/bundles/${b.slug}`}
                className="font-semibold text-blue-700 underline"
              >
                See this bundle in full
              </Link>
              {b.formCodes.filter((c) => formPageExists(c)).length > 0 && (
                <>
                  {" "}· Forms:{" "}
                  {b.formCodes
                    .filter((c) => formPageExists(c))
                    .map((c, i) => (
                      <span key={c}>
                        {i > 0 ? ", " : ""}
                        <Link
                          href={`/forms/${c}`}
                          className="text-blue-700 underline"
                        >
                          {c}
                        </Link>
                      </span>
                    ))}
                </>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="speed" title="3. Speed">
        <PriceTable
          head={["Add-on", "Price"]}
          rows={SPEED.map((s) => [s.addon, s.price])}
        />
      </Section>

      <Section id="after-filing" title="4. Help after filing & problem cases">
        <PriceTable
          head={["Service", "Price"]}
          rows={AFTER_FILING.map((s) => [s.service, s.price])}
        />
      </Section>

      <Section id="documents" title="5. Documents & handling">
        <PriceTable
          head={["Service", "Price"]}
          rows={DOCUMENTS.map((s) => [s.service, s.price])}
        />
        <p className="mt-3 text-sm text-slate-700">
          Anti-double-charge rule: RFE work is priced only on the RFE
          ladder · expedite letters only inside the Expedite Package ·
          stuck-case inquiries only inside the Stuck-Case Package ·
          re-uploading a document we rejected in review is never a new
          charge · decoder fee is credited toward response help.
        </p>
      </Section>

      <Section id="membership" title="6. Membership">
        <PriceTable
          head={["Plan", "Price"]}
          rows={[
            ["Monthly", "$10 / month"],
            ["Yearly", "$100 / year (2 months free)"],
          ]}
        />
        <p className="mt-3 text-sm text-slate-700">
          Includes: Muse unlimited · full checklists for all forms ·
          Case Watch (tracker, deadline reminders, Fee &amp; Edition
          Watch) · Citizenship School practice · Keep-Your-Copy Vault ·
          Notice Explainer + RFE Decoder included · family add-on free ·{" "}
          <strong>
            $10 monthly service credit, accumulating to a $60 cap
          </strong>
          . Never includes USCIS fees, preparation, or legal advice.
        </p>
      </Section>

      <Section
        id="professionals"
        title="7. Professionals — flat monthly rent (never a percentage, never per client)"
      >
        <PriceTable
          head={["Who", "Monthly", "Yearly"]}
          rows={RENT.map((r) => [r.who, r.monthly, r.yearly])}
        />
        <p className="mt-3 text-sm text-slate-700">
          Free to register · 30-day professional trial · storefront +
          directory + Back Office included · professionals charge their
          own clients through their own Stripe — the platform never
          holds their client money and never takes a share of what they
          earn.
        </p>
        <p className="mt-3 text-sm text-slate-700">
          Document Preparer:{" "}
          <strong>
            One staff seat included — your helper works in your shop,
            under your name.
          </strong>{" "}
          Attorney:{" "}
          <strong>
            One staff seat included — your assistant works in your
            office, under your name.
          </strong>
        </p>
      </Section>

      <Section id="filing-desk" title="8. Attorney Filing Desk">
        <PriceTable
          head={["Service", "Price"]}
          rows={[
            [
              "Preparation + filing package, per form",
              "$250 flat — a fixed price for our work, never a share of the attorney's fee",
            ],
          ]}
        />
      </Section>

      <Section id="human" title="9. Talking to a human">
        <PriceTable rows={HUMAN.map((h) => [h.what, h.price])} />
      </Section>

      <Section id="payment-rules" title="10. Payment rules">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-700">
          <li>
            Single forms: <strong>Pay in Full or Pay in 3</strong>{" "}
            (first payment now; the other two on days the client
            chooses)
          </li>
          <li>
            Bundles: <strong>Pay in Full only</strong>
          </li>
          <li>
            Our fee and the USCIS fee are always shown on separate
            lines — the total before paying is always the full total
          </li>
          <li>
            Nothing is ever pre-selected for the client; the client
            chooses every item, and is charged exactly what they chose
          </li>
        </ul>
      </Section>

      <ul className="mt-6 space-y-3">
        <li>
          <Link
            href="/intake"
            className="block rounded border border-slate-300 bg-white px-4 py-3 font-semibold hover:border-niptei-blue"
          >
            Start intake — tell us what you need →
          </Link>
        </li>
        <li>
          <Link
            href="/book"
            className="block rounded border border-slate-300 bg-white px-4 py-3 font-semibold hover:border-niptei-blue"
          >
            Book the free 15-minute call — help choosing, never a gate →
          </Link>
        </li>
      </ul>

      <p className="mt-6 text-sm text-slate-600">
        Contact: nipteiapp@gmail.com · (772) 971-6129
      </p>
      <p className="mt-4 text-sm text-slate-600">
        Immigration with NIPTEI — The Feet Washers, Inc. dba NIPTEI ·
        immigration.niptei.com · We are not USCIS and are not affiliated
        with any government agency. Document preparers provide clerical
        help only and do not give legal advice.
      </p>
    </main>
  );
}
