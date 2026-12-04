// Qualifier-result → human-help handoff (Stream D, Dec 3, 2026).
//
// MOUNTABLE PIECE — the qualifier page mounts this with ONE line and
// passes its result in. It does NOT edit any qualifier file:
//
//   import QualifierHumanHelpHandoff from "@/components/qualifier/QualifierHumanHelpHandoff";
//   <QualifierHumanHelpHandoff result={{ tool: "sponsor_qualifier", forms: [...], ... }} linkedProviderSlug={providerSlug} />
//
// WHAT IT OFFERS (every result, always):
//   (a) "Get a preparer" — the linked professional's storefront when
//       the visitor arrived on one, otherwise the FOUNDER default
//       (Erna Julien, /p/ernaj). The visitor leaves name / phone /
//       email and the result context (shortfall, assets, forms) is
//       sent with the lead to POST /api/qualifier-handoff, which
//       writes it into the EXISTING preparer_leads pipeline — never
//       a new pipeline.
//   (b) "Find an attorney / DOJ nonprofit" — ALWAYS shown, on every
//       result, linking to the verified directory (/professionals
//       with the role filter). Founder standing rule: always give
//       the option for an attorney.
//   (c) Review $99 / Human Review $199 — locked Stripe prices via
//       the existing CheckoutButton (/api/checkout). Optional add-on,
//       never required.
// RED-FLAG ROUTING: three self-report checkboxes (deportation /
// arrest / unlawful entry). Ticking any — or a red flag passed in
// via props — hides the preparer option entirely and routes the
// visitor to a verified attorney / DOJ listing instead. The server
// route refuses a preparer lead for a red-flag visitor even if the
// client is bypassed (fail closed).
// Immigration-only: preparers, attorneys, DOJ nonprofits. No tax
// preparers, notaries, or real-estate partners are offered or named.
// No chatbot. No USCIS production claims.
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import CheckoutButton from "@/components/CheckoutButton";
import { apiUrl } from "@/lib/apiPath";
import {
  QUALIFIER_RED_FLAG_IDS,
  QUALIFIER_RED_FLAG_LABELS,
  buildHandoffLeadNotes,
  handoffReviewOptions,
  resolveHandoffTargets,
  type QualifierHandoffContext,
  type QualifierRedFlagId,
} from "@/lib/qualifierHandoff";

export default function QualifierHumanHelpHandoff({
  result,
  linkedProviderSlug,
  linkedProviderName,
}: {
  /** The qualifier's result. `tool` is required; everything else optional. */
  result: QualifierHandoffContext;
  /** Storefront slug when the visitor arrived on a professional's link. */
  linkedProviderSlug?: string | null;
  linkedProviderName?: string | null;
}) {
  const [selfReported, setSelfReported] = useState<QualifierRedFlagId[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  const allRedFlags = useMemo(
    () => [...(result.redFlags ?? []), ...selfReported],
    [result.redFlags, selfReported]
  );
  const targets = resolveHandoffTargets({
    linkedProviderSlug,
    linkedProviderName,
    redFlags: allRedFlags,
  });
  const reviews = handoffReviewOptions();

  function toggleFlag(flag: QualifierRedFlagId) {
    setSelfReported((prev) =>
      prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag]
    );
  }

  async function saveLead() {
    setNotice(null);
    if (targets.attorneyOnly) {
      setNotice(
        "With one of those checked, a preparer cannot take this — please use the attorney / DOJ option above. Nothing was saved."
      );
      return;
    }
    if (!name.trim() || !phone.trim() || !email.trim()) {
      setNotice("Name, phone and email are all required — nothing is submitted without them.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/qualifier-handoff"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: name,
          phone,
          email,
          preferredLanguage: "en",
          serviceRequested:
            result.forms?.[0] === "N-400"
              ? "N-400"
              : result.forms?.some((f) => f === "I-130" || f === "I-485")
                ? "family_bundle"
                : "other",
          serviceTier: "standard",
          beneficiaryLocation: null,
          documentsReady: false,
          interviewDate: "",
          urgency: null,
          referralCode: null,
          providerSlug: targets.preparer?.slug ?? null,
          toolUsed: "qualifier_handoff",
          arrivalChannel: "other",
          handoffContext: {
            ...result,
            redFlags: allRedFlags,
          },
        }),
      });
      const data = (await res.json()) as { error?: string; attorneyOnly?: boolean };
      if (data.attorneyOnly) {
        setNotice(
          "With one of those checked, a preparer cannot take this — please use the attorney / DOJ option above. Nothing was saved."
        );
        return;
      }
      setNotice(
        res.ok
          ? "Saved — the professional will follow up once about your enquiry. No daily emails, never spam, and your details are never sold."
          : `Could not save your details: ${data.error ?? "try again."} Nothing was saved.`
      );
      if (res.ok) setSaved(true);
    } catch {
      setNotice("Could not reach the server — nothing was saved. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const preparerName =
    targets.preparer?.kind === "founder"
      ? "Erna Julien (the founder)"
      : (targets.preparer?.name ?? "your professional");

  return (
    <section aria-label="Get human help with this result" className="mt-6 space-y-4 rounded border border-slate-300 bg-white p-4">
      <h2 className="text-xl font-bold">Get human help with this result</h2>
      <p className="text-sm text-slate-700">
        This result is an estimate, not legal advice. A person can check it before you file anything.
      </p>

      <fieldset className="rounded border border-slate-200 p-3">
        <legend className="font-semibold">Do any of these apply to you?</legend>
        <p className="text-xs text-slate-600">
          Tick anything that applies — it changes who can help, so you are sent to the right person first time.
        </p>
        {QUALIFIER_RED_FLAG_IDS.map((flag) => (
          <label key={flag} className="mt-1 block text-sm">
            <input
              type="checkbox"
              checked={selfReported.includes(flag)}
              onChange={() => toggleFlag(flag)}
            />{" "}
            {QUALIFIER_RED_FLAG_LABELS[flag]}
          </label>
        ))}
      </fieldset>

      {targets.attorneyOnly && (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          With one of those checked, this needs a licensed attorney or DOJ-accredited representative — not a
          document preparer and not a do-it-yourself filing.
        </p>
      )}

      <div className="rounded bg-blue-50 p-3">
        <h3 className="font-semibold">Find an attorney / DOJ nonprofit</h3>
        <p className="mt-1 text-sm">
          A licensed immigration attorney or DOJ-accredited representative can review your answers and your
          packet before anything is filed. Only a licensed attorney or DOJ-accredited representative gives
          legal advice.
        </p>
        <p className="mt-2 text-sm">
          <Link href={targets.attorneyDirectoryPath} className="text-blue-700 underline">
            Verified attorneys →
          </Link>{" "}
          ·{" "}
          <Link href={targets.dojDirectoryPath} className="text-blue-700 underline">
            DOJ-accredited nonprofits →
          </Link>
        </p>
      </div>

      {!targets.attorneyOnly && targets.preparer && (
        <div className="rounded border border-slate-200 p-3">
          <h3 className="font-semibold">Get a preparer</h3>
          <p className="mt-1 text-sm">
            {targets.preparer.kind === "founder"
              ? "No professional link was used, so this goes to the founder, Erna Julien — she is the named default, never a guessed preparer."
              : "This goes to the professional whose link you used."}{" "}
            Leave your details and {preparerName} will follow up once. Your result (forms, shortfall
            category, flags) goes with the request so she does not have to ask again — no income figure,
            no DOB, no A-Number, no SSN.
          </p>
          <p className="mt-2 text-sm">
            <Link href={targets.preparer.path} className="text-blue-700 underline">
              {preparerName}’s page →
            </Link>
          </p>
          {!saved && (
            <div className="mt-2 space-y-2">
              <label className="block text-sm">
                Full name{" "}
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <label className="block text-sm">
                Phone{" "}
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <label className="block text-sm">
                Email{" "}
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded border px-2 py-1" />
              </label>
              <button
                type="button"
                onClick={() => void saveLead()}
                disabled={submitting}
                className="rounded bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {submitting ? "Saving…" : "Send my result to the preparer"}
              </button>
            </div>
          )}
          {notice && <p className="mt-2 text-sm">{notice}</p>}
          <p className="mt-2 text-xs text-slate-600">
            Context sent with the lead: {buildHandoffLeadNotes({ ...result, redFlags: allRedFlags })}
          </p>
        </div>
      )}

      <div className="rounded border border-slate-200 p-3">
        <h3 className="font-semibold">Want a second pair of eyes first? (optional)</h3>
        <p className="mt-1 text-sm">
          A review checks your packet before you file it. Optional — never required.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {reviews.map((r) => (
            <CheckoutButton key={r.key} priceId={r.priceId} label={`${r.label} — buy review`} />
          ))}
        </div>
        {reviews.length === 0 && (
          <p className="mt-1 text-sm text-slate-600">Review prices are not configured right now — nothing is charged.</p>
        )}
      </div>
    </section>
  );
}
