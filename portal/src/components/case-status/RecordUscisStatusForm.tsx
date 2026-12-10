// RecordUscisStatusForm — "Save what USCIS showed you" (Task D,
// Dec 10, 2026).
//
// The client checks their status on USCIS itself (see
// HonestWaitingCard), then records HERE what USCIS showed them:
// the status words + the date. On submit the entry is handed to
// the parent via onRecord — the parent appends it to the client's
// timeline (and, when wired, persists it). This form stores
// nothing itself and claims nothing itself.
//
// Receipt entry is validated with validateReceiptNumber from
// lib/caseTracking.ts (prefixes IOE / EAC / WAC / LIN / SRC / NBC /
// MSC via lib/nvc.ts) — the same validator as the receipt vault.
//
// SCREENSHOT FIELD — HONEST STATE: src/components/portal/
// MailVault.tsx was inspected for an upload/vault pattern to wire
// this to; MailVault is a display-only list of example notices and
// document slots — it has NO file input, NO upload call, and NO
// storage path. There is therefore nothing truthful to wire the
// screenshot to in this build, so the input renders DISABLED with
// the explanation shown on the form ("screenshot upload arrives
// with your case file vault"). It must not be enabled until a real
// case-file upload endpoint exists.
//
// CASE WATCH LINE (verbatim requirement): updates come from what
// the client or preparer records — never claimed as automatic
// USCIS polling. That sentence is on the form.
"use client";

import { useState } from "react";
import { validateReceiptNumber } from "@/lib/caseTracking";
import type {
  RecordedStatusEntry,
  SavedReceipt,
} from "./ReceiptVaultCard";

export const CASE_WATCH_LINE =
  "Case Watch will alert you and your preparer when this timeline changes — updates come from what you or your preparer record, not from automatic USCIS checks.";

export default function RecordUscisStatusForm({
  receipts,
  onRecord,
  preselectedReceiptNumber,
  example = false,
}: {
  /** The client's saved receipts (from ReceiptVaultCard's data). */
  receipts: SavedReceipt[];
  /** Called with the new timeline entry after validation passes.
   *  The parent appends + persists; this form saves nothing. */
  onRecord: (entry: RecordedStatusEntry) => void;
  /** Receipt number to preselect (e.g. from the vault's
   *  "Record a status" action). */
  preselectedReceiptNumber?: string;
  /** True only for the EXAMPLE demo mount. */
  example?: boolean;
}) {
  const [receiptChoice, setReceiptChoice] = useState<string>(
    preselectedReceiptNumber ?? ""
  );
  const [freeReceipt, setFreeReceipt] = useState("");
  const [statusText, setStatusText] = useState("");
  const [dateShown, setDateShown] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [recordedNote, setRecordedNote] = useState<string | null>(null);

  // Keep the select in step with a new preselection from the vault.
  const [lastPreselect, setLastPreselect] = useState<string | undefined>(
    preselectedReceiptNumber
  );
  if (preselectedReceiptNumber !== lastPreselect) {
    setLastPreselect(preselectedReceiptNumber);
    if (preselectedReceiptNumber) setReceiptChoice(preselectedReceiptNumber);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setRecordedNote(null);
    const rawReceipt = receiptChoice || freeReceipt;
    const nextErrors: string[] = [];
    const check = validateReceiptNumber(rawReceipt);
    if (!check.valid || !check.normalized) {
      nextErrors.push(
        ...(check.errors.length > 0
          ? check.errors
          : ["Pick a saved receipt, or type the receipt number exactly as it is on your I-797C notice."])
      );
    }
    if (!statusText.trim()) {
      nextErrors.push("Type the status words exactly as USCIS showed them.");
    }
    if (!dateShown) {
      nextErrors.push("Pick the date USCIS showed you this status.");
    }
    if (nextErrors.length > 0 || !check.normalized) {
      setErrors(nextErrors);
      return;
    }
    setErrors([]);
    onRecord({
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `entry-${Date.now()}`,
      receiptNumber: check.normalized,
      statusText: statusText.trim(),
      dateShown,
      recordedBy: "client",
    });
    setStatusText("");
    setDateShown("");
    setRecordedNote(
      example
        ? "Added to the EXAMPLE timeline below — in this demonstration nothing is saved to an account."
        : "Added to your timeline below."
    );
  }

  return (
    <section
      id="record-uscis-status"
      aria-labelledby="record-uscis-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="record-uscis-heading" className="text-lg font-bold text-niptei-navy">
        Save what USCIS showed you
      </h2>
      {example && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
          EXAMPLE — this form demonstrates recording a status. In
          this demonstration, entries appear in the example timeline
          below and are not saved to an account.
        </p>
      )}
      <p className="mt-2 text-sm text-slate-700">
        Check your status on the official USCIS site first (the
        button on the card above), then type here exactly what USCIS
        showed you. Copy the status words as they appear — do not
        shorten them.
      </p>

      <form onSubmit={handleSubmit} className="mt-4">
        {receipts.length > 0 && (
          <>
            <label
              htmlFor="record-receipt-select"
              className="block text-sm font-semibold text-slate-700"
            >
              Receipt — pick one you saved
            </label>
            <select
              id="record-receipt-select"
              value={receiptChoice}
              onChange={(e) => setReceiptChoice(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">— Pick a saved receipt, or type it below —</option>
              {receipts.map((r) => (
                <option key={r.id} value={r.receiptNumber}>
                  {r.receiptNumber.slice(0, 3)}••••••{r.receiptNumber.slice(-4)}
                  {r.form ? ` · ${r.form}` : ""}
                </option>
              ))}
            </select>
          </>
        )}
        <label
          htmlFor="record-receipt-free"
          className="mt-3 block text-sm font-semibold text-slate-700"
        >
          {receipts.length > 0
            ? "Or type the receipt number (13 characters)"
            : "Receipt number (13 characters)"}
        </label>
        <input
          id="record-receipt-free"
          type="text"
          value={freeReceipt}
          onChange={(e) => {
            setFreeReceipt(e.target.value.toUpperCase());
            if (e.target.value) setReceiptChoice("");
          }}
          placeholder="IOE0928374651 (EXAMPLE)"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={13}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-base tracking-widest"
        />

        <label
          htmlFor="record-status-text"
          className="mt-3 block text-sm font-semibold text-slate-700"
        >
          Status USCIS showed you
        </label>
        <textarea
          id="record-status-text"
          value={statusText}
          onChange={(e) => setStatusText(e.target.value)}
          placeholder="e.g. Case Was Received and A Receipt Notice Was Sent"
          rows={3}
          maxLength={500}
          className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />

        <label
          htmlFor="record-date-shown"
          className="mt-3 block text-sm font-semibold text-slate-700"
        >
          Date USCIS showed it
        </label>
        <input
          id="record-date-shown"
          type="date"
          value={dateShown}
          onChange={(e) => setDateShown(e.target.value)}
          className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
        />

        <div className="mt-3">
          <label
            htmlFor="record-screenshot"
            className="block text-sm font-semibold text-slate-700"
          >
            Screenshot of the USCIS status (optional)
          </label>
          <input
            id="record-screenshot"
            type="file"
            accept="image/*"
            disabled
            aria-describedby="record-screenshot-note"
            className="mt-1 block w-full text-sm text-slate-500 disabled:opacity-60"
          />
          <p id="record-screenshot-note" className="mt-1 text-xs text-slate-500">
            Screenshot upload arrives with your case file vault — it
            is not switched on yet, so please do not rely on it. The
            status words and date above are what we record today.
          </p>
        </div>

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
        {recordedNote && (
          <p className="mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
            {recordedNote}
          </p>
        )}
        <button
          type="submit"
          className="mt-3 rounded bg-slate-900 px-5 py-2 text-sm font-semibold text-white"
        >
          Save to my timeline
        </button>
      </form>

      <p className="mt-4 text-sm text-slate-700">{CASE_WATCH_LINE}</p>
    </section>
  );
}
