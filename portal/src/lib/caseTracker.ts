// Case Tracker — the 7-stage post-filing tracker (Dec 11, 2026,
// Case Tracker completion, Part 3).
//
//   mailed → delivered → payment_cashed → receipt_issued →
//   biometrics → interview → decision
//
// PURE, NO I/O: buildCaseTracker() derives every stage from the
// inputs it is handed — the case's recorded status, the real
// case_shipments_and_notices rows, and the case_watch receipt
// (already MASKED by the caller; this lib never sees a full
// receipt number). The route (/api/my-cases) does the reads and
// the masking; this file only derives.
//
// ABSOLUTE RULE (do not weaken): no simulated or invented
// statuses. Every "done" below traces to a real shipment/notice
// row or to the case's recorded status, and the stage detail says
// which. Where a stage is INFERRED (delivered, payment_cashed),
// the inference is one step only — from a receipt that is actually
// on file — and the detail states that basis in plain words.
// Nothing here is a live USCIS / carrier / bank lookup.

export interface CaseTrackerShipmentInput {
  /** case_shipments_and_notices.record_type: outgoing_packet |
   *  uscis_receipt | biometrics | rfe | approval. */
  recordType: string;
  /** case_shipments_and_notices.carrier_or_agency: USPS | FedEx |
   *  UPS | USCIS. */
  carrierOrAgency: string;
  /** case_shipments_and_notices.created_at (ISO). */
  createdAt: string;
}

export interface CaseTrackerInput {
  /** cases.status, as recorded: intake, drafting, ready_to_file,
   *  filed, uscis_pending, biometrics, interview, rfe, approved,
   *  denied, closed. Unknown values are treated as "not filed". */
  status: string;
  shipments: CaseTrackerShipmentInput[];
  /** Latest case_watch row for the case, with the receipt number
   *  ALREADY MASKED server-side (maskReceiptNumber in
   *  lib/caseTracking.ts). Null when no watch row exists. */
  watch: {
    receiptNumberMasked: string | null;
    recordedAt: string | null;
  } | null;
}

export type CaseTrackerStageId =
  | "mailed"
  | "delivered"
  | "payment_cashed"
  | "receipt_issued"
  | "biometrics"
  | "interview"
  | "decision";

export type CaseTrackerStageState = "done" | "current" | "upcoming";

export interface CaseTrackerStage {
  id: CaseTrackerStageId;
  label: string;
  state: CaseTrackerStageState;
  /** Plain words naming the record this state traces to. Never a
   *  full receipt number — the input only ever carries the
   *  masked form. */
  detail: string;
}

export type DarkPeriodStepId =
  | "mailed"
  | "delivered"
  | "payment_cashed"
  | "receipt_issued";

export interface CaseTracker {
  /** Masked receipt number from case_watch (prefix + last 4), or
   *  null when no receipt is on file. */
  receiptNumberMasked: string | null;
  stages: CaseTrackerStage[];
  /** The first four stages, in the exact prop shape
   *  DarkPeriodCard (components/portal/DarkPeriodCard.tsx) takes:
   *  pass `tracker.darkPeriod.steps` as its `darkPeriod` prop. */
  darkPeriod: {
    steps: {
      id: DarkPeriodStepId;
      state: CaseTrackerStageState;
      detail?: string;
    }[];
  };
}

/** Statuses that mean the packet has been filed (or has moved
 *  beyond filing) in our records. `closed` is deliberately NOT
 *  here: a closed case may never have been filed. */
const FILED_OR_LATER = new Set([
  "filed",
  "uscis_pending",
  "biometrics",
  "interview",
  "rfe",
  "approved",
  "denied",
]);

/** Statuses that mean the case has moved PAST biometrics: a case
 *  cannot be at interview, answering an RFE, or decided in our
 *  records without the biometrics step having happened first in
 *  the normal flow this portal tracks. */
const PAST_BIOMETRICS = new Set(["interview", "rfe", "approved", "denied"]);

const DECIDED = new Set(["approved", "denied"]);

/** YYYY-MM-DD out of an ISO timestamp, without timezone drift. */
function dateOnly(iso: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso ?? "");
  return m ? m[1] : iso;
}

/** Earliest shipment of a record type (the first mailing / first
 *  notice is the one the stage traces to). */
function earliest(
  shipments: CaseTrackerShipmentInput[],
  recordType: string
): CaseTrackerShipmentInput | null {
  const matches = shipments
    .filter((s) => s.recordType === recordType)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return matches[0] ?? null;
}

export function buildCaseTracker(input: CaseTrackerInput): CaseTracker {
  const status = (input.status ?? "").trim();
  const shipments = input.shipments ?? [];
  const receiptMasked = input.watch?.receiptNumberMasked || null;
  const receiptRecordedAt = input.watch?.recordedAt || null;

  const outgoing = earliest(shipments, "outgoing_packet");
  const receiptShipment = earliest(shipments, "uscis_receipt");
  const biometricsShipment = earliest(shipments, "biometrics");

  // --- receipt_issued (derived first: delivered and
  // payment_cashed are allowed to trace ONLY to this) ----------
  // Done when a case_watch receipt number is on file (the route
  // passes it masked) OR a uscis_receipt notice row exists in
  // case_shipments_and_notices. Both are real records; the detail
  // names which one.
  const receiptDone = receiptMasked !== null || receiptShipment !== null;
  const receiptDetail = receiptMasked
    ? `Receipt number on file: ${receiptMasked}${
        receiptRecordedAt ? ` — recorded ${dateOnly(receiptRecordedAt)}` : ""
      }, from our case watch record.`
    : receiptShipment
      ? `Receipt notice recorded ${dateOnly(receiptShipment.createdAt)} — from our shipment and notice record.`
      : "No receipt notice on file yet in our records.";

  // --- mailed ---------------------------------------------------
  // Done when an outgoing_packet shipment row exists (detail: its
  // date + carrier, from our shipment record), OR the case status
  // is filed-or-later (detail: marked filed in our records).
  // Current when the status is ready_to_file — the packet is
  // ready and mailing is the next step. Otherwise upcoming.
  const mailed: CaseTrackerStage = outgoing
    ? {
        id: "mailed",
        label: "Mailed",
        state: "done",
        detail: `Mailed ${dateOnly(outgoing.createdAt)} via ${outgoing.carrierOrAgency} — from our shipment record.`,
      }
    : FILED_OR_LATER.has(status)
      ? {
          id: "mailed",
          label: "Mailed",
          state: "done",
          detail: "Marked filed in our records.",
        }
      : status === "ready_to_file"
        ? {
            id: "mailed",
            label: "Mailed",
            state: "current",
            detail:
              "Your packet is ready to file — mailing it is the next step.",
          }
        : {
            id: "mailed",
            label: "Mailed",
            state: "upcoming",
            detail: "Not mailed yet in our records.",
          };

  // --- delivered -------------------------------------------------
  // Done ONLY if receipt_issued is done. Basis, stated in the
  // detail: USCIS only receipts a packet it received. This is NOT
  // a carrier scan — carrier scans live on the carrier's site, and
  // no carrier feed is connected.
  const delivered: CaseTrackerStage = {
    id: "delivered",
    label: "Delivered",
    state: receiptDone ? "done" : "upcoming",
    detail: receiptDone
      ? "Shown from the receipt on file — USCIS only receipts a packet it received. Carrier scans live on the carrier's site."
      : "Not shown yet — this step is marked done only once a receipt is on file.",
  };

  // --- payment_cashed --------------------------------------------
  // Done ONLY if receipt_issued is done. Basis, stated in the
  // detail: USCIS processes the filing fee before it issues a
  // receipt notice. This is NOT a bank feed — no bank data is read.
  const paymentCashed: CaseTrackerStage = {
    id: "payment_cashed",
    label: "Payment cashed",
    state: receiptDone ? "done" : "upcoming",
    detail: receiptDone
      ? "Shown from the receipt on file — USCIS processes the filing fee before it issues a receipt notice."
      : "Not shown yet — this step is marked done only once a receipt is on file.",
  };

  const receiptIssued: CaseTrackerStage = {
    id: "receipt_issued",
    label: "Receipt issued",
    state: receiptDone ? "done" : "upcoming",
    detail: receiptDetail,
  };

  // --- biometrics -------------------------------------------------
  // Done when the recorded status has moved past biometrics
  // (interview / rfe / approved / denied). Current when the status
  // IS biometrics, or a biometrics notice row exists (detail uses
  // its date). Otherwise upcoming.
  const biometrics: CaseTrackerStage = PAST_BIOMETRICS.has(status)
    ? {
        id: "biometrics",
        label: "Biometrics",
        state: "done",
        detail:
          "Done — your case has moved past biometrics in our records.",
      }
    : status === "biometrics"
      ? {
          id: "biometrics",
          label: "Biometrics",
          state: "current",
          detail: biometricsShipment
            ? `Biometrics notice recorded ${dateOnly(biometricsShipment.createdAt)} — from our shipment and notice record.`
            : "Biometrics is the current step in our records.",
        }
      : biometricsShipment
        ? {
            id: "biometrics",
            label: "Biometrics",
            state: "current",
            detail: `Biometrics notice recorded ${dateOnly(biometricsShipment.createdAt)} — from our shipment and notice record.`,
          }
        : {
            id: "biometrics",
            label: "Biometrics",
            state: "upcoming",
            detail: "No biometrics notice on file yet in our records.",
          };

  // --- interview ---------------------------------------------------
  // Current when the recorded status is interview; done when the
  // case is decided (approved / denied — a decided case has had
  // its interview step resolved in our records); else upcoming.
  const interview: CaseTrackerStage = DECIDED.has(status)
    ? {
        id: "interview",
        label: "Interview",
        state: "done",
        detail: "Done — a decision is recorded for your case.",
      }
    : status === "interview"
      ? {
          id: "interview",
          label: "Interview",
          state: "current",
          detail: "Interview is the current step in our records.",
        }
      : {
          id: "interview",
          label: "Interview",
          state: "upcoming",
          detail: "No interview step reached yet in our records.",
        };

  // --- decision -----------------------------------------------------
  // Done only when the recorded status is approved or denied; the
  // detail names the outcome exactly as recorded. Nothing else is
  // ever shown as a decision.
  const decision: CaseTrackerStage = DECIDED.has(status)
    ? {
        id: "decision",
        label: "Decision",
        state: "done",
        detail:
          status === "approved"
            ? "Approved — as recorded in our records."
            : "Denied — as recorded in our records.",
      }
    : {
        id: "decision",
        label: "Decision",
        state: "upcoming",
        detail: "No decision recorded yet.",
      };

  const stages: CaseTrackerStage[] = [
    mailed,
    delivered,
    paymentCashed,
    receiptIssued,
    biometrics,
    interview,
    decision,
  ];

  // --- darkPeriod ---------------------------------------------------
  // The first four stages, mapped to the DarkPeriodCard prop
  // shape. Current-marking rule: the first not-done step becomes
  // "current" only when at least one earlier step is done (the
  // first not-done step's earlier steps are by definition all
  // done, so this means: not the very first step). If NONE of the
  // four is done, all four stay upcoming — even a ready_to_file
  // "current" on mailed is demoted — so the card shows its honest
  // not-started state until something has actually happened.
  const firstFour = stages.slice(0, 4);
  let darkSteps: CaseTracker["darkPeriod"]["steps"] = firstFour.map(
    (s) => ({
      id: s.id as DarkPeriodStepId,
      state: s.state,
      detail: s.detail,
    })
  );
  if (!darkSteps.some((s) => s.state === "done")) {
    darkSteps = darkSteps.map((s) => ({ ...s, state: "upcoming" }));
  } else {
    const firstNotDone = darkSteps.findIndex((s) => s.state !== "done");
    if (firstNotDone > 0 && darkSteps[firstNotDone].state !== "current") {
      darkSteps = darkSteps.map((s, i) =>
        i === firstNotDone ? { ...s, state: "current" } : s
      );
    }
  }

  return {
    receiptNumberMasked: receiptMasked,
    stages,
    darkPeriod: { steps: darkSteps },
  };
}
