// Abandoned-checkout recovery (Dec 12, 2026 — Expert Additions
// Bundle, Item 3, founder-approved). ONE follow-up per abandoned
// checkout. Never two. No pressure tactics, no fake discounts, no
// fake urgency — the cart is simply still there when the person
// is ready.
//
// WHAT RECORDS EXIST FOR A STARTED CHECKOUT (discovery, Dec 12):
// the platform keeps NO "checkout started" table. lib/checkoutSession.ts
// creates the Stripe Checkout Session and records the order only
// when the webhook later reports it paid (lib/webhookRecords.ts:
// invoices / diy_unlocks / subscriptions). So the honest record
// of a started-but-unpaid checkout IS the Stripe Checkout Session
// itself: status (open / complete / expired), payment_status,
// customer_email, amount_total, its line items, and its metadata
// (account_id, case_id, form_code, bundle_slug, plan, total_cents
// — see checkoutSession.ts). This sweep therefore reads Stripe's
// session state directly (read-only — it never creates, expires
// or charges a session) and joins the platform's own send logs
// for dedupe. That is the minimal honest version; if a persisted
// in-platform checkout record ever lands, it should join here.
//
// DEDUPE + LOGGING — exactly one follow-up, proven from records:
//   * notification_logs (migration 0010) is the store the verdict
//     delivery uses (lib/reviewVerdictDelivery.ts), with stage_key
//     "abandoned_checkout:<stripe session id>" — but its case_id
//     is NOT NULL, so it can only hold sessions that carry a case.
//     Those sessions get the full verdict pattern: case thread
//     message (insertCaseThreadMessage) + recordEmailSend +
//     notification_logs row.
//   * admin_audit_log (migration 0002) is the only existing
//     append-only ledger that can key a caseless checkout (free
//     action text, nullable entity/case, jsonb detail). EVERY
//     outcome lands one row there — action
//     "abandoned_checkout_followup", entity_type
//     "stripe_checkout_session", detail carrying ONLY the session
//     id, the outcome and the leg results (ids + statuses — no
//     email address, no amounts; the audit-log no-PII/no-money
//     rule). The dedupe check reads BOTH stores and fails CLOSED:
//     if either read fails, the session is skipped this run —
//     a second send is worse than a late one.
//
// SUPPRESSION — fail-closed (founder law): before any send, the
// recipient is checked through lib/emailOptOut.ts (the
// /app/unsubscribe store, email_opt_outs, migration 0063). Opted
// out OR check failed OR table unavailable → NO email, and the
// outcome is recorded honestly as suppressed in admin_audit_log
// (which also dedupes the session forever — a suppressed session
// is never re-checked or re-sent).
//
// EMAIL LEG — the verdict-delivery honesty pattern: SES
// unconfigured → the sender is never invoked and the leg is
// recorded "not_configured" (never faked as sent); a real SES
// failure is "failed"; only a real SES success is "sent", with
// sent_at only then. Copy is buildAbandonedCheckoutEmail
// (lib/emailCopy.ts, EN/ES/HT) built from the session's OWN line
// items + amount_total — never invented, never re-priced.
//
// IN-PLATFORM LEG — only where an honest vehicle exists: when
// the session ties to a case + account, the same words land in
// the case's portal thread (the client sees them on their next
// visit) and the founder sees the admin_audit_log row. A session
// with no case has NO case thread to write to — no banner system
// is invented for it; its record is the audit row, named here.
//
// SERVER-ONLY: imports lib/email.ts (@aws-sdk/client-ses) and
// lib/stripeClient.ts. No client component may import this file.
// No USCIS credentials, no prices, no checkout charging logic is
// touched — sessions are read, never written.

import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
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
import { buildAbandonedCheckoutEmail, emailLang } from "./emailCopy";
import {
  createSupabaseOptOutStore,
  normalizeEmail,
  type OptOutStore,
} from "./emailOptOut";
import { PORTAL_URL } from "./notificationTemplates";
import { UNSUBSCRIBE_URL } from "./seo";
import { getStripe } from "./stripeClient";
import { FOUNDER_ACCOUNT_ID } from "./founder";

/** A checkout counts as abandoned once it has sat unpaid this
 *  long — long enough that the person has genuinely walked away,
 *  short enough that the cart is still theirs. */
export const ABANDONED_CHECKOUT_MIN_AGE_MS = 2 * 60 * 60 * 1000;

/** The recovery window. Stripe Checkout Sessions live at most
 *  ~24 hours, and the sweep now runs ONCE A DAY (founder decision
 *  Dec 12, 2026: the Hobby plan allows daily crons only, so the
 *  hourly schedule became 0 15 * * *). A session created just
 *  after one daily run is ~24h old at the next, and one that was
 *  still inside the 2-hour minimum at a run is ~26h at the next —
 *  so the window reaches ~48 hours to catch every session exactly
 *  once across two runs (dedupe still guarantees one send ever).
 *  Past ~24 hours the Stripe link itself has closed; the follow-up
 *  then points to the portal, never to the dead link — the copy
 *  branches on the session's own status/url (see emailCopy). */
export const ABANDONED_CHECKOUT_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export const ABANDONED_CHECKOUT_STAGE_PREFIX = "abandoned_checkout:";
export const ABANDONED_CHECKOUT_AUDIT_ACTION =
  "abandoned_checkout_followup";

export function abandonedCheckoutStageKey(sessionId: string): string {
  return `${ABANDONED_CHECKOUT_STAGE_PREFIX}${sessionId}`;
}

/** The minimal session shape this sweep needs — the production
 *  adapter maps Stripe's Checkout Session onto it, and the smoke
 *  test feeds plain fixtures in the same shape. */
export interface AbandonedSessionLike {
  id: string;
  status: "open" | "complete" | "expired" | string;
  paymentStatus: string;
  /** Unix seconds, as Stripe reports `created`. */
  createdEpochSeconds: number;
  customerEmail: string | null;
  amountTotalCents: number | null;
  /** The live Stripe-hosted checkout URL (open sessions only). */
  url: string | null;
  metadata: Record<string, string>;
}

export interface AbandonedLineItem {
  label: string;
  amountCents: number;
}

export type SuppressionResult = "clear" | "opted_out" | "check_failed";

export type AbandonedOutcome =
  | "sent"
  | "failed"
  | "not_configured"
  | "suppressed_opted_out"
  | "suppressed_check_failed";

export interface AbandonedSessionResult {
  sessionId: string;
  outcome: AbandonedOutcome | "already_recovered" | "skipped";
  detail: string;
}

export interface AbandonedCheckoutSweepResult {
  checked: number;
  sent: number;
  skipped: number;
  results: AbandonedSessionResult[];
  errors: string[];
}

/** Injectable dependencies — production uses Stripe + SES + the
 *  real stores; the smoke test injects fakes so no network call
 *  is ever made and no real send can happen. */
export interface AbandonedCheckoutDeps {
  listSessions: (args: {
    createdAfterEpochSeconds: number;
    createdBeforeEpochSeconds: number;
    limit: number;
  }) => Promise<AbandonedSessionLike[]>;
  listLineItems: (sessionId: string) => Promise<AbandonedLineItem[]>;
  sendEmail: (args: SendEmailArgs) => Promise<EmailSendResult>;
  isEmailConfigured: () => boolean;
  /** Fail-closed suppression check against email_opt_outs. */
  checkSuppression: (
    admin: SupabaseClient,
    email: string
  ) => Promise<SuppressionResult>;
  now?: Date;
}

/** Production suppression check, riding lib/emailOptOut.ts's
 *  store (the platform's one suppression door): a row in
 *  email_opt_outs for this address means opted out; ANY lookup
 *  failure (table not yet migrated, storage unavailable) is
 *  "check_failed" — and the caller treats both non-clear results
 *  as NO SEND. An address that cannot even be normalized is
 *  never cleared to send. */
export async function checkEmailOptOut(
  admin: SupabaseClient,
  email: string,
  store: OptOutStore = createSupabaseOptOutStore(admin)
): Promise<SuppressionResult> {
  const normalized = normalizeEmail(email);
  if (!normalized) return "check_failed";
  const result = await store.lookup([normalized]);
  if (!result.ok) return "check_failed";
  return result.optedOut.has(normalized) ? "opted_out" : "clear";
}

function stripeSessionLike(
  session: Stripe.Checkout.Session
): AbandonedSessionLike {
  return {
    id: session.id,
    status: session.status ?? "open",
    paymentStatus: session.payment_status ?? "unpaid",
    createdEpochSeconds: session.created ?? 0,
    customerEmail:
      session.customer_email ??
      session.customer_details?.email ??
      null,
    amountTotalCents: session.amount_total ?? null,
    url: session.url ?? null,
    metadata: (session.metadata ?? {}) as Record<string, string>,
  };
}

export function productionDeps(): AbandonedCheckoutDeps | null {
  const stripe = getStripe();
  if (!stripe) return null;
  return {
    listSessions: async ({ createdAfterEpochSeconds, createdBeforeEpochSeconds, limit }) => {
      const out: AbandonedSessionLike[] = [];
      for (const status of ["open", "expired"] as const) {
        const page = await stripe.checkout.sessions.list({
          status,
          created: {
            gte: createdAfterEpochSeconds,
            lte: createdBeforeEpochSeconds,
          },
          limit,
        });
        for (const session of page.data) out.push(stripeSessionLike(session));
      }
      return out;
    },
    listLineItems: async (sessionId) => {
      const items = await stripe.checkout.sessions.listLineItems(sessionId, {
        limit: 100,
      });
      return items.data.map((item) => ({
        label: item.description ?? "Item",
        amountCents: item.amount_total ?? 0,
      }));
    },
    sendEmail: sesSendEmail,
    isEmailConfigured: sesIsConfigured,
    checkSuppression: checkEmailOptOut,
  };
}

/** Pure candidate gate: unpaid, unfinished, old enough to be
 *  abandoned, young enough to still be inside the recovery
 *  window (past ~24h the session's Stripe link has closed, but
 *  an expired session remains a candidate — its follow-up points
 *  to the portal instead). Paid / completed / too-fresh /
 *  beyond-window sessions are never candidates. */
export function isAbandonedCandidate(
  session: AbandonedSessionLike,
  now: Date
): boolean {
  if (session.status !== "open" && session.status !== "expired") {
    return false;
  }
  if (session.paymentStatus !== "unpaid") return false;
  const ageMs = now.getTime() - session.createdEpochSeconds * 1000;
  return (
    ageMs >= ABANDONED_CHECKOUT_MIN_AGE_MS &&
    ageMs <= ABANDONED_CHECKOUT_MAX_AGE_MS
  );
}

interface DedupeRead {
  /** True when a prior follow-up outcome exists for this session. */
  found: boolean;
  /** True when a store could not be read — caller must NOT send. */
  failed: boolean;
}

async function readDedupe(
  admin: SupabaseClient,
  session: AbandonedSessionLike
): Promise<DedupeRead> {
  let failed = false;
  // Universal ledger: admin_audit_log (0002) — one row per outcome,
  // session id in the jsonb detail (no uuid home exists for a
  // Stripe session id in any other append-only store).
  try {
    const { data, error } = await admin
      .from("admin_audit_log")
      .select("id, detail")
      .eq("action", ABANDONED_CHECKOUT_AUDIT_ACTION)
      .eq("entity_type", "stripe_checkout_session")
      .limit(500);
    if (error) {
      failed = true;
    } else if (
      (Array.isArray(data) ? data : []).some((row) => {
        const detail = (row as Record<string, unknown>).detail;
        return (
          typeof detail === "object" &&
          detail !== null &&
          (detail as Record<string, unknown>).stripe_session_id ===
            session.id
        );
      })
    ) {
      return { found: true, failed: false };
    }
  } catch {
    failed = true;
  }
  // Verdict-pattern store: notification_logs (0010), only
  // queryable by stage_key when the session carries a case.
  const caseId = session.metadata.case_id;
  if (caseId) {
    try {
      const { data, error } = await admin
        .from("notification_logs")
        .select("id")
        .eq("case_id", caseId)
        .eq("stage_key", abandonedCheckoutStageKey(session.id))
        .limit(1);
      if (error) failed = true;
      else if (Array.isArray(data) && data.length > 0) {
        return { found: true, failed: false };
      }
    } catch {
      failed = true;
    }
  }
  return { found: false, failed };
}

async function writeAuditRow(
  admin: SupabaseClient,
  session: AbandonedSessionLike,
  outcome: AbandonedOutcome,
  legs: { thread: string; notificationLog: string }
): Promise<boolean> {
  try {
    const { error } = await admin.from("admin_audit_log").insert({
      actor_id: null,
      action: ABANDONED_CHECKOUT_AUDIT_ACTION,
      entity_type: "stripe_checkout_session",
      entity_id: session.metadata.account_id ?? null,
      case_id: session.metadata.case_id ?? null,
      detail: {
        stripe_session_id: session.id,
        outcome,
        thread: legs.thread,
        notification_log: legs.notificationLog,
      },
    });
    return !error;
  } catch {
    return false;
  }
}

/**
 * One sweep: every abandoned Stripe Checkout Session in the
 * window gets AT MOST one follow-up — email leg (+ case thread
 * leg when the session carries a case and an account). Safe to
 * run repeatedly: the dedupe read runs before any send, and
 * every outcome is recorded before the next session is touched.
 * Never throws; per-session failures land in `errors`.
 */
export async function runAbandonedCheckoutSweep(
  admin: SupabaseClient | null,
  deps: AbandonedCheckoutDeps
): Promise<AbandonedCheckoutSweepResult> {
  const result: AbandonedCheckoutSweepResult = {
    checked: 0,
    sent: 0,
    skipped: 0,
    results: [],
    errors: [],
  };
  const now = deps.now ?? new Date();
  if (!admin) {
    result.errors.push(
      "Abandoned-checkout recovery could not run — Supabase is not configured, so no dedupe or send log exists. Nothing was sent."
    );
    return result;
  }

  let sessions: AbandonedSessionLike[] = [];
  try {
    sessions = await deps.listSessions({
      createdAfterEpochSeconds: Math.floor(
        (now.getTime() - ABANDONED_CHECKOUT_MAX_AGE_MS) / 1000
      ),
      createdBeforeEpochSeconds: Math.floor(now.getTime() / 1000),
      limit: 100,
    });
  } catch (err) {
    result.errors.push(
      `Abandoned checkout sessions could not be listed from Stripe: ${err instanceof Error ? err.message : "unknown error"}`
    );
    return result;
  }

  for (const session of sessions) {
    if (!isAbandonedCandidate(session, now)) continue;
    result.checked += 1;
    const skip = (detail: string) => {
      result.skipped += 1;
      result.results.push({ sessionId: session.id, outcome: "skipped", detail });
    };

    const email = (session.customerEmail ?? "").trim();
    if (!email) {
      skip("No email address on the session — nobody to write to.");
      continue;
    }
    if (session.amountTotalCents === null) {
      skip("The session carries no total — its cart cannot be stated honestly.");
      continue;
    }

    // Dedupe FIRST, fail-closed: an unreadable log means no send.
    const dedupe = await readDedupe(admin, session);
    if (dedupe.failed) {
      result.errors.push(
        `Session ${session.id}: the follow-up log could not be read, so nothing was sent (a second send is worse than a late one).`
      );
      skip("Follow-up log unreadable — held, not sent.");
      continue;
    }
    if (dedupe.found) {
      result.results.push({
        sessionId: session.id,
        outcome: "already_recovered",
        detail: "A follow-up outcome is already recorded for this session — never a second one.",
      });
      result.skipped += 1;
      continue;
    }

    // Suppression, fail-closed: opted out OR check failed → no
    // email, honest suppressed record (which also dedupes).
    const suppression = await deps.checkSuppression(admin, email);
    if (suppression !== "clear") {
      const outcome: AbandonedOutcome =
        suppression === "opted_out"
          ? "suppressed_opted_out"
          : "suppressed_check_failed";
      const recorded = await writeAuditRow(admin, session, outcome, {
        thread: "not_attempted",
        notificationLog: "not_applicable",
      });
      if (!recorded) {
        result.errors.push(
          `Session ${session.id}: suppressed (${outcome}) but the record could not be written.`
        );
      }
      result.results.push({
        sessionId: session.id,
        outcome,
        detail:
          suppression === "opted_out"
            ? "The recipient has unsubscribed — no email was sent, by their choice."
            : "The unsubscribe check could not be completed — no email was sent (fail-closed).",
      });
      result.skipped += 1;
      continue;
    }

    // The cart, from the session's own line items — never invented.
    let items: AbandonedLineItem[] = [];
    try {
      items = await deps.listLineItems(session.id);
    } catch (err) {
      result.errors.push(
        `Session ${session.id}: its line items could not be read — ${err instanceof Error ? err.message : "unknown error"}`
      );
      skip("Line items unreadable — held, not sent.");
      continue;
    }
    if (items.length === 0) {
      skip("The session lists no line items — its cart cannot be stated honestly.");
      continue;
    }

    // Language + name: the account's own stored preference when
    // the session ties to one; otherwise English (emailLang's
    // honest fallback). Session metadata carries no language.
    const accountId = session.metadata.account_id ?? "";
    const caseId = session.metadata.case_id ?? "";
    let firstName = "there";
    let languageRaw: unknown = "en";
    if (accountId) {
      try {
        const { data } = await admin
          .from("accounts")
          .select("full_name, preferred_language")
          .eq("id", accountId)
          .maybeSingle();
        const account = (data ?? {}) as Record<string, unknown>;
        if (typeof account.full_name === "string" && account.full_name.trim()) {
          firstName = account.full_name.trim().split(/\s+/)[0];
        }
        if (typeof account.preferred_language === "string") {
          languageRaw = account.preferred_language;
        }
      } catch {
        // Name/language are courtesies — English + "there" is honest.
      }
    }
    const { lang, pendingNote } = emailLang(languageRaw);
    const copy = buildAbandonedCheckoutEmail({
      firstName,
      lang,
      pendingNote,
      items,
      totalCents: session.amountTotalCents,
      resumeUrl: session.status === "open" ? session.url : null,
      portalUrl: PORTAL_URL,
      unsubscribeUrl: UNSUBSCRIBE_URL,
    });

    // EMAIL LEG — verdict honesty pattern: SES off → the sender
    // is never invoked and the leg records not_configured.
    let emailStatus: DeliveryStatus = "not_configured";
    let emailDetail = "";
    let sesMessageId: string | null = null;
    if (!deps.isEmailConfigured()) {
      emailDetail =
        "Not sent — email is not switched on yet (the platform email sender is not connected). The follow-up is recorded, not faked.";
    } else {
      const sent = await deps.sendEmail({
        to: email,
        subject: copy.subject,
        text: copy.text,
      });
      if (sent.ok) {
        emailStatus = "sent";
        sesMessageId = sent.messageId;
        emailDetail = "Email sent via AWS SES.";
      } else {
        emailStatus = "failed";
        emailDetail = sent.error;
      }
    }

    // IN-PLATFORM LEG — the case thread, only when the session
    // honestly ties to a case + account. Sender: the case's own
    // assigned professional when there is one, else the founder
    // account as the platform (role admin, the verdict pattern's
    // mapping for the founder).
    let threadState = "not_applicable";
    let messageId: string | null = null;
    if (caseId && accountId) {
      let senderId = FOUNDER_ACCOUNT_ID;
      let senderRole: "preparer" | "attorney" | "nonprofit" | "admin" =
        "admin";
      try {
        const { data } = await admin
          .from("cases")
          .select("assigned_provider_id, assigned_provider_role")
          .eq("id", caseId)
          .maybeSingle();
        const caseRow = (data ?? {}) as Record<string, unknown>;
        if (typeof caseRow.assigned_provider_id === "string") {
          senderId = caseRow.assigned_provider_id;
          const role = caseRow.assigned_provider_role;
          senderRole =
            role === "preparer" || role === "attorney" || role === "nonprofit"
              ? role
              : "preparer";
        }
      } catch {
        // Founder-as-platform fallback stands.
      }
      const thread = await insertCaseThreadMessage(admin, {
        caseId,
        senderId,
        senderRole,
        recipientId: accountId,
        recipientRole: "client",
        body: copy.text,
        language: lang,
      });
      threadState = thread.ok ? "stored" : "failed";
      messageId = thread.messageId;
      if (!thread.ok) {
        result.errors.push(
          `Session ${session.id}: the email leg is "${emailStatus}" but the in-portal thread copy could not be stored — ${thread.error ?? "unknown error"}`
        );
      }
      if (messageId) {
        await recordEmailSend(admin, {
          messageId,
          status: emailStatus,
          providerMessageId: sesMessageId,
          errorMessage: emailStatus === "sent" ? null : emailDetail,
        });
      }
    }

    // LOGS — notification_logs where it can exist (case sessions,
    // the verdict pattern), admin_audit_log always (the universal
    // dedupe record). Both record the EMAIL leg's true status.
    let notificationLogState = "not_applicable";
    if (caseId && accountId) {
      try {
        const { data: logRow, error: logError } = await admin
          .from("notification_logs")
          .insert({
            case_id: caseId,
            recipient_account_id: accountId,
            channel: "email",
            stage_key: abandonedCheckoutStageKey(session.id),
            language: lang,
            status: emailStatus,
            sent_at: emailStatus === "sent" ? now.toISOString() : null,
          })
          .select("id")
          .single();
        notificationLogState =
          !logError && logRow?.id ? "recorded" : "failed";
        if (notificationLogState === "failed") {
          result.errors.push(
            `Session ${session.id}: the follow-up happened (email leg "${emailStatus}") but notification_logs could not record it — ${logError?.message ?? "insert returned no row"}`
          );
        }
      } catch (err) {
        notificationLogState = "failed";
        result.errors.push(
          `Session ${session.id}: notification_logs could not record the follow-up — ${err instanceof Error ? err.message : "unknown error"}`
        );
      }
    }
    const auditRecorded = await writeAuditRow(admin, session, emailStatus, {
      thread: threadState,
      notificationLog: notificationLogState,
    });
    if (!auditRecorded) {
      result.errors.push(
        `Session ${session.id}: the follow-up happened (email leg "${emailStatus}") but the audit record could not be written.`
      );
    }

    if (emailStatus === "sent") result.sent += 1;
    result.results.push({
      sessionId: session.id,
      outcome: emailStatus,
      detail: emailDetail,
    });
  }
  return result;
}
