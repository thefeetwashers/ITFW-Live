// Portal Home derivation (Dec 11, 2026 — Frontend Phase 2).
//
// The signed-in client portal home is rebuilt around three things,
// in this order: ONE status line, ONE "needs you" list, and ONE
// primary upload action. This lib derives all three from the real
// case summaries /api/my-cases returns (MyCaseSummary) — it invents
// no state, no document, no amount and no deadline:
//
//   * The status line is built ONLY from the case's stored status
//     field (CASE_STATUS_LABELS keys) plus, for filed cases, the
//     latest agency status RECORDED in the file (agencyStatus —
//     provider-recorded, never a live USCIS lookup).
//   * The needs-you list reuses the proactive-detection layer
//     (lib/proactiveDetection.ts detectCaseFlags) over the case's
//     real packet-audit rows (auditItemsFromRows) and its real open
//     balance (openInvoiceCents), plus three status/count-driven
//     items the detection kinds do not cover: an RFE or interview
//     stage, documents the provider asked to retake (a COUNT from
//     the documents summary — the summary carries no per-document
//     retake titles, so none are invented), and a ready-to-sign
//     packet with no unsigned-form flag already covering it.
//   * Detection headlines/details are the detection lib's own
//     trilingual client copy (EN / ES / HT), rendered in the
//     client's preferred language via autopilotLanguage() — the
//     language-follows-the-client rule, where the existing i18n
//     supports it. New structural copy in this build is EN only.
//
// No DOB / A-Number / SSN / passport number is read or emitted.

import { appPath } from "./apiPath";
import {
  auditItemsFromRows,
  type MyCaseSummary,
} from "./caseReadiness";
import { detectCaseFlags } from "./proactiveDetection";
import { autopilotLanguage } from "./missingDocAutopilot";
import { formatCents } from "./order";

/** The case workspace — where the case's real upload pipeline
 *  (CaseUploads) and per-document slots live. Every upload action
 *  on the portal home points here; the home rebuilds no upload
 *  machinery of its own. */
export function caseWorkspaceHref(caseId: string): string {
  return appPath(`/portal/case/${caseId}/workspace`);
}

function caseSubject(c: MyCaseSummary): string {
  return c.forms.length > 0 ? `Your ${c.forms.join(", ")} case` : "Your case";
}

function caseLabel(c: MyCaseSummary): string {
  return c.forms.length > 0 ? c.forms.join(", ") : "Case";
}

/**
 * ONE plain sentence stating where the case stands, derived only
 * from the stored status (+ the recorded agency status for filed
 * cases). Unknown statuses fall back to the stored status label —
 * a real field — never to an invented state.
 */
export function caseStatusLine(c: MyCaseSummary): string {
  const subject = caseSubject(c);
  if (
    c.agencyStatus &&
    (c.status === "filed" || c.status === "uscis_pending")
  ) {
    const when = c.agencyStatus.at
      ? `, recorded ${c.agencyStatus.at.slice(0, 10)}`
      : "";
    return `${subject} is filed with USCIS — the latest status recorded in your file${when}: ${c.agencyStatus.status}.`;
  }
  switch (c.status) {
    case "intake":
      return `${subject} is at intake — your information is being gathered.`;
    case "documents_pending":
      return `${subject} is in the documents step — the documents your filing needs are being gathered.`;
    case "in_preparation":
      return `${subject} is in preparation — your provider is drafting your forms.`;
    case "ready_to_sign":
      return `${subject} is ready for your review and signature.`;
    case "filed":
    case "uscis_pending":
      return `${subject} is filed with USCIS — you are in the waiting period now, and your provider records every USCIS update in your file.`;
    case "rfe":
      return `${subject} has a Request for Evidence from USCIS — responding on time is what matters now.`;
    case "interview":
      return `${subject} is at the interview step — preparing for your interview is next.`;
    case "approved":
      return `${subject} was approved.`;
    case "denied":
      return `${subject} was denied — ask your provider or an attorney about your options.`;
    case "closed":
      return `${subject} is closed.`;
    default:
      return `${subject} — ${c.statusLabel}.`;
  }
}

export interface NeedsYouItem {
  id: string;
  caseId: string;
  /** Human case label (the case's form codes) — shown when the
   *  client has more than one case, so each item names its case. */
  caseLabel: string;
  title: string;
  detail?: string;
  actionLabel: string;
  href: string;
}

/**
 * Everything waiting on the client, across all their cases, in one
 * list — each item with its single action. Order per case: the
 * time-sensitive stage items (RFE, interview) first, then the
 * detection flags in the detection lib's own order (missing /
 * expired documents, unsigned forms, open balance), then a retake
 * count item, then a ready-to-sign item when no unsigned-form flag
 * already covers the signature. An empty result is a real result:
 * the home renders its honest "nothing needs you" state.
 */
export function needsYouItems(
  cases: MyCaseSummary[],
  preferredLanguage: string | null | undefined
): NeedsYouItem[] {
  const lang = autopilotLanguage(preferredLanguage);
  const items: NeedsYouItem[] = [];

  for (const c of cases) {
    const label = caseLabel(c);
    const workspace = caseWorkspaceHref(c.id);
    const push = (item: Omit<NeedsYouItem, "caseId" | "caseLabel">) =>
      items.push({ ...item, caseId: c.id, caseLabel: label });

    // Time-sensitive stages first.
    if (c.status === "rfe") {
      push({
        id: `${c.id}:stage:rfe`,
        title:
          "USCIS asked for more evidence (a Request for Evidence) on your case",
        detail:
          "Check the deadline on your letter and the documents your provider requested.",
        actionLabel: "Open your case workspace",
        href: workspace,
      });
    }
    if (c.status === "interview") {
      push({
        id: `${c.id}:stage:interview`,
        title: "Prepare for your interview",
        actionLabel: "Open Interview Prep",
        href: appPath("/interview-prep"),
      });
    }

    // Detection flags over the case's real audit rows + balance.
    const flags = detectCaseFlags({
      caseId: c.id,
      client: {
        fullName: "",
        preferredContactMethod: "email",
        preferredLanguage: lang,
      },
      auditItems: auditItemsFromRows(c.auditItems ?? []),
      balance: { openInvoiceCents: c.openInvoiceCents },
    });
    let unsignedCovered = false;
    for (const flag of flags) {
      if (flag.kind === "missing-item") {
        push({
          id: flag.id,
          title: flag.clientHeadline[lang],
          detail: flag.clientDetail[lang],
          actionLabel: "Upload it",
          href: workspace,
        });
      } else if (flag.kind === "expired-document") {
        push({
          id: flag.id,
          title: flag.clientHeadline[lang],
          detail: flag.clientDetail[lang],
          actionLabel: "Upload a current copy",
          href: workspace,
        });
      } else if (flag.kind === "expiring-soon") {
        push({
          id: flag.id,
          title: flag.clientHeadline[lang],
          detail: flag.clientDetail[lang],
          actionLabel: "Upload a renewed copy",
          href: workspace,
        });
      } else if (flag.kind === "unsigned-form") {
        unsignedCovered = true;
        push({
          id: flag.id,
          title: flag.clientHeadline[lang],
          detail: flag.clientDetail[lang],
          actionLabel: "Review and sign",
          href: `/service-agreement?caseId=${encodeURIComponent(c.id)}`,
        });
      } else if (flag.kind === "unpaid-balance") {
        push({
          id: flag.id,
          title: flag.clientHeadline[lang],
          detail: flag.clientDetail[lang],
          actionLabel: "See the invoice",
          href: `#case-${c.id}`,
        });
      }
    }

    // Retakes: the documents summary carries a COUNT only, so the
    // item states the count — no document title is invented.
    if (c.documents.retakeRequested > 0) {
      const n = c.documents.retakeRequested;
      push({
        id: `${c.id}:documents:retake`,
        title: `${n} document${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} a new copy — your provider asked for a retake.`,
        actionLabel: "Upload a new copy",
        href: workspace,
      });
    }

    // Ready to sign, when no unsigned-form flag already says it.
    if (c.status === "ready_to_sign" && !unsignedCovered) {
      push({
        id: `${c.id}:stage:ready-to-sign`,
        title: "Your packet is ready — review and sign it",
        actionLabel: "Review and sign",
        href: `/service-agreement?caseId=${encodeURIComponent(c.id)}`,
      });
    }
  }

  return items;
}

/**
 * The ONE primary upload action's target: the workspace of the
 * first case (in needs-you order) that is waiting on an upload —
 * a missing, expired or retake document — else the first case's
 * workspace. Null only when there are no cases at all.
 */
export function primaryUploadHref(
  cases: MyCaseSummary[],
  items: NeedsYouItem[]
): string | null {
  if (cases.length === 0) return null;
  const uploadItem = items.find(
    (i) =>
      i.actionLabel === "Upload it" ||
      i.actionLabel === "Upload a current copy" ||
      i.actionLabel === "Upload a renewed copy" ||
      i.actionLabel === "Upload a new copy"
  );
  if (uploadItem) return uploadItem.href;
  return caseWorkspaceHref(cases[0].id);
}

/** First name of the case's assigned professional, from the case's
 *  own provider record — the reviewer identity the case data
 *  carries. Null when the case carries none, so the caller shows
 *  the human-checked stamp WITHOUT a name rather than inventing
 *  one. */
export function reviewerFirstName(
  provider: MyCaseSummary["provider"]
): string | null {
  const first = provider?.fullName?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** Open-balance line for the status header, from the case's own
 *  invoice state. Null when nothing is open. */
export function openBalanceLine(c: MyCaseSummary): string | null {
  if (c.openInvoiceCents <= 0) return null;
  return `Open balance on this case: ${formatCents(c.openInvoiceCents)} — see the invoice below.`;
}
