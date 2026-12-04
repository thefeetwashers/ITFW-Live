// Checklist detail — one trilingual checklist as a printable page
// (Dec 3, 2026).
//
// EN titles come verbatim from the platform's existing templates
// (src/lib/formChecklists.ts); ES/HT come from
// CHECKLIST_ITEM_TRANSLATIONS in src/lib/sponsorQualifier.ts. Where
// a translation is missing, the English is shown with the
// "Translation pending — shown in English" note — never invented.
// "Download" is Print / save as PDF (window.print) — the platform
// has no other download system, and none is invented here.
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  QUALIFIER_LANGS,
  TRANSLATION_REVIEW_NOTE,
  qs,
  type QualifierLang,
} from "@/lib/sponsorQualifier";

export interface ChecklistDetailItem {
  id: string;
  en: string;
  es: string | null;
  ht: string | null;
  condition: string | null;
}

export default function ChecklistDetail({
  formCode,
  titleEn,
  titleEs,
  titleHt,
  introEn,
  items,
  pending,
  pendingNoteEn,
}: {
  formCode: string;
  titleEn: string;
  titleEs: string;
  titleHt: string;
  introEn: string;
  items: ChecklistDetailItem[];
  pending: boolean;
  pendingNoteEn: string | null;
}) {
  const [lang, setLang] = useState<QualifierLang>("en");

  function text(item: ChecklistDetailItem): string {
    if (lang === "es") return item.es ?? item.en;
    if (lang === "ht") return item.ht ?? item.en;
    return item.en;
  }

  const title = lang === "es" ? titleEs : lang === "ht" ? titleHt : titleEn;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Language / Idioma / Lang">
        {QUALIFIER_LANGS.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setLang(l.code)}
            aria-pressed={lang === l.code}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              lang === l.code ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"
            }`}
          >
            {l.native}
          </button>
        ))}
      </div>
      {lang !== "en" && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {TRANSLATION_REVIEW_NOTE[lang]}
        </p>
      )}

      <p className="mt-4 text-sm font-semibold text-niptei-blue">{formCode}</p>
      <h1 className="mt-1 text-2xl font-bold text-niptei-navy">{title}</h1>
      <p className="mt-2 text-sm text-slate-700">{introEn}</p>

      {pending ? (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {pendingNoteEn}
        </p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => window.print()}
            className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white print:hidden"
          >
            {qs("printButton", lang)}
          </button>
          <ul className="mt-4 space-y-2">
            {items.map((item) => {
              const missing = lang !== "en" && text(item) === item.en;
              return (
                <li key={item.id} className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1" />
                    <span>
                      {text(item)}
                      {item.condition && (
                        <span className="block text-xs text-slate-500">{item.condition}</span>
                      )}
                      {missing && (
                        <span className="block text-xs text-amber-800">
                          Translation pending — shown in English
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => window.print()}
            className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white print:hidden"
          >
            {qs("printButton", lang)}
          </button>
        </>
      )}

      <p className="mt-6 text-xs text-slate-500">
        <Link href="/free-tools/checklists" className="text-blue-600 underline">
          ← All checklists
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-income" className="text-blue-600 underline">
          Sponsor qualifier →
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools/sponsor-intake" className="text-blue-600 underline">
          Start intake &amp; upload →
        </Link>
      </p>
    </div>
  );
}
