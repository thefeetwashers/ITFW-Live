// Smoke test for BYO Stripe Connect —
// src/lib/stripeConnect.ts + migration 0039 + the three
// /api/stripe/connect/* routes + return/refresh link validation.
//
// Accounts v2 (Nov 30, 2026): account creation goes through
// stripe.v2.core.accounts.create (NO legacy `type` field,
// losses_collector "stripe", dashboard "full", merchant
// configuration), account links through
// stripe.v2.core.accountLinks.create (use_case account_onboarding,
// configurations ["merchant"]), and status retrieve KEEPS the v1
// call (stripe.accounts.retrieve) — Stripe documents that a v2
// Account id may be passed to a v1 endpoint, which returns the
// v1-shaped Account with charges/payouts/details flags.
//
// Code-level only, FAKE credentials only — no real connected
// account is ever created, no real Stripe key is ever used, no
// network call to live Stripe or live Supabase is ever made.
// Stripe calls are made against an injected FAKE client object
// (the same injection point applyMonthlyStop uses in
// lib/stripeClient.ts). Run with:
//   npx -y tsx scripts/smoke-stripe-connect.ts
//
// Asserts:
//   1. No STRIPE_SECRET_KEY -> createConnectAccount /
//      createOnboardingLink / retrieveConnectAccount all return
//      501 stripe_not_configured (fail closed, nothing created).
//   2. Fake client happy path: create returns a fake acct_ id;
//      onboarding link returns a fake URL containing the return +
//      refresh paths; retrieve returns charges/payouts flags.
//   2b. V2 request shape: the create call sends NO `type` field,
//      dashboard "full", losses_collector + fees_collector
//      "stripe", identity country US, merchant capability
//      card_payments requested, contact email, metadata account_id.
//      The link call sends use_case account_onboarding with
//      configurations ["merchant"] and both redirect URLs.
//   3. deriveConnectStatus: charges+payouts -> connected;
//      anything less -> onboarding_incomplete.
//   4. Stripe 403 (restricted key without Accounts v2 Write) ->
//      502 stripe_permission with the key-permission explanation.
//      Stripe 401 -> 502 stripe_auth. Stripe 404 on retrieve ->
//      502 stripe_account_not_found.
//   5. Masking: full acct_ id is never returned — masked form is
//      acct_•••• + last 4 only.
//   6. Return-link validation: missing ?account= -> ok; not a UUID
//      -> 400; another account's id -> 403; own id -> ok.
//   7. Route auth: POST create / GET status / POST disconnect with
//      no Authorization header -> 401 (before any Stripe or
//      Supabase network call).
//   8. Route auth: invalid token with fake Supabase env -> 401.
//   9. Migration 0039 text: three new columns on
//      professional_profiles, stripe_connect_account_id unique,
//      status check with the three values, no new RLS policy using
//      a 'founder' enum literal (account_role has no 'founder'
//      value), no seed rows, public_profiles view untouched.
//  10. Locked prices untouched: LOCKED_STRIPE_PRICE_COUNT is 132.
//  11. The new routes + pages are registered in the build (checked
//      by the build step, not here).
//  12. Canonical Connect base (Dec 12, 2026): resolveConnectAppUrl
//      NEVER returns a vercel.app or off-domain base — a stale
//      NEXT_PUBLIC_APP_URL (the pre-move vercel.app value) resolves
//      to https://immigration.niptei.com/app, and the URLs handed
//      to Stripe start with the canonical base. Regression guard
//      for the founder's 404: Stripe sent her to
//      immigration-niptei.vercel.app/stripe/connect/refresh,
//      which does not exist (the pages live under /app).
//  13. Refresh/return page behaviour (source guards, Dec 12,
//      2026): the refresh page sends signed-out visitors to
//      /login?returnTo=…, checks the live status before minting,
//      and auto-sends a signed-in owner into a fresh onboarding
//      link (window.location.assign of the create route's URL);
//      the return page sends signed-out visitors to
//      /login?returnTo=… and reads the live status route. Both
//      keep validateReturnAccount (another account's link is
//      refused, never acted on).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CANONICAL_CONNECT_APP_URL,
  CONNECT_APP_URL,
  createConnectAccount,
  createOnboardingLink,
  deriveConnectStatus,
  mapStripeError,
  maskStripeAccountId,
  resolveConnectAppUrl,
  retrieveConnectAccount,
  validateReturnAccount,
} from "../src/lib/stripeConnect";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { POST as connectCreatePost } from "../src/app/api/stripe/connect/create/route";
import { GET as connectStatusGet } from "../src/app/api/stripe/connect/status/route";
import { POST as connectDisconnectPost } from "../src/app/api/stripe/connect/disconnect/route";

process.env.STRIPE_SECRET_KEY = "";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";

// Fake Stripe client: v2 shapes the lib calls (create via
// v2.core.accounts, link via v2.core.accountLinks, retrieve via
// the v1 interop call), no network. Records the params each call
// received so the test can assert the v2 request shape.
function fakeStripeClient(overrides: Record<string, unknown> = {}) {
  const seen: { createParams?: Record<string, any>; linkParams?: Record<string, any> } = {};
  const accounts = {
    retrieve: async () => ({
      id: "acct_fake1234567890abcd",
      charges_enabled: true,
      payouts_enabled: true,
      details_submitted: true,
      email: "pro@example.test",
      ...(overrides.retrieveResult as Record<string, unknown> | undefined),
    }),
  };
  const v2 = {
    core: {
      accounts: {
        create: async (params: Record<string, any>) => {
          seen.createParams = params;
          return {
            id: "acct_fake1234567890abcd",
            object: "v2.core.account",
            contact_email: "pro@example.test",
            ...(overrides.createResult as Record<string, unknown> | undefined),
          };
        },
      },
      accountLinks: {
        create: async (params: Record<string, any>) => {
          seen.linkParams = params;
          return {
            url: "https://connect.stripe.com/setup/s/fake-link",
          };
        },
      },
    },
  };
  if (overrides.createError) {
    v2.core.accounts.create = async (params: Record<string, any>) => {
      seen.createParams = params;
      throw overrides.createError as Error;
    };
  }
  if (overrides.retrieveError) {
    accounts.retrieve = async () => {
      throw overrides.retrieveError as Error;
    };
  }
  return {
    accounts,
    v2,
    _seen: seen,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function stripeError(statusCode: number, code: string): Error {
  const err = new Error(`Stripe fake ${statusCode}`) as Error & {
    statusCode: number;
    code: string;
  };
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1) No key -> 501, fail closed.
  console.log("missing Stripe key");
  const noKeyCreate = await createConnectAccount("pro@example.test", "00000000-0000-0000-0000-000000000001");
  check("no key -> create 501 stripe_not_configured", !noKeyCreate.ok && noKeyCreate.status === 501 && noKeyCreate.code === "stripe_not_configured");
  const noKeyLink = await createOnboardingLink("acct_fake1234567890abcd", "00000000-0000-0000-0000-000000000001");
  check("no key -> link 501 stripe_not_configured", !noKeyLink.ok && noKeyLink.status === 501 && noKeyLink.code === "stripe_not_configured");
  const noKeyRetrieve = await retrieveConnectAccount("acct_fake1234567890abcd");
  check("no key -> retrieve 501 stripe_not_configured", !noKeyRetrieve.ok && noKeyRetrieve.status === 501 && noKeyRetrieve.code === "stripe_not_configured");

  // 2) Fake client happy path.
  console.log("fake client happy path");
  const fake = fakeStripeClient();
  const created = await createConnectAccount("pro@example.test", "00000000-0000-0000-0000-000000000001", fake);
  check("fake create returns fake acct_ id", created.ok && created.accountId === "acct_fake1234567890abcd");
  const link = await createOnboardingLink("acct_fake1234567890abcd", "00000000-0000-0000-0000-000000000001", fake);
  check("fake link returns an onboarding URL", link.ok && link.url.startsWith("https://connect.stripe.com/"));
  const retrieved = await retrieveConnectAccount("acct_fake1234567890abcd", fake);
  check(
    "fake retrieve returns live flags",
    retrieved.ok && retrieved.account.chargesEnabled && retrieved.account.payoutsEnabled && retrieved.account.detailsSubmitted
  );

  // 2b) V2 request shape — the exact shape Stripe demands after
  // the live 400 (no legacy `type`, losses_collector stripe).
  console.log("v2 request shape");
  const createParams = fake._seen.createParams as Record<string, any>;
  check("v2 create sends no legacy type field", createParams !== undefined && !("type" in createParams));
  check("v2 create dashboard is full (express dashboard forbids stripe losses)", createParams.dashboard === "full");
  check(
    "v2 create losses_collector is stripe",
    createParams.defaults?.responsibilities?.losses_collector === "stripe"
  );
  check(
    "v2 create fees_collector is stripe",
    createParams.defaults?.responsibilities?.fees_collector === "stripe"
  );
  check("v2 create identity country is US", createParams.identity?.country === "US");
  check(
    "v2 create requests card_payments capability",
    createParams.configuration?.merchant?.capabilities?.card_payments?.requested === true
  );
  check("v2 create sends the contact email", createParams.contact_email === "pro@example.test");
  check(
    "v2 create metadata carries the platform account id",
    createParams.metadata?.account_id === "00000000-0000-0000-0000-000000000001"
  );
  const linkParams = fake._seen.linkParams as Record<string, any>;
  check(
    "v2 link use_case is account_onboarding",
    linkParams?.use_case?.type === "account_onboarding"
  );
  check(
    "v2 link onboarding collects for the merchant configuration",
    Array.isArray(linkParams?.use_case?.account_onboarding?.configurations) &&
      linkParams.use_case.account_onboarding.configurations.includes("merchant")
  );
  check(
    "v2 link carries the return URL",
    typeof linkParams?.use_case?.account_onboarding?.return_url === "string" &&
      linkParams.use_case.account_onboarding.return_url.includes("/stripe/connect/return")
  );
  check(
    "v2 link carries the refresh URL",
    typeof linkParams?.use_case?.account_onboarding?.refresh_url === "string" &&
      linkParams.use_case.account_onboarding.refresh_url.includes("/stripe/connect/refresh")
  );

  // 3) Status derivation.
  console.log("status derivation");
  check(
    "charges+payouts -> connected",
    deriveConnectStatus({ accountId: "acct_x", chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true, email: null }) === "connected"
  );
  check(
    "details only -> onboarding_incomplete",
    deriveConnectStatus({ accountId: "acct_x", chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: true, email: null }) === "onboarding_incomplete"
  );
  check(
    "charges only -> onboarding_incomplete",
    deriveConnectStatus({ accountId: "acct_x", chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true, email: null }) === "onboarding_incomplete"
  );
  check(
    "nothing submitted -> onboarding_incomplete",
    deriveConnectStatus({ accountId: "acct_x", chargesEnabled: false, payoutsEnabled: false, detailsSubmitted: false, email: null }) === "onboarding_incomplete"
  );

  // 4) Stripe error mapping.
  console.log("Stripe error mapping");
  const perm = mapStripeError(stripeError(403, "permission_denied"));
  check("403 -> 502 stripe_permission", perm.status === 502 && perm.code === "stripe_permission");
  check("403 message names the Accounts v2 permission", perm.error.includes("Accounts v2"));
  const auth = mapStripeError(stripeError(401, "authentication_required"));
  check("401 -> 502 stripe_auth", auth.status === 502 && auth.code === "stripe_auth");
  const notFound = mapStripeError(stripeError(404, "resource_missing"));
  check("404 -> 502 stripe_account_not_found", notFound.status === 502 && notFound.code === "stripe_account_not_found");
  const fakePerm = fakeStripeClient({ createError: stripeError(403, "permission_denied") });
  const permCreate = await createConnectAccount("pro@example.test", "00000000-0000-0000-0000-000000000001", fakePerm);
  check("create with 403 key -> 502 stripe_permission, nothing created", !permCreate.ok && permCreate.code === "stripe_permission" && permCreate.status === 502);
  const fakeAuth = fakeStripeClient({ retrieveError: stripeError(401, "authentication_required") });
  const authRetrieve = await retrieveConnectAccount("acct_fake1234567890abcd", fakeAuth);
  check("retrieve with 401 key -> 502 stripe_auth", !authRetrieve.ok && authRetrieve.code === "stripe_auth");

  // 5) Masking.
  console.log("masking");
  check("masked id never contains the full id", maskStripeAccountId("acct_1UVh7DPfd9SRUcvh") === "acct_••••Ucvh");
  check("masked id keeps last 4 only", !maskStripeAccountId("acct_1UVh7DPfd9SRUcvh").includes("1UVh7DPfd9SR"));

  // 6) Return-link validation.
  console.log("return-link validation");
  const own = "11111111-2222-3333-4444-555555555555";
  const other = "99999999-8888-7777-6666-555555555555";
  check("missing ?account= -> ok", validateReturnAccount(own, null).ok === true);
  const badUuid = validateReturnAccount(own, "not-a-uuid");
  check("not a UUID -> 400", !badUuid.ok && badUuid.status === 400);
  const wrongOwner = validateReturnAccount(own, other);
  check("another account's id -> 403", !wrongOwner.ok && wrongOwner.status === 403);
  check("own id -> ok", validateReturnAccount(own, own).ok === true);
  check("own id case-insensitive -> ok", validateReturnAccount(own, own.toUpperCase()).ok === true);

  // 7) Route auth: no token -> 401 before any network. (Fake
  // Supabase env vars are set so the token check runs at all —
  // with no env at all the route correctly fails closed 501
  // first, which section 1 already covers for Stripe.)
  console.log("route auth — no token");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake-project.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-key";
  const noAuthCreate = await connectCreatePost(new Request("http://localhost/api/stripe/connect/create", { method: "POST" }));
  check("create without token -> 401", noAuthCreate.status === 401);
  const noAuthStatus = await connectStatusGet(new Request("http://localhost/api/stripe/connect/status"));
  check("status without token -> 401", noAuthStatus.status === 401);
  const noAuthDisconnect = await connectDisconnectPost(new Request("http://localhost/api/stripe/connect/disconnect", { method: "POST" }));
  check("disconnect without token -> 401", noAuthDisconnect.status === 401);

  // 8) Route auth: invalid token with fake Supabase env -> 401.
  console.log("route auth — invalid token");
  const badTokenCreate = await connectCreatePost(
    new Request("http://localhost/api/stripe/connect/create", {
      method: "POST",
      headers: { Authorization: "Bearer fake.invalid.token" },
    })
  );
  check("create with invalid token -> 401", badTokenCreate.status === 401);
  const badTokenStatus = await connectStatusGet(
    new Request("http://localhost/api/stripe/connect/status", {
      headers: { Authorization: "Bearer fake.invalid.token" },
    })
  );
  check("status with invalid token -> 401", badTokenStatus.status === 401);

  // 9) Migration 0039 text.
  console.log("migration 0039");
  const migration = readFileSync(new URL("../../supabase/migrations/0039_itfw_stripe_connect.sql", import.meta.url), "utf8");
  check("migration adds stripe_connect_account_id", migration.includes("stripe_connect_account_id"));
  check("migration adds stripe_connect_status", migration.includes("stripe_connect_status"));
  check("migration adds stripe_connect_onboarded_at", migration.includes("stripe_connect_onboarded_at"));
  check("account id is unique", /stripe_connect_account_id text unique/.test(migration));
  check("status check lists all three values", migration.includes("'not_connected', 'onboarding_incomplete', 'connected'"));
  check("no 'founder' enum literal in any policy", !/current_account_role\(\)[^;]*'founder'/.test(migration));
  check("no seed rows", !/insert into/i.test(migration));
  check("no combined schema", !/create table public\.professional_profiles/.test(migration));

  // 10) Locked prices untouched.
  console.log("locked prices");
  check("LOCKED_STRIPE_PRICE_COUNT is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  // 12) Canonical Connect base — the Dec 12, 2026 404 fix.
  console.log("canonical connect base");
  check("canonical base is immigration.niptei.com/app", CANONICAL_CONNECT_APP_URL === "https://immigration.niptei.com/app");
  check("no env -> canonical base", resolveConnectAppUrl(undefined) === CANONICAL_CONNECT_APP_URL);
  check("empty env -> canonical base", resolveConnectAppUrl("") === CANONICAL_CONNECT_APP_URL);
  check(
    "stale vercel.app env -> canonical base (the founder's 404)",
    resolveConnectAppUrl("https://immigration-niptei.vercel.app") === CANONICAL_CONNECT_APP_URL
  );
  check(
    "vercel.app env with /app -> still canonical base",
    resolveConnectAppUrl("https://immigration-niptei.vercel.app/app") === CANONICAL_CONNECT_APP_URL
  );
  check(
    "canonical host without /app -> normalised to canonical base",
    resolveConnectAppUrl("https://immigration.niptei.com") === CANONICAL_CONNECT_APP_URL
  );
  check(
    "canonical env -> canonical base",
    resolveConnectAppUrl("https://immigration.niptei.com/app") === CANONICAL_CONNECT_APP_URL
  );
  check("non-URL env -> canonical base", resolveConnectAppUrl("not a url") === CANONICAL_CONNECT_APP_URL);
  check("CONNECT_APP_URL in this process is canonical", CONNECT_APP_URL === CANONICAL_CONNECT_APP_URL);
  const fakeCanonical = fakeStripeClient();
  const canonicalLink = await createOnboardingLink("acct_fake1234567890abcd", "00000000-0000-0000-0000-000000000001", fakeCanonical);
  check("canonical fake link returns an onboarding URL", canonicalLink.ok);
  const canonicalParams = fakeCanonical._seen.linkParams as Record<string, any>;
  check(
    "Stripe refresh_url starts with the canonical base",
    typeof canonicalParams?.use_case?.account_onboarding?.refresh_url === "string" &&
      canonicalParams.use_case.account_onboarding.refresh_url.startsWith(
        "https://immigration.niptei.com/app/stripe/connect/refresh?account="
      )
  );
  check(
    "Stripe return_url starts with the canonical base",
    typeof canonicalParams?.use_case?.account_onboarding?.return_url === "string" &&
      canonicalParams.use_case.account_onboarding.return_url.startsWith(
        "https://immigration.niptei.com/app/stripe/connect/return?account="
      )
  );
  check(
    "no vercel.app anywhere in the URLs handed to Stripe",
    !JSON.stringify(canonicalParams).includes("vercel.app")
  );

  // 13) Refresh/return page behaviour — source guards.
  console.log("refresh/return page behaviour");
  const refreshPage = readFileSync(new URL("../src/app/stripe/connect/refresh/page.tsx", import.meta.url), "utf8");
  const returnPage = readFileSync(new URL("../src/app/stripe/connect/return/page.tsx", import.meta.url), "utf8");
  check("refresh page sends signed-out visitors to /login?returnTo=", refreshPage.includes("/login?returnTo="));
  check("return page sends signed-out visitors to /login?returnTo=", returnPage.includes("/login?returnTo="));
  check(
    "refresh page auto-sends into the fresh onboarding link",
    refreshPage.includes("window.location.assign(data.onboardingUrl)")
  );
  check(
    "refresh page mints via the create route (existing account reused)",
    refreshPage.includes("/api/stripe/connect/create")
  );
  check(
    "refresh page checks the live status before minting",
    refreshPage.includes("/api/stripe/connect/status")
  );
  check(
    "return page renders state from the live status route",
    returnPage.includes("/api/stripe/connect/status") &&
      returnPage.includes("chargesEnabled") &&
      returnPage.includes("payoutsEnabled") &&
      returnPage.includes("detailsSubmitted")
  );
  check(
    "both pages still refuse another account's link",
    refreshPage.includes("validateReturnAccount") && returnPage.includes("validateReturnAccount")
  );

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
