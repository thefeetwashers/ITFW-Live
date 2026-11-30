// BYO Stripe Connect — CLIENT-SAFE helpers (no Stripe SDK, no
// service-role key, no server imports). The server lib
// (src/lib/stripeConnect.ts) re-exports these so the return /
// refresh pages and the Connect Stripe panel can use them without
// pulling server-only code into the client bundle.
export type StripeConnectStatus = "not_connected" | "onboarding_incomplete" | "connected";

/** Mask a Stripe account id the way the portal masks secrets:
 *  acct_•••• + last 4 only. Never show a full acct_ id. */
export function maskStripeAccountId(accountId: string): string {
  const trimmed = accountId.trim();
  if (trimmed.length <= 4) return "acct_••••";
  return `acct_••••${trimmed.slice(-4)}`;
}

/**
 * Validate a ?account= value from a return/refresh link. The value
 * must be a UUID, and it must belong to the signed-in caller.
 *   missing  -> ok (no claim is made about the link)
 *   not a UUID -> 400-style error (the link is not valid)
 *   another account's id -> 403-style error (never show another
 *   professional's account, and never let one caller act on
 *   another's link)
 */
export function validateReturnAccount(
  callerAccountId: string,
  queryAccount: string | null
): { ok: true } | { ok: false; error: string; status: number } {
  if (!queryAccount) return { ok: true };
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(queryAccount)) {
    return {
      ok: false,
      error: "That return link is not valid — the account value in it is not an account id.",
      status: 400,
    };
  }
  if (queryAccount.toLowerCase() !== callerAccountId.toLowerCase()) {
    return {
      ok: false,
      error: "That return link belongs to a different account. Sign in as the account that started the Stripe onboarding.",
      status: 403,
    };
  }
  return { ok: true };
}
