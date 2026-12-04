// Pay in 3 — 3-day advance reminder before instalments 2 and 3
// (Dec 4, 2026).
//
// Polite reminder 3 days before each scheduled instalment-2/3
// charge date, naming the amount, date, case, and that the saved
// card will be charged — SES email + the same words as an in-app
// case thread message. NOT Twilio, NOT platform SMS: the platform
// sender is SES (portal/src/lib/email.ts); SMS/WhatsApp are BYO
// only (see src/lib/overdueReminders.ts, whose patterns this file
// follows).
//
// NO NEW MIGRATION. The 48h overdue sweep is gated on migration
// 0055 (invoices.last_overdue_reminder_at, file only, NOT applied
// live); this sweep deliberately does NOT use it. Dedup uses
// notification_logs (migration 0010, LIVE): one row per
// case + stage_key pay_in_3_advance:<instalment>:<due date>, so a
// reminder is sent once per instalment even if the sweep runs
// twice. The sweep reads only rows that already exist live:
// payment_plans (0002), invoices (0001), service_orders (0006),
// payment_arrangements (0009), accounts (0001), messages (0001).
//
// Copy is agent-drafted in English, Español and Kreyòl Ayisyen
// and has NOT had a native-speaker review — the same caveat as
// the overdue reminders. The reminder is honest about what
// happens next: the saved card is charged on the day, or the
// payment link the office emailed (if the card cannot be charged
// automatically). Subject lines carry no PII and no money — the
// amount lives in the body only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import { insertCaseThreadMessage } from "./caseStatusSync";
import {
  remainingPayIn3Instalments,
  type PayIn3UnpaidInstalment,
} from "./payIn3EarlyPayoff";

/** How many days before the charge date the reminder goes out. */
export const PAY_IN_3_ADVANCE_DAYS = 3;

export function payIn3ReminderStageKey(
  installment: number,
  dueDate: string
): string {
  return `pay_in_3_advance:${installment}:${dueDate}`;
}

function toDateOnly(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Pure: is the charge date exactly PAY_IN_3_ADVANCE_DAYS from
 *  today (calendar days, UTC — the due date is a date, not a
 *  timestamp, so timezones must not shift it)? */
export function isPayIn3AdvanceDue(args: {
  dueDate: string;
  now?: Date;
}): boolean {
  const due = toDateOnly(args.dueDate);
  if (!due) return false;
  const now = args.now ?? new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const diffDays = Math.round(
    (due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  return diffDays === PAY_IN_3_ADVANCE_DAYS;
}

function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export type PayIn3ReminderLanguage = "en" | "es" | "ht";

export function buildPayIn3AdvanceReminder(
  language: PayIn3ReminderLanguage,
  args: {
    clientName: string;
    amountCents: number;
    installment: 2 | 3;
    dueDate: string;
    collection: "auto" | "link";
    caseNumber: string;
  }
): { subject: string; body: string } {
  const amount = money(args.amountCents);
  const name = args.clientName || "there";
  const chargeLine =
    args.collection === "link"
      ? `We will email you a payment link before that day.`
      : `It will be charged automatically to the card you paid with. If the card cannot be charged, we will email you a payment link before that day.`;
  if (language === "es") {
    return {
      subject: `Recordatorio: su pago ${args.installment} de 3 se cobra en 3 días`,
      body: [
        `Hola ${name},`,
        ``,
        `Este es un recordatorio amistoso: su pago ${args.installment} de 3 por ${amount} se cobra el ${args.dueDate} (caso ${args.caseNumber}).`,
        chargeLine === "We will email you a payment link before that day."
          ? `Le enviaremos un enlace de pago por correo electrónico antes de ese día.`
          : `Se cobrará automáticamente a la tarjeta con la que pagó. Si no se puede cobrar la tarjeta, le enviaremos un enlace de pago por correo electrónico antes de ese día.`,
        ``,
        `Si ya pagó el resto de su saldo por adelantado, ignore este mensaje — no se le cobrará de nuevo.`,
        ``,
        `¿Preguntas? Responda a este correo o llame al (772) 971-6129.`,
        ``,
        `Immigration with NIPTEI`,
      ].join("\n"),
    };
  }
  if (language === "ht") {
    return {
      subject: `Rapèl: peman ${args.installment} sou 3 ap chaje nan 3 jou`,
      body: [
        `Bonjou ${name},`,
        ``,
        `Sa a se yon rapèl: peman ${args.installment} sou 3 ou an, ${amount}, ap chaje ${args.dueDate} (ka ${args.caseNumber}).`,
        chargeLine === "We will email you a payment link before that day."
          ? `N ap voye yon lyen peman ba ou pa imèl anvan jou sa a.`
          : `Li ap chaje otomatikman sou kat ou te peye avè l la. Si kat la pa ka chaje, n ap voye yon lyen peman ba ou pa imèl anvan jou sa a.`,
        ``,
        `Si ou te deja peye rès balans ou an davans, inyore mesaj sa a — ou p ap chaje ankò.`,
        ``,
        `Kesyon? Reponn imèl sa a oswa rele (772) 971-6129.`,
        ``,
        `Immigration with NIPTEI`,
      ].join("\n"),
    };
  }
  return {
    subject: `Reminder: your Pay in 3 payment ${args.installment} of 3 is charged in 3 days`,
    body: [
      `Hi ${name},`,
      ``,
      `A friendly reminder: your Pay in 3 payment ${args.installment} of 3 for ${amount} is charged on ${args.dueDate} (case ${args.caseNumber}).`,
      chargeLine,
      ``,
      `If you already paid the rest of your balance early, please ignore this message — you will not be charged again.`,
      ``,
      `Questions? Reply to this email or call (772) 971-6129.`,
      ``,
      `Immigration with NIPTEI`,
    ].join("\n"),
  };
}

type SweepDeps = {
  /** Override the SES send in tests (a recording fake). */
  send?: typeof sendEmail;
  /** Override "today" in tests. */
  now?: Date;
};

export interface PayIn3AdvanceSweepResult {
  checked: number;
  sent: number;
  skipped: number;
  errors: string[];
}

/** One sweep: every active Pay-in-3 case, every unpaid
 *  instalment due in exactly 3 days, one SES email + one
 *  in-app case thread message each, deduped by
 *  notification_logs. Best-effort per case — a failure for one
 *  case is an error entry, never a thrown exception, so the
 *  daily cron still returns its counts. */
export async function sendPayIn3AdvanceReminders(
  admin: SupabaseClient | null,
  deps: SweepDeps = {}
): Promise<PayIn3AdvanceSweepResult> {
  const result: PayIn3AdvanceSweepResult = {
    checked: 0,
    sent: 0,
    skipped: 0,
    errors: [],
  };
  const send = deps.send ?? sendEmail;
  const now = deps.now ?? new Date();
  if (!admin) {
    result.errors.push(
      "Pay-in-3 advance reminders could not be sent — Supabase is not configured."
    );
    return result;
  }
  let planRows: unknown[] = [];
  try {
    const { data, error } = await admin
      .from("payment_plans")
      .select("id, case_id, client_id, provider_id")
      .eq("pay_choice", "installments_3")
      .eq("status", "active")
      .limit(100);
    if (error) throw new Error(error.message);
    planRows = Array.isArray(data) ? data : [];
  } catch (err) {
    result.errors.push(
      `Pay-in-3 advance reminders could not be read: ${err instanceof Error ? err.message : "unknown error"}`
    );
    return result;
  }

  for (const planRaw of planRows) {
    const plan = planRaw as Record<string, unknown>;
    const caseId = typeof plan.case_id === "string" ? plan.case_id : "";
    const clientId = typeof plan.client_id === "string" ? plan.client_id : "";
    const providerId =
      typeof plan.provider_id === "string" ? plan.provider_id : "";
    if (!caseId || !clientId) continue;
    result.checked += 1;

    let unpaid: PayIn3UnpaidInstalment[] = [];
    try {
      const { data, error } = await admin
        .from("invoices")
        .select(
          "id, description, service_fee_cents, uscis_fee_cents, status, due_at"
        )
        .eq("case_id", caseId)
        .limit(100);
      if (error) throw new Error(error.message);
      unpaid = remainingPayIn3Instalments(
        (Array.isArray(data) ? data : []) as Array<{
          id: string;
          description: string | null;
          service_fee_cents: number;
          uscis_fee_cents: number;
          status: string;
          due_at: string | null;
        }>
      );
    } catch (err) {
      result.errors.push(
        `Case ${caseId}: instalment invoices could not be read — ${err instanceof Error ? err.message : "unknown error"}`
      );
      continue;
    }
    const dueSoon = unpaid.filter(
      (inst) => inst.dueDate && isPayIn3AdvanceDue({ dueDate: inst.dueDate, now })
    );
    if (dueSoon.length === 0) continue;

    let client: Record<string, unknown> = {};
    try {
      const { data, error } = await admin
        .from("accounts")
        .select("full_name, email, notification_preference, preferred_language")
        .eq("id", clientId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      client = (data ?? {}) as Record<string, unknown>;
    } catch (err) {
      result.errors.push(
        `Case ${caseId}: client could not be read — ${err instanceof Error ? err.message : "unknown error"}`
      );
      continue;
    }
    const clientEmail =
      typeof client.email === "string" ? client.email : "";
    const clientName =
      typeof client.full_name === "string" ? client.full_name : "";
    const notifyPref =
      typeof client.notification_preference === "string"
        ? client.notification_preference
        : "all";
    const langRaw =
      typeof client.preferred_language === "string"
        ? client.preferred_language
        : "en";
    const language: PayIn3ReminderLanguage =
      langRaw === "es" || langRaw === "ht" ? langRaw : "en";
    if (!clientEmail || (notifyPref !== "email" && notifyPref !== "all")) {
      result.skipped += dueSoon.length;
      continue;
    }
    // The in-app note is written as the assigned professional
    // (their real role), like the Pay-in-3 schedule note is —
    // never as the client, and never as a role they do not hold.
    let providerRole: "preparer" | "attorney" | "nonprofit" | "admin" =
      "admin";
    try {
      const { data: caseRow } = await admin
        .from("cases")
        .select("assigned_provider_role")
        .eq("id", caseId)
        .maybeSingle();
      const role = (caseRow as Record<string, unknown> | null)
        ?.assigned_provider_role;
      if (role === "preparer" || role === "attorney" || role === "nonprofit") {
        providerRole = role;
      }
    } catch {
      providerRole = "admin";
    }

    // How is this instalment collected — automatic charge, or a
    // payment link the office emailed? Same lookup the case page
    // uses (service_orders → payment_arrangements).
    let orderId = "";
    try {
      const { data } = await admin
        .from("service_orders")
        .select("id")
        .eq("case_id", caseId)
        .order("created_at", { ascending: true })
        .limit(1);
      if (Array.isArray(data) && data.length > 0) {
        orderId = String((data[0] as Record<string, unknown>).id ?? "");
      }
    } catch {
      orderId = "";
    }
    const collectionByInstalment = new Map<number, "auto" | "link">();
    if (orderId) {
      try {
        const { data } = await admin
          .from("payment_arrangements")
          .select("installment_number, stripe_payment_link")
          .eq("order_id", orderId)
          .limit(10);
        for (const row of Array.isArray(data) ? data : []) {
          const rec = row as Record<string, unknown>;
          if (typeof rec.installment_number === "number") {
            collectionByInstalment.set(
              rec.installment_number,
              typeof rec.stripe_payment_link === "string" &&
                rec.stripe_payment_link.length > 0
                ? "link"
                : "auto"
            );
          }
        }
      } catch {
        // Unknown collection — the reminder says "automatic", the
        // safe default; the payment link is still emailed if the
        // card cannot be charged (see buildPayIn3AdvanceReminder).
      }
    }

    for (const inst of dueSoon) {
      const stageKey = payIn3ReminderStageKey(inst.number, inst.dueDate);
      try {
        const { data: already } = await admin
          .from("notification_logs")
          .select("id")
          .eq("case_id", caseId)
          .eq("stage_key", stageKey)
          .eq("status", "sent")
          .limit(1);
        if (Array.isArray(already) && already.length > 0) {
          result.skipped += 1;
          continue;
        }
      } catch {
        // Dedup read failed — send anyway rather than silently
        // skipping a reminder the client is owed.
      }
      const reminder = buildPayIn3AdvanceReminder(language, {
        clientName,
        amountCents: inst.amountCents,
        installment: inst.number,
        dueDate: inst.dueDate,
        collection: collectionByInstalment.get(inst.number) ?? "auto",
        caseNumber: caseId.slice(0, 8),
      });
      try {
        const sentResult = await send({
          to: clientEmail,
          subject: reminder.subject,
          text: reminder.body,
        });
        if (sentResult.ok !== true) {
          result.errors.push(
            `Case ${caseId} instalment ${inst.number}: email could not be sent — ${sentResult.error}`
          );
          continue;
        }
      } catch (err) {
        result.errors.push(
          `Case ${caseId} instalment ${inst.number}: email could not be sent — ${err instanceof Error ? err.message : "unknown error"}`
        );
        continue;
      }
      // Dedup row FIRST — if the in-app note fails afterwards,
      // the client still got the email and the next sweep will
      // not re-send it.
      try {
        const { error: logError } = await admin
          .from("notification_logs")
          .insert({
            case_id: caseId,
            recipient_account_id: clientId,
            channel: "email",
            stage_key: stageKey,
            language,
            status: "sent",
            sent_at: new Date().toISOString(),
          });
        if (logError) throw new Error(logError.message);
      } catch (err) {
        result.errors.push(
          `Case ${caseId} instalment ${inst.number}: the email was sent but the reminder could not be recorded — ${err instanceof Error ? err.message : "unknown error"}`
        );
        continue;
      }
      const thread = await insertCaseThreadMessage(admin, {
        caseId,
        senderId: providerId || clientId,
        senderRole: providerRole,
        recipientId: clientId,
        recipientRole: "client",
        body: reminder.body,
        language,
      });
      if (!thread.ok) {
        result.errors.push(
          `Case ${caseId} instalment ${inst.number}: the email was sent but the in-app reminder could not be stored — ${thread.error ?? "unknown error"}`
        );
        continue;
      }
      result.sent += 1;
    }
  }
  return result;
}
