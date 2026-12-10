// CaseStatusCentreDemo — EXAMPLE-labelled demo mount for the
// client Case Status Centre (Task D, Dec 10, 2026).
//
// WHY A DEMO MOUNT: ReceiptVaultCard + RecordUscisStatusForm are
// props-driven because there is NO client-side persistence
// endpoint for a client saving their own receipt or recording a
// status today (POST /api/case-status is preparer/admin-only —
// see ReceiptVaultCard.tsx header). This wrapper holds the data
// in React state ONLY, seeds it with EXAMPLE data, and labels the
// whole section EXAMPLE. Nothing here is saved to an account, and
// nothing here claims to be. When a client receipt/status endpoint
// exists, a parent in the client portal should load real receipts
// (GET /api/my-cases already reads case_watch) and pass real
// onAdd / onRemove / onRecord callbacks instead of this wrapper.
//
// TIMELINE: built ONLY from dates entered here — receipt saved
// dates + the dates USCIS showed the recorded statuses — plus the
// stage timeline card (DarkPeriodCard, reused from the portal
// components) which renders its honest not-started state because
// no real case record is passed to it. No date is invented.
"use client";

import { useMemo, useState } from "react";
import DarkPeriodCard from "@/components/portal/DarkPeriodCard";
import { maskReceiptNumber } from "@/lib/caseTracking";
import ReceiptVaultCard, {
  type RecordedStatusEntry,
  type SavedReceipt,
} from "./ReceiptVaultCard";
import RecordUscisStatusForm from "./RecordUscisStatusForm";

const EXAMPLE_RECEIPTS: SavedReceipt[] = [
  {
    id: "example-receipt-1",
    receiptNumber: "IOE0928374651",
    form: "I-485 (EXAMPLE)",
    savedDate: "2026-11-20",
  },
];

const EXAMPLE_ENTRIES: RecordedStatusEntry[] = [
  {
    id: "example-entry-1",
    receiptNumber: "IOE0928374651",
    statusText: "Case Was Received and A Receipt Notice Was Sent (EXAMPLE)",
    dateShown: "2026-11-22",
    recordedBy: "client",
  },
];

function newId(prefix: string): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}`;
}

export default function CaseStatusCentreDemo() {
  const [receipts, setReceipts] = useState<SavedReceipt[]>(EXAMPLE_RECEIPTS);
  const [entries, setEntries] = useState<RecordedStatusEntry[]>(EXAMPLE_ENTRIES);
  const [preselected, setPreselected] = useState<string | undefined>(undefined);

  // Last recorded status per receipt, derived from the entries —
  // the vault never stores its own copy.
  const receiptsWithStatus = useMemo<SavedReceipt[]>(
    () =>
      receipts.map((r) => {
        const mine = entries
          .filter((e) => e.receiptNumber === r.receiptNumber)
          .sort((a, b) => b.dateShown.localeCompare(a.dateShown));
        return mine.length > 0
          ? {
              ...r,
              lastStatus: {
                statusText: mine[0].statusText,
                dateShown: mine[0].dateShown,
                recordedBy: mine[0].recordedBy,
              },
            }
          : r;
      }),
    [receipts, entries]
  );

  const timeline = useMemo(
    () =>
      [
        ...receipts.map((r) => ({
          id: `saved-${r.id}`,
          date: r.savedDate,
          text: `Receipt ${maskReceiptNumber(r.receiptNumber)} saved to the vault${r.form ? ` · ${r.form}` : ""}`,
        })),
        ...entries.map((e) => ({
          id: e.id,
          date: e.dateShown,
          text: `${e.statusText} — for ${maskReceiptNumber(e.receiptNumber)}, recorded by ${e.recordedBy === "client" ? "the client" : "the preparer"}`,
        })),
      ].sort((a, b) => a.date.localeCompare(b.date)),
    [receipts, entries]
  );

  return (
    <div className="space-y-6">
      <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
        EXAMPLE — this section demonstrates the client Case Status
        Centre with example data, held only in this page. Nothing
        here is saved to an account.
      </p>

      <ReceiptVaultCard
        example
        receipts={receiptsWithStatus}
        onAdd={(receiptNumber, form) =>
          setReceipts((prev) =>
            prev.some((r) => r.receiptNumber === receiptNumber)
              ? prev
              : [
                  ...prev,
                  {
                    id: newId("receipt"),
                    receiptNumber,
                    form,
                    savedDate: new Date().toISOString().slice(0, 10),
                  },
                ]
          )
        }
        onRemove={(id) =>
          setReceipts((prev) => prev.filter((r) => r.id !== id))
        }
        onRecordStatus={(receipt) => {
          setPreselected(receipt.receiptNumber);
          document
            .getElementById("record-uscis-status")
            ?.scrollIntoView({ behavior: "smooth" });
        }}
      />

      <RecordUscisStatusForm
        example
        receipts={receiptsWithStatus}
        preselectedReceiptNumber={preselected}
        onRecord={(entry) => setEntries((prev) => [...prev, entry])}
      />

      <section
        aria-labelledby="case-centre-timeline-heading"
        className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
      >
        <h2
          id="case-centre-timeline-heading"
          className="text-lg font-bold text-niptei-navy"
        >
          Your case timeline (EXAMPLE)
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          Built only from dates entered here — when a receipt was
          saved, and the dates USCIS showed the statuses recorded
          above. Case Watch alerts fire when this timeline changes;
          the changes come from what you or your preparer record.
        </p>
        {timeline.length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">
            Nothing recorded yet.
          </p>
        ) : (
          <ol className="mt-3 space-y-2">
            {timeline.map((item) => (
              <li
                key={item.id}
                className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <span className="font-semibold">{item.date}</span> — {item.text}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Stage timeline, including the dark period — reused portal
          card. No real case record exists in this demo, so it
          renders its honest not-started state; no dates guessed. */}
      <DarkPeriodCard />
    </div>
  );
}
