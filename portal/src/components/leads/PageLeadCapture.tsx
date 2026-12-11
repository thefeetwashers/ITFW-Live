// Page lead capture — the one-contact offer on public pages
// (Dec 11, 2026, "Nothing Missing" pass, Phase B.4).
//
// The same offer the free tools carry, now on every form page,
// every bundle page, and the news page: "Tell us what you need and
// we will contact you once." Storage is the EXISTING /api/leads
// route — the record carries the source page, the visitor's
// language, and their need (needSummary), so a lead is never just
// an email address. Routing follows the Two-House Law through the
// existing route: a ?provider=<slug> in the URL routes to that
// professional's shop; with no provider the founder default in
// /api/leads applies (Main House leads are the founder's).
//
// Consented only: the form itself is the consent for ONE contact.
// The separate nurture checkbox is the ONLY way nurture drafts are
// ever built for this lead (src/lib/leadNurture.ts) — unticked by
// default. No DOB, A-Number, SSN, or password is ever asked here.
"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import {
  SERVICE_REQUESTED_LABELS,
  type ServiceRequested,
} from "@/lib/lifecycle";
import { apiUrl } from "@/lib/apiPath";

const SERVICE_OPTIONS = (
  Object.keys(SERVICE_REQUESTED_LABELS) as ServiceRequested[]
).map((id) => ({ id, label: SERVICE_REQUESTED_LABELS[id] }));

function PageLeadCaptureInner(props: {
  /** The public path this capture sits on, e.g. "/forms/I-130". */
  sourcePage: string;
  /** Human label for the source, e.g. "Form I-130 page". */
  sourceLabel: string;
  defaultService: ServiceRequested;
  /** Pre-filled need line, e.g. "Help with Form I-130". Editable. */
  defaultNeed: string;
}) {
  const params = useSearchParams();
  const providerSlug = params.get("provider");
  const referralCode = params.get("ref");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [service, setService] = useState<ServiceRequested>(props.defaultService);
  const [need, setNeed] = useState(props.defaultNeed);
  const [nurtureOptIn, setNurtureOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function submit() {
    setNotice(null);
    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      setNotice("Name, phone and email are all required — nothing is submitted without them.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl("/api/leads"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email,
          preferredLanguage: language,
          serviceRequested: service,
          serviceTier: "we_file_it",
          beneficiaryLocation: null,
          documentsReady: false,
          interviewDate: "",
          urgency: null,
          referralCode,
          providerSlug,
          toolUsed: null,
          arrivalChannel: "other",
          sourcePage: props.sourcePage,
          needSummary: need.trim() || null,
          nurtureOptIn,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice(
          data.error ??
            "Your enquiry could not be saved. Nothing was created — please try again."
        );
        return;
      }
      setSubmitted(true);
      setNotice(
        "Thank you — your enquiry was saved. We will contact you once about it. Nothing has been filed and no fee is due yet."
      );
    } catch {
      setNotice("Could not reach the server. Nothing was submitted — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls = "mt-1 w-full rounded border border-slate-300 p-2";

  return (
    <section
      aria-label="Tell us what you need"
      className="mt-6 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold">
        Tell us what you need and we will contact you once
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        From the {props.sourceLabel}. One contact about this enquiry —
        never spam, and your details are never sold. Clerical help
        only — not a law firm, no approval guarantee. Never type a
        USCIS password, SSN, or A-Number here.
      </p>
      {submitted ? (
        <p
          role="status"
          className="mt-4 rounded border border-green-400 bg-green-50 p-3 text-sm font-medium text-green-900"
        >
          {notice}
        </p>
      ) : (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">Full name *</span>
              <input
                className={inputCls}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Phone / WhatsApp *</span>
              <input
                className={inputCls}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Email *</span>
              <input
                type="email"
                className={inputCls}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Your language</span>
              <select
                className={inputCls}
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native} ({l.label})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium">Service needed</span>
              <select
                className={inputCls}
                value={service}
                onChange={(e) => setService(e.target.value as ServiceRequested)}
              >
                {SERVICE_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium">What do you need?</span>
              <textarea
                className={inputCls}
                rows={2}
                maxLength={500}
                value={need}
                onChange={(e) => setNeed(e.target.value)}
              />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={nurtureOptIn}
              onChange={(e) => setNurtureOptIn(e.target.checked)}
            />
            <span>
              Also send me helpful emails about this (my form&apos;s
              checklist, news that affects my form, the free call).
              Optional — you can opt out at any time.
            </span>
          </label>
          {notice && (
            <p
              role="status"
              className="rounded border border-amber-400 bg-amber-50 p-3 text-sm font-medium text-amber-900"
            >
              {notice}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting ? "Sending…" : "Yes — contact me once about this"}
          </button>
        </form>
      )}
    </section>
  );
}

export default function PageLeadCapture(props: {
  sourcePage: string;
  sourceLabel: string;
  defaultService: ServiceRequested;
  defaultNeed: string;
}) {
  return (
    <Suspense
      fallback={
        <section
          aria-label="Tell us what you need"
          className="mt-6 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
        >
          <h2 className="text-base font-semibold">
            Tell us what you need and we will contact you once
          </h2>
          <p className="mt-1 text-sm text-slate-600">Loading the enquiry form…</p>
        </section>
      }
    >
      <PageLeadCaptureInner {...props} />
    </Suspense>
  );
}
