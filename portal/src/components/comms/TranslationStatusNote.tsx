// Translation status note (Addendum 2, item D — Dec 10, 2026).
//
// The purely additive presentation leg for the unified thread:
// UnifiedThread already renders the original beside the translation
// slot and shows TRANSLATION_NOT_CONFIGURED_NOTE when no translation
// exists, but a message carrying a real translation had no explicit
// STATUS — in particular no "uncertain" flag when a number, date or
// price did not survive translation (lib/translate.ts:
// numbersPreserved === false / status "uncertain"), and no
// human-confirmation flag for quotes, contracts, prices or deadlines.
//
// This component renders exactly what a TranslationResult says —
// nothing more. It never invents a translation: with status
// "not_configured" it renders the honest not-configured explanation
// from lib/translate.ts and no translated text.
"use client";

import {
  TRANSLATION_WARNING,
  type TranslationResult,
} from "@/lib/translate";

export default function TranslationStatusNote(props: {
  result: TranslationResult;
}) {
  const { result } = props;

  if (result.status === "not_configured") {
    return (
      <p className="mt-1 text-xs text-slate-500" role="note">
        <span className="font-semibold">Translation not connected:</span>{" "}
        {result.note}
      </p>
    );
  }

  const uncertain =
    result.status === "uncertain" || result.numbersPreserved === false;

  return (
    <div className="mt-1 space-y-1" role="note">
      <div className="grid gap-2 md:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Original ({result.originalLanguage.toUpperCase()})
          </p>
          <p className="text-sm">{result.originalText}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            Translation ({result.targetLanguage.toUpperCase()})
          </p>
          <p className="text-sm">{result.translatedText}</p>
        </div>
      </div>
      {uncertain ? (
        <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
          ⚠ Uncertain translation — a number, date, or price in the
          original may not have survived translation. Do not act on it
          until a human confirms it against the original.
        </p>
      ) : null}
      {result.needsHumanConfirmation ? (
        <p className="text-xs font-semibold text-slate-600">
          This message mentions a quote, contract, price, or deadline —
          a human must confirm it before anyone acts on it.
        </p>
      ) : null}
      <p className="text-xs text-slate-500">{TRANSLATION_WARNING}</p>
    </div>
  );
}
