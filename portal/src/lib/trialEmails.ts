// 30-day professional trial — email senders (Dec 4, 2026).
//
// SES only (src/lib/email.ts); SMS/WhatsApp are BYO only, never
// Twilio as the platform sender. Every sender reads the account's
// own email + preferred language + first name from the database —
// never a caller-supplied address. Subjects carry no PII and no
// money; card last-4 appears in the body only, only when Stripe
// supplied it. All sends are best-effort: a failed send returns
// { sent: false, reason } and never throws, so the webhook still
// returns 200 to Stripe.
//
// In-app side: the professional dashboard trial banner
// (src/components/TrialBanner.tsx) shows the same words — the
// email is the push, the banner is the in-app notice.
import { sendEmail } from "./email";
import {
  buildTrialCancelledEmail,
  buildTrialEndedChargedEmail,
  buildTrialPaymentFailedEmail,
  buildTrialReminderEmail,
  buildTrialStartedEmail,
  emailLang,
  type EmailLang,
} from "./emailCopy";
import { TRIAL_DAYS } from "./trial";

export interface TrialEmailAccount {
  id: string;
  email: string;
  full_name: string | null;
  preferred_language: string | null;
}

export interface TrialEmailResult {
  sent: boolean;
  reason: string;
}

export interface TrialEmailDeps {
  /** Override the SES send in tests (a recording fake). */
  send?: typeof sendEmail;
  /** Override "today" in tests. */
  now?: Date;
}

const APP_URL =
  (process.env.NEXT_PUBLIC_APP_URL ?? "https://immigration.niptei.com/app").replace(
    /\/$/,
    ""
  );

function dashboardUrlFor(role: string): string {
  if (role === "preparer") return `${APP_URL}/preparer-dashboard`;
  if (role === "attorney") return `${APP_URL}/attorney-dashboard`;
  if (role === "nonprofit") return `${APP_URL}/doj-dashboard`;
  if (role === "law_student") return `${APP_URL}/student-dashboard`;
  if (role === "staff") return `${APP_URL}/staff-dashboard`;
  return `${APP_URL}/portal`;
}

function firstNameOf(account: TrialEmailAccount): string {
  const full = (account.full_name ?? "").trim();
  if (!full) return "there";
  return full.split(/\s+/)[0] ?? "there";
}

function langOf(account: TrialEmailAccount): {
  lang: EmailLang;
  pendingNote: string | null;
} {
  return emailLang(account.preferred_language ?? "en");
}

function trialEndsText(trialEndsAt: string | Date): string {
  const d = trialEndsAt instanceof Date ? trialEndsAt : new Date(trialEndsAt);
  if (Number.isNaN(d.getTime())) return "in 30 days";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

async function sendTrialEmail(
  account: TrialEmailAccount,
  built: { subject: string; text: string },
  deps: TrialEmailDeps
): Promise<TrialEmailResult> {
  const send = deps.send ?? sendEmail;
  if (!account.email) {
    return { sent: false, reason: "No email on the account — nothing was sent." };
  }
  try {
    const result = await send({
      to: account.email,
      subject: built.subject,
      text: built.text,
    });
    if (result.ok !== true) {
      return {
        sent: false,
        reason: `Email could not be sent — ${result.error}`,
      };
    }
    return { sent: true, reason: "sent" };
  } catch (err) {
    return {
      sent: false,
      reason: `Email could not be sent — ${err instanceof Error ? err.message : "unknown error"}`,
    };
  }
}

export interface TrialStartedArgs {
  account: TrialEmailAccount;
  role: string;
  planLabel: string;
  amountCents: number;
  trialEndsAt: string | Date;
  cardLast4: string | null;
}

export async function sendTrialStartedEmail(
  args: TrialStartedArgs,
  deps: TrialEmailDeps = {}
): Promise<TrialEmailResult> {
  const { lang, pendingNote } = langOf(args.account);
  return sendTrialEmail(
    args.account,
    buildTrialStartedEmail({
      firstName: firstNameOf(args.account),
      lang,
      pendingNote,
      planLabel: args.planLabel,
      amountCents: args.amountCents,
      trialEndsAt: trialEndsText(args.trialEndsAt),
      dashboardUrl: dashboardUrlFor(args.role),
      cardLast4: args.cardLast4,
    }),
    deps
  );
}

export interface TrialReminderArgs {
  account: TrialEmailAccount;
  role: string;
  /** Honest days left: 9 (day 21), 2 (day 28), 3 (webhook net). */
  daysLeft: number;
  planLabel: string;
  amountCents: number;
  trialEndsAt: string | Date;
}

export async function sendTrialReminderEmail(
  args: TrialReminderArgs,
  deps: TrialEmailDeps = {}
): Promise<TrialEmailResult> {
  const { lang, pendingNote } = langOf(args.account);
  return sendTrialEmail(
    args.account,
    buildTrialReminderEmail({
      firstName: firstNameOf(args.account),
      lang,
      pendingNote,
      daysLeft: args.daysLeft,
      planLabel: args.planLabel,
      amountCents: args.amountCents,
      trialEndsAt: trialEndsText(args.trialEndsAt),
      dashboardUrl: dashboardUrlFor(args.role),
    }),
    deps
  );
}

export interface TrialEndedArgs {
  account: TrialEmailAccount;
  role: string;
  planLabel: string;
  amountCents: number;
  cardLast4: string | null;
}

export async function sendTrialEndedChargedEmail(
  args: TrialEndedArgs,
  deps: TrialEmailDeps = {}
): Promise<TrialEmailResult> {
  const { lang, pendingNote } = langOf(args.account);
  return sendTrialEmail(
    args.account,
    buildTrialEndedChargedEmail({
      firstName: firstNameOf(args.account),
      lang,
      pendingNote,
      planLabel: args.planLabel,
      amountCents: args.amountCents,
      dashboardUrl: dashboardUrlFor(args.role),
      cardLast4: args.cardLast4,
    }),
    deps
  );
}

export interface TrialCancelledArgs {
  account: TrialEmailAccount;
  role: string;
  planLabel: string;
  amountCents: number;
  trialEndsAt: string | Date;
  cardLast4: string | null;
}

export async function sendTrialCancelledEmail(
  args: TrialCancelledArgs,
  deps: TrialEmailDeps = {}
): Promise<TrialEmailResult> {
  const { lang, pendingNote } = langOf(args.account);
  return sendTrialEmail(
    args.account,
    buildTrialCancelledEmail({
      firstName: firstNameOf(args.account),
      lang,
      pendingNote,
      planLabel: args.planLabel,
      amountCents: args.amountCents,
      trialEndsAt: trialEndsText(args.trialEndsAt),
      dashboardUrl: dashboardUrlFor(args.role),
      cardLast4: args.cardLast4,
    }),
    deps
  );
}

export interface TrialPaymentFailedArgs {
  account: TrialEmailAccount;
  role: string;
  planLabel: string;
  amountCents: number;
}

export async function sendTrialPaymentFailedEmail(
  args: TrialPaymentFailedArgs,
  deps: TrialEmailDeps = {}
): Promise<TrialEmailResult> {
  const { lang, pendingNote } = langOf(args.account);
  return sendTrialEmail(
    args.account,
    buildTrialPaymentFailedEmail({
      firstName: firstNameOf(args.account),
      lang,
      pendingNote,
      planLabel: args.planLabel,
      amountCents: args.amountCents,
      dashboardUrl: dashboardUrlFor(args.role),
    }),
    deps
  );
}

/** Days in the trial, for the dashboard banner. */
export const TRIAL_LENGTH_DAYS = TRIAL_DAYS;
