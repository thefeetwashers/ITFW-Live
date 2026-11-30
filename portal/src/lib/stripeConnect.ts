// BYO Stripe Connect (Express) — professionals connect their OWN
// Stripe account and their clients pay them directly through it.
//
// Built Nov 30, 2026, after Stripe Connect was ENABLED in live mode
// on the Immigration Stripe account (acct_1UVh7DPfd9SRUcvh, Express,
// business model "Customers pay your merchants, and your merchants
// pay fees to you"). Direct Express account creation via the Stripe
// API — NO OAuth client ID is needed, and none is used.
//
// THE MONEY RULE (founder, locked): the platform NEVER holds client
// money and NEVER takes a cut of professional fees. It earns only its
// own service fees (bundles $999/$1,799/$2,799, single forms, DIY
// $25, memberships) and flat professional subscriptions (Preparer
// $49/mo, Attorney $99/mo, DOJ $24.50/$49.50/mo). A connected
// professional's clients pay the professional directly, on the
// professional's own Stripe account. Nothing in this file moves
// money between accounts, splits a fee, or takes an application fee.
//
// SERVER-ONLY: imports the Stripe SDK and reads the service-role key,
// so no client component may import this file. The Stripe account id
// (acct_...) is stored on public.professional_profiles
// (migration 0039) and is NEVER returned in full to the browser —
// masked (acct_•••• + last 4) only, the same label+last-4 rule as
// BYO messaging.
//
// Fail-closed, honest errors everywhere:
//   * No STRIPE_SECRET_KEY -> 501 "Stripe not configured" —
//     nothing is created, nothing is claimed.
//   * Stripe 403 (the portal's restricted key lacks Connect write
//     permission) -> 502 stripe_permission, explaining the key needs
//     Connect permission — never a fake success, never a fallback.
//   * Stripe 401 (key rejected) -> 502 stripe_auth.
//   * Any other Stripe failure -> 502 with the Stripe error code,
//     never a fake "connected".
// No Express account is ever created with a fake/test key in
// production code paths — tests use an injected fake client (see
// scripts/smoke-stripe-connect.ts) and never touch live Stripe.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { getStripe } from "./stripeClient";

export * from "./stripeConnectDefs";
import type { StripeConnectStatus } from "./stripeConnectDefs";

export const runtime = "nodejs";

/** App URL for the onboarding return / refresh links. Same
 *  expression as /api/checkout: NEXT_PUBLIC_APP_URL, falling back
 *  to the public site. The return/refresh pages live on the portal. */
export const CONNECT_APP_URL =
  process.env.NEXT_PUBLIC_APP_URL || "https://immigration-niptei.vercel.app";

/** Professional roles allowed to connect Stripe. Clients, students
 *  and admins never get a connected account. */
export const CONNECT_ALLOWED_ROLES = ["preparer", "attorney", "nonprofit"] as const;
export type ConnectAllowedRole = (typeof CONNECT_ALLOWED_ROLES)[number];

export type ConnectError = {
  ok: false;
  error: string;
  code: string;
  status: number;
};

export type ConnectAccountLive = {
  accountId: string;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  email: string | null;
};

export type ProfessionalProfileConnectRow = {
  account_id: string;
  stripe_connect_account_id: string | null;
  stripe_connect_status: string | null;
  stripe_connect_onboarded_at: string | null;
};

/** Map a Stripe SDK failure to an honest ConnectError. Provider
 *  error bodies are never echoed — only the Stripe error code and a
 *  plain-language explanation. */
export function mapStripeError(err: unknown): ConnectError {
  const statusCode =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: unknown }).statusCode)
      : NaN;
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  if (statusCode === 403) {
    return {
      ok: false,
      error:
        "Stripe refused this with a permission error — the portal's Stripe key does not have Connect permission. A founder must grant it in Stripe (a new restricted key with Connect permission, or the full secret key). No Stripe account was created and nothing was connected.",
      code: "stripe_permission",
      status: 502,
    };
  }
  if (statusCode === 401) {
    return {
      ok: false,
      error:
        "Stripe rejected the portal's secret key, so no Stripe account could be created. Nothing was connected.",
      code: "stripe_auth",
      status: 502,
    };
  }
  if (statusCode === 404) {
    return {
      ok: false,
      error:
        "Stripe could not find that connected account — it may have been deleted in Stripe. Nothing was changed.",
      code: "stripe_account_not_found",
      status: 502,
    };
  }
  return {
    ok: false,
    error: `Stripe could not complete this${code ? ` (Stripe error: ${code})` : ""}. Nothing was created and nothing was connected.`,
    code: "stripe_unreachable",
    status: 502,
  };
}

/** Service-role Supabase client. Null when env vars are missing. */
export function getConnectServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Verify the caller from their Supabase Auth access token
 * (Authorization: Bearer <token>) — the same pattern as /api/me.
 * Returns the caller's accounts.id + role, or a fail-closed error.
 * The token is verified with the anon client; the account row is
 * read with the service-role client. Never trust an account id or
 * a role from the request body.
 */
export async function verifyConnectCaller(req: Request): Promise<
  | { ok: true; accountId: string; role: string; email: string | null }
  | ConnectError
> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return {
      ok: false,
      error: "Supabase is not connected, so your login cannot be verified. Nothing was connected.",
      code: "supabase_not_configured",
      status: 501,
    };
  }
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return {
      ok: false,
      error: "Sign in first — no access token was sent.",
      code: "unauthorized",
      status: 401,
    };
  }
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  let userId: string | null = null;
  try {
    const { data, error } = await anon.auth.getUser(token);
    if (error || !data.user) {
      return {
        ok: false,
        error: "Your login could not be verified. Sign in again.",
        code: "unauthorized",
        status: 401,
      };
    }
    userId = data.user.id;
  } catch {
    return {
      ok: false,
      error: "Your login could not be verified. Sign in again.",
      code: "unauthorized",
      status: 401,
    };
  }
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, role, email")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (accountError || !account) {
    return {
      ok: false,
      error: "No Immigration account exists for this login.",
      code: "forbidden",
      status: 403,
    };
  }
  const row = account as { id: string; role: string; email: string | null };
  return { ok: true, accountId: row.id, role: row.role, email: row.email };
}

/** Read the caller's professional profile row (Connect columns only). */
export async function getConnectProfile(
  admin: SupabaseClient,
  accountId: string
): Promise<{ row: ProfessionalProfileConnectRow | null; error: string | null }> {
  const { data, error } = await admin
    .from("professional_profiles")
    .select("account_id, stripe_connect_account_id, stripe_connect_status, stripe_connect_onboarded_at")
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) return { row: null, error: error.message };
  return { row: (data as ProfessionalProfileConnectRow | null) ?? null, error: null };
}

/**
 * Create a new Express connected account for one professional.
 * The `client` parameter is for tests only — production callers
 * omit it and the portal's STRIPE_SECRET_KEY is used. No account
 * is created when the key is missing (501) or Stripe refuses (502).
 */
export async function createExpressAccount(
  email: string | null,
  accountId: string,
  client?: Stripe
): Promise<{ ok: true; accountId: string } | ConnectError> {
  const stripe = client ?? getStripe();
  if (!stripe) {
    return {
      ok: false,
      error: "Stripe is not configured — STRIPE_SECRET_KEY is not set in Vercel, so no Stripe account can be created. Nothing was connected.",
      code: "stripe_not_configured",
      status: 501,
    };
  }
  try {
    const account = await stripe.accounts.create({
      type: "express",
      country: "US",
      email: email ?? undefined,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: { platform: "immigration-niptei", account_id: accountId },
    });
    return { ok: true, accountId: account.id };
  } catch (err) {
    return mapStripeError(err);
  }
}

/**
 * Create an onboarding Account Link for an Express account. The
 * professional opens this URL (new tab) and Stripe hosts the
 * onboarding — the portal never sees their ID, bank details, or
 * tax information.
 */
export async function createOnboardingLink(
  stripeAccountId: string,
  callerAccountId: string,
  client?: Stripe
): Promise<{ ok: true; url: string } | ConnectError> {
  const stripe = client ?? getStripe();
  if (!stripe) {
    return {
      ok: false,
      error: "Stripe is not configured — STRIPE_SECRET_KEY is not set in Vercel, so no onboarding link can be created. Nothing was connected.",
      code: "stripe_not_configured",
      status: 501,
    };
  }
  try {
    const link = await stripe.accountLinks.create({
      account: stripeAccountId,
      refresh_url: `${CONNECT_APP_URL}/stripe/connect/refresh?account=${encodeURIComponent(callerAccountId)}`,
      return_url: `${CONNECT_APP_URL}/stripe/connect/return?account=${encodeURIComponent(callerAccountId)}`,
      type: "account_onboarding",
    });
    return { ok: true, url: link.url };
  } catch (err) {
    return mapStripeError(err);
  }
}

/**
 * Retrieve a connected account LIVE from Stripe. The returned
 * charges/payouts/details flags are the source of truth for
 * whether the professional can be paid — the stored status in
 * the database is only a cache of the last live check.
 */
export async function retrieveConnectAccount(
  stripeAccountId: string,
  client?: Stripe
): Promise<{ ok: true; account: ConnectAccountLive } | ConnectError> {
  const stripe = client ?? getStripe();
  if (!stripe) {
    return {
      ok: false,
      error: "Stripe is not configured — STRIPE_SECRET_KEY is not set in Vercel, so the account status cannot be checked live. Nothing is claimed.",
      code: "stripe_not_configured",
      status: 501,
    };
  }
  try {
    const account = await stripe.accounts.retrieve(stripeAccountId);
    return {
      ok: true,
      account: {
        accountId: account.id,
        chargesEnabled: account.charges_enabled === true,
        payoutsEnabled: account.payouts_enabled === true,
        detailsSubmitted: account.details_submitted === true,
        email: account.email ?? null,
      },
    };
  } catch (err) {
    return mapStripeError(err);
  }
}

/** Derive the stored status from the live Stripe flags. */
export function deriveConnectStatus(live: ConnectAccountLive): StripeConnectStatus {
  if (live.chargesEnabled && live.payoutsEnabled) return "connected";
  return "onboarding_incomplete";
}
