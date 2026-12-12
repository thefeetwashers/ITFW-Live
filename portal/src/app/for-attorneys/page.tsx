// Public attorney landing — /for-attorneys (Magnet Engine,
// Dec 12, 2026).
//
// WHY THIS PAGE EXISTS: until today an attorney searching for
// preparation help, a filing desk, or overflow capacity landed
// on a client-shaped site and one paragraph on /join. This is
// the attorney-intent door: the Filing Desk offer, written to
// the locked model ONLY —
//
//   * The Desk prepares CLERICALLY at $250 PER FORM, flat
//     (lib/filingDesk.ts — the fee lives there and in the locked
//     Stripe map, never re-typed here as a second source).
//   * The attorney reviews, signs, and files under their own
//     name. The G-28 stays the attorney's — the platform never
//     signs as the attorney and never files as the attorney.
//   * Dashboard rent is flat $99/mo after a 30-day free trial;
//     the attorney keeps 100% of their fees; the platform never
//     holds the attorney's client money (client pays attorney,
//     attorney pays the Desk — no pass-through).
//   * The verified badge follows bar verification; "pending"
//     is never shown as the badge.
//   * A supervised law student's packet cannot be exported
//     until the supervising attorney approves that version
//     (supervisor sign-off, Dec 12, 2026).
//
// No attorney is invented here, no outcome is promised, and the
// Desk's own honest state is stated on the page: its storage is
// migration 0062 (founder, Sitting A) and until the founder runs
// it the dashboard answers "not ready" — registration and
// verification work today.
import type { Metadata } from "next";
import Link from "next/link";
import {
  PUBLIC_PAGE_META,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildServiceJsonLd,
  type SeoFaq,
} from "@/lib/seo";
import { getLockedPriceByKey } from "@/lib/stripePrices";
import { FILING_DESK_FEE_PER_FORM_CENTS } from "@/lib/filingDesk";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/for-attorneys"].title,
  description: PUBLIC_PAGE_META["/for-attorneys"].description,
};

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const FAQS: SeoFaq[] = [
  {
    question: "What exactly does the Filing Desk do for $250 a form?",
    answer:
      "We prepare the complete packet clerically, under your direction: the form completed from the documents and facts you send, assembled in filing order, and returned to you with status tracked (Received → In preparation → Ready). You review it, sign it, and file it under your own name. The G-28 is yours — we never sign as you and never file as you.",
    source: "Locked: src/lib/filingDesk.ts + attorney-filing-desk agreement (Dec 10, 2026)",
  },
  {
    question: "Who is the client — mine or the platform's?",
    answer:
      "Yours, throughout. A Desk case carries your own client reference and only the documents you send with it — never your client's platform account. Your client pays you; you pay the Desk its flat per-form fee. The platform never holds your client's money.",
    source: "Locked: Two-House Law (Dec 10, 2026) + src/lib/filingDesk.ts",
  },
  {
    question: "What does the dashboard cost?",
    answer:
      "Flat $99/mo after a 30-day free trial — rent for the shop, the system, and the Desk. You keep 100% of what you charge your clients; the platform never takes a percentage of an attorney's fees. DOJ-accredited nonprofits pay half rent on the same desk.",
    source: "Locked: src/lib/stripePrices.ts (subscription_attorney) — read at render, never re-typed",
  },
  {
    question: "Can law students work my cases?",
    answer:
      "Yes — under your supervision. A student you assign can draft, but nothing they draft can be exported or turned into a packet until you approve that exact version. A return or a newer draft locks it again. The decision, the decider, and the time are recorded.",
    source: "Built: /api/supervisor-signoff + export gate (Dec 12, 2026)",
  },
  {
    question: "Is the Filing Desk open today?",
    answer:
      "Registration and bar verification are open today. The Desk's case storage is a database step the founder runs (migration 0062); until she runs it, the Desk in your dashboard answers honestly that it is not ready, rather than accepting a case it cannot store.",
    source: "Honest state: migration 0062 is founder-gated (Sitting A); the Desk API answers not-ready until it runs",
  },
];

export default function ForAttorneysPage() {
  const deskFee = money(FILING_DESK_FEE_PER_FORM_CENTS);
  const attorneyRent = getLockedPriceByKey("subscription_attorney");
  const rentText = attorneyRent
    ? `${money(attorneyRent.amountCents)}/mo`
    : "the locked flat rent";

  const serviceJsonLd = buildServiceJsonLd({
    name: "Filing Desk — clerical preparation for immigration attorneys",
    description: PUBLIC_PAGE_META["/for-attorneys"].description,
    path: "/for-attorneys",
    offers: [
      { name: "Filing Desk preparation, per form", priceCents: FILING_DESK_FEE_PER_FORM_CENTS },
      ...(attorneyRent
        ? [{ name: "Attorney dashboard rent, monthly", priceCents: attorneyRent.amountCents }]
        : []),
    ],
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "For attorneys", path: "/for-attorneys" },
  ]);
  const faqJsonLd = buildFaqJsonLd(FAQS);

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-bold">
          The Filing Desk — your preparation overflow, handled
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Immigration with NIPTEI is a document-preparation service, not a
          law firm, not affiliated with USCIS. Only a licensed attorney or
          DOJ-accredited representative gives legal advice or represents a
          client (8 CFR 292.1). The Desk gives attorneys clerical
          preparation under their direction — nothing more, and it is
          built to be exactly that.
        </p>

        <section
          aria-labelledby="desk-offer-heading"
          className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 id="desk-offer-heading" className="text-base font-semibold">
            {deskFee} a form, flat. You review, sign, and file.
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Send us a case and we prepare the complete packet clerically:
            the form completed from the documents and facts you send,
            assembled in filing order, returned Ready. You review it, sign
            it — the G-28 stays yours; we never sign as you and never file
            as you — and file it under your own name. The fee is {deskFee}{" "}
            per form, computed from the forms on the case, never a
            percentage of anything.
          </p>
        </section>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/register?role=attorney"
            className="rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white"
          >
            Register as an attorney →
          </Link>
          <Link
            href="/professionals"
            className="rounded border border-blue-700 px-4 py-2 text-sm font-medium text-blue-700"
          >
            See the verified directory →
          </Link>
          <Link
            href="/for-professionals"
            className="rounded border border-slate-400 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Preparers &amp; DOJ — the professional page →
          </Link>
        </div>

        <section aria-labelledby="how-heading" className="mt-6">
          <h2 id="how-heading" className="text-base font-semibold">
            How the Desk works
          </h2>
          <ol className="mt-2 space-y-2">
            {[
              {
                title: "Register free, verify once",
                detail:
                  "Registration is free. Your account stays “Pending verification” until we check your bar number — only then does the verified badge show. Pending is never displayed as verified.",
              },
              {
                title: "Send a case by reference",
                detail:
                  "A Desk case carries your own client reference, the form codes, your notes, and the documents you send. It never carries your client's platform account — your client remains yours throughout.",
              },
              {
                title: "We prepare, you watch it move",
                detail:
                  "Every Desk case moves Received → In preparation → Ready, with the flat per-form fee recorded against it. No status is skipped and none is invented.",
              },
              {
                title: "You review, sign, and file",
                detail:
                  "The packet comes back to you complete. You review it, sign the G-28 as the attorney of record, and file under your own name, through your own account or by mail — your signature, your filing, your client.",
              },
            ].map((s, i) => (
              <li
                key={s.title}
                className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm"
              >
                <span className="font-medium">
                  Step {i + 1} — {s.title}:{" "}
                </span>
                {s.detail}
              </li>
            ))}
          </ol>
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Desk status today: registration and bar verification are open.
            The Desk&apos;s case storage is a database step the founder runs
            (migration 0062) — until she runs it, the Desk in your dashboard
            says so plainly instead of accepting a case it cannot store.
          </p>
        </section>

        <section aria-labelledby="rent-heading" className="mt-6">
          <h2 id="rent-heading" className="text-base font-semibold">
            Flat rent — you keep 100% of your fees
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            The attorney dashboard is {rentText} after a 30-day free trial —
            rent for the shop, the system, and the Desk. We rent the system;
            we never take a percentage of what you charge your clients, and
            the platform never holds your clients&apos; money: your client
            pays you, and you pay the Desk its flat fee. DOJ-accredited
            nonprofits get the same desk at half rent.
          </p>
        </section>

        <section aria-labelledby="signoff-heading" className="mt-6">
          <h2 id="signoff-heading" className="text-base font-semibold">
            Your students cannot file past you
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Assign a supervised law student to a case and they can draft —
            but nothing they draft can be exported or turned into a packet
            until you approve that exact version. Return it with notes, or
            let a newer draft arrive, and it locks again. Every decision is
            recorded with the decider and the time.
          </p>
        </section>

        <section aria-labelledby="faq-heading" className="mt-6">
          <h2 id="faq-heading" className="text-base font-semibold">
            Straight answers
          </h2>
          <div className="mt-2 space-y-2">
            {FAQS.map((f) => (
              <div
                key={f.question}
                className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm"
              >
                <h3 className="font-semibold">{f.question}</h3>
                <p className="mt-1 text-slate-700">{f.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <p className="mt-6 text-sm">
          <Link href="/register?role=attorney" className="text-blue-700 underline">
            Register as an attorney →
          </Link>{" "}
          ·{" "}
          <Link href="/join" className="text-blue-700 underline">
            All three doors
          </Link>{" "}
          · Questions? Call{" "}
          <a className="text-blue-700 underline" href="tel:+17729716129">
            (772) 971-6129
          </a>
          .
        </p>
      </div>
    </div>
  );
}
