// /intake — Powerful client intake: one guided sequence (final sweep,
// Nov 28, 2026).
//
// Founder's charge: one intake entry point that routes a new client
// through Path Finder -> Smart Intake Calculator (instant fee estimate,
// USCIS fee + our fee separate) -> document checklist preview (first 2
// items free; the full checklist is paid/gated) -> register -> pay ->
// case created.
//
// REUSES, never rebuilds:
//   * Path Finder questions + fee estimate: the existing
//     SmartIntakeCalculator (lib/intakeCalculator.ts) — the 4
//     plain-English questions, locked fee tables, prep vs government
//     fees on separate lines. Nothing is pre-selected.
//   * Provider routing (Dec 3, 2026, stream C): ?provider=<slug> —
//     or ?slug=<slug> as an alias — is read from the URL and passed
//     to SmartIntakeCalculator as providerSlug. A present slug is
//     never overridden by the founder default; with no slug the
//     calculator itself defaults to the founder ('ernaj').
//   * Checklist preview: the existing form-checklist templates
//     (lib/formChecklists.ts) — the first 2 items are shown free, the
//     rest are counted as locked, never listed.
//   * Register: /register (role forms + Stripe checkout summary).
//     Pay: the existing Stripe checkout — DB-confirmed by the webhook,
//     never a front-end flag. Case created: the case, invoice and full
//     checklist open in /portal, with the daily home on /today.
//   * Save-and-resume: DIY drafts (/diy, /api/diy/drafts, migration
//     0023) — answers are saved as you go and can be resumed later.
//
// Free until here / pay from here: steps 1–4 are FREE, steps 5–6 need
// payment. The boundary is INTAKE_FREE_PAID_BOUNDARY
// (lib/finalSweep.ts) — the progress indicator below is rendered from
// INTAKE_STEPS, so the boundary can never drift from the list.
// No step is invented, no price is invented, no approval is promised.
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import SmartIntakeCalculator from "@/components/SmartIntakeCalculator";
import { getSupabase } from "@/lib/supabase";
import {
  SPOUSE_MEDICAL_FLAG_QUESTION_EN,
  SPOUSE_MEDICAL_FLAG_QUESTION_ES,
  SPOUSE_MEDICAL_FLAG_QUESTION_HT,
  SPOUSE_MEDICAL_FLAG_STORAGE_KEY,
  SPOUSE_MEDICAL_FLAG_YES_COPY,
} from "@/lib/spouseMedicalFlag";
import type { QualifierResultSummary } from "@/lib/qualifierResults";
import { apiUrl } from "@/lib/apiPath";
import {
  INTAKE_FREE_PAID_BOUNDARY,
  INTAKE_STEPS,
  checklistPreview,
} from "@/lib/finalSweep";
import {
  FORM_CHECKLIST_TEMPLATES,
  getTemplate,
} from "@/lib/formChecklists";

// Inner content reads ?provider= / ?slug= via useSearchParams, so
// it lives behind <Suspense> (same split as /leads — required for
// useSearchParams in a prerendered page).
function IntakePageContent() {
  const params = useSearchParams();
  // ?slug= is an alias for ?provider= — ?provider= wins when both
  // are present; an empty value counts as absent. A present slug is
  // passed through verbatim and never overridden by the founder
  // default; with no slug the prop is undefined and
  // SmartIntakeCalculator defaults to the founder itself.
  const providerSlug =
    params.get("provider")?.trim() ||
    params.get("slug")?.trim() ||
    null;
  // Saved qualifier result attached to this intake (Dec 3, 2026,
  // Stream A): ?qr=<result id> from the save button's intake link.
  // The id travels in the URL; the FIGURES never do — they are read
  // from the server (GET /api/qualifier-results?id=) under the
  // visitor's own session, so a stranger's id shows nothing.
  const qualifierResultId = params.get("qr")?.trim() || null;
  const [qualifier, setQualifier] = useState<QualifierResultSummary | null>(null);
  const [qualifierState, setQualifierState] = useState<
    "none" | "loading" | "signed-out" | "loaded" | "unavailable"
  >(qualifierResultId ? "loading" : "none");
  useEffect(() => {
    if (!qualifierResultId) return;
    const sb = getSupabase();
    if (!sb) {
      setQualifierState("unavailable");
      return;
    }
    let cancelled = false;
    void sb.auth.getSession().then(({ data }) => {
      const token = data.session?.access_token;
      if (cancelled) return;
      if (!token) {
        setQualifierState("signed-out");
        return;
      }
      void fetch(apiUrl(`/api/qualifier-results?id=${encodeURIComponent(qualifierResultId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (res) => {
          if (cancelled) return;
          const body = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            results?: QualifierResultSummary[];
          };
          if (res.ok && body.ok && body.results?.[0]) {
            setQualifier(body.results[0]);
            setQualifierState("loaded");
          } else {
            setQualifierState("unavailable");
          }
        })
        .catch(() => {
          if (!cancelled) setQualifierState("unavailable");
        });
    });
    return () => {
      cancelled = true;
    };
  }, [qualifierResultId]);
  const [templateId, setTemplateId] = useState("family-adjustment");
  const template = useMemo(
    () => getTemplate(templateId) ?? FORM_CHECKLIST_TEMPLATES[0],
    [templateId]
  );
  const preview = useMemo(
    () => checklistPreview(template.checklist, 2),
    [template]
  );
  // Spouse / beneficiary in medical care or living with a disability
  // (founder, Dec 3, 2026 ~4:18 PM). Answered here, saved to
  // localStorage so the register / pay flow can carry it into case
  // creation (confirm-intake-order reads spouseMedicalFlag and the two
  // medical items are added to the case's document checklist).
  const [spouseMedical, setSpouseMedical] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        SPOUSE_MEDICAL_FLAG_STORAGE_KEY
      );
      if (saved === "yes") setSpouseMedical(true);
      else if (saved === "no") setSpouseMedical(false);
    } catch {
      // Storage unavailable — the question still works in-memory.
    }
  }, []);
  const answerSpouseMedical = (value: boolean) => {
    setSpouseMedical(value);
    try {
      window.localStorage.setItem(
        SPOUSE_MEDICAL_FLAG_STORAGE_KEY,
        value ? "yes" : "no"
      );
    } catch {
      // Storage unavailable — the answer still applies to this visit.
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Start your application — guided intake</h1>
        <p className="mt-1 text-sm text-slate-600">
          One path, six steps. Steps 1–4 are free. You pay only at step 5,
          and your case opens at step 6. Immigration with NIPTEI is a
          document-preparation service, not a law firm and not affiliated
          with USCIS. Only a licensed attorney or DOJ-accredited
          representative gives legal advice. Nothing here promises an
          approval.
        </p>
      </header>

      {/* Service Agreement (Dec 3, 2026): once your case is created,
          review and sign the Service Agreement online — in English,
          Español, or Kreyòl Ayisyen — from your case. The agreement
          is the office's live contract. If you do not have a case
          yet, the link asks you to pick one (or finish intake
          first); it never creates a second intake. */}
      <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Service Agreement — sign it online</h2>
        <p className="mt-1 text-sm text-slate-600">
          After your case opens, complete and sign the Service Agreement
          online in the language you understand best. The signed copy is
          stored in your case vault and sent to the office.
        </p>
        <Link
          href="/service-agreement"
          className="mt-2 inline-block rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
        >
          Review &amp; sign the Service Agreement →
        </Link>
      </section>

      {/* Saved qualifier result attached to this intake (Stream A):
          household size / income / shortfall / assets come from the
          SERVER-saved result, never from the URL — so the case the
          intake creates carries the same numbers the visitor saved,
          and the checklist can show the sponsor-evidence need. */}
      {qualifierResultId && qualifierState === "loaded" && qualifier && (
        <section
          aria-labelledby="intake-qualifier-heading"
          className="mt-6 rounded-lg border border-green-600 bg-green-50 p-4 shadow-sm"
        >
          <h2 id="intake-qualifier-heading" className="text-base font-semibold text-green-900">
            Your saved sponsor check is attached to this intake
          </h2>
          <p className="mt-1 text-sm text-green-900">{qualifier.summaryLine}</p>
          <dl className="mt-2 space-y-1 text-sm text-green-900">
            {qualifier.householdSize !== null && (
              <div className="flex gap-2">
                <dt className="font-semibold">Household size:</dt>
                <dd>{qualifier.householdSize}</dd>
              </div>
            )}
            {qualifier.annualHouseholdIncome !== null && (
              <div className="flex gap-2">
                <dt className="font-semibold">Annual household income:</dt>
                <dd>${qualifier.annualHouseholdIncome.toLocaleString("en-US")}</dd>
              </div>
            )}
            {qualifier.shortfall !== null && (
              <div className="flex gap-2">
                <dt className="font-semibold">Sponsor shortfall:</dt>
                <dd>${qualifier.shortfall.toLocaleString("en-US")}</dd>
              </div>
            )}
            {qualifier.totalCountableAssets > 0 && (
              <div className="flex gap-2">
                <dt className="font-semibold">Countable assets:</dt>
                <dd>${qualifier.totalCountableAssets.toLocaleString("en-US")}</dd>
              </div>
            )}
          </dl>
          <p className="mt-2 text-sm text-green-900">
            When your case is created below, this result attaches to it —
            no retyping. Your document checklist will show the sponsor
            evidence the shortfall needs.{" "}
            <Link href="/portal" className="font-semibold underline">
              Open the Client Portal →
            </Link>
          </p>
        </section>
      )}
      {qualifierResultId && qualifierState === "signed-out" && (
        <section className="mt-6 rounded-lg border border-blue-700 bg-blue-50 p-4 shadow-sm">
          <h2 className="text-base font-semibold text-blue-900">
            A saved sponsor check is waiting for this intake
          </h2>
          <p className="mt-1 text-sm text-blue-900">
            Sign in to attach it — your household size, income, shortfall
            and assets will pre-fill your case, with no retyping.
          </p>
          <Link
            href={`/login?returnTo=${encodeURIComponent(`/intake?qr=${qualifierResultId}`)}`}
            className="mt-2 inline-block rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white"
          >
            Sign in to attach my saved result →
          </Link>
        </section>
      )}
      {qualifierResultId && qualifierState === "unavailable" && (
        <p className="mt-6 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Your saved sponsor check could not be loaded for this intake
          (it may belong to a different account, or the save service is
          not connected yet). You can still complete intake — nothing
          else is blocked.
        </p>
      )}

      {/* Progress indicator — rendered from INTAKE_STEPS, with the
          free / paid boundary marked. */}
      <ol
        aria-label="Intake progress"
        className="mt-6 space-y-2"
      >
        {INTAKE_STEPS.map((step, i) => (
          <li
            key={step.id}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
              step.cost === "paid"
                ? "border-amber-400 bg-amber-50"
                : "border-slate-200 bg-white"
            }`}
          >
            <span className="font-medium">{step.title}</span>
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
                step.cost === "paid"
                  ? "border-amber-500 bg-amber-100 text-amber-900"
                  : "border-green-600 bg-green-100 text-green-900"
              }`}
            >
              {step.cost === "paid" ? "PAID — from here" : "FREE"}
            </span>
            {i === INTAKE_FREE_PAID_BOUNDARY && (
              <span className="w-full text-xs text-slate-600">
                ↑ Free until here — payment starts at this step. The full
                document checklist, Smart Forms, and Interview Prep unlock
                only after Stripe confirms your payment.
              </span>
            )}
          </li>
        ))}
      </ol>

      {/* Steps 1–2: Path Finder questions + instant fee estimate. */}
      <section
        id="step-calculator"
        aria-labelledby="intake-calculator-heading"
        className="mt-6"
      >
        <h2 id="intake-calculator-heading" className="text-base font-semibold">
          Steps 1–2 — Find your path &amp; see your fee estimate (FREE)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Answer the Path Finder questions below. Your route — inside the
          US or outside the US — comes from your answers, and the fee
          estimate shows USCIS government fees and our prep fee on
          separate lines.
        </p>
        <div className="mt-3">
          <SmartIntakeCalculator
            providerSlug={providerSlug ?? undefined}
            qualifierResultId={qualifierResultId ?? undefined}
          />
        </div>
      </section>

      {/* Step 3: checklist preview — first 2 free, rest locked. */}
      <section
        id="step-checklist"
        aria-labelledby="intake-checklist-heading"
        className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="intake-checklist-heading" className="text-base font-semibold">
          Step 3 — Document checklist preview (FREE — first 2 items)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Pick your form to preview its checklist. The first 2 items are
          free to see; the other {preview.lockedCount} of {preview.total}{" "}
          unlock after payment, when your case is created. The checklist
          uses the same colour system as your dashboard: green Approved,
          amber Pending / In Progress, red Missing / Rejected / Overdue,
          blue Uploaded awaiting review, grey Not Started.
        </p>
        <label htmlFor="intake-template" className="mt-3 block text-sm font-semibold">
          Form
        </label>
        <select
          id="intake-template"
          value={template.id}
          onChange={(e) => setTemplateId(e.target.value)}
          className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
        >
          {FORM_CHECKLIST_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <ul className="mt-3 space-y-2 text-sm">
          {preview.freeItems.map((item) => (
            <li
              key={item.id}
              className="rounded border border-slate-200 px-3 py-2"
            >
              <span className="font-medium">{item.title}</span>
              {item.blocking && (
                <span className="ml-2 text-xs font-semibold text-red-700">
                  (blocking)
                </span>
              )}
              {item.condition && (
                <span className="block text-xs text-slate-500">
                  {item.condition}
                </span>
              )}
            </li>
          ))}
          {preview.lockedCount > 0 && (
            <li className="rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
              🔒 {preview.lockedCount} more item
              {preview.lockedCount === 1 ? "" : "s"} in this checklist —
              unlock after payment (step 5).
            </li>
          )}
        </ul>
        <p className="mt-2 text-xs text-slate-500">
          {template.summary}
        </p>
      </section>

      {/* Spouse / beneficiary in medical care or living with a disability
          (founder, Dec 3, 2026 ~4:18 PM). The flag only collects
          documents and tells the client up front what the doctor's
          letter must list. No medical advice, no diagnosis, no
          eligibility decision. When YES, the two medical items are
          added to the case's document checklist automatically at case
          creation (see spouseMedicalFlag.ts). */}
      <section
        aria-labelledby="intake-spouse-medical-heading"
        className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="intake-spouse-medical-heading" className="text-base font-semibold">
          One more question — medical care or disability
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          {SPOUSE_MEDICAL_FLAG_QUESTION_EN}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {SPOUSE_MEDICAL_FLAG_QUESTION_ES}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {SPOUSE_MEDICAL_FLAG_QUESTION_HT}
        </p>
        <div className="mt-3 flex gap-2" role="group" aria-label="Spouse or person being filed for in medical care or living with a disability">
          <button
            type="button"
            onClick={() => answerSpouseMedical(true)}
            aria-pressed={spouseMedical === true}
            className={`rounded px-4 py-2 text-sm font-semibold ${spouseMedical === true ? "bg-slate-900 text-white" : "border border-slate-300"}`}
          >
            Yes
          </button>
          <button
            type="button"
            onClick={() => answerSpouseMedical(false)}
            aria-pressed={spouseMedical === false}
            className={`rounded px-4 py-2 text-sm font-semibold ${spouseMedical === false ? "bg-slate-900 text-white" : "border border-slate-300"}`}
          >
            No
          </button>
        </div>
        {spouseMedical === true && (
          <div className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">What we will need — please read this now:</p>
            <p className="mt-1">{SPOUSE_MEDICAL_FLAG_YES_COPY.en.upFront}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.en.n648}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.en.waiver}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.en.noAdvice}</p>
            <p className="mt-2 font-semibold">En español:</p>
            <p className="mt-1">{SPOUSE_MEDICAL_FLAG_YES_COPY.es.upFront}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.es.n648}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.es.waiver}</p>
            <p className="mt-2 font-semibold">An Kreyòl Ayisyen:</p>
            <p className="mt-1">{SPOUSE_MEDICAL_FLAG_YES_COPY.ht.upFront}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.ht.n648}</p>
            <p className="mt-2">{SPOUSE_MEDICAL_FLAG_YES_COPY.ht.waiver}</p>
            <p className="mt-3 font-semibold">
              These two items are now added to your document checklist
              automatically: (1) ALL medical records for the condition. (2)
              A letter from the doctor listing the condition, the diagnosis,
              the treatment, and how it affects daily life.
            </p>
          </div>
        )}
        {spouseMedical === false && (
          <p className="mt-3 text-sm text-slate-600">
            Thank you — no extra medical documents are needed for this case.
          </p>
        )}
      </section>

      {/* Steps 4–6: register -> pay -> case created. */}
      <section
        aria-labelledby="intake-register-heading"
        className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="intake-register-heading" className="text-base font-semibold">
          Steps 4–6 — Register (FREE) → Pay (PAID) → Case created
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Registration itself is free. Payment is through Stripe checkout
          at registration; access is confirmed from the database by the
          Stripe webhook, never by a front-end flag. Once payment is
          confirmed, your case, invoice, and full document checklist open
          in the Client Portal, with your next step first and your daily
          home on Today.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/register"
            className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Step 4 — Register →
          </Link>
          <Link
            href="/register"
            className="rounded border border-amber-500 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"
          >
            Step 5 — Pay at checkout (Stripe) →
          </Link>
          <Link
            href="/portal"
            className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold"
          >
            Step 6 — Open the Client Portal →
          </Link>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          <strong>Save-and-resume:</strong> if you start a DIY form
          instead, your answers are saved as drafts as you go and you can
          come back and resume them.{" "}
          <Link href="/diy" className="font-semibold text-blue-700 underline">
            Resume a saved DIY draft →
          </Link>
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Missed-payment rule: “If you miss a payment, 50% is added to the
          total amount.” ($999 → +$499.50 → $1,498.50; $1,799 → +$899.50 →{" "}
          $2,698.50; $2,799 → +$1,399.50 → $4,198.50.) If you think you
          will miss a payment, tell your provider before the due date.
        </p>
      </section>

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">← Back to home</Link>
      </footer>
    </main>
  );
}

export default function IntakePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-4xl px-4 py-8">
          <p className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
            Loading the guided intake…
          </p>
        </main>
      }
    >
      <IntakePageContent />
    </Suspense>
  );
}
