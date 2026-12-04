// Bundle Completion Check (Stream 4, Addition A — founder Dec 3, 2026 ~4:27 PM).
//
// When a client selects a bundle, the USCIS Filing Bundles Cheatsheet
// becomes the LIVE completion checklist for that bundle. Every form
// and every document in the bundle is checked against the REAL case:
//   - intake / schema filled?  -> packet_audit_items rule
//     "incomplete_form_section"
//   - signed?                  -> rule "missing_signature"
//   - required documents in the vault? -> rule "missing_document"
//     (+ the documents table's review counts, surfaced by /api/my-cases)
//   - fee paid?                -> the case's invoices (per-form,
//     status "paid" / paidAt set)
//
// The source of truth is the REAL packet audit (packet_audit_items /
// RealCasesSection), NEVER the example-only /portal/packet-audit page
// (readiness audit finding: that page computes from EXAMPLE_AUDIT_ITEMS).
// The cheatsheet's "proof to gather" lines are the document checklist
// items (bundle.documents).
//
// A case is NOT marked ready for filing until EVERY item is complete.
// A preparer may override with a recorded note + reason (table
// bundle_completion_overrides, migration 0054) — never silently; the
// override is shown on the case with who/when/why.
//
// Role rules still apply (unlock rule, Dec 3 ~4:21 PM): DIY always
// unlocked, preparer clerical-help only with the boundary,
// G-28 attorney/DOJ only. The completion check never changes them.
import type { AuditItem } from "./audit";
import {
  BUNDLES_CHEATSHEET,
  type CheatsheetBundle,
} from "./bundleCheatsheet";

export type BundleItemState = "complete" | "in_progress" | "missing";

export interface BundleCompletionItem {
  /** "form" for a bundle form, "document" for a proof-to-gather line. */
  kind: "form" | "document";
  /** Form code (I-485) or the document text. */
  label: string;
  /** Plain-language name for forms; the document text for documents. */
  detail: string;
  state: BundleItemState;
  /** Why it is in this state, in plain language. */
  reason: string;
  /** Fee state for forms, from the case's invoices. */
  feePaid: boolean | null;
}

export interface BundleCompletion {
  bundleId: string;
  bundleName: string;
  items: BundleCompletionItem[];
  completeCount: number;
  totalCount: number;
  /** True only when every item is complete. */
  readyToFile: boolean;
  /** True when the case has audit rows at all. */
  audited: boolean;
}

export interface CompletionInvoice {
  formCode: string | null;
  status: string;
  paidAt: string | null;
}

export interface BundleCompletionOverride {
  id: string;
  caseId: string;
  bundleId: string;
  reason: string;
  note: string | null;
  overriddenBy: string;
  createdAt: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const isFeeLabel = (label: string) =>
  /^(uscis|dos|biometrics|nvc|state dept)/.test(norm(label));

function auditState(items: AuditItem[]): BundleItemState {
  if (items.length === 0) return "missing";
  if (items.some((i) => i.status === "fail")) return "missing";
  if (items.some((i) => i.status === "warning")) return "in_progress";
  return "complete";
}

function stateReason(
  state: BundleItemState,
  found: number,
  kind: "form" | "document"
): string {
  if (found === 0)
    return kind === "form"
      ? "Not checked yet — no audit item for this form."
      : "Not checked yet — no audit item for this document.";
  if (state === "complete") return "Complete — audit passed.";
  if (state === "in_progress")
    return "In progress — the audit flagged something to fix.";
  return "Missing — the audit shows this is not done.";
}

/** All forms in the bundle, de-duplicated by code, in stage order. */
export function bundleFormCodes(bundle: CheatsheetBundle): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const stage of bundle.stages) {
    for (const form of stage.forms) {
      if (!seen.has(form.code)) {
        seen.add(form.code);
        codes.push(form.code);
      }
    }
  }
  return codes;
}

/** Pick the bundle that best matches a case's form list. The bundle
 *  with the most forms in common wins; ties go to the first bundle in
 *  cheatsheet order. Returns null when no bundle shares a form. */
export function matchBundleForCase(
  formCodes: string[]
): CheatsheetBundle | null {
  const wanted = new Set(formCodes.map((c) => c.toUpperCase()));
  if (wanted.size === 0) return null;
  let best: CheatsheetBundle | null = null;
  let bestOverlap = 0;
  for (const bundle of BUNDLES_CHEATSHEET) {
    const overlap = bundleFormCodes(bundle).filter((c) =>
      wanted.has(c.toUpperCase())
    ).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = bundle;
    }
  }
  return bestOverlap > 0 ? best : null;
}

/** Significant words of a document line, for matching an audit label
 *  to a "proof to gather" line (the two texts are paraphrases of the
 *  same USCIS requirement, never identical strings). */
function docKeywords(text: string): string[] {
  const stop = new Set([
    "the", "and", "for", "with", "from", "your", "you", "all", "any",
    "each", "per", "that", "this", "form", "copy", "copies", "front",
    "back", "both", "sides", "last", "most", "recent", "current",
  ]);
  return norm(text)
    .split(" ")
    .filter((w) => w.length > 2 && !stop.has(w));
}

function documentAuditItems(
  docText: string,
  auditItems: AuditItem[]
): AuditItem[] {
  const keys = docKeywords(docText);
  if (keys.length === 0) return [];
  return auditItems.filter((item) => {
    if (item.rule !== "missing_document") return false;
    const labelWords = new Set(norm(item.label).split(" "));
    const hits = keys.filter((k) => labelWords.has(k)).length;
    // At least half the document's keywords must appear in the label.
    return hits >= Math.ceil(keys.length / 2);
  });
}

/** The live completion check for one bundle against one real case. */
export function bundleCompletion(args: {
  bundle: CheatsheetBundle;
  /** Real packet_audit_items rows for the case (from /api/my-cases). */
  auditItems: AuditItem[];
  /** Real invoices for the case (from /api/my-cases). */
  invoices?: CompletionInvoice[];
}): BundleCompletion {
  const { bundle, auditItems, invoices = [] } = args;
  const items: BundleCompletionItem[] = [];

  for (const stage of bundle.stages) {
    for (const form of stage.forms) {
      const code = form.code.toUpperCase();
      // Non-fee audit items that name this form. Fee rows ("USCIS fee
      // — I-485") are excluded — the fee is checked against invoices.
      const formItems = auditItems.filter(
        (i) => !isFeeLabel(i.label) && norm(i.label).includes(norm(code))
      );
      const state = auditState(formItems);
      const invoice = invoices.find(
        (inv) => (inv.formCode ?? "").toUpperCase() === code
      );
      const feePaid = invoice
        ? invoice.status === "paid" || invoice.paidAt !== null
        : null;
      items.push({
        kind: "form",
        label: form.code,
        detail: form.label,
        state,
        reason: stateReason(state, formItems.length, "form"),
        feePaid,
      });
    }
  }

  for (const doc of bundle.documents ?? []) {
    const docItems = documentAuditItems(doc, auditItems);
    const state = auditState(docItems);
    items.push({
      kind: "document",
      label: doc,
      detail: "Proof to gather",
      state,
      reason: stateReason(state, docItems.length, "document"),
      feePaid: null,
    });
  }

  const completeCount = items.filter((i) => i.state === "complete").length;
  return {
    bundleId: bundle.id,
    bundleName: bundle.title,
    items,
    completeCount,
    totalCount: items.length,
    readyToFile: items.length > 0 && completeCount === items.length,
    audited: auditItems.length > 0,
  };
}
