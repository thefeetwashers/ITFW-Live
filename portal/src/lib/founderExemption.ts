// Founder exemption — code-level (Dec 3, 2026).
//
// Modelled on the GOV.NIPTEI v0.1.13 Founder Exemption pattern
// (gov-niptei/lib/subscriptions.ts: FOUNDER_EMAIL / isFounder /
// billingGuard, and components/FounderExemption.tsx) and adapted to
// THIS portal, where the schemas differ:
//
//   * The founder here is a PREPARER (accounts.role = 'preparer',
//     slug 'ernaj'), not a role-'founder' account — so the exemption
//     is checked by account id or email, never by accounts.role.
//     The paywall's existing admin/founder role bypass does NOT
//     cover her, because her role is 'preparer'.
//   * The exempt amount is the locked preparer subscription:
//     $49/mo (subscription_preparer, preparer_pro_49). Every other
//     preparer still pays $49/mo and is still gated exactly as
//     today.
//   * Her published/active listing comes from the exemption, not
//     from a subscription payment — so no webhook, sync or job may
//     flip her professional_profiles row to unpublished / inactive
//     for lack of payment. Enforcement points call
//     isFounderExempt() FIRST (same "guard first" rule as
//     GOV.NIPTEI's billingGuard): lib/webhookRecords.ts,
//     lib/paywall.ts, app/api/register-role/route.ts,
//     app/api/checkout/route.ts.
//
// The founder email is the owner's public business email, not a
// secret; no password, EIN or key is stored here. The constants
// themselves live in lib/founder.ts (single source of truth) —
// never re-hardcode the id or email in a second place.
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "./founder";
import type { AdminClient } from "./webhookRecords";

/** UI label shown wherever the exemption applies. */
export const FOUNDER_EXEMPTION_LABEL =
  "Founder — exempt from the $49/month preparer fee";

/** Locked preparer-subscription price key the founder never pays. */
export const FOUNDER_EXEMPT_PREPARER_PRICE_KEY = "subscription_preparer";

/**
 * The exemption check. True ONLY for the founder's own preparer
 * account — thefeetwashers@gmail.com / account id
 * 925d6855-fcbd-4fff-b188-9df79e5c101f (slug 'ernaj'). Either an
 * account id or an email (or both) may be passed; email comparison
 * is case-insensitive and trims whitespace, the same rule as
 * GOV.NIPTEI's isFounder(). Every other account returns false.
 */
export function isFounderExempt(
  accountId?: string | null,
  email?: string | null
): boolean {
  if (accountId && accountId.trim() === FOUNDER_ACCOUNT_ID) return true;
  if (email && email.trim().toLowerCase() === FOUNDER_EMAIL.toLowerCase())
    return true;
  return false;
}

export interface FounderBillingDecision {
  /** False for the founder — no $49/mo charge may ever be created
   *  for this account. */
  billable: boolean;
  reason: string;
}

/**
 * THE billing guard (GOV.NIPTEI billingGuard() shape, adapted).
 * Every subscription/billing check must go through this FIRST,
 * before any Stripe call, price lookup or lockout check. Founder
 * → exempt, always. Everyone else → billable under the locked
 * preparer price.
 */
export function founderBillingGuard(
  accountId?: string | null,
  email?: string | null
): FounderBillingDecision {
  if (isFounderExempt(accountId, email)) {
    return {
      billable: false,
      reason:
        "Founder account — exempt from the $49/month preparer fee, never charged, never locked out for non-payment.",
    };
  }
  return {
    billable: true,
    reason:
      "Document Preparer — $49/mo (locked subscription_preparer).",
  };
}

/** Shorthand: true only when a $49/mo charge could ever apply. */
export function canBeChargedPreparerFee(
  accountId?: string | null,
  email?: string | null
): boolean {
  return founderBillingGuard(accountId, email).billable;
}

/**
 * Re-assert the founder's listing from the exemption — the guard
 * any webhook, sync or job calls when it touches her
 * professional_profiles row. Sets subscription_status to 'active'
 * (exemption, not payment) and flips is_published to true ONLY
 * when the account is already verified (the same rule the Stripe
 * webhook applies to paying professionals — payment alone never
 * lists anyone, and neither does the exemption). Never sets either
 * field to an inactive value. Returns whether the row was written.
 */
export async function assertFounderListingActive(
  admin: AdminClient
): Promise<{ asserted: boolean; warning?: string }> {
  let verified = false;
  try {
    const { data: account } = await admin
      .from("accounts")
      .select("verification_status")
      .eq("id", FOUNDER_ACCOUNT_ID)
      .maybeSingle();
    verified =
      (account as { verification_status?: string } | null)
        ?.verification_status === "verified";
  } catch {
    verified = false;
  }
  const { error } = await admin
    .from("professional_profiles")
    .update({
      subscription_status: "active",
      ...(verified ? { is_published: true } : {}),
    })
    .eq("account_id", FOUNDER_ACCOUNT_ID);
  if (error) {
    return {
      asserted: false,
      warning: `Founder listing could not be re-asserted: ${error.message}.`,
    };
  }
  return { asserted: true };
}
