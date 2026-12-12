// /free-tools/2026-changes — the 2026 Changes Check (Dec 4, 2026).
// Thin server wrapper: metadata + the 3-step system + the locked
// 2026 changes content + the interactive check
// (src/components/free-tools/Changes2026Check.tsx) + the trust
// block + the scenario examples. The check runs entirely in the
// browser and stores nothing. All editions and fees come from the
// locked data in src/lib/changes2026.ts — anything the repo does
// not lock says "confirm at uscis.gov" instead of a guess.
import type { Metadata } from "next";
import Link from "next/link";
import ShareButtons from "@/components/free-tools/ShareButtons";
import Changes2026Check from "@/components/free-tools/Changes2026Check";
import StickyContactButton from "@/components/free-tools/StickyContactButton";
import { LOCKBOX_NOTE } from "@/lib/bundleCheatsheet";
import {
  CHANGES_2026_CONTACT_LINE,
  CHANGES_2026_CALL_LINE,
  CHANGES_2026_NOT_LEGAL_ADVICE,
  CHANGES_2026_NON_ATTORNEY_LINE,
  CHANGES_2026_SCENARIOS,
  PICK_YOUR_BUNDLE_LINE,
} from "@/lib/changes2026";
import { SPONSOR_125_2026 } from "@/lib/formChecklists";
import { freeToolById } from "@/lib/freeTools";
import {
  publicMetadata,
  PUBLIC_PAGE_META,
  SEO_DISCLAIMER,
  SEO_NO_RANKING_NOTE,
} from "@/lib/seo";

export const metadata: Metadata =
  publicMetadata("/free-tools/2026-changes") ?? {
    title: PUBLIC_PAGE_META["/free-tools/2026-changes"].title,
    description: PUBLIC_PAGE_META["/free-tools/2026-changes"].description,
  };

const I864P_2026 = SPONSOR_125_2026.contiguous;
const HOUSEHOLD_SIZES = [2, 3, 4, 5, 6, 7, 8] as const;
const BUNDLE_BUY_HREF = "/buy?item=bundle:BUNDLE:standard";

function PickBundleLink({ href }: { href: string }) {
  return (
    <p className="mt-3 text-sm font-semibold">
      <Link href={href} className="text-blue-700 underline">
        {PICK_YOUR_BUNDLE_LINE}
      </Link>
    </p>
  );
}

export default function Changes2026Page() {
  const packetHealthCheck = freeToolById("packet_health_check");
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 pb-24 cmd-scope rounded-2xl shadow-cmd">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free tool</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        2026 changed the rules. Your 2025 packet will be rejected.
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-2 text-sm text-slate-700">
        {CHANGES_2026_NOT_LEGAL_ADVICE}
      </p>
      <p className="mt-3 text-slate-700">
        New form editions, new fees, and a new USCIS policy all took
        effect in 2026. A packet put together in 2025 can be rejected
        on arrival — wrong edition, wrong fee, or missing evidence —
        and under the new policy the officer does not have to ask you
        to fix it first. Check your packet here, in three steps, before
        you mail anything.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        {CHANGES_2026_CONTACT_LINE} · {CHANGES_2026_CALL_LINE}
      </p>

      {/* ------------------------------------------------ The 3-step system */}
      <section aria-labelledby="c26-steps" className="mt-8">
        <h2 id="c26-steps" className="text-xl font-bold text-niptei-navy">
          The 3-step system — check first, then file
        </h2>

        <article className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">
            Step 1 — 2026 Changes Check (this page)
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            The interactive check below: pick your form, enter the
            edition on your copy and the fee you paid, and see whether
            it is likely rejected or looks current.
          </p>
          <p className="mt-2 text-sm">
            <a href="#c26-check" className="text-blue-700 underline">
              Go to the check below ↓
            </a>
          </p>
          <PickBundleLink href={BUNDLE_BUY_HREF} />
        </article>

        <article className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">
            Step 2 — Sponsor Qualifier (Form I-864)
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            The Affidavit of Support asks whether the sponsor&apos;s
            household income meets 125% of the Federal Poverty
            Guidelines (100% for active-duty military). Locked 2026
            Form I-864P figures (125%, contiguous U.S.):
          </p>
          <table className="mt-2 w-full max-w-md text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="py-1 pr-2 font-semibold">Household size</th>
                <th className="py-1 font-semibold">125% income needed</th>
              </tr>
            </thead>
            <tbody>
              {HOUSEHOLD_SIZES.map((size) => (
                <tr key={size} className="border-b border-slate-100">
                  <td className="py-1 pr-2">{size} people</td>
                  <td className="py-1">
                    ${I864P_2026.household[size][0].toLocaleString("en-US")}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="py-1 pr-2">Each extra person</td>
                <td className="py-1">
                  +${I864P_2026.extra[0].toLocaleString("en-US")}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-sm">
            <Link href="/free-tools/sponsor-income" className="text-blue-700 underline">
              Open the Sponsor Qualifier — check income and assets →
            </Link>
          </p>
          <PickBundleLink href={BUNDLE_BUY_HREF} />
        </article>

        <article className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">
            Step 3 — Packet Health Check
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            See what is missing or wrong in your packet before you file
            — a free checklist score, not legal advice. It runs on the
            draft you have already typed; it changes nothing, unlocks
            nothing, and stores nothing.
          </p>
          <p className="mt-2 text-sm">
            <Link
              href={packetHealthCheck?.href ?? "/diy"}
              className="text-blue-700 underline"
            >
              Open the free Packet Health Check →
            </Link>
          </p>
          <PickBundleLink href={BUNDLE_BUY_HREF} />
        </article>
      </section>

      {/* ------------------------------------------------ What changed in 2026 */}
      <section aria-labelledby="c26-what" className="mt-8">
        <h2 id="c26-what" className="text-xl font-bold text-niptei-navy">
          What changed in 2026
        </h2>

        <h3 className="mt-4 text-base font-semibold">
          (a) USCIS Policy Alert PA-2026-05 — officers may deny without
          asking first
        </h3>
        <p className="mt-1 text-sm text-slate-700">
          Under PA-2026-05 (Aug 5, 2026, effective immediately),
          officers may deny a case without an RFE or a Notice of
          Intent to Deny when required initial evidence is missing.
          12 weeks is a maximum RFE response period — not a minimum,
          and not extra time. Any response, even a partial one, is
          treated as a request for a decision. The policy is being
          challenged in court but remains in effect. That is why the
          packet has to be complete before it is mailed — the officer
          does not have to give you a second chance.
        </p>

        <h3 className="mt-4 text-base font-semibold">
          (b) Form editions — the old edition is rejected
        </h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>
            <strong>Form I-131</strong> — 04/22/26 edition only from
            Dec 21, 2026. The 01/20/25 edition is accepted through Dec
            20, 2026; prior editions are rejected on or after Dec 21,
            2026.
          </li>
          <li>
            <strong>Form I-485</strong> — 09/18/26 edition, mandatory.
            Paper only. USCIS fee $1,440.
          </li>
          <li>
            <strong>Form I-864</strong> — 08/24/26 edition, mandatory
            since Oct 1, 2026.
          </li>
          <li>
            For every other form: no locked edition is stored here —
            confirm the current edition at uscis.gov before filing.
            Never mail a form from memory.
          </li>
        </ul>
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {LOCKBOX_NOTE}
        </p>

        <h3 className="mt-4 text-base font-semibold">
          (c) H.R. 1 fees — effective Oct 16, 2026, non-waivable
        </h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>
            <strong>TPS work permit (Form I-765)</strong> — H.R. 1 fee
            $570, in addition to the regular fee.
          </li>
          <li>
            <strong>Annual asylum fee</strong> — an annual fee applies
            while an asylum case is pending (H.R. 1). The yearly amount
            is not yet confirmed on the official fee schedule — check
            Form G-1055 before you file.
          </li>
          <li>
            <strong>Parole fee</strong> — $1,050.
          </li>
          <li>
            H.R. 1 fees are in addition to the regular fees, paid
            separately, and non-waivable. Confirm the current fee at
            uscis.gov/fees before you pay.
          </li>
        </ul>
      </section>

      {/* ------------------------------------------------ Interactive check */}
      <section aria-labelledby="c26-check" className="mt-8">
        <h2 id="c26-check" className="text-xl font-bold text-niptei-navy">
          Check your form — edition + fee
        </h2>
        <div className="mt-3">
          <Changes2026Check />
        </div>
      </section>

      {/* ------------------------------------------------ Why choose NIPTEI */}
      <section aria-labelledby="c26-why" className="mt-8">
        <h2 id="c26-why" className="text-xl font-bold text-niptei-navy">
          Why choose NIPTEI
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>
            A verified and published document preparer:{" "}
            <Link href="/p/ernaj" className="font-semibold text-blue-700 underline">
              Erna Julien — see the storefront →
            </Link>
          </li>
          <li>
            Real locked prices, shown before you pay: Family Adjustment
            Bundle $999; DIY $25; Review $150; Prepared With You $250.
          </li>
          <li>
            Pay in Full or Pay in 3, on dates you choose.
          </li>
          <li>{CHANGES_2026_CALL_LINE}.</li>
          <li>
            {CHANGES_2026_NON_ATTORNEY_LINE}. We prepare documents —
            we do not give legal advice, and we do not represent you.
            Only a licensed attorney or a DOJ-Accredited Representative
            does that.
          </li>
        </ul>
        <p className="mt-2 text-sm text-slate-700">
          {CHANGES_2026_CONTACT_LINE}
        </p>
      </section>

      {/* ------------------------------------------------ Scenario examples */}
      <section aria-labelledby="c26-scenarios" className="mt-8">
        <h2 id="c26-scenarios" className="text-xl font-bold text-niptei-navy">
          Scenario examples — how other people file
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          Each example below is made up to show how a case can work.
          No example is a real person, no example promises it will
          work or be approved, and no example is legal advice. Every
          example shows all four ways to file — do it yourself,
          preparer clerical help, attorney, or DOJ nonprofit — plus
          Review $150 (a human always checks).
        </p>
        <div className="mt-3 space-y-3">
          {CHANGES_2026_SCENARIOS.map((sc) => (
            <article
              key={sc.id}
              className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
            >
              <h3 className="text-base font-semibold">
                <span className="mr-2 rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  EXAMPLE
                </span>
                {sc.title}
              </h3>
              {sc.sentences.map((s) => (
                <p key={s} className="mt-1 text-sm text-slate-700">
                  {s}
                </p>
              ))}
              <p className="mt-3 text-sm font-semibold">
                <Link href={sc.buyHref} className="text-blue-700 underline">
                  {PICK_YOUR_BUNDLE_LINE}
                </Link>{" "}
                ·{" "}
                <Link href="/professionals" className="text-blue-700 underline">
                  Find Attorney / DOJ
                </Link>
              </p>
            </article>
          ))}
        </div>
      </section>

      <ShareButtons
        path="/free-tools/2026-changes"
        title="2026 changed the rules. Your 2025 packet will be rejected. — Immigration with NIPTEI"
      />
      <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {SEO_NO_RANKING_NOTE}
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/free-tools" className="text-blue-600 underline">
          ← All free tools
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-income" className="text-blue-600 underline">
          Sponsor Qualifier →
        </Link>{" "}
        ·{" "}
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
      <StickyContactButton lang="en" />
    </main>
  );
}
