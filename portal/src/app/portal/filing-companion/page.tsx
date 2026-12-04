// Online Filing Companion page (Dec 4, 2026) — /portal/filing-companion?caseId=<id>.
//
// A per-case guided walkthrough, reached from the case in the
// dashboard. The client sees it for their own case; the assigned
// professional sees it for their assigned cases (the API enforces
// that — a case the session cannot see never renders here, and no
// example content is ever shown for a ?caseId= link).
//
// THE HONEST PREMISE: this companion does NOT file anything with
// USCIS. USCIS does not let any outside software file into
// myaccount.uscis.gov — there is no link, no API, no filing
// integration. The companion prepares everything and walks the
// client through filing in THEIR OWN myUSCIS account, step by step,
// or on paper to a lockbox. The client signs in themselves, in
// their own browser. No myUSCIS password is ever asked for, stored,
// or sent anywhere — there is no password field on this page.
//
// Language: the walkthrough is written in English. Translations do
// not exist for this new feature, so any other language shows the
// English text with the honest "Translation pending" note — never an
// invented translation.
"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import {
  FILING_COMPANION_INTRO,
  FILING_COMPANION_MYUSCIS_HONESTY,
  FILING_COMPANION_NO_ADVICE,
  FILING_COMPANION_NO_FILING_CLAIM,
  TRANSLATION_PENDING_NOTE,
  vaultDocumentLine,
  type CompanionFormPlan,
  type CompanionVaultDocument,
} from "@/lib/filingCompanion";
import FilingCompanionPanel from "@/components/filing-companion/FilingCompanionPanel";

interface CompanionCase {
  id: string;
  status: string;
  statusLabel: string;
  caseFor: string;
  helpNeeded: string;
  serviceOption: string;
  createdAt: string;
  alreadyFiled: boolean;
  alreadyFiledNote: string | null;
}

interface CompanionPayload {
  ok?: boolean;
  error?: string;
  viewerRole?: string;
  case?: CompanionCase;
  bundle?: {
    id: string;
    title: string;
    proofToGather: string | null;
    documents: string[];
  } | null;
  vaultDocuments?: CompanionVaultDocument[];
  forms?: CompanionFormPlan[];
  skipped?: { code: string; reason: string }[];
}

function FilingCompanionInner() {
  const searchParams = useSearchParams();
  const caseId = (searchParams.get("caseId") ?? "").trim();
  const [lang, setLang] = useState<LanguageCode>("en");
  const [state, setState] = useState<
    "loading" | "signed-out" | "error" | "ready"
  >("loading");
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<CompanionPayload | null>(null);

  useEffect(() => {
    void (async () => {
      if (!caseId) {
        setError("No case was given — open the companion from a case in your dashboard.");
        setState("error");
        return;
      }
      const sb = getSupabase();
      if (!sb) {
        setError("The companion is not available right now — the portal is not connected. Nothing is shown.");
        setState("error");
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setState("signed-out");
        return;
      }
      try {
        const res = await fetch(
          apiUrl(`/api/filing-companion?caseId=${encodeURIComponent(caseId)}`),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const body = (await res.json()) as CompanionPayload;
        if (res.ok && body.ok) {
          setPayload(body);
          setState("ready");
        } else if (res.status === 401) {
          setState("signed-out");
        } else {
          setError(body.error ?? "The companion could not be loaded.");
          setState("error");
        }
      } catch {
        setError("The companion could not be loaded — check your connection and try again.");
        setState("error");
      }
    })();
  }, [caseId]);

  const rtl = lang === "ar";

  return (
    <main dir={rtl ? "rtl" : "ltr"} className="mx-auto max-w-3xl p-4">
      <Link href={appPath("/portal")} className="text-sm text-slate-500 underline">
        ← Back to the portal
      </Link>
      <h1 className="mt-2 text-xl font-bold text-slate-900">
        Online Filing Companion
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Your case, filed step by step — in your own USCIS account, or on paper.
      </p>

      <div className="mt-3">
        <label htmlFor="companion-lang" className="text-sm font-semibold text-slate-700">
          Language
        </label>{" "}
        <select
          id="companion-lang"
          value={lang}
          onChange={(e) => setLang(e.target.value as LanguageCode)}
          className="mt-1 rounded border border-slate-300 px-2 py-1 text-sm"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </select>
        {lang !== "en" ? (
          <p className="mt-1 text-sm text-amber-800">
            {TRANSLATION_PENDING_NOTE} — the walkthrough below is in English.
          </p>
        ) : null}
      </div>

      <div className="mt-4 space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <p className="font-semibold">Read this first — it matters.</p>
        <p>{FILING_COMPANION_INTRO}</p>
        <p>{FILING_COMPANION_MYUSCIS_HONESTY}</p>
        <p>{FILING_COMPANION_NO_FILING_CLAIM}</p>
        <p>{FILING_COMPANION_NO_ADVICE}</p>
      </div>

      {state === "loading" ? (
        <p className="mt-4 text-sm text-slate-600">Loading your companion…</p>
      ) : null}
      {state === "signed-out" ? (
        <p className="mt-4 rounded border border-slate-300 bg-white p-3 text-sm text-slate-700">
          Sign in to see the companion for your case.{" "}
          <Link href={appPath("/login")} className="underline">
            Sign in
          </Link>
        </p>
      ) : null}
      {state === "error" ? (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      ) : null}

      {state === "ready" && payload?.case ? (
        <div className="mt-4 space-y-4">
          <section className="rounded border border-slate-300 bg-white p-3">
            <h2 className="font-bold text-slate-900">
              Case — {payload.case.statusLabel}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {payload.case.caseFor}
              {payload.case.helpNeeded ? ` — ${payload.case.helpNeeded}` : ""}
            </p>
            <p className="text-xs text-slate-500">
              Case {payload.case.id} · opened {payload.case.createdAt.slice(0, 10)}
            </p>
            {payload.case.alreadyFiled && payload.case.alreadyFiledNote ? (
              <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                {payload.case.alreadyFiledNote}
              </p>
            ) : null}
          </section>

          {payload.bundle ? (
            <section className="rounded border border-slate-300 bg-white p-3">
              <h2 className="font-bold text-slate-900">
                {payload.bundle.title}
              </h2>
              {payload.bundle.proofToGather ? (
                <p className="mt-1 text-sm text-slate-700">
                  Proof to gather: {payload.bundle.proofToGather}
                </p>
              ) : null}
              {payload.bundle.documents.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {payload.bundle.documents.map((doc) => (
                    <li key={doc}>{doc}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}

          {payload.vaultDocuments && payload.vaultDocuments.length > 0 ? (
            <section className="rounded border border-slate-300 bg-white p-3">
              <h2 className="font-bold text-slate-900">
                Documents in your vault
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {payload.vaultDocuments.map((doc) => (
                  <li key={doc.id}>{vaultDocumentLine(doc)}</li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600">
              No documents are in your vault for this case yet. Upload them in
              the Document Vault first, then come back here.
            </p>
          )}

          {payload.forms && payload.forms.length > 0 ? (
            payload.forms.map((plan) => (
              <FilingCompanionPanel
                key={plan.code}
                plan={plan}
                caseId={payload.case?.id ?? caseId}
              />
            ))
          ) : (
            <p className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600">
              No forms are listed on this case yet. Add the ordered USCIS forms
              to the case first, then come back here.
            </p>
          )}

          {payload.skipped && payload.skipped.length > 0 ? (
            <section className="rounded border border-slate-300 bg-white p-3">
              <h2 className="font-bold text-slate-900">Not a filing step</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {payload.skipped.map((s) => (
                  <li key={s.code}>
                    <strong>{s.code}</strong> — {s.reason}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

export default function FilingCompanionPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm">Loading…</p>}>
      <FilingCompanionInner />
    </Suspense>
  );
}
