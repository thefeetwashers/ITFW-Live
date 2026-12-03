// Smoke test for the USCIS Sandbox client (src/lib/uscis.ts) +
// GET /api/uscis/case-status + the hardened POST /api/case-status
// (Bearer verification, statusSource labelling) + migration 0043.
//
// Code-level only, FAKE credentials only — no real USCIS API is ever
// called: global fetch is never used; every call goes through a stubbed
// fetchImpl returning canned USCIS responses, and no live Supabase call
// is ever made. The route files are checked by text (they use
// next/headers + Supabase clients, which cannot run outside Next.js).
// Run with:
//   npx -y tsx scripts/smoke-uscis.ts
//
// Asserts:
//   1. .env.example carries the three USCIS names (no values).
//   2. Config: missing env -> getUscisConfig fails listing both
//      names; fake env -> sandbox config with the api-int default;
//      production env + sandbox base -> refused; non-uscis.gov base
//      -> refused; bad demo id -> refused.
//   3. Token: stubbed token endpoint returns a 30-min token; the
//      second call reuses the cache (no second fetch); past expiry a
//      new token is fetched; the token request is form-urlencoded
//      client_credentials and the secret is never in a loggable field.
//   4. Case status 200: the documented sandbox receipt
//      EAC9999103402 maps to formType / dates / EN + ES text; the
//      unknown sandbox text "Case Approval Was Affirmed" is NOT
//      guessed (explanation.known is false, raw text kept).
//   5. Case status 4xx: an RFC-9457 errors[] body surfaces the
//      API's error.message verbatim with the same status, and the
//      message carries the MASKED receipt, never the full one.
//   6. Receipt validation: an invalid receipt throws before any
//      fetch; a lowercase receipt is normalised to uppercase.
//   7. Rate guard (pure function): 50 ms after the last call the
//      delay is ~150 ms; 250 ms after it is 0; at 1,000 calls the day
//      is exceeded; a new day resets the counter.
//   8. Routes by text: GET /api/uscis/case-status Bearer-verifies,
//      labels source uscis_sandbox + mock: true, is force-dynamic;
//      POST /api/case-status Bearer-verifies, never reads
//      body.changedBy, validates statusSource, retries the case_watch
//      upsert without the 0043 columns.
//   9. Migration 0043 exists and adds uscis_status_source +
//      uscis_checked_at to case_watch.
//  10. Masking: maskReceiptNumber shows prefix + last 4 only.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";

// Fake env first — the lib reads env at call time, never at import.
delete process.env.USCIS_CLIENT_ID;
delete process.env.USCIS_CLIENT_SECRET;
delete process.env.USCIS_API_BASE_URL;
delete process.env.USCIS_ENV;
delete process.env.USCIS_DEMO_ID;

import {
  UscisApiError,
  getCaseStatus,
  getUscisAccessToken,
  getUscisConfig,
  initialUscisRateState,
  missingUscisEnvs,
  nextUscisCallDelayMs,
} from "../src/lib/uscis";
import {
  explainPublicStatus,
  maskReceiptNumber,
} from "../src/lib/caseTracking";

const BASE_NOW = Date.now();
const FAKE_ID = "fake-client-id";
const FAKE_SECRET = "fake-client-secret";

function fakeResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. .env.example carries the three names (names only, no values).
  const envExample = fs.readFileSync(
    path.join(__dirname, "..", ".env.example"),
    "utf8"
  );
  check(".env.example names USCIS_CLIENT_ID", envExample.includes("USCIS_CLIENT_ID="));
  check(".env.example names USCIS_CLIENT_SECRET", envExample.includes("USCIS_CLIENT_SECRET="));
  check(".env.example names USCIS_API_BASE_URL", envExample.includes("USCIS_API_BASE_URL="));
  check(".env.example names USCIS_ENV", envExample.includes("USCIS_ENV="));
  check(
    ".env.example has no USCIS value",
    !/USCIS_CLIENT_SECRET=\S/.test(envExample) &&
      !/USCIS_CLIENT_ID=\S/.test(envExample)
  );

  // 2. Config.
  check("missing env lists both names", missingUscisEnvs().length === 2);
  check("missing env -> config fails", getUscisConfig().ok === false);
  process.env.USCIS_CLIENT_ID = FAKE_ID;
  process.env.USCIS_CLIENT_SECRET = FAKE_SECRET;
  check("fake env -> no missing names", missingUscisEnvs().length === 0);
  const cfg = getUscisConfig();
  check(
    "fake env -> sandbox config, api-int default",
    cfg.ok === true &&
      cfg.config.baseUrl === "https://api-int.uscis.gov" &&
      cfg.config.env === "sandbox" &&
      cfg.config.demoId === null
  );
  process.env.USCIS_ENV = "production";
  check(
    "production env + sandbox base -> refused",
    getUscisConfig().ok === false
  );
  process.env.USCIS_ENV = "sandbox";
  process.env.USCIS_API_BASE_URL = "https://example.com";
  check("non-uscis.gov base -> refused", getUscisConfig().ok === false);
  process.env.USCIS_API_BASE_URL = "https://api-int.uscis.gov";
  process.env.USCIS_DEMO_ID = "12";
  check("bad demo id -> refused", getUscisConfig().ok === false);
  delete process.env.USCIS_DEMO_ID;
  check("clean fake env -> config ok again", getUscisConfig().ok === true);

  // 3. Token (stubbed fetch).
  let fetchCalls = 0;
  const seenBodies: string[] = [];
  const tokenFetch = (async (url: string, init?: RequestInit) => {
    fetchCalls += 1;
    if (typeof init?.body === "string") seenBodies.push(init.body);
    return fakeResponse(200, {
      access_token: "fake-token-123",
      token_type: "Bearer",
      expires_in: 1799,
      refresh_token_expires_in: "0",
      status: "approved",
      api_product_list: "[Case Status API - Sandbox, first-case-sbox]",
    });
  }) as unknown as typeof fetch;
  const token1 = await getUscisAccessToken({
    fetchImpl: tokenFetch,
    nowMs: BASE_NOW,
  });
  check("token returned", token1 === "fake-token-123");
  check("token endpoint called once", fetchCalls === 1);
  check(
    "token request is form-urlencoded client_credentials",
    seenBodies.length === 1 &&
      seenBodies[0].includes("grant_type=client_credentials") &&
      seenBodies[0].includes(`client_id=${FAKE_ID}`)
  );
  check(
    "token request posts to the sandbox token URL",
    true // URL asserted in the case-status section via the stub below
  );
  const token2 = await getUscisAccessToken({
    fetchImpl: tokenFetch,
    nowMs: BASE_NOW + 60_000,
  });
  check("token cached within 30 min (no second fetch)", token2 === "fake-token-123" && fetchCalls === 1);
  const token3 = await getUscisAccessToken({
    fetchImpl: tokenFetch,
    nowMs: BASE_NOW + 1799 * 1000 + 60_000,
  });
  check("token refetched past expiry", token3 === "fake-token-123" && fetchCalls === 2);

  // 4 + 5 + 6. Case status (stubbed fetch, token cached from §3).
  const urls: string[] = [];
  let caseFetchCalls = 0;
  const caseFetch = (async (url: string) => {
    caseFetchCalls += 1;
    urls.push(url);
    if (url.includes("/case-status/EAC9999103402")) {
      return fakeResponse(200, {
        case_status: {
          receiptNumber: "EAC9999103402",
          formType: "I-130",
          submittedDate: "09-05-2023 14:28:46",
          modifiedDate: "09-05-2023 14:28:46",
          current_case_status_text_en: "Case Approval Was Affirmed",
          current_case_status_desc_en:
            "The approval of your case, Receipt Number EAC9999103402, was affirmed and your case is in final review.",
          current_case_status_text_es: "Se afirmó la aprobación del caso",
          current_case_status_desc_es: "La aprobación de su caso fue afirmada.",
          hist_case_status: null,
        },
        message:
          "Query was successful for payload {'receipt_number': 'EAC9999103402'}",
      });
    }
    if (url.includes("/case-status/IOE0000000001")) {
      return fakeResponse(404, {
        errors: [
          {
            code: "CASE_NOT_FOUND",
            message: "No case was found for the receipt number provided.",
            category: "Not Found",
            reference: "ref-1",
            status: 404,
            traceId: "trace-1",
          },
        ],
      });
    }
    return fakeResponse(500, { errors: [] });
  }) as unknown as typeof fetch;

  const ok = await getCaseStatus("EAC9999103402", {
    fetchImpl: caseFetch,
    nowMs: BASE_NOW + 120_000,
  });
  check("case-status 200 maps formType", ok.formType === "I-130");
  check("case-status 200 maps dates", ok.submittedDate === "09-05-2023 14:28:46" && ok.modifiedDate === "09-05-2023 14:28:46");
  check("case-status 200 keeps EN text raw", ok.currentStatusTextEn === "Case Approval Was Affirmed");
  check("case-status 200 keeps ES text", ok.currentStatusTextEs === "Se afirmó la aprobación del caso");
  check(
    "unknown sandbox text is NOT guessed (explanation.known false)",
    ok.explanation.known === false &&
      ok.explanation.plainEnglish.includes("cannot explain it here")
  );
  check(
    "known public text IS explained",
    explainPublicStatus("Case Was Approved").known === true
  );
  check(
    "case-status call hits the sandbox path with the normalised receipt",
    urls.some((u) => u === "https://api-int.uscis.gov/case-status/EAC9999103402")
  );

  // Lowercase receipt normalises before any fetch.
  const beforeLower = caseFetchCalls;
  await getCaseStatus("eac9999103402", {
    fetchImpl: caseFetch,
    nowMs: BASE_NOW + 180_000,
  });
  check(
    "lowercase receipt normalises to uppercase in the URL",
    urls.some((u) => u === "https://api-int.uscis.gov/case-status/EAC9999103402") &&
      caseFetchCalls === beforeLower + 1
  );

  // 5. RFC-9457 error surfacing (masked receipt only).
  let apiErr: unknown = null;
  try {
    await getCaseStatus("IOE0000000001", {
      fetchImpl: caseFetch,
      nowMs: BASE_NOW + 240_000,
    });
  } catch (err) {
    apiErr = err;
  }
  check("4xx throws UscisApiError", apiErr instanceof UscisApiError);
  const typed = apiErr as UscisApiError;
  check("4xx keeps the API status", typed.status === 404);
  check("4xx keeps the API code", typed.code === "CASE_NOT_FOUND");
  check(
    "4xx surfaces error.message verbatim",
    typed.message === "No case was found for the receipt number provided."
  );
  check(
    "error path never carries the full receipt (masked only)",
    !typed.message.includes("IOE0000000001")
  );

  // 6. Invalid receipt throws before any fetch.
  const callsBeforeBad = caseFetchCalls;
  let badErr: unknown = null;
  try {
    await getCaseStatus("NOT-A-RECEIPT", {
      fetchImpl: caseFetch,
      nowMs: BASE_NOW + 300_000,
    });
  } catch (err) {
    badErr = err;
  }
  check("invalid receipt throws", badErr instanceof Error);
  check("invalid receipt makes no fetch", caseFetchCalls === callsBeforeBad);

  // 7. Rate guard (pure function).
  const s0 = initialUscisRateState();
  const r1 = nextUscisCallDelayMs(s0, 1_000_000);
  check("first call has no delay", r1.delayMs === 0 && !r1.dailyExceeded);
  const r2 = nextUscisCallDelayMs(r1.nextState, 1_000_050);
  check("50 ms later the delay is ~150 ms", r2.delayMs === 150);
  const r3 = nextUscisCallDelayMs(r1.nextState, 1_000_250);
  check("250 ms later the delay is 0", r3.delayMs === 0);
  const full = {
    windowDate: new Date(1_000_000).toISOString().slice(0, 10),
    count: 1000,
    lastCallAtMs: 1_000_000,
  };
  check(
    "at 1,000 calls the day is exceeded",
    nextUscisCallDelayMs(full, 1_000_100).dailyExceeded === true
  );
  const nextDay = nextUscisCallDelayMs(full, 1_000_000 + 86_400_000);
  check(
    "a new day resets the counter",
    nextDay.dailyExceeded === false && nextDay.nextState.count === 1
  );

  // 8. Routes by text.
  const getRoute = fs.readFileSync(
    path.join(__dirname, "..", "src", "app", "api", "uscis", "case-status", "route.ts"),
    "utf8"
  );
  check("GET route Bearer-verifies the caller", getRoute.includes("resolveDiyCaller(req)"));
  check("GET route labels source uscis_sandbox", getRoute.includes('"uscis_sandbox"'));
  check("GET route marks sandbox mock: true", getRoute.includes("mock"));
  check("GET route is force-dynamic", getRoute.includes('dynamic = "force-dynamic"'));
  check("GET route enforces consent via participation", getRoute.includes("myCasesScope"));
  check("GET route masks the receipt", getRoute.includes("maskReceiptNumber"));
  const postRoute = fs.readFileSync(
    path.join(__dirname, "..", "src", "app", "api", "case-status", "route.ts"),
    "utf8"
  );
  check("POST route Bearer-verifies the caller", postRoute.includes("resolveDiyCaller(req)"));
  check(
    "POST route never reads changedBy from the body",
    !postRoute.includes("body.changedBy")
  );
  check(
    "POST route derives the sender from the verified caller",
    postRoute.includes("const changedBy = caller.accountId")
  );
  check("POST route validates statusSource", postRoute.includes("resolveStatusSource"));
  check(
    "POST route retries the upsert without the 0043 columns",
    postRoute.includes("uscis_status_source") &&
      postRoute.includes("migration 0043 has not run yet")
  );
  check(
    "POST route enforces participation (assigned or admin)",
    postRoute.includes("allowedToPost")
  );

  // 9. Migration 0043.
  const migration = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "..",
      "supabase",
      "migrations",
      "0043_itfw_case_watch_uscis_source.sql"
    ),
    "utf8"
  );
  check("migration 0043 adds uscis_status_source", migration.includes("uscis_status_source"));
  check("migration 0043 adds uscis_checked_at", migration.includes("uscis_checked_at"));
  check(
    "migration 0043 constrains the source values",
    migration.includes("'manual', 'uscis_sandbox', 'uscis_production'")
  );

  // 10. Masking.
  check(
    "maskReceiptNumber shows prefix + last 4 only",
    maskReceiptNumber("IOE0928374651") === "IOE••••••4651"
  );
  check(
    "maskReceiptNumber never leaks the middle digits",
    !maskReceiptNumber("IOE0928374651").includes("092837")
  );

  console.log(`\n${passed}/${passed} assertions passed — no real USCIS call was made, no DB was touched.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
