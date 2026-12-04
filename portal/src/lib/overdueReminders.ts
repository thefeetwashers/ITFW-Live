// 48-hour overdue invoice reminders (Dec 3, 2026 — professional
// dashboards).
//
// Pure functions — no Supabase, no secrets — so the smoke test can
// prove them without a database. The sender is POST /api/reminders
// (manual, provider-triggered) and its cron sweep (GET with cron
// auth): platform AWS SES email (src/lib/email.ts) in the client's
// preferred language. SMS / WhatsApp is NOT sent by this code —
// messaging stays on the BYO model (TextBee / WhatsApp, the
// provider's own connection); the reminder response says so honestly
// instead of claiming a text went out.
//
// HARD RULES:
//   * The missed-payment rule is verbatim, founder-locked:
//     "If you miss a payment, 50% is added to the total amount."
//     It is a manual rule — there is no Stripe setting for it — so
//     the reminder states it; the reminder does not apply it.
//   * A reminder is due at most once every 48 hours per invoice
//     (NUDGE_INTERVAL_HOURS, src/lib/nudges.ts). The last-sent time
//     lives on invoices.last_overdue_reminder_at (migration 0055).
//   * Languages EN / ES / HT only — the copy below is agent-drafted
//     in those three (native-speaker review is still open, as it is
//     for the rest of the portal's ES/HT copy). Any other preferred
//     language falls back to English.
//   * An invoice is overdue only when its status is open, pending or
//     past_due AND its due date has passed. Draft / paid / void /
//     refunded invoices are never reminded.
//   * No DOB / A-Number / SSN / passport number ever appears in a
//     reminder — only the invoice number, the amount, and the due
//     date from the invoice row.

import { NUDGE_INTERVAL_HOURS } from "./nudges";

/** Founder-locked missed-payment rule — verbatim, everywhere. */
export const MISSED_PAYMENT_RULE =
  "If you miss a payment, 50% is added to the total amount.";

export type ReminderLanguage = "en" | "es" | "ht";

export function reminderLanguage(
  preferredLanguage: string | null | undefined
): ReminderLanguage {
  if (preferredLanguage === "es" || preferredLanguage === "ht") {
    return preferredLanguage;
  }
  return "en";
}

/** An invoice is overdue when it is still open and its due date has
 *  passed. `dueAt` is an ISO string (or null when no due date). */
export function isInvoiceOverdue(args: {
  status: string;
  dueAt: string | null;
  now?: Date;
}): boolean {
  if (!["open", "pending", "past_due"].includes(args.status)) return false;
  if (!args.dueAt) return false;
  const now = args.now ?? new Date();
  return new Date(args.dueAt).getTime() < now.getTime();
}

/** 48-hour dedup: a reminder is due only when no reminder has been
 *  sent for this invoice in the last 48 hours. */
export function isOverdueReminderDue(
  lastSentAt: string | null,
  now?: Date
): boolean {
  if (!lastSentAt) return true;
  const at = new Date(lastSentAt).getTime();
  if (Number.isNaN(at)) return true;
  const current = (now ?? new Date()).getTime();
  return current - at >= NUDGE_INTERVAL_HOURS * 3600_000;
}

export interface OverdueReminderCopy {
  subject: string;
  body: string;
}

export function buildOverdueReminder(
  lang: ReminderLanguage,
  args: {
    clientName: string;
    invoiceNumber: string;
    amountCents: number;
    dueDate: string;
    providerName: string | null;
    providerPhone: string | null;
  }
): OverdueReminderCopy {
  const amount = `$${(args.amountCents / 100).toFixed(2)}`;
  const contact = args.providerPhone
    ? ` ${args.providerPhone}`
    : "";
  if (lang === "es") {
    return {
      subject: `Recordatorio de pago (${args.invoiceNumber})`,
      body: [
        `Hola ${args.clientName},`,
        ``,
        `Su factura ${args.invoiceNumber} por ${amount} venció el ${args.dueDate}.`,
        `Según su plan de pagos: ${MISSED_PAYMENT_RULE_ES}`,
        `Pague en su portal de cliente o escriba a${contact} si necesita ayuda.`,
        ``,
        `— ${args.providerName ?? "Your practice"}`,
      ].join("\n"),
    };
  }
  if (lang === "ht") {
    return {
      subject: `Rapèl peman (${args.invoiceNumber})`,
      body: [
        `Bonjou ${args.clientName},`,
        ``,
        `Fakti ${args.invoiceNumber} ou a pou ${amount} te gen dat limit ${args.dueDate}.`,
        `Dapre plan peman ou an: si ou rate yon peman, yo ajoute 50% sou montan total la.`,
        `Peye nan pòtay kliyan ou an oswa voye yon tèks nan${contact} si ou bezwen èd.`,
        ``,
        `— ${args.providerName ?? "Your practice"}`,
      ].join("\n"),
    };
  }
  return {
    subject: `Payment reminder (${args.invoiceNumber})`,
    body: [
      `Hi ${args.clientName},`,
      ``,
      `Your invoice ${args.invoiceNumber} for ${amount} was due on ${args.dueDate}.`,
      `Under your payment plan: ${MISSED_PAYMENT_RULE}`,
      `Please pay in your client portal or text${contact} if you need help.`,
      ``,
      `— ${args.providerName ?? "Your practice"}`,
    ].join("\n"),
  };
}

/** The 50% rule in ES/HT, for the smoke test to prove the verbatim
 *  rule is present in every language. The EN body carries the exact
 *  MISSED_PAYMENT_RULE string; the ES/HT bodies carry their own
 *  translations of it (the rule itself is the English contract
 *  sentence). */
export const MISSED_PAYMENT_RULE_ES =
  "si se pierde un pago, se aplica un recargo del 50% al monto total.";
export const MISSED_PAYMENT_RULE_HT =
  "si ou rate yon peman, yo ajoute 50% sou montan total la.";
