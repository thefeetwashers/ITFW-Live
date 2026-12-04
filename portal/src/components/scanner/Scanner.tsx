// Instant Eligibility & Savings Scanner — public UI (Dec 3, 2026).
//
// Free, no account. The 6 questions from the founder's paste, answered
// in the browser; the math runs in src/lib/scanner.ts (verified figures
// only — see portal/docs/uscis-phase0-verification-2026-12-03.md).
//
// PRIVACY: answers, income and dates stay in this browser. Nothing is
// posted, stored or logged except the optional lead capture below, which
// asks only for name / phone / email / service and posts to the EXISTING
// /api/leads route with providerSlug "ernaj" (the founder). No DOB,
// A-Number, SSN or passport number is ever asked for. The optional
// result email goes to the address the visitor types, via
// /api/scanner/email-result (SES); it carries categories only, never an
// income figure or an identifier.
//
// HONEST BOUNDARIES: every fee is an ESTIMATE; the scanner never decides
// eligibility and never gives legal advice; red-flag results route to an
// attorney / DOJ-accredited representative, never to DIY; every result
// ends with "Have a document preparer complete this form for you."
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  runScanner,
  SCANNER_APPLICATION_LABELS,
  SCANNER_FOUNDER_SLUG,
  type ScannerAnswers,
  type ScannerApplicationType,
  type ScannerResult,
  type YesNoUnsure,
} from "@/lib/scanner";
import {
  ACCOMMODATION_EXAMPLES,
  ACCOMMODATION_NEED_LABELS,
  buildAccommodationRequest,
  N648_CLOCK_RULE,
  N648_DOCTOR_MUST_DOCUMENT,
  N648_WHO_MAY_NOT_SIGN,
  N648_WHO_MAY_SIGN,
  n648ClockStatus,
  oathWaiverCheck,
  type AccommodationNeed,
} from "@/lib/n648";
import { fpgThreshold, type SponsorRegion } from "@/lib/formChecklists";

import { apiUrl } from "@/lib/apiPath";
const REGIONS: { id: SponsorRegion; label: string }[] = [
  { id: "contiguous", label: "48 contiguous states + D.C." },
  { id: "alaska", label: "Alaska" },
  { id: "hawaii", label: "Hawaii" },
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function Scanner() {
  const [applicationType, setApplicationType] = useState<ScannerApplicationType>("n400");
  const [benefit, setBenefit] = useState<YesNoUnsure>("no");
  const [incomeBelow400, setIncomeBelow400] = useState<YesNoUnsure>("not_sure");
  const [householdSize, setHouseholdSize] = useState("4");
  const [region, setRegion] = useState<SponsorRegion>("contiguous");
  const [income, setIncome] = useState("");
  const [trip, setTrip] = useState<YesNoUnsure>("no");
  const [medical, setMedical] = useState<YesNoUnsure>("no");
  const [freeze, setFreeze] = useState<YesNoUnsure>("no");
  const [greenCardSince, setGreenCardSince] = useState("");
  const [pathway, setPathway] = useState<"five_year" | "three_year">("five_year");
  const [marriageDate, setMarriageDate] = useState("");
  const [entryDate, setEntryDate] = useState("");
  const [entryType, setEntryType] = useState<"b1_b2" | "esta" | "other">("b1_b2");

  const [result, setResult] = useState<ScannerResult | null>(null);
  const [answers, setAnswers] = useState<ScannerAnswers | null>(null);
  const [error, setError] = useState<string | null>(null);

  // N-648 guide state (unlocked when the medical flag is set).
  const [doctorSigned, setDoctorSigned] = useState("");
  const [cannotUnderstandOath, setCannotUnderstandOath] = useState(false);
  const [hasRepresentative, setHasRepresentative] = useState(false);
  const [repIsFamilyCaregiver, setRepIsFamilyCaregiver] = useState<boolean | null>(null);
  const [accNeeds, setAccNeeds] = useState<AccommodationNeed[]>([]);
  const [accText, setAccText] = useState("");

  // Lead capture + result email (both optional, after the result).
  const [leadName, setLeadName] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadNotice, setLeadNotice] = useState<string | null>(null);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [emailSending, setEmailSending] = useState(false);

  function run() {
    setError(null);
    const size = Math.floor(Number(householdSize));
    if (!Number.isFinite(size) || size < 1) {
      setError("Household size must be a whole number of 1 or more.");
      return;
    }
    const incomeNum = income.trim() === "" ? null : Number(income);
    if (incomeNum !== null && (!Number.isFinite(incomeNum) || incomeNum < 0)) {
      setError("Household income must be a dollar amount of 0 or more (leave blank if you prefer not to say).");
      return;
    }
    const a: ScannerAnswers = {
      applicationType,
      meansTestedBenefit: benefit,
      incomeBelow400Fpg: incomeBelow400,
      householdSize: size,
      region,
      annualHouseholdIncome: incomeNum,
      trip181PlusDays: trip,
      medicalCondition: medical,
      creditFreeze: freeze,
      greenCardSince: greenCardSince.trim() || null,
      pathway: applicationType === "n400" ? pathway : null,
      marriageDate: marriageDate.trim() || null,
      lastEntryDate: entryDate.trim() || null,
      entryType: applicationType === "i130_i485" ? entryType : null,
    };
    setAnswers(a);
    setResult(runScanner(a, todayIso()));
  }

  async function saveLead() {
    setLeadNotice(null);
    if (!leadName.trim() || !leadPhone.trim() || !leadEmail.trim()) {
      setLeadNotice("Name, phone and email are all required — nothing is submitted without them.");
      return;
    }
    setLeadSubmitting(true);
    try {
      const serviceRequested =
        applicationType === "n400" ? "N-400" : applicationType === "i130_i485" ? "family_bundle" : "other";
      const res = await fetch(apiUrl("/api/leads"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: leadName,
          phone: leadPhone,
          email: leadEmail,
          preferredLanguage: "en",
          serviceRequested,
          serviceTier: "standard",
          beneficiaryLocation: null,
          documentsReady: false,
          interviewDate: "",
          urgency: null,
          referralCode: null,
          providerSlug: SCANNER_FOUNDER_SLUG,
          toolUsed: "scanner",
          arrivalChannel: "other",
        }),
      });
      const data = (await res.json()) as { error?: string };
      setLeadNotice(
        res.ok
          ? "Saved — Erna Julien (the founder, thefeetwashers@gmail.com) will follow up once about your enquiry. No daily emails, never spam, and your details are never sold."
          : `Could not save your details: ${data.error ?? "try again."} Nothing was saved.`
      );
    } catch {
      setLeadNotice("Could not reach the server — nothing was saved. Try again.");
    } finally {
      setLeadSubmitting(false);
    }
  }

  async function emailResult() {
    setEmailNotice(null);
    if (!answers || !leadEmail.trim()) {
      setEmailNotice("Enter your email above first — the result is emailed to the address you type.");
      return;
    }
    setEmailSending(true);
    try {
      const res = await fetch(apiUrl("/api/scanner/email-result"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: leadEmail,
          firstName: leadName.trim() || "there",
          answers,
          todayIso: todayIso(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      setEmailNotice(
        res.ok
          ? "Result emailed — check your inbox (and spam folder). The 48-hour reminder is a follow-up; reply to the email if you want help sooner."
          : `Email was not sent: ${data.error ?? "try again."}`
      );
    } catch {
      setEmailNotice("Could not reach the server — no email was sent. Try again.");
    } finally {
      setEmailSending(false);
    }
  }

  const clock = n648ClockStatus(doctorSigned.trim() || null, todayIso());
  const oath = oathWaiverCheck({
    cannotUnderstandOath,
    hasGuardianSurrogateOrRepresentative: hasRepresentative,
    representativeIsUsCitizenCaregiverFamily: repIsFamilyCaregiver,
  });
  const acc = buildAccommodationRequest({ needs: accNeeds, freeText: accText });

  return (
    <div>
      <div className="space-y-4 rounded border border-slate-300 bg-white p-4">
        <fieldset>
          <legend className="font-semibold">1. Which application are you preparing?</legend>
          {(Object.keys(SCANNER_APPLICATION_LABELS) as ScannerApplicationType[]).map((t) => (
            <label key={t} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="app-type" checked={applicationType === t} onChange={() => setApplicationType(t)} />
              {SCANNER_APPLICATION_LABELS[t]}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="font-semibold">2. Does anyone in your household receive Medicaid, SNAP (Food Stamps), SSI, or TANF?</legend>
          {(["yes", "no"] as YesNoUnsure[]).map((v) => (
            <label key={v} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="benefit" checked={benefit === v} onChange={() => setBenefit(v)} />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="font-semibold">3. Household income — check it against the 2026 Federal Poverty Guidelines</legend>
          <label className="mr-3 text-sm">
            Household size{" "}
            <input type="number" min={1} value={householdSize} onChange={(e) => setHouseholdSize(e.target.value)} className="w-16 rounded border px-2 py-1" />
          </label>
          <label className="mr-3 text-sm">
            Region{" "}
            <select value={region} onChange={(e) => setRegion(e.target.value as SponsorRegion)} className="rounded border px-2 py-1">
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </label>
          <p className="mt-1 text-xs text-slate-600">
            150% line: ${fpgThreshold(Number(householdSize) || 1, region, 150).toLocaleString("en-US")} · 400% line: $
            {fpgThreshold(Number(householdSize) || 1, region, 400).toLocaleString("en-US")} (2026, verified — see the note below the result).
          </p>
          <label className="mt-2 block text-sm">
            Annual household income in dollars (optional — stays in this browser){" "}
            <input type="number" min={0} value={income} onChange={(e) => setIncome(e.target.value)} placeholder="Leave blank if you prefer not to say" className="w-64 rounded border px-2 py-1" />
          </label>
          <p className="mt-1 text-sm">Is your total household income below 400% of the Federal Poverty Guidelines?</p>
          {(["yes", "no", "not_sure"] as YesNoUnsure[]).map((v) => (
            <label key={v} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="income400" checked={incomeBelow400 === v} onChange={() => setIncomeBelow400(v)} />
              {v === "yes" ? "Yes" : v === "no" ? "No" : "Not sure"}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="font-semibold">4. Have you taken any trip outside the U.S. lasting 6 months (181+ days) or longer?</legend>
          {(["yes", "no"] as YesNoUnsure[]).map((v) => (
            <label key={v} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="trip" checked={trip === v} onChange={() => setTrip(v)} />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="font-semibold">5. Do you have a medical, cognitive, or vision condition that makes reading, writing, or memorising civics difficult?</legend>
          {(["yes", "no"] as YesNoUnsure[]).map((v) => (
            <label key={v} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="medical" checked={medical === v} onChange={() => setMedical(v)} />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </fieldset>

        <fieldset>
          <legend className="font-semibold">6. Do you currently have a credit freeze with Equifax, Experian, or TransUnion?</legend>
          {(["yes", "no", "not_sure"] as YesNoUnsure[]).map((v) => (
            <label key={v} className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="freeze" checked={freeze === v} onChange={() => setFreeze(v)} />
              {v === "yes" ? "Yes" : v === "no" ? "No" : "Not sure"}
            </label>
          ))}
        </fieldset>

        {applicationType === "n400" && (
          <fieldset className="rounded border border-slate-200 p-3">
            <legend className="font-semibold">Earliest filing date (optional — Form N-400 only)</legend>
            <label className="mr-3 block text-sm">
              Green-card date (“Resident Since”){" "}
              <input type="date" value={greenCardSince} onChange={(e) => setGreenCardSince(e.target.value)} className="rounded border px-2 py-1" />
            </label>
            <label className="mr-4 mt-2 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="pathway" checked={pathway === "five_year"} onChange={() => setPathway("five_year")} />
              5-year general path
            </label>
            <label className="mr-4 inline-flex items-center gap-1 text-sm">
              <input type="radio" name="pathway" checked={pathway === "three_year"} onChange={() => setPathway("three_year")} />
              3-year marriage path
            </label>
            {pathway === "three_year" && (
              <label className="mt-2 block text-sm">
                Marriage date to your U.S.-citizen spouse{" "}
                <input type="date" value={marriageDate} onChange={(e) => setMarriageDate(e.target.value)} className="rounded border px-2 py-1" />
              </label>
            )}
            <p className="mt-1 text-xs text-slate-600">
              You may file up to 90 days early — but for the 3-year path the marriage itself must be 3 years old on the filing date, not just the green card.
            </p>
          </fieldset>
        )}

        {applicationType === "i130_i485" && (
          <fieldset className="rounded border border-slate-200 p-3">
            <legend className="font-semibold">Entry timing (optional — I-130 + I-485 only)</legend>
            <label className="mr-3 block text-sm">
              Most recent entry date{" "}
              <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="rounded border px-2 py-1" />
            </label>
            <label className="mt-2 block text-sm">
              How did you enter?{" "}
              <select value={entryType} onChange={(e) => setEntryType(e.target.value as "b1_b2" | "esta" | "other")} className="rounded border px-2 py-1">
                <option value="b1_b2">B-1/B-2 visitor visa</option>
                <option value="esta">ESTA (Visa Waiver Program)</option>
                <option value="other">Another way</option>
              </select>
            </label>
          </fieldset>
        )}

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button type="button" onClick={run} className="rounded bg-blue-700 px-4 py-2 font-semibold text-white">
          Check my eligibility &amp; fee savings (free)
        </button>
      </div>

      {result && (
        <div className="mt-6 space-y-4 rounded border border-slate-300 bg-white p-4">
          <h2 className="text-xl font-bold">Your USCIS Readiness &amp; Savings Report — ESTIMATE</h2>
          <p className="text-sm text-slate-700">{result.estimateLabel}</p>
          <p className="text-sm text-slate-700">{result.notLegalAdvice}</p>

          <section className="rounded bg-slate-50 p-3">
            <h3 className="font-semibold">Estimated USCIS fee</h3>
            <p className="mt-1">{result.fee.headline}</p>
            <p className="mt-1 text-sm text-slate-700">{result.fee.detail}</p>
            {result.fee.savingsVsPaper !== null && result.fee.savingsVsPaper > 0 && (
              <p className="mt-1 text-sm font-semibold">Estimated saving vs the $760 paper fee: ${result.fee.savingsVsPaper}.</p>
            )}
            <p className="mt-1 text-xs text-slate-600">{result.proposedFeeRuleNote}</p>
          </section>

          {result.earliestFilingDate && (
            <section className="rounded bg-slate-50 p-3">
              <h3 className="font-semibold">Earliest legal filing date (ESTIMATE)</h3>
              <p className="mt-1 font-semibold">{result.earliestFilingDate}</p>
              <p className="mt-1 text-sm text-slate-700">{result.earliestFilingNote}</p>
            </section>
          )}
          {result.earliestFilingDate === null && result.earliestFilingNote && (
            <p className="text-sm text-slate-700">{result.earliestFilingNote}</p>
          )}

          {result.flags.length > 0 && (
            <section>
              <h3 className="font-semibold">Flags to check before you file ({result.flags.length})</h3>
              <ul className="mt-2 space-y-3">
                {result.flags.map((f) => (
                  <li key={f.id} className="rounded border border-amber-300 bg-amber-50 p-3">
                    <p className="font-semibold">{f.headline}</p>
                    <p className="mt-1 text-sm">{f.detail}</p>
                    {f.routeToAttorney && (
                      <p className="mt-1 text-sm font-semibold">This one should go to a licensed attorney or DOJ-accredited representative — not a do-it-yourself filing.</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {medical === "yes" && (
            <section className="rounded border border-emerald-600 bg-emerald-50 p-3">
              <h3 className="font-semibold">Form N-648 Doctor Guide (unlocked by your answer)</h3>
              <p className="mt-1 text-sm">Only these professionals may sign Form N-648:</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {N648_WHO_MAY_SIGN.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="mt-1 text-sm">These cannot sign: {N648_WHO_MAY_NOT_SIGN.join(", ")}.</p>
              <p className="mt-2 text-sm font-semibold">What the doctor must document:</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {N648_DOCTOR_MUST_DOCUMENT.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm">{N648_CLOCK_RULE}</p>
              <label className="mt-2 block text-sm">
                Doctor&apos;s signature date (to check the 180-day clock){" "}
                <input type="date" value={doctorSigned} onChange={(e) => setDoctorSigned(e.target.value)} className="rounded border px-2 py-1" />
              </label>
              <p className="mt-1 text-sm font-semibold">{clock.note}</p>

              <h4 className="mt-3 font-semibold">Oath-waiver check</h4>
              <label className="mt-1 block text-sm">
                <input type="checkbox" checked={cannotUnderstandOath} onChange={(e) => setCannotUnderstandOath(e.target.checked)} /> The applicant
                cannot understand, or communicate an understanding of, the meaning of the Oath of Allegiance.
              </label>
              {cannotUnderstandOath && (
                <>
                  <label className="mt-1 block text-sm">
                    <input type="checkbox" checked={hasRepresentative} onChange={(e) => setHasRepresentative(e.target.checked)} /> A legal guardian,
                    surrogate, or designated representative is available.
                  </label>
                  <label className="mt-1 block text-sm">
                    <input type="checkbox" checked={repIsFamilyCaregiver === true} onChange={(e) => setRepIsFamilyCaregiver(e.target.checked ? true : null)} />{" "}
                    That representative is a U.S.-citizen spouse, parent, adult son/daughter, or adult brother/sister who is the primary custodial caregiver.
                  </label>
                </>
              )}
              <p className="mt-1 text-sm font-semibold">{oath.headline}</p>
              <p className="mt-1 text-sm">{oath.detail}</p>

              <h4 className="mt-3 font-semibold">N-400 Part 3 accommodation builder</h4>
              <p className="text-sm">Tick what applies — this builds the wording for Part 3, Item 1 of Form N-400:</p>
              {(Object.keys(ACCOMMODATION_NEED_LABELS) as AccommodationNeed[]).map((n) => (
                <label key={n} className="mt-1 block text-sm">
                  <input
                    type="checkbox"
                    checked={accNeeds.includes(n)}
                    onChange={(e) => setAccNeeds(e.target.checked ? [...accNeeds, n] : accNeeds.filter((x) => x !== n))}
                  />{" "}
                  {ACCOMMODATION_NEED_LABELS[n]} — e.g. {ACCOMMODATION_EXAMPLES[n][0]}
                </label>
              ))}
              <label className="mt-2 block text-sm">
                In your own words, what help do you need?{" "}
                <input type="text" value={accText} onChange={(e) => setAccText(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              {accNeeds.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {acc.part3Checklist.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-xs text-slate-600">{acc.note}</p>
            </section>
          )}

          <section className="rounded bg-blue-50 p-3">
            <h3 className="font-semibold">{result.attorneyOption.headline}</h3>
            <p className="mt-1 text-sm">{result.attorneyOption.detail}</p>
            <p className="mt-1 text-sm font-semibold">
              {result.attorneyOption.reviewPrice} · {result.attorneyOption.humanReviewPrice}
            </p>
            <p className="mt-2 text-sm">
              <Link href="/professionals" className="text-blue-700 underline">Find a verified attorney or DOJ-accredited representative →</Link>
            </p>
          </section>

          <p className="font-semibold">{result.nextStep}</p>

          <section className="rounded border border-slate-200 p-3">
            <h3 className="font-semibold">Save this result (optional)</h3>
            <p className="text-sm text-slate-700">
              Leave your details and Erna Julien, the founder, will follow up once about your enquiry — to answer your question and, if you want it, send you
              a written quote. That is all: no daily emails, never spam, and your details are never sold or shared.
            </p>
            <div className="mt-2 space-y-2">
              <label className="block text-sm">
                Full name{" "}
                <input type="text" value={leadName} onChange={(e) => setLeadName(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <label className="block text-sm">
                Phone{" "}
                <input type="tel" value={leadPhone} onChange={(e) => setLeadPhone(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <label className="block text-sm">
                Email{" "}
                <input type="email" value={leadEmail} onChange={(e) => setLeadEmail(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={saveLead} disabled={leadSubmitting} className="rounded bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                  {leadSubmitting ? "Saving…" : "Save my result & get a follow-up"}
                </button>
                <button type="button" onClick={emailResult} disabled={emailSending} className="rounded border border-blue-700 px-4 py-2 font-semibold text-blue-700 disabled:opacity-50">
                  {emailSending ? "Sending…" : "Email me this result"}
                </button>
              </div>
              {leadNotice && <p className="text-sm">{leadNotice}</p>}
              {emailNotice && <p className="text-sm">{emailNotice}</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
