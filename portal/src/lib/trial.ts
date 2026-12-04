// 30-day free trial for professionals — single source of truth
// (Dec 4, 2026, founder approved ~9:51 AM; free-listing definition
// founder "love that" ~9:53 AM).
//
// WHO: new professional sign-ups only — Preparer $49/mo, Attorney
// $99/mo, DOJ nonprofit 50% off ($24.50 / $49.50/mo), Law Student
// $35/mo, Employer $49/mo. Founder accounts are EXEMPT — never
// charged, never trialed, never downgraded (see lib/founderExemption).
//
// CARD ON FILE: the card is collected at trial start through Stripe
// Checkout in subscription mode with trial_period_days = 30. No
// custom card form ever touches raw card numbers; no card details
// are stored in Supabase and none are logged. The card is charged
// automatically when the trial ends IF the professional has not
// cancelled. The exact words on the signup page, in the confirmation
// email and on the dashboard are TRIAL_CARD_NOTICE below.
//
// ONE TRIAL EVER: one trial per professional account, ever. The
// check reads public.subscriptions for any prior row with a trial
// price key (any status) and the profile subscription_status —
// before any Checkout Session is created.
//
// FREE LISTING (founder-approved, exact): when a trial ends without
// payment, or after cancellation, the professional's name, role,
// languages and service area stay visible in the directory, with
// their verified badge if verified. That is ALL. No new paying
// clients, no case acceptance, no messaging, no booking, no
// invoicing, no Back Office, until they pay again. The directory +
// storefront render ONLY those fields for a free listing, and the
// server routes refuse bookings / leads / storefront checkout /
// intake orders for a free-listed professional. is_published is
// NEVER flipped false by a trial ending or a cancellation — that
// is what keeps the free listing visible.
//
// REMINDERS: day 21 (9 days left) and day 28 (2 days left), email +
// in-app (the dashboard trial banner shows the same words). Exact
// wording is trialReminderText() below. The webhook's
// trial_will_end event (3 days before the end) sends the same
// sentence shape with the honest day count as a safety net when the
// daily cron has not run.
//
// No Stripe price is created, deleted or archived here — the trial
// rides the existing locked subscription Prices. The GovWin Stripe
// account (acct_1UYhRHPZebjmuzoH) is never touched.
import { getLockedPriceByKey } from "./stripePrices";

/** The trial is 30 days, always. Not 3 months (founder approved 30). */
export const TRIAL_DAYS = 30;

/** Locked subscription price keys the trial applies to. */
export const TRIAL_PRICE_KEYS = [
  "subscription_preparer",
  "subscription_attorney",
  "subscription_doj_standard",
  "subscription_doj_full",
  "subscription_law_student",
  "subscription_employer",
] as const;

export type TrialPriceKey = (typeof TRIAL_PRICE_KEYS)[number];

export function isTrialPriceKey(key: string): key is TrialPriceKey {
  return (TRIAL_PRICE_KEYS as readonly string[]).includes(key);
}

/** Exact words — signup page, confirmation email, dashboard. */
export const TRIAL_CARD_NOTICE =
  "Your card is saved now. You pay nothing for 30 days. If you do not cancel before day 30, your card is charged automatically.";

/** Exact reminder sentence, with the honest days-left number. */
export function trialReminderText(daysLeft: number): string {
  return `Your free trial ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}. Cancel anytime before then and you will not be charged.`;
}

/** Reminder days (days since the trial started). Day 21 = 9 days
 *  left; day 28 = 2 days left. */
export const TRIAL_REMINDER_DAY_21 = 21;
export const TRIAL_REMINDER_DAY_28 = 28;

/** Days left at each reminder day (30-day trial). */
export function trialDaysLeftAtReminderDay(day: number): number {
  return TRIAL_DAYS - day;
}

// ---------------------------------------------------------------------------
// Free listing — the founder-approved definition, as code.
// ---------------------------------------------------------------------------

/** Subscription statuses that mean the professional is NOT paying. */
export const FREE_LISTING_STATUSES = [
  "none",
  "past_due",
  "canceled",
  "unpaid",
] as const;

/** Subscription statuses that unlock the full listing + Back Office. */
export const FULL_LISTING_STATUSES = ["active", "trialing"] as const;

export type ListingTier = "full" | "free" | "hidden";

/**
 * The listing tier for a profile row. A profile is a FULL listing
 * only while its subscription is active or trialing. It is a FREE
 * listing when it is published (and verified-or-preparer) but not
 * paying — the founder-approved free listing: name, role, languages,
 * service area (+ verified badge) only. It is HIDDEN when it was
 * never published (never trialed / never paid / owner unpublished).
 * The founder's own row is 'full' by exemption (handled by the
 * callers — this helper is status-only, never account-aware).
 */
export function listingTierForStatus(args: {
  isPublished: boolean;
  subscriptionStatus: string | null | undefined;
  isVerifiedOrPreparer: boolean;
}): ListingTier {
  if (!args.isPublished) return "hidden";
  if (!args.isVerifiedOrPreparer) return "hidden";
  const status = (args.subscriptionStatus ?? "none").toLowerCase();
  if (status === "active" || status === "trialing") return "full";
  return "free";
}

/** True when the status is a free-listing status (not paying). */
export function isFreeListingStatus(status: string | null | undefined): boolean {
  return (FREE_LISTING_STATUSES as readonly string[]).includes(
    (status ?? "none").toLowerCase()
  );
}

/** The four fields a free listing may show — nothing else. */
export const FREE_LISTING_FIELDS = [
  "name",
  "role",
  "languages",
  "service area",
] as const;

/** Notice shown on a free listing (directory + storefront). */
export const FREE_LISTING_NOTICE =
  "Free listing — name, role, languages and service area only. This professional is not taking new paying clients, messages, bookings, or cases until they subscribe again.";

// ---------------------------------------------------------------------------
// Trial dates — pure, testable.
// ---------------------------------------------------------------------------

/** Whole days remaining until the trial ends (0 when ended). */
export function trialDaysRemaining(
  trialEndsAt: string | Date | null | undefined,
  now: Date = new Date()
): number {
  if (!trialEndsAt) return 0;
  const end = trialEndsAt instanceof Date ? trialEndsAt : new Date(trialEndsAt);
  if (Number.isNaN(end.getTime())) return 0;
  const diffMs = end.getTime() - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/** True when the trial has ended (or no end date is on file). */
export function isTrialEnded(
  trialEndsAt: string | Date | null | undefined,
  now: Date = new Date()
): boolean {
  return trialDaysRemaining(trialEndsAt, now) <= 0;
}

/** Trial end date for a trial starting now (Stripe computes the real
 *  one; this is only the display fallback before the webhook runs). */
export function trialEndForStart(start: Date = new Date()): Date {
  return new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------------------
// One-trial-ever check (server-side, before Checkout is created).
// ---------------------------------------------------------------------------

export interface TrialEligibilityRow {
  price_key: string;
  status: string;
}

export interface TrialEligibilityInput {
  accountId: string;
  email: string;
  priceKey: string;
  /** Any prior subscriptions row for this account (any status). */
  priorSubscriptions: TrialEligibilityRow[];
  /** The account's own email on file (accounts.email), or null. */
  accountEmail: string | null;
  /** The account's role (accounts.role), or null. */
  accountRole: string | null;
  /** The professional profile's subscription_status, or null when
   *  there is no professional_profiles row (law student / employer). */
  profileSubscriptionStatus: string | null;
  /** True when this is a founder account (never trialed, never
   *  charged). */
  founderExempt: boolean;
}

export type TrialEligibility =
  | { eligible: true }
  | { eligible: false; status: number; error: string };

/** The account role each trial price key requires. */
export const TRIAL_PRICE_ROLE: Record<TrialPriceKey, string> = {
  subscription_preparer: "preparer",
  subscription_attorney: "attorney",
  subscription_doj_standard: "nonprofit",
  subscription_doj_full: "nonprofit",
  subscription_law_student: "law_student",
  subscription_employer: "employer",
};

/**
 * Pure one-trial-ever + consistency check. The caller reads the
 * rows (subscriptions + accounts + professional_profiles) and this
 * function decides — no Stripe call, no write. Founder → never.
 * Wrong price key → 400. Account email mismatch → 400 (the trial
 * is tied to the account that registered it). Wrong role for the
 * price → 400. Any prior trial-price subscription row (any status:
 * trialing / active / past_due / canceled) → 409, one trial ever.
 * Profile already trialing / active → 409.
 */
export function checkTrialEligibility(
  input: TrialEligibilityInput
): TrialEligibility {
  if (input.founderExempt) {
    return {
      eligible: false,
      status: 400,
      error:
        "Founder — exempt from the subscription fee. No trial is needed and none is started.",
    };
  }
  if (!isTrialPriceKey(input.priceKey)) {
    return {
      eligible: false,
      status: 400,
      error: `The 30-day free trial applies only to a professional subscription (${TRIAL_PRICE_KEYS.join(", ")}). Nothing was created and nothing was charged.`,
    };
  }
  if (!input.accountId) {
    return {
      eligible: false,
      status: 400,
      error:
        "A 30-day free trial needs the account it belongs to. Register first, then start the trial from your account. Nothing was created and nothing was charged.",
    };
  }
  if (input.accountEmail && input.email) {
    if (
      input.accountEmail.trim().toLowerCase() !==
      input.email.trim().toLowerCase()
    ) {
      return {
        eligible: false,
        status: 400,
        error:
          "The email on this trial does not match the account it was started for. Nothing was created and nothing was charged.",
      };
    }
  }
  const requiredRole = TRIAL_PRICE_ROLE[input.priceKey as TrialPriceKey];
  if (input.accountRole && input.accountRole !== requiredRole) {
    return {
      eligible: false,
      status: 400,
      error: `This trial is for a ${requiredRole} subscription, but the account is a ${input.accountRole}. Nothing was created and nothing was charged.`,
    };
  }
  const hadTrial = input.priorSubscriptions.some((r) =>
    isTrialPriceKey(r.price_key)
  );
  if (hadTrial) {
    return {
      eligible: false,
      status: 409,
      error:
        "This account already used its one 30-day free trial (or already has a subscription). One trial per account, ever — subscribe at the locked monthly price to continue. Nothing was created and nothing was charged.",
    };
  }
  const profileStatus = (input.profileSubscriptionStatus ?? "none").toLowerCase();
  if (profileStatus === "trialing" || profileStatus === "active") {
    return {
      eligible: false,
      status: 409,
      error:
        "This account already has an active subscription or trial. One trial per account, ever. Nothing was created and nothing was charged.",
    };
  }
  return { eligible: true };
}

/** Locked price label + monthly amount for a trial price key. */
export function trialPriceForKey(priceKey: string): {
  label: string;
  amountCents: number;
} | null {
  const price = getLockedPriceByKey(priceKey);
  if (!price) return null;
  return { label: price.label, amountCents: price.amountCents };
}
