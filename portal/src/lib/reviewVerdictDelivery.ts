// Review-verdict delivery (Dec 12, 2026 — Back-Office Sequence #1:
// "Deliver the verdict").
//
// THE BREAK THIS FIXES: POST /api/documents/review recorded the
// reviewer's decision and composed the client's follow-up with
// onReviewDecision() (lib/missingDocAutopilot.ts), then returned it
// UNSENT — the route's own comment admitted "This route does NOT
// send it", the review queue UI ignored the payload, and the
// Missing-Document Autopilot's send path is dry-run by design. A
// client whose document was retaken learned it only by visiting
// the portal.
//
// THE FIX — a HUMAN reviewer's decision is delivered the moment it
// is saved, through the platform's existing machinery only (the
// same three writes POST /api/case-status makes for a status
// update — no parallel notifier was forked):
//   1. THREAD — the verdict body lands in the case's one message
//      thread via insertCaseThreadMessage() (lib/caseStatusSync.ts:
//      messages + message_sends, channel portal_chat). That thread
//      is the system of record — the client sees the verdict in
//      their portal, in the language the reviewer wrote it in.
//   2. EMAIL LEG — the same verdict (subject + body as composed)
//      goes through the platform SES sender (lib/email.ts
//      sendEmail), exactly as far as that sender goes today, and
//      its delivery is recorded with recordEmailSend()
//      (message_sends, channel email).
//   3. NOTIFICATION LOG — one notification_logs row (migration
//      0010) for the email leg: channel 'email', the verdict's
//      stage key, status sent / failed / not_configured, sent_at
//      only when truly sent. (0010's CHECK has no in-app channel
//      and no body column — the thread copy is recorded in
//      message_sends, never here. Same split as /api/case-status.)
//
// HONESTY RULES (do not weaken):
//   * SES unconfigured (the founder's gate — keys / DKIM / sandbox
//     are hers) NEVER blocks the verdict and NEVER fakes a send:
//     the thread + the document's own status carry the verdict,
//     and the email leg is recorded "not_configured" — not sent,
//     email not switched on — in message_sends AND
//     notification_logs.
//   * No email address on file is also "not_configured" (nothing
//     was sent), never "failed" — there was nothing to fail.
//   * A failed thread write or a failed log write is reported in
//     the returned delivery object, never swallowed and never
//     dressed up as success. Delivery never throws and never
//     un-saves the review decision — the route saved it first.
//   * ISOLATION: this function writes ONLY to the case and client
//     it is handed — both derived server-side in the review route
//     from the document's own case row, AFTER the route's
//     participation gate (canReviewDocument). A verdict for House
//     A's case cannot land in House B's thread: there is no code
//     path here that touches any other case, thread or client.
//   * The autopilot's own bulk reminders stay dry-run
//     (decideAutopilotSend still never sends). This module wires
//     the HUMAN decision's delivery — a different thing.
//
// SERVER-ONLY: imports lib/email.ts (@aws-sdk/client-ses). No
// client component may import this file. No DOB / A-Number / SSN /
// passport number is read, sent or logged here — the verdict text
// is built by onReviewDecision() from the document's plain name
// and the reviewer's note only.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  insertCaseThreadMessage,
  recordEmailSend,
  type DeliveryStatus,
} from "./caseStatusSync";
import {
  isEmailConfigured as sesIsConfigured,
  sendEmail as sesSendEmail,
  type EmailSendResult,
  type SendEmailArgs,
} from "./email";
import type { ReviewDecisionMessage } from "./missingDocAutopilot";

/** Sender roles the messages table carries (0001/0014; 'staff'
 *  added by migration 0064 — a staff reviewer's verdict is
 *  attributed to the staff member, never dressed as the owner). */
export type VerdictSenderRole =
  | "preparer"
  | "attorney"
  | "nonprofit"
  | "admin"
  | "staff";

/** Map the review route's caller (accounts.role + myCasesScope
 *  kind) to the thread sender role. Founder/admin read as "admin";
 *  every assigned-provider professional reads as their own role,
 *  defaulting to "preparer". Law students never reach delivery —
 *  they may only mark under_review, which composes no follow-up. */
export function verdictSenderRole(
  role: string,
  scopeKind: string
): VerdictSenderRole {
  if (scopeKind === "admin" || role === "admin" || role === "founder") {
    return "admin";
  }
  if (role === "attorney") return "attorney";
  if (role === "nonprofit") return "nonprofit";
  if (role === "staff") return "staff";
  return "preparer";
}

/** notification_logs.stage_key for a verdict (free text in 0010;
 *  named after the documents.review_status the decision wrote). */
export function verdictStageKey(kind: ReviewDecisionMessage["kind"]): string {
  return kind === "approved"
    ? "document_accepted"
    : "document_retake_requested";
}

export interface VerdictDelivery {
  thread: {
    delivered: boolean;
    messageId: string | null;
    detail: string;
  };
  email: {
    status: DeliveryStatus;
    detail: string;
  };
  notificationLog: {
    recorded: boolean;
    detail: string;
  };
}

/** Injectable senders — production uses the real SES sender; the
 *  smoke test injects fakes so no network call is ever made. */
export interface VerdictDeliveryDeps {
  sendEmail: (args: SendEmailArgs) => Promise<EmailSendResult>;
  isEmailConfigured: () => boolean;
}

const DEFAULT_DEPS: VerdictDeliveryDeps = {
  sendEmail: sesSendEmail,
  isEmailConfigured: sesIsConfigured,
};

/**
 * Deliver one composed review verdict (onReviewDecision's output)
 * to the case's own client: thread message + SES email leg +
 * notification_logs row. Never throws. The caller (the review
 * route) has ALREADY saved the decision on the documents row and
 * ALREADY enforced participation — this function only delivers,
 * to exactly the caseId / clientId it is given.
 */
export async function deliverReviewVerdict(
  admin: SupabaseClient,
  args: {
    caseId: string;
    clientId: string;
    reviewerId: string;
    reviewerRole: VerdictSenderRole;
    followUp: ReviewDecisionMessage;
    /** The client's accounts.email, or null when none is on file. */
    clientEmail: string | null;
  },
  deps: VerdictDeliveryDeps = DEFAULT_DEPS
): Promise<VerdictDelivery> {
  const { followUp } = args;

  // 1. THREAD — the system of record. The verdict body lands in
  // the case's one thread, addressed to the case's client, in the
  // language the reviewer composed it in.
  const inApp = await insertCaseThreadMessage(admin, {
    caseId: args.caseId,
    senderId: args.reviewerId,
    senderRole: args.reviewerRole,
    recipientId: args.clientId,
    recipientRole: "client",
    body: followUp.body,
    language: followUp.language,
  });
  const thread = {
    delivered: inApp.ok,
    messageId: inApp.messageId,
    detail: inApp.ok
      ? "The verdict is in the client's portal case thread."
      : `The portal thread copy could not be stored: ${inApp.error ?? "unknown error"}`,
  };

  // 2. EMAIL LEG — rides the platform SES sender exactly as far as
  // it goes today. Unconfigured (founder gate) or no address on
  // file -> "not_configured": nothing was sent, stated plainly.
  let emailStatus: DeliveryStatus = "not_configured";
  let emailDetail = "";
  let sesMessageId: string | null = null;
  if (!args.clientEmail) {
    emailDetail =
      "Not sent — no email address on file for the client. The verdict is in the client's portal thread and on the document itself.";
  } else if (!deps.isEmailConfigured()) {
    emailDetail =
      "Not sent — email is not switched on yet (the platform email sender is not connected). The verdict is in the client's portal thread and on the document itself.";
  } else {
    const result = await deps.sendEmail({
      to: args.clientEmail,
      subject: followUp.subject,
      text: followUp.body,
    });
    if (result.ok) {
      emailStatus = "sent";
      sesMessageId = result.messageId;
      emailDetail = "Email copy sent via AWS SES.";
    } else {
      emailStatus = "failed";
      emailDetail = result.error;
    }
  }
  if (inApp.messageId) {
    // Per-channel delivery row for the email (message_sends, 0014)
    // — the same recording /api/case-status makes.
    await recordEmailSend(admin, {
      messageId: inApp.messageId,
      status: emailStatus,
      providerMessageId: sesMessageId,
      errorMessage: emailStatus === "sent" ? null : emailDetail,
    });
  }

  // 3. NOTIFICATION LOG — one row for the email leg (0010:
  // channel email only, status sent/failed/not_configured,
  // sent_at only when sent). Verified by the returned row.
  let logRecorded = false;
  let logDetail = "";
  try {
    const { data: logRow, error: logError } = await admin
      .from("notification_logs")
      .insert({
        case_id: args.caseId,
        recipient_account_id: args.clientId,
        channel: "email",
        stage_key: verdictStageKey(followUp.kind),
        language: followUp.language,
        status: emailStatus,
        sent_at: emailStatus === "sent" ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    if (!logError && logRow?.id) {
      logRecorded = true;
      logDetail = "The email leg is recorded in the notification log.";
    } else {
      logDetail = `The email leg could not be logged to notification_logs: ${logError?.message ?? "insert returned no row"}`;
    }
  } catch (err) {
    logDetail = `The email leg could not be logged to notification_logs: ${err instanceof Error ? err.message : "unknown error"}`;
  }

  return {
    thread,
    email: { status: emailStatus, detail: emailDetail },
    notificationLog: { recorded: logRecorded, detail: logDetail },
  };
}
