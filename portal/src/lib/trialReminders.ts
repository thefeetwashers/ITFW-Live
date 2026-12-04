// 30-day professional trial — day 21 + day 28 reminders
// (Dec 4, 2026, founder approved).
//
// One SES email per reminder, in the account's preferred language,
// with the exact founder-approved sentence ("Your free trial ends
// in 9 days / 2 days. Cancel anytime before then and you will not
// be charged."). The in-app side is the dashboard trial banner
// (src/components/TrialBanner.tsx), which shows the same words when
// 9 or 2 days remain — the email is the push, the banner is the
// in-app notice. No Twilio, no platform SMS: the platform sender
// is SES; SMS/WhatsApp are BYO only.
//
// DEDUP — migration 0059 columns (subscriptions.
// trial_reminder_21d_sent_at / trial_reminder_28d_sent_at). A
// reminder is sent once per trial even if the cron runs twice.
// Until 0059 runs live, the sweep HOLDS every reminder (it never
// sends without dedup) and reports the hold honestly — fail-closed,
// never a duplicate.
//
// The sweep reads only rows that already exist live: subscriptions
// (0037), accounts (0001). No new migration is needed for the
// trigger itself: days remaining is computed from
// subscriptions.current_period_end, which the webhook sets to the
// Stripe trial end when the trial starts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import { sendTrialReminderEmail, type TrialEmailAccount } from "./trialEmails";
import {
  TRIAL_PRICE_KEYS,
  trialDaysRemaining,
  trialPriceForKey,
} from "./trial";

export interface TrialReminderSweepResult {
  checked: number;
  sent: number;
  skipped: number;
  errors: string[];
}

type SweepDeps = {
  /** Override the SES send in tests (a recording fake). */
  send?: typeof sendEmail;
  /** Override "today" in tests. */
  now?: Date;
};

/** Pure: which reminder (if any) is due for a trial ending on
 *  trialEndsAt, given today. Day 21 = 9 days left; day 28 = 2 days
 *  left. Returns the reminder day (21 | 28) or null. */
export function trialReminderDue(args: {
  trialEndsAt: string | null | undefined;
  now?: Date;
}): 21 | 28 | null {
  const daysLeft = trialDaysRemaining(args.trialEndsAt, args.now ?? new Date());
  if (daysLeft === 9) return 21;
  if (daysLeft === 2) return 28;
  return null;
}

/** One sweep: every trialing professional subscription whose trial
 *  ends in exactly 9 or 2 days, one SES email each, deduped by the
 *  0059 columns. Best-effort per subscription — a failure for one
 *  is an error entry, never a thrown exception, so the daily cron
 *  still returns its counts. */
export async function sendTrialReminders(
  admin: SupabaseClient | null,
  deps: SweepDeps = {}
): Promise<TrialReminderSweepResult> {
  const result: TrialReminderSweepResult = {
    checked: 0,
    sent: 0,
    skipped: 0,
    errors: [],
  };
  const send = deps.send ?? sendEmail;
  const now = deps.now ?? new Date();
  if (!admin) {
    result.errors.push(
      "Trial reminders could not be sent — Supabase is not configured."
    );
    return result;
  }

  // The 0059 dedup columns are selected here: when 0059 has not
  // run live yet, this select fails and the sweep holds every
  // reminder instead of sending without dedup.
  let rows: unknown[] = [];
  try {
    const { data, error } = await admin
      .from("subscriptions")
      .select(
        "id, account_id, price_key, status, current_period_end, trial_reminder_21d_sent_at, trial_reminder_28d_sent_at"
      )
      .eq("status", "trialing")
      .limit(200);
    if (error) throw new Error(error.message);
    rows = Array.isArray(data) ? data : [];
  } catch (err) {
    result.errors.push(
      `Trial reminders are HELD — the trial-reminder columns are not readable (migration 0059 has not run live yet). Nothing was sent. (${err instanceof Error ? err.message : "unknown error"})`
    );
    return result;
  }

  for (const rowRaw of rows) {
    const row = rowRaw as Record<string, unknown>;
    const priceKey = typeof row.price_key === "string" ? row.price_key : "";
    if (!(TRIAL_PRICE_KEYS as readonly string[]).includes(priceKey)) continue;
    const trialEndsAt =
      typeof row.current_period_end === "string" ? row.current_period_end : null;
    const due = trialReminderDue({ trialEndsAt, now });
    if (!due) continue;
    const accountId = typeof row.account_id === "string" ? row.account_id : "";
    if (!accountId) continue;
    result.checked += 1;

    const dedupColumn =
      due === 21 ? "trial_reminder_21d_sent_at" : "trial_reminder_28d_sent_at";
    if (row[dedupColumn]) {
      result.skipped += 1;
      continue;
    }

    let account: TrialEmailAccount & { role: string } | null = null;
    try {
      const { data, error } = await admin
        .from("accounts")
        .select("id, email, full_name, preferred_language, role")
        .eq("id", accountId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      account = (data ?? null) as
        | (TrialEmailAccount & { role: string })
        | null;
    } catch (err) {
      result.errors.push(
        `Trial ${row.id}: account could not be read — ${err instanceof Error ? err.message : "unknown error"}`
      );
      continue;
    }
    if (!account || !account.email) {
      result.skipped += 1;
      continue;
    }
    const price = trialPriceForKey(priceKey);
    if (!price) {
      result.errors.push(
        `Trial ${row.id}: locked price ${priceKey} is not in the price map — nothing was sent.`
      );
      continue;
    }
    const daysLeft = due === 21 ? 9 : 2;
    const sentResult = await sendTrialReminderEmail(
      {
        account,
        role: account.role,
        daysLeft,
        planLabel: price.label,
        amountCents: price.amountCents,
        trialEndsAt: trialEndsAt ?? "",
      },
      { send, now }
    );
    if (!sentResult.sent) {
      result.errors.push(
        `Trial ${row.id} (day ${due}): email could not be sent — ${sentResult.reason}`
      );
      continue;
    }
    // Dedup row FIRST after the send — a second sweep will not
    // re-send even if anything below fails.
    try {
      const { error: logError } = await admin
        .from("subscriptions")
        .update({ [dedupColumn]: now.toISOString() })
        .eq("id", row.id)
        .is(dedupColumn, null);
      if (logError) throw new Error(logError.message);
    } catch (err) {
      result.errors.push(
        `Trial ${row.id} (day ${due}): the email was sent but the reminder could not be recorded — ${err instanceof Error ? err.message : "unknown error"}`
      );
      continue;
    }
    result.sent += 1;
  }
  return result;
}
