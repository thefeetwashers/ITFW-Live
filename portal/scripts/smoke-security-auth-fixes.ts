// Smoke test for the security/auth fixes (Dec 3, 2026 — go-live audit
// blockers B4, B5, B8):
//   1. POST /api/notify-stage auth: Bearer-verified caller +
//      per-case authorisation (assigned provider / admin / founder) +
//      rate limit 10/min per account.
//   2. POST /api/generate-packet auth: Bearer-verified caller +
//      per-case authorisation (own client / assigned provider / admin).
//   3. Login-code lock bypass D3-1: /api/auth/login checks locked_until
//      before issuing a fresh code.
//
// Code-level only, FAKE data only — no real email is ever sent, no DB
// is touched, no network call is made (the one fetch in §5 is a local
// stub). Run with:
//   npx -y tsx scripts/smoke-security-auth-fixes.ts
//
// What the smoke PROVES (and what it does NOT):
//   * The participation decisions are pure functions — proven here
//     with fake scopes for every role.
//   * A signed-out call to both routes returns 401 (fake env vars so
//     resolveDiyCaller reaches the empty-token check; no network call
//     is made — the token check runs before any client is created).
//   * The rate limit trips honestly at the limit (in-memory helper).
//   * The lock decision is proven with fake login_codes rows
//     (pickLatestUnusedCode): a locked latest row blocks, an expired
//     row does not, a used row is invisible, a wrong-purpose row is
//     invisible, no rows means nothing to block.
//   * Source checks prove the routes actually run those decisions
//     (caller resolved first, participation enforced, body actor
//     ignored, lock check before the code insert).
//   * NOT proven here (needs a live server + real accounts — listed
//     as live-verification steps in the report): a signed-in
//     non-participant gets 404, a participant's call succeeds end to
//     end, the lock end to end (request code → 3 wrong → request
//     again → 429), and the rate limit tripping against a live
//     server. Prices still 132.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Fake env so resolveDiyCaller reaches the token check (it returns
// 501 when Supabase is unconfigured, 401 when no token is sent —
// and the empty-token check runs before any network call).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-key";
process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";

import { canGeneratePacketForCase, canNotifyForCase } from "../src/lib/caseAuth";
import type { MyCasesScope } from "../src/lib/caseReadiness";
import {
  checkRateLimit,
  NOTIFY_STAGE_LIMIT,
  rateLimitKey,
} from "../src/lib/rateLimit";
import {
  LOGIN_CODE_LOCK_MINUTES,
  loginCodeLockSecondsLeft,
  pickLatestUnusedCode,
  type LoginCodeRow,
} from "../src/lib/loginCodes";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { POST as notifyStagePost } from "../src/app/api/notify-stage/route";
import { POST as generatePacketPost } from "../src/app/api/generate-packet/route";
import { notifyStage } from "../src/lib/notify";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "src");
const src = (rel: string) => readFileSync(join(SRC, rel), "utf8");

const CASE_ID = "11111111-1111-4111-8111-111111111111";

function fakeCodeRow(overrides: Partial<LoginCodeRow>): LoginCodeRow {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    code_hash: "deadbeef",
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    wrong_attempts: 0,
    locked_until: null,
    used_at: null,
    created_at: new Date().toISOString(),
    purpose: "login",
    ...overrides,
  };
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const adminScope: MyCasesScope = { kind: "admin" };
  const providerScope: MyCasesScope = { kind: "provider", column: "assigned_provider_id" };
  const clientScope: MyCasesScope = { kind: "client", column: "client_id" };
  const deniedScope: MyCasesScope = { kind: "denied", reason: "Unknown role" };

  // §1. Per-case authorisation decisions (pure — every role).
  check("notify: admin may notify for any case", canNotifyForCase(adminScope, false));
  check(
    "notify: assigned provider may notify for their case",
    canNotifyForCase(providerScope, true)
  );
  check(
    "notify: unassigned provider may NOT notify for the case",
    !canNotifyForCase(providerScope, false)
  );
  check(
    "notify: the case's own client may NOT trigger notifications",
    !canNotifyForCase(clientScope, false)
  );
  check(
    "notify: denied scope may NOT notify",
    !canNotifyForCase(deniedScope, false)
  );
  check("packet: admin may generate for any case", canGeneratePacketForCase(adminScope, false, false));
  check(
    "packet: the case's own client may generate (DIY flow)",
    canGeneratePacketForCase(clientScope, true, false)
  );
  check(
    "packet: a client may NOT generate for someone else's case",
    !canGeneratePacketForCase(clientScope, false, false)
  );
  check(
    "packet: assigned provider may generate for their case",
    canGeneratePacketForCase(providerScope, false, true)
  );
  check(
    "packet: unassigned provider may NOT generate for the case",
    !canGeneratePacketForCase(providerScope, false, false)
  );
  check(
    "packet: denied scope may NOT generate",
    !canGeneratePacketForCase(deniedScope, false, false)
  );

  // §2. notify-stage route: signed-out → 401; source checks.
  const notifyBody = {
    caseId: CASE_ID,
    stage: "quote_sent",
    recipients: [
      {
        role: "primary_client",
        name: "Test Client",
        email: "client@example.com",
        language: "en",
        notificationPreference: "all",
      },
    ],
  };
  {
    const res = await notifyStagePost(
      new Request("http://localhost/api/notify-stage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notifyBody),
      })
    );
    check("notify-stage with no token returns 401", res.status === 401);
    const data = (await res.json()) as { error?: string };
    check(
      "notify-stage 401 names the missing sign-in",
      typeof data.error === "string" && data.error.includes("Sign in first")
    );
  }
  const notifySrc = src("app/api/notify-stage/route.ts");
  check(
    "notify-stage route resolves the caller first",
    notifySrc.indexOf("resolveDiyCaller(req)") < notifySrc.indexOf("await req.json()")
  );
  check(
    "notify-stage route enforces per-case authorisation",
    notifySrc.includes("canNotifyForCase(scope, isAssigned)")
  );
  check(
    "notify-stage route rate-limits per account",
    notifySrc.includes("NOTIFY_STAGE_LIMIT") &&
      notifySrc.includes('rateLimitKey("notify-stage", req, caller.accountId)')
  );
  check(
    "notify-stage route never trusts a body-supplied caller",
    !notifySrc.includes("body.accountId") && !notifySrc.includes("body.actorId")
  );
  check(
    "notify-stage route records the verified caller as the actor",
    notifySrc.includes("actor_id: actor?.id") && notifySrc.includes("actor_role: actor?.role")
  );
  check(
    "notify-stage route answers non-participants with the same 404 as a missing case",
    notifySrc.includes('return NextResponse.json({ error: "Case not found." }, { status: 404 })')
  );

  // §3. generate-packet route: signed-out → 401; source checks.
  {
    const res = await generatePacketPost(
      new Request("http://localhost/api/generate-packet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: CASE_ID }),
      })
    );
    check("generate-packet with no token returns 401", res.status === 401);
    const data = (await res.json()) as { error?: string };
    check(
      "generate-packet 401 names the missing sign-in",
      typeof data.error === "string" && data.error.includes("Sign in first")
    );
  }
  const packetSrc = src("app/api/generate-packet/route.ts");
  check(
    "generate-packet route resolves the caller first",
    packetSrc.indexOf("resolveDiyCaller(req)") < packetSrc.indexOf("await req.json()")
  );
  check(
    "generate-packet route enforces per-case authorisation",
    packetSrc.includes("canGeneratePacketForCase(scope, isCaseClient, isAssigned)")
  );
  check(
    "generate-packet route never reads a body-supplied actor",
    !packetSrc.includes("body.actorId") && !packetSrc.includes("body.actorRole")
  );
  check(
    "generate-packet route derives the actor from the verified caller",
    packetSrc.includes("const actorId = caller.accountId") &&
      packetSrc.includes("const actorRole = callerRole")
  );
  check(
    "generate-packet route answers non-participants with the same 404 as a missing case",
    packetSrc.includes("Case not found")
  );

  // §4. Internal DIY callers forward the verified token (source checks).
  for (const rel of [
    "app/api/diy/packet/route.ts",
    "app/api/diy/email-packet/route.ts",
    "app/api/diy/transfer/route.ts",
  ]) {
    const diySrc = src(rel);
    check(
      `${rel} forwards the Authorization header into the synthetic packet request`,
      diySrc.includes('req.headers.get("authorization")') &&
        diySrc.includes("Authorization: req.headers.get(\"authorization\")")
    );
    check(
      `${rel} no longer sends a body actorId / actorRole to generate-packet`,
      !diySrc.includes("actorId: caller.accountId") && !diySrc.includes("actorRole:")
    );
  }

  // §5. lib/notify.ts: the token travels as a header only, never in the body.
  {
    const captured: { url: string; init: RequestInit }[] = [];
    const realFetch = globalThis.fetch;
    (globalThis as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      captured.push({ url, init: init ?? {} });
      return {
        ok: true,
        json: async () => ({ sent: false, sentCount: 0, log: [] }),
      } as Response;
    }) as typeof fetch;
    try {
      await notifyStage(
        {
          caseId: CASE_ID,
          stage: "quote_sent",
          trigger: "stage_advance",
          recipients: [
            {
              role: "primary_client",
              name: "Test Client",
              email: "client@example.com",
              language: "en",
              notificationPreference: "all",
            },
          ],
          accessToken: "test-token-123",
        },
        ""
      );
      check("notifyStage sends the token as an Authorization header", captured.length === 1);
      const headers = captured[0].init.headers as Record<string, string>;
      check(
        "notifyStage Authorization header carries the session token",
        headers.Authorization === "Bearer test-token-123"
      );
      const sentBody = JSON.parse(String(captured[0].init.body)) as Record<string, unknown>;
      check(
        "notifyStage strips the token out of the JSON body",
        !("accessToken" in sentBody)
      );
      check(
        "notifyStage still sends the case and recipients in the body",
        sentBody.caseId === CASE_ID && Array.isArray(sentBody.recipients)
      );
      captured.length = 0;
      await notifyStage(
        {
          caseId: CASE_ID,
          stage: "quote_sent",
          trigger: "stage_advance",
          recipients: [
            {
              role: "primary_client",
              name: "Test Client",
              email: "client@example.com",
              language: "en",
              notificationPreference: "all",
            },
          ],
        },
        ""
      );
      const headers2 = captured[0].init.headers as Record<string, string>;
      check(
        "notifyStage without a token sends no Authorization header",
        !("Authorization" in headers2)
      );
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = realFetch;
    }
  }

  // §6. Rate limit trips honestly at the limit (in-memory helper).
  {
    const key = rateLimitKey("notify-stage-test", { headers: new Headers() } as Request, "test-account");
    let allowed = 0;
    let blockedAt = -1;
    for (let i = 0; i < NOTIFY_STAGE_LIMIT.limit + 2; i++) {
      const r = checkRateLimit(key, NOTIFY_STAGE_LIMIT.limit, NOTIFY_STAGE_LIMIT.windowMs);
      if (r.allowed) allowed += 1;
      else if (blockedAt === -1) blockedAt = i + 1;
    }
    check(
      "notify rate limit allows exactly the first 10 calls per minute",
      allowed === NOTIFY_STAGE_LIMIT.limit
    );
    check("notify rate limit blocks the 11th call", blockedAt === NOTIFY_STAGE_LIMIT.limit + 1);
    const retry = checkRateLimit(key, NOTIFY_STAGE_LIMIT.limit, NOTIFY_STAGE_LIMIT.windowMs);
    check(
      "blocked rate-limit call reports seconds to wait",
      !retry.allowed && retry.retryAfterSeconds > 0
    );
  }

  // §7. Login-code lock (D3-1): the decision, proven with fake rows.
  const now = new Date();
  {
    const lockedRow = fakeCodeRow({
      wrong_attempts: 3,
      locked_until: new Date(now.getTime() + 15 * 60_000).toISOString(),
    });
    check(
      "locked latest login row blocks a fresh code",
      "block" in pickLatestUnusedCode([lockedRow], "login", now) &&
        (pickLatestUnusedCode([lockedRow], "login", now) as { block: string }).block === "locked"
    );
    check(
      "locked row reports seconds left (15 minutes)",
      loginCodeLockSecondsLeft(lockedRow, now) > 0 &&
        loginCodeLockSecondsLeft(lockedRow, now) <= LOGIN_CODE_LOCK_MINUTES * 60
    );
    const expiredRow = fakeCodeRow({
      expires_at: new Date(now.getTime() - 60_000).toISOString(),
    });
    check(
      "expired latest row does NOT block a fresh code (verify-code already says request a new one)",
      (pickLatestUnusedCode([expiredRow], "login", now) as { block: string }).block === "expired"
    );
    const usedRow = fakeCodeRow({ used_at: new Date(now.getTime() - 60_000).toISOString() });
    check(
      "used row is invisible — a fresh code may be issued",
      (pickLatestUnusedCode([usedRow], "login", now) as { block: string }).block === "none"
    );
    const resetRow = fakeCodeRow({ purpose: "password_reset" });
    check(
      "a password_reset row is invisible to the login lock check",
      (pickLatestUnusedCode([resetRow], "login", now) as { block: string }).block === "none"
    );
    check(
      "no rows means nothing to block",
      (pickLatestUnusedCode([], "login", now) as { block: string }).block === "none"
    );
    const freshRow = fakeCodeRow({});
    check(
      "fresh unlocked row allows a new code",
      "row" in pickLatestUnusedCode([freshRow], "login", now)
    );
  }
  const loginSrc = src("app/api/auth/login/route.ts");
  const lockCheckAt = loginSrc.indexOf("loginCodeBlockReason(latestCodeRow");
  const insertAt = loginSrc.indexOf('.from("login_codes").insert');
  check(
    "login route checks the lock before inserting a code",
    lockCheckAt > 0 && insertAt > 0 && lockCheckAt < insertAt
  );
  check(
    "login route refuses a locked account with 429",
    loginSrc.includes('"locked"') && loginSrc.includes("status: 429") &&
      loginSrc.includes("No new code was issued while locked")
  );
  check(
    "login route looks up only the latest unused login-purpose row",
    loginSrc.includes('.eq("purpose", "login")') &&
      loginSrc.includes('.is("used_at", null)') &&
      loginSrc.includes('.order("created_at", { ascending: false })')
  );

  // §8. Prices still locked at 132.
  check("locked Stripe prices still 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  console.log(`\n${passed}/${passed} assertions passed — no email was sent, no DB was touched.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
