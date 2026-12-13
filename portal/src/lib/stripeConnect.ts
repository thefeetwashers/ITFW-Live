// BYO Stripe Connect — professionals connect their OWN Stripe
// account and their clients pay them directly through it.
//
// Built Nov 30, 2026, after Stripe Connect was ENABLED in live mode
// on the Immigration Stripe account (acct_1UVh7DPfd9SRUcvh,
// business model "Customers pay your merchants, and your merchants
// pay fees to you"). Direct connected-account creation via the
// Stripe API — NO OAuth client ID is needed, and none is used.
//
// ACCOUNTS v2 (rewritten Nov 30, 2026, same day): the first live
// test proved the legacy Accounts v1 call is REJECTED for this
// platform — Stripe 400: "You tried to create an Accounts v1
// connected account using the legacy `type` field with your platform
// as the losses collector. Use Accounts v2, remove `type`, and set
// `losses_collector` to `stripe`." So creation now uses the
// Accounts v2 API (POST /v2/core/accounts) with NO `type` field:
//   * dashboard: "full" — NOT "express". Stripe's own API rule
//     (account_controller_express_dash_without_application_losses_or_fees)
//     forbids dashboard=express together with losses_collector=stripe;
//     the Managed Risk sample uses dashboard=full. The platform
//     profile already says Dashboard experience = Stripe Dashboard.
//   * defaults.responsibilities: fees_collector "stripe" and
//     losses_collector "stripe" (Managed Risk — Stripe manages risk
//     and assumes losses from unrecoverable negative balances).
//     requirements_collector is NOT sent: stripe-node 20.4.1's
//     create params do not expose it, and Stripe defaults
//     requirements collection to Stripe for Stripe-hosted
//     onboarding (the Managed Risk sample does not set it either).
//   * configuration.merchant with card_payments requested. (The
//     v2 merchant configuration itself carries payouts —
//     stripe_balance.payouts is not a requestable capability at
//     creation in stripe-node 20.4.1's types, and the v1
//     `transfers` capability has no merchant equivalent; receiving
//     transfers would need the separate recipient configuration,
//     which direct-charge professionals do not need.) Country US,
//     contact email, and metadata account_id are kept.
// Account Links use POST /v2/core/account_links with
// use_case.account_onboarding, configurations ["merchant"].
// Status retrieve KEEPS the v1 call (stripe.accounts.retrieve):
// Stripe documents that a v2 Account id may be passed to an
// Accounts v1 endpoint, which returns a v1-shaped Account with
// charges_enabled / payouts_enabled / details_submitted — the
// flags the portal's readiness logic needs. The v2 Account object
// itself has no such fields.
//
// THE MONEY RULE (founder, locked): the platform NEVER holds client
// money and NEVER takes a cut of professional fees. It earns only its
// own service fees (Family Bundle $999, single forms $250, DIY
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
//     permission — on Accounts v2 this is the "Accounts v2" Write
//     permission) -> 502 stripe_permission, explaining the key needs
//     Accounts v2 Write — never a fake success, never a fallback.
//   * Stripe 401 (key rejected) -> 502 stripe_auth.
//   * Any other Stripe failure -> 502 with the Stripe error code,
//     never a fake "connected".
// No connected account is ever created with a fake/test key in
// production code paths — tests use an injected fake client (see
// scripts/smoke-stripe-connect.ts) and never touch live Stripe.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { getStripe } from "./stripeClient";

export * from "./stripeConnectDefs";
import type { StripeConnectStatus } from "./stripeConnectDefs";

export const runtime = "nodejs";

/** Canonical public address of the portal — the ONLY base a Stripe
 *  Connect onboarding link may ever point at. */
export const CANONICAL_CONNECT_APP_URL = "https://immigration.niptei.com/app";

/**
 * App URL for the onboarding return / refresh links.
 *
 * Dec 12, 2026 fix: this used to be
 * `process.env.NEXT_PUBLIC_APP_URL || "https://immigration.niptei.com/app"`.
 * The fallback was right, but the production-effective value was
 * the pre-move "https://immigration-niptei.vercel.app" (the portal
 * project's own Vercel domain, from before the Dec 3, 2026 move
 * under /app) — NEXT_PUBLIC_APP_URL is the only other input this
 * expression has, and the founder's live onboarding link carried
 * exactly that base. Stripe sent her back to
 * https://immigration-niptei.vercel.app/stripe/connect/refresh,
 * which 404s: the refresh/return pages live in THIS app, which is
 * served under basePath /app, so a Connect URL without /app — on
 * any host — is a dead end.
 *
 * Connect links are therefore pinned to the canonical domain IN
 * CODE: the env value is honoured only when it already points at
 * immigration.niptei.com, and it is normalised to the canonical
 * /app base either way. A stale or foreign env value can never
 * mint a dead — or off-domain — refresh/return URL again.
 */
export function resolveConnectAppUrl(envValue: string | undefined): string {
  if (envValue) {
    try {
      const parsed = new URL(envValue);
      if (parsed.hostname === "immigration.niptei.com") {
        return CANONICAL_CONNECT_APP_URL;
      }
    } catch {
      // Not a URL at all — fall through to the canonical base.
    }
  }
  return CANONICAL_CONNECT_APP_URL;
}

export const CONNECT_APP_URL = resolveConnectAppUrl(process.env.NEXT_PUBLIC_APP_URL);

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
        "Stripe refused this with a permission error — the portal's Stripe key does not have Accounts v2 Write permission. A founder must grant 'Accounts v2' Write to the portal's restricted key in Stripe (or use a key with Connect permission). No Stripe account was created and nothing was connected.",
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
 * Create a new connected account for one professional, via the
 * Accounts v2 API (POST /v2/core/accounts). NO legacy `type`
 * field — Accounts v2 has no `type`; the account is a merchant
 * account (card payments + payouts) with the full Stripe
 * Dashboard, Stripe as fees/losses/requirements collector
 * (Managed Risk — see the file header for why dashboard is
 * "full" and not "express"). The `client` parameter is for tests
 * only — production callers omit it and the portal's
 * STRIPE_SECRET_KEY is used. No account is created when the key
 * is missing (501) or Stripe refuses (502).
 *
 * Requires the portal's restricted key to have "Accounts v2"
 * Write in Stripe — a 403 here maps to stripe_permission.
 */
export async function createConnectAccount(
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
    const account = await stripe.v2.core.accounts.create({
      contact_email: email ?? undefined,
      dashboard: "full",
      identity: { country: "US" },
      defaults: {
        responsibilities: {
          fees_collector: "stripe",
          losses_collector: "stripe",
        },
      },
      configuration: {
        merchant: {
          capabilities: {
            card_payments: { requested: true },
          },
        },
      },
      metadata: { platform: "immigration-niptei", account_id: accountId },
    });
    return { ok: true, accountId: account.id };
  } catch (err) {
    return mapStripeError(err);
  }
}

/**
 * Create an onboarding Account Link for a connected account, via
 * the Accounts v2 API (POST /v2/core/account_links). The
 * professional opens this URL (new tab) and Stripe hosts the
 * onboarding — the portal never sees their ID, bank details, or
 * tax information. The use_case must name the configurations the
 * link collects for — ["merchant"], matching the account created
 * by createConnectAccount — or Stripe refuses with
 * configs_must_match_to_use_account_links.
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
    const link = await stripe.v2.core.accountLinks.create({
      account: stripeAccountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          configurations: ["merchant"],
          refresh_url: `${CONNECT_APP_URL}/stripe/connect/refresh?account=${encodeURIComponent(callerAccountId)}`,
          return_url: `${CONNECT_APP_URL}/stripe/connect/return?account=${encodeURIComponent(callerAccountId)}`,
        },
      },
    });
    return { ok: true, url: link.url };
  } catch (err) {
    return mapStripeError(err);
  }
}

/**
 * Retrieve a connected account LIVE from Stripe. This KEEPS the
 * Accounts v1 call (stripe.accounts.retrieve) on purpose: Stripe
 * documents that a v2 Account id may be passed to an Accounts v1
 * endpoint, which returns a v1-shaped Account — the only shape
 * that carries charges_enabled / payouts_enabled /
 * details_submitted, the flags the portal's readiness logic
 * needs. The v2 Account object has no such fields. The returned
 * flags are the source of truth for whether the professional can
 * be paid — the stored status in the database is only a cache of
 * the last live check.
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
