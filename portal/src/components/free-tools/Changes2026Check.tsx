// 2026 Changes Check — the interactive check (Dec 4, 2026).
//
// Client component, following the SponsorQualifier pattern
// (src/components/free-tools/SponsorQualifier.tsx): the visitor
// picks their form, the edition they have, and the fee they paid,
// and the check answers against the locked data in
// src/lib/changes2026.ts. State stays in the browser only —
// nothing is stored, sent, or logged, and no DOB, A-Number, SSN,
// or receipt number is ever asked for. The result is educational
// information, not legal advice, and never promises an approval.
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CHANGES_2026_FORMS,
  CHANGES_2026_NOT_LEGAL_ADVICE,
  PICK_YOUR_BUNDLE_LINE,
  changes2026Form,
  checkChanges2026,
  type Changes2026Result,
} from "@/lib/changes2026";

function num(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export default function Changes2026Check() {
  const [formCode, setFormCode] = useState("I-485");
  const [edition, setEdition] = useState("");
  const [fee, setFee] = useState("");
  const [feeError, setFeeError] = useState<string | null>(null);
  const [result, setResult] = useState<Changes2026Result | null>(null);

  const form = changes2026Form(formCode);

  function runCheck() {
    setFeeError(null);
    const feePaid = fee.trim() === "" ? null : num(fee);
    if (fee.trim() !== "" && feePaid === null) {
      setFeeError("Enter the fee you paid in dollars (numbers only).");
      return;
    }
    setResult(
      checkChanges2026({ formCode, editionTyped: edition, feePaid })
    );
  }

  const verdictStyle =
    result?.verdict === "likely_rejected"
      ? "border-red-400 bg-red-50 text-red-900"
      : result?.verdict === "looks_current"
        ? "border-green-400 bg-green-50 text-green-900"
        : "border-amber-400 bg-amber-50 text-amber-900";

  return (
    <div>
      <p className="text-sm text-slate-700">
        Pick your form, enter the edition date printed at the bottom of
        your copy and the fee you paid. The check compares them with
        the locked 2026 data — nothing you type leaves this browser.
      </p>
      <form
        className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          runCheck();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium">Your form *</span>
            <select
              className="mt-1 w-full rounded border border-slate-300 p-2"
              value={formCode}
              onChange={(e) => {
                setFormCode(e.target.value);
                setResult(null);
              }}
            >
              {CHANGES_2026_FORMS.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.code} — {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Edition on your copy</span>
            <input
              type="text"
              inputMode="numeric"
              className="mt-1 w-full rounded border border-slate-300 p-2"
              value={edition}
              onChange={(e) => setEdition(e.target.value)}
              placeholder="e.g. 09/18/26"
              aria-label="Edition date on your copy, month day year"
            />
            <span className="text-xs text-slate-500">
              The date printed at the bottom of the form.
            </span>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Fee you paid ($)</span>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              className="mt-1 w-full rounded border border-slate-300 p-2"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              placeholder="e.g. 1440"
              aria-label="USCIS fee you paid, in dollars"
            />
            <span className="text-xs text-slate-500">
              The USCIS government fee only — not our preparation fee.
            </span>
          </label>
        </div>

        {form && (
          <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Locked data for Form {form.code}: edition — {form.editionLabel};
            fee — {form.feeLabel}.
          </p>
        )}

        {feeError && (
          <p
            role="status"
            className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm font-medium text-amber-900"
          >
            {feeError}
          </p>
        )}
        <button
          type="submit"
          className="mt-3 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Check my form →
        </button>
      </form>

      {result && form && (
        <section
          aria-label="Result"
          className={`mt-4 rounded-lg border p-4 shadow-sm ${verdictStyle}`}
        >
          <h3 className="text-base font-semibold">{result.headline}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {result.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <Link href={form.buyHref} className="font-semibold underline">
              {PICK_YOUR_BUNDLE_LINE}
            </Link>{" "}
            ·{" "}
            <Link href="/professionals" className="font-semibold underline">
              Find Attorney / DOJ
            </Link>{" "}
            · Review $99 / Human Review $199
          </p>
          <p className="mt-2 text-xs">{CHANGES_2026_NOT_LEGAL_ADVICE}</p>
        </section>
      )}
    </div>
  );
}
