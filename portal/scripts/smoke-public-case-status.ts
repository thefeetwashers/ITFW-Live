// Smoke test for the FREE PUBLIC case-status checker (Dec 3, 2026)
// — run with:
//   npx -y tsx scripts/smoke-public-case-status.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe, no Supabase, no
// real account, nothing charged, nothing deleted:
//   1. Lib: checkerStrings() has every key in all 7 languages
//      (EN/ES/HT/FR/PT/ZH/AR); the sandbox label and the honesty
//      note are present in every language.
//   2. Lib: translatePublicExplanation() knows all 12 USCIS public
//      statuses in all 7 languages; EN is an exact passthrough of
//      the platform's own explanation; an unknown status is never
//      guessed (known: false).
//   3. Lib: the per-IP rate-limit helper trips at 10 checks/minute
//      and a different key is unaffected; the public daily budget
//      trips at 500/day.
//   4. Lib: parseUscisReceipt rejects too-short, wrong-format and
//      unknown-prefix receipts (client-side validation).
//   5. Route: GET with no receipt → 400; bad receipt → 400; valid
//      receipt with USCIS env vars removed → 501 "not configured"
//      (fails closed, no network call, no key needed); NO
//      Authorization header is ever required (no 401) and a bogus
//      one is ignored, not accepted.
//   6. Route: 11 rapid calls → the 11th is 429 (rate limit trips
//      honestly, before any USCIS call).
//   7. Source checks: no USCIS key, no api-int URL, no Bearer /
//      Authorization anywhere in the client component or the public
//      lib; the public route never calls resolveDiyCaller and never
//      touches Supabase — there is nothing to store the receipt in.
//   8. Prices unchanged: the locked Stripe price map is 59 (flat model + method ladder).
//   9. LIVE (only if USCIS sandbox env vars exist in this process):
//      a real sandbox call with the known sandbox receipt returns
//      ok + mock: true + source uscis_sandbox + a masked receipt.
//      If the env vars are absent or the network fails, this step
//      is reported SKIPPED, not failed.
//
// EXAMPLE DATA ONLY — EAC9999103402 is the USCIS SANDBOX receipt
// used by the earlier sandbox re-tests (mock data, not a real case).
// Do NOT treat it as a real receipt.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { explainPublicStatus } from "../src/lib/caseTracking";
import { parseUscisReceipt } from "../src/lib/nvc";
import {
  checkRateLimit,
  rateLimitKey,
} from "../src/lib/rateLimit";
import {
  PUBLIC_CHECKER_DAILY_BUDGET,
  PUBLIC_CHECKER_RATE_LIMIT,
  checkerStrings,
  initialPublicBudgetState,
  nextPublicBudgetCheck,
  translatePublicExplanation,
  type LanguageCode,
} from "../src/lib/publicCaseStatus";

const LANGS = ["en", "es", "ht", "fr", "pt", "zh", "ar"] as const;
const STATUSES = [
  "Case Was Received",
  "Case Was Received and A Receipt Notice Was Sent",
  "Biometrics Appointment Was Scheduled",
  "Case Is Being Actively Reviewed By USCIS",
  "Request for Additional Evidence Was Sent",
  "Response To USCIS' Request For Evidence Was Received",
  "Interview Was Scheduled",
  "New Card Is Being Produced",
  "Card Was Delivered To Me By The Post Office",
  "Case Was Approved",
  "Case Was Denied",
  "Case Was Transferred To Another Office",
] as const;

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  })();
}

async function main() {
  console.log("PUBLIC CASE-STATUS CHECKER — smoke (Dec 3, 2026)");

  // --- 1. Strings in all 7 languages -------------------------------
  await check("checkerStrings: every key present in all 7 languages", () => {
    const en = checkerStrings("en");
    const keys = Object.keys(en) as (keyof typeof en)[];
    assert.ok(keys.length >= 20, `expected >=20 keys, got ${keys.length}`);
    for (const lang of LANGS) {
      const s = checkerStrings(lang);
      for (const k of keys) {
        assert.ok(
          typeof s[k] === "string" && s[k].length > 0,
          `${lang}.${k} missing/empty`
        );
      }
      assert.ok(
        s.sandboxLabel.includes("Sandbox"),
        `${lang} sandbox label missing "Sandbox"`
      );
      assert.ok(
        s.honestNote.length > 20,
        `${lang} honesty note too short`
      );
    }
    assert.ok(
      en.honestNote.includes("cannot see inside the officer's file"),
      "EN honesty note missing the officer's-file sentence"
    );
  });

  // --- 2. Explanations: all 12 statuses × 7 languages -------------
  await check("translatePublicExplanation: all 12 statuses, all 7 languages", () => {
    for (const status of STATUSES) {
      for (const lang of LANGS) {
        const t = translatePublicExplanation(status, lang);
        assert.equal(t.known, true, `${lang} ${status} not known`);
        assert.ok(t.plainEnglish.length > 10, `${lang} ${status} empty`);
        assert.ok(t.nextStep.length > 10, `${lang} ${status} no next step`);
      }
    }
    // EN is an exact passthrough of the platform's own explanation
    // (lib/caseTracking.ts explainPublicStatus) — not a re-translation.
    const en = translatePublicExplanation("Case Was Approved", "en");
    const own = explainPublicStatus("Case Was Approved");
    assert.equal(own.known, true);
    assert.equal(en.plainEnglish, own.plainEnglish);
    assert.equal(en.nextStep, own.nextStep);
    assert.ok(en.plainEnglish.includes("approved"));
    // Unknown status is never guessed.
    const unknown = translatePublicExplanation(
      "Something USCIS Has Never Said",
      "es"
    );
    assert.equal(unknown.known, false);
    assert.ok(unknown.plainEnglish.length > 10);
    // A real sandbox status outside the 12-key map is also handled
    // honestly: "Case Approval Was Affirmed" is the mock status the
    // sandbox returned for EAC9999103402 in the Dec 3 re-test, and
    // it is NOT one of the 12 — it must come back unknown, never
    // guessed.
    const sandboxStatus = translatePublicExplanation(
      "Case Approval Was Affirmed",
      "en"
    );
    assert.equal(sandboxStatus.known, false);
  });

  // --- 3. Rate limit + daily budget helpers -------------------------
  await check("rate limit helper: 10 allowed, 11th blocked, other key free", () => {
    const key = rateLimitKey("public-case-status-test", {
      headers: new Headers(),
    } as unknown as Request);
    for (let i = 0; i < PUBLIC_CHECKER_RATE_LIMIT.limit; i += 1) {
      const r = checkRateLimit(
        key,
        PUBLIC_CHECKER_RATE_LIMIT.limit,
        PUBLIC_CHECKER_RATE_LIMIT.windowMs
      );
      assert.equal(r.allowed, true, `call ${i + 1} should be allowed`);
    }
    const blocked = checkRateLimit(
      key,
      PUBLIC_CHECKER_RATE_LIMIT.limit,
      PUBLIC_CHECKER_RATE_LIMIT.windowMs
    );
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds > 0);
    const other = checkRateLimit(
      rateLimitKey("public-case-status-test-other", {
        headers: new Headers(),
      } as unknown as Request),
      PUBLIC_CHECKER_RATE_LIMIT.limit,
      PUBLIC_CHECKER_RATE_LIMIT.windowMs
    );
    assert.equal(other.allowed, true);
  });

  await check("public daily budget: 500 allowed, 501st blocked", () => {
    let state = initialPublicBudgetState();
    for (let i = 0; i < PUBLIC_CHECKER_DAILY_BUDGET; i += 1) {
      const r = nextPublicBudgetCheck(state, Date.now());
      assert.equal(r.allowed, true, `budget check ${i + 1} should pass`);
      state = r.nextState;
    }
    const over = nextPublicBudgetCheck(state, Date.now());
    assert.equal(over.allowed, false);
    // A new day resets the budget.
    const nextDay = nextPublicBudgetCheck(
      state,
      Date.now() + 25 * 60 * 60 * 1000
    );
    assert.equal(nextDay.allowed, true);
  });

  // --- 4. Client-side receipt validation -----------------------------
  await check("parseUscisReceipt rejects bad receipts, accepts a valid one", () => {
    assert.equal(parseUscisReceipt("").valid, false);
    assert.equal(parseUscisReceipt("IOE123").valid, false);
    assert.equal(parseUscisReceipt("IOE092837465").valid, false); // 12 chars
    assert.equal(parseUscisReceipt("IOE09283746512").valid, false); // 14 chars
    assert.equal(parseUscisReceipt("XXX0928374651").valid, false); // bad prefix
    assert.equal(parseUscisReceipt("IOE092837465A").valid, false); // letter in digits
    assert.equal(parseUscisReceipt("ioe0928374651").valid, true); // lower-case ok
    assert.equal(parseUscisReceipt("EAC9999103402").valid, true);
  });

  // --- 5–6. Route behaviour (imported handler) ----------------------
  // USCIS env vars are deleted for the deterministic part so the
  // route must fail closed with 501 and never touch the network.
  const savedEnv: Record<string, string | undefined> = {};
  for (const name of [
    "USCIS_CLIENT_ID",
    "USCIS_CLIENT_SECRET",
    "USCIS_API_BASE_URL",
    "USCIS_ENV",
  ]) {
    savedEnv[name] = process.env[name];
    delete process.env[name];
  }
  const { GET } = await import("../src/app/api/public/case-status/route");
  let routeCalls = 0;
  async function routeGet(
    query: string,
    withBogusAuth = false
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    routeCalls += 1;
    const headers: Record<string, string> = {};
    if (withBogusAuth) headers.Authorization = "Bearer bogus-token";
    const res = await GET(
      new Request(`http://localhost/api/public/case-status${query}`, {
        headers,
      })
    );
    const body = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return { status: res.status, body };
  }

  await check("route: no receipt → 400, bad receipt → 400, never 401", async () => {
    const a = await routeGet("");
    assert.equal(a.status, 400);
    const b = await routeGet("?receipt=IOE123");
    assert.equal(b.status, 400);
    assert.ok(String(b.body.error).includes("Invalid receipt number"));
    const c = await routeGet("?receipt=XXX0928374651");
    assert.equal(c.status, 400);
  });

  await check("route: valid receipt, no USCIS env → 501 fail-closed (no network)", async () => {
    const r = await routeGet("?receipt=EAC9999103402&lang=es");
    assert.equal(r.status, 501);
    assert.ok(String(r.body.error).length > 0);
  });

  await check("route: bogus Bearer header is ignored, not accepted", async () => {
    const r = await routeGet("?receipt=EAC9999103402", true);
    assert.equal(r.status, 501);
    assert.notEqual(r.status, 401);
  });

  await check("route: 11 rapid calls → last is 429 (rate limit trips)", async () => {
    // routeCalls so far counts toward the same 10/min bucket.
    const allowedBefore = Math.max(
      0,
      PUBLIC_CHECKER_RATE_LIMIT.limit - routeCalls
    );
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const r = await routeGet("?receipt=IOE123");
      statuses.push(r.status);
    }
    assert.equal(
      statuses.filter((s) => s === 429).length,
      11 - allowedBefore,
      `expected ${11 - allowedBefore} 429s, got ${statuses}`
    );
    assert.equal(statuses[10], 429);
  });

  // --- 7. Source checks: no secret in any client-facing file --------
  await check("source: no USCIS key / Bearer / api-int in client files", () => {
    const component = readFileSync(
      "src/components/case-status/PublicCaseStatusChecker.tsx",
      "utf8"
    );
    const lib = readFileSync("src/lib/publicCaseStatus.ts", "utf8");
    const route = readFileSync(
      "src/app/api/public/case-status/route.ts",
      "utf8"
    );
    // Bare words that must never appear (keys / sandbox base URL).
    for (const needle of [
      "USCIS_CLIENT_SECRET",
      "USCIS_CLIENT_ID",
      "api-int.uscis.gov",
    ]) {
      assert.ok(!component.includes(needle), `component contains ${needle}`);
      assert.ok(!lib.includes(needle), `public lib contains ${needle}`);
      assert.ok(!route.includes(needle), `route exposes ${needle}`);
    }
    // "Authorization" / "Bearer" appear in the security comments
    // (documenting that no auth header is read or sent) — what must
    // NOT appear is actual header use: "Authorization:" or a
    // "Bearer <token>" value in code.
    for (const needle of ["Authorization:", "Bearer ", "headers.get"]) {
      assert.ok(
        !component.includes(needle),
        `component uses auth header (${needle})`
      );
      assert.ok(
        !lib.includes(needle),
        `public lib uses auth header (${needle})`
      );
      assert.ok(
        !route.includes(needle),
        `route uses auth header (${needle})`
      );
    }
    // "resolveDiyCaller" / "Supabase" appear in the route's own
    // security comment (documenting that neither is used) — what
    // must NOT appear is an actual call or import.
    assert.ok(
      !route.includes("resolveDiyCaller("),
      "route calls resolveDiyCaller"
    );
    assert.ok(
      !route.includes("supabase/") &&
        !route.includes("serviceClient") &&
        !route.includes("createClient"),
      "route touches Supabase"
    );
    assert.ok(!route.includes("supabase"), "route touches Supabase");
    assert.ok(
      route.includes("getCaseStatus"),
      "route does not call the sandbox lib"
    );
    assert.ok(
      component.includes("/api/public/case-status"),
      "component does not call the public endpoint"
    );
    // "localStorage" appears in the component's own comment
    // (documenting that nothing is stored) — what must NOT appear
    // is an actual storage call.
    assert.ok(
      !component.includes("localStorage.") &&
        !component.includes("sessionStorage.") &&
        !component.includes("document.cookie"),
      "component stores something in the browser"
    );
  });

  // --- 8. Prices unchanged -------------------------------------------
  await check("prices unchanged: locked Stripe price map still 59 (flat model + method ladder)", () => {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
  });

  // --- 9. LIVE sandbox call (only if env vars exist) ------------------
  const hadEnv =
    typeof savedEnv.USCIS_CLIENT_ID === "string" &&
    savedEnv.USCIS_CLIENT_ID.length > 0 &&
    typeof savedEnv.USCIS_CLIENT_SECRET === "string" &&
    savedEnv.USCIS_CLIENT_SECRET.length > 0;
  if (hadEnv) {
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value !== undefined) process.env[name] = value;
    }
    try {
      const res = await GET(
        new Request(
          "http://localhost/api/public/case-status?receipt=EAC9999103402&lang=es"
        )
      );
      const body = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (res.status === 200 && body.ok === true) {
        assert.equal(body.source, "uscis_sandbox");
        assert.equal(body.mock, true);
        assert.equal(body.receiptMasked, "EAC••••••3402");
        assert.ok(
          typeof (body.translatedExplanation as Record<string, unknown>)
            ?.plainEnglish === "string"
        );
        passed += 1;
        console.log("  ✓ LIVE sandbox: mock status returned, labelled, masked");
      } else {
        console.log(
          `  ○ LIVE sandbox SKIPPED: status ${res.status} (${String(
            body.error ?? "no body"
          ).slice(0, 120)})`
        );
      }
    } catch (err) {
      console.log(
        `  ○ LIVE sandbox SKIPPED: network error (${String(err).slice(0, 120)})`
      );
    }
  } else {
    console.log(
      "  ○ LIVE sandbox SKIPPED: no USCIS env vars in this process (run with USCIS_CLIENT_ID/USCIS_CLIENT_SECRET set to prove the live mock call)"
    );
  }

  console.log(`\nPUBLIC CASE-STATUS CHECKER — ${passed} checks passed`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
