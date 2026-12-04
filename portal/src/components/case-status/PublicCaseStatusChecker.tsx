// Free public case-status checker — UI (Dec 3, 2026).
//
// No sign-in, no account. The visitor types a receipt number and
// the page calls ONLY /api/public/case-status — never USCIS
// directly, never with a key, never with an Authorization header.
// The full receipt number lives only in this input box (the
// visitor's own browser); the result shows the MASKED receipt only.
// Nothing is stored anywhere: no localStorage, no cookie, no
// account, no database write — the input is React state and dies
// with the page.
//
// The USCIS status text is shown EXACTLY as USCIS returns it
// (English) — never translated. The plain-English explanation is
// shown in the visitor's language (translatedExplanation from the
// API). Every result carries the sandbox label.
"use client";

import { useState } from "react";
import Link from "next/link";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import { parseUscisReceipt } from "@/lib/nvc";
import {
  PUBLIC_CASE_STATUS_API_PATH,
  PUBLIC_SITE_URL,
  checkerStrings,
} from "@/lib/publicCaseStatus";

interface PublicCheckLink {
  label: string;
  url: string;
}

interface PublicCheckResult {
  ok: boolean;
  source: string;
  mock: boolean;
  lang: string;
  receiptMasked: string;
  formType: string | null;
  submittedDate: string | null;
  modifiedDate: string | null;
  currentStatusTextEn: string | null;
  currentStatusDescEn: string | null;
  currentStatusTextEs: string | null;
  currentStatusDescEs: string | null;
  links: PublicCheckLink[];
  history: unknown;
  message: string | null;
  explanation: {
    known: boolean;
    plainEnglish: string;
    nextStep: string;
  };
  translatedExplanation: {
    known: boolean;
    plainEnglish: string;
    nextStep: string;
    translated: boolean;
  };
  uscisCaseStatusUrl: string;
  checkedAt: string;
}

export default function PublicCaseStatusChecker() {
  const [lang, setLang] = useState<LanguageCode>("en");
  const t = checkerStrings(lang);
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicCheckResult | null>(null);
  // Arabic is the only right-to-left language of the 7 platform
  // languages. (Do NOT read l.rtl off LANGUAGES: only the Arabic
  // entry in lib/i18n.ts carries an rtl property, so the union type
  // has none — that read failed tsc and blocked the Dec 3 popup
  // push. This comparison is exactly equivalent.)
  const rtl = lang === "ar";

  async function onCheck(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResult(null);
    // Client-side validation first — an invalid receipt never
    // reaches the server (same rule as lib/nvc.ts parseUscisReceipt).
    const parsed = parseUscisReceipt(receipt);
    if (!parsed.valid) {
      setError(
        parsed.normalized.length !== 13 ? t.invalidLength : t.invalidFormat
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        `${PUBLIC_CASE_STATUS_API_PATH}?receipt=${encodeURIComponent(
          parsed.normalized
        )}&lang=${encodeURIComponent(lang)}`
      );
      const data = (await res.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      if (!res.ok) {
        if (res.status === 429) {
          const retry =
            typeof data?.retryAfterSeconds === "number"
              ? data.retryAfterSeconds
              : 60;
          // The per-IP 429 carries retryAfterSeconds; the daily-budget
          // 429 carries its own translated message in error.
          if (typeof data?.retryAfterSeconds === "number") {
            setError(t.rateLimited.replace("{seconds}", String(retry)));
          } else if (typeof data?.error === "string" && data.error) {
            setError(data.error);
          } else {
            setError(t.rateLimited.replace("{seconds}", String(retry)));
          }
        } else if (typeof data?.error === "string" && data.error) {
          // API errors surface verbatim (USCIS error.message rule).
          setError(data.error);
        } else {
          setError(t.notConnected);
        }
        return;
      }
      setResult(data as unknown as PublicCheckResult);
    } catch {
      setError(t.notConnected);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div dir={rtl ? "rtl" : "ltr"}>
      <div className="mb-4">
        <label
          htmlFor="checker-lang"
          className="block text-sm font-semibold text-slate-700"
        >
          {t.languageLabel}
        </label>
        <select
          id="checker-lang"
          value={lang}
          onChange={(e) => {
            setLang(e.target.value as LanguageCode);
            setError(null);
            setResult(null);
          }}
          className="mt-1 rounded border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native}
            </option>
          ))}
        </select>
      </div>

      <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
        {t.sandboxLabel}
      </p>

      <form onSubmit={onCheck} className="mt-4">
        <label
          htmlFor="checker-receipt"
          className="block text-sm font-semibold text-slate-700"
        >
          {t.receiptLabel}
        </label>
        <input
          id="checker-receipt"
          type="text"
          value={receipt}
          onChange={(e) => setReceipt(e.target.value.toUpperCase())}
          placeholder={t.receiptPlaceholder}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={13}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-base tracking-widest"
        />
        <p className="mt-1 text-xs text-slate-500">{t.receiptHelp}</p>
        <button
          type="submit"
          disabled={busy}
          className="mt-3 rounded bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? t.checking : t.checkButton}
        </button>
      </form>

      {error !== null && (
        <div
          role="alert"
          className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
        >
          {error}{" "}
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold underline"
          >
            {t.tryAgain}
          </button>
        </div>
      )}

      {result !== null && (
        <section className="mt-6 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
            {t.sandboxLabel}
          </p>
          <h2 className="mt-3 text-lg font-bold text-niptei-navy">
            {t.resultHeading}
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            {result.receiptMasked}
            {result.formType ? ` · ${result.formType}` : ""}
          </p>
          {result.currentStatusTextEn !== null && (
            <p className="mt-3 text-base font-semibold">
              {t.statusLabel}: {result.currentStatusTextEn}
            </p>
          )}
          <h3 className="mt-4 text-sm font-semibold text-slate-700">
            {t.explanationLabel}
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            {result.translatedExplanation.plainEnglish}
          </p>
          <h3 className="mt-4 text-sm font-semibold text-slate-700">
            {t.nextStepLabel}
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            {result.translatedExplanation.nextStep}
          </p>
          {(result.submittedDate !== null ||
            result.modifiedDate !== null) && (
            <p className="mt-4 text-xs text-slate-500">
              {result.submittedDate !== null
                ? `${t.submittedLabel}: ${result.submittedDate}`
                : ""}
              {result.submittedDate !== null && result.modifiedDate !== null
                ? " · "
                : ""}
              {result.modifiedDate !== null
                ? `${t.modifiedLabel}: ${result.modifiedDate}`
                : ""}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            {t.checkedAtLabel}: {new Date(result.checkedAt).toLocaleString()}
          </p>
          {result.links.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {result.links.map((l) => (
                <li key={l.url}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 underline"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-500">
            <a
              href={result.uscisCaseStatusUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 underline"
            >
              {t.uscisLinkLabel}
            </a>
          </p>
          <p className="mt-3 text-xs text-slate-500">{t.honestNote}</p>

          <div className="mt-5 rounded-lg border border-slate-300 bg-slate-50 p-4">
            <h3 className="text-base font-semibold">{t.watchTitle}</h3>
            <p className="mt-1 text-sm text-slate-700">{t.watchBody}</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <a
                href={PUBLIC_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
              >
                {t.watchCta}
              </a>
              <Link
                href="/intake"
                className="inline-block rounded border border-slate-400 bg-white px-4 py-2 text-sm font-semibold text-slate-800"
              >
                {t.intakeCta}
              </Link>
            </p>
          </div>
        </section>
      )}

      <p className="mt-6 text-xs text-slate-500">{t.privacyNote}</p>
    </div>
  );
}
