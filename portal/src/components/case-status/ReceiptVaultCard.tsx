// ReceiptVaultCard — the client's receipt vault surface (Task D,
// Dec 10, 2026): the client saves their USCIS receipt numbers
// INSIDE their portal, sees them masked, and sees the last status
// recorded for each one.
//
// VALIDATION + MASKING are NOT re-implemented here: both come from
// lib/caseTracking.ts — validateReceiptNumber() (which reuses
// parseUscisReceipt in lib/nvc.ts; prefixes IOE / EAC / WAC / LIN /
// SRC / NBC / MSC) and maskReceiptNumber() (prefix + last 4 only).
//
// PERSISTENCE — READ THIS BEFORE WIRING: this component is
// props-driven (receipts in, onAdd / onRemove / onRecordStatus
// callbacks out) because there is NO client-side persistence
// endpoint for a client saving their own receipt today:
//   * POST /api/case-status exists, but it is the PREPARER sync
//     route — it Bearer-verifies the caller and only allows the
//     case's assigned provider or an admin/founder (myCasesScope);
//     a client caller gets "Case not found". It also requires a
//     statusText, so it cannot save a bare receipt.
//   * GET /api/my-cases READS case_watch for the client's cases,
//     but nothing lets the client WRITE a receipt to it.
// So a parent that mounts this card owns persistence. Until a
// client receipt endpoint exists, mount it only with real data a
// parent loaded, or in the clearly EXAMPLE-labelled demo mount
// (CaseStatusCentreDemo) — never behind a fake "saved" claim.
"use client";

import { useState } from "react";
import { maskReceiptNumber, validateReceiptNumber } from "@/lib/caseTracking";

/** One status recorded against a receipt — entered manually by the
 *  client (from what USCIS showed them) or by their preparer. Never
 *  a live lookup. */
export interface RecordedReceiptStatus {
  statusText: string;
  /** ISO date (YYYY-MM-DD) USCIS showed this status. */
  dateShown: string;
  /** Who recorded it here. */
  recordedBy: "client" | "preparer";
}

export interface SavedReceipt {
  id: string;
  /** Normalised full receipt number (13 chars). Display is ALWAYS
   *  masked via maskReceiptNumber — never render this raw. */
  receiptNumber: string;
  /** Form this receipt belongs to, e.g. "I-485", when known. */
  form?: string;
  /** ISO date the receipt was saved here. */
  savedDate: string;
  /** Most recent recorded status for this receipt, when any. */
  lastStatus?: RecordedReceiptStatus;
}

/** One timeline entry recorded from what USCIS showed the client.
 *  Shared with RecordUscisStatusForm. */
export interface RecordedStatusEntry {
  id: string;
  receiptNumber: string;
  statusText: string;
  /** ISO date (YYYY-MM-DD) USCIS showed this status. */
  dateShown: string;
  recordedBy: "client" | "preparer";
}

export default function ReceiptVaultCard({
  receipts,
  onAdd,
  onRemove,
  onRecordStatus,
  example = false,
}: {
  receipts: SavedReceipt[];
  /** Called with the NORMALISED receipt number + optional form,
   *  only after validateReceiptNumber passes. The parent persists. */
  onAdd: (receiptNumber: string, form?: string) => void;
  onRemove: (id: string) => void;
  /** Optional: parent points the client at the record-status form
   *  for this receipt (e.g. preselects it there). */
  onRecordStatus?: (receipt: SavedReceipt) => void;
  /** True only for the EXAMPLE demo mount — renders the EXAMPLE
   *  label so demo data is never mistaken for a real vault. */
  example?: boolean;
}) {
  const [receiptInput, setReceiptInput] = useState("");
  const [formInput, setFormInput] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const check = validateReceiptNumber(receiptInput);
    if (!check.valid || !check.normalized) {
      setErrors(
        check.errors.length > 0
          ? check.errors
          : ["That receipt number does not look right. Check it against your I-797C receipt notice and try again."]
      );
      return;
    }
    setErrors([]);
    onAdd(check.normalized, formInput.trim() ? formInput.trim() : undefined);
    setReceiptInput("");
    setFormInput("");
  }

  return (
    <section
      aria-labelledby="receipt-vault-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="receipt-vault-heading" className="text-lg font-bold text-niptei-navy">
        Your receipt numbers
      </h2>
      {example && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
          EXAMPLE — the receipts below are example data shown to
          demonstrate this vault. They are not saved to an account.
        </p>
      )}
      <p className="mt-2 text-sm text-slate-700">
        Save the receipt number from your USCIS receipt notice
        (Form I-797C) here, inside your portal. We show it masked —
        the first 3 letters and the last 4 digits only — and we never
        ask for your USCIS password.
      </p>

      <form onSubmit={handleAdd} className="mt-4">
        <label
          htmlFor="vault-receipt"
          className="block text-sm font-semibold text-slate-700"
        >
          Receipt number (13 characters)
        </label>
        <input
          id="vault-receipt"
          type="text"
          value={receiptInput}
          onChange={(e) => setReceiptInput(e.target.value.toUpperCase())}
          placeholder="IOE0928374651 (EXAMPLE)"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={13}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-base tracking-widest"
        />
        <label
          htmlFor="vault-form"
          className="mt-3 block text-sm font-semibold text-slate-700"
        >
          Form (if you know it — optional)
        </label>
        <input
          id="vault-form"
          type="text"
          value={formInput}
          onChange={(e) => setFormInput(e.target.value)}
          placeholder="e.g. I-485"
          autoComplete="off"
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
        {errors.length > 0 && (
          <div
            role="alert"
            className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {errors.map((err) => (
              <p key={err}>{err}</p>
            ))}
          </div>
        )}
        <button
          type="submit"
          className="mt-3 rounded bg-slate-900 px-5 py-2 text-sm font-semibold text-white"
        >
          Save receipt number
        </button>
      </form>

      {receipts.length === 0 ? (
        <p className="mt-4 text-sm text-slate-700">
          No receipt numbers saved yet. When your I-797C receipt
          notice arrives, add the number here.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {receipts.map((r) => (
            <li
              key={r.id}
              className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <p className="font-mono text-base font-semibold tracking-widest">
                {maskReceiptNumber(r.receiptNumber)}
                {r.form ? (
                  <span className="ml-2 font-sans text-sm font-normal text-slate-700">
                    · {r.form}
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Saved {r.savedDate}
              </p>
              {r.lastStatus ? (
                <p className="mt-1 text-sm text-slate-700">
                  Last recorded status:{" "}
                  <strong>{r.lastStatus.statusText}</strong> — shown by
                  USCIS on {r.lastStatus.dateShown} (recorded by{" "}
                  {r.lastStatus.recordedBy === "client" ? "you" : "your preparer"})
                </p>
              ) : (
                <p className="mt-1 text-sm text-slate-700">
                  No status recorded for this receipt yet.
                </p>
              )}
              <p className="mt-2 flex flex-wrap gap-3">
                {onRecordStatus && (
                  <button
                    type="button"
                    onClick={() => onRecordStatus(r)}
                    className="rounded border border-slate-400 bg-white px-3 py-1 text-sm font-semibold text-slate-800"
                  >
                    Record a status
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(r.id)}
                  className="rounded border border-red-300 bg-white px-3 py-1 text-sm font-semibold text-red-800"
                >
                  Remove
                </button>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
