// Smoke test for the homepage updates signup (Dec 17, 2026).
// FAKE data only — no real people, no real email, no live service.
// Run with:
//   npx -y tsx scripts/smoke-updates-signup.ts
//
// The signup rides the EXISTING lead store: POST /api/leads with
// { updatesSignup: true } → preparer_leads with lead_source
// 'homepage_updates', founder routing, and the deliverLeadFirstResponse
// suppression law. This smoke drives the real POST handler against an
// in-memory PostgREST stub and asserts:
//   1. Validation: missing name / bad email / bad phone / unsupported
//      language → 400 and NOTHING is inserted.
//   2. A valid signup inserts ONE row: lead_source 'homepage_updates',
//      founder preparer, phone stored, no quote, no follow-up date,
//      notes carry the text-consent state.
//   3. Phone is OPTIONAL: a phoneless signup saves with phone null.
//   4. Dedupe: a second signup with the same email UPDATES the same
//      row (200, deduplicated) — still exactly one row, and no second
//      welcome is attempted.
//   5. Suppression: an address on email_opt_outs gets firstResponse
//      status 'suppressed' (the opt-out wins; nothing sends).
//   6. Honest leg: with SES unconfigured a normal signup's
//      firstResponse is 'not_configured' — never claimed sent.
//   7. The updates welcome copy exists in en/es/ht and promises no
//      schedule; the intake path is untouched (a normal lead body
//      without updatesSignup still validates the intake way).
//   8. Static homepage: the #updates section + one-time card exist,
//      post updatesSignup to /app/api/leads, remember dismissal in
//      localStorage, and every mhx606-mhx625 key exists in BOTH the
//      ES and HT dictionaries.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Env cleared BEFORE any route call: Supabase points at the stub
// host; SES stays unconfigured so no send can be claimed.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke-test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-service";
process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";
process.env.AWS_SES_REGION = "";
process.env.EMAIL_FROM = "";

import { POST as postLead } from "../src/app/api/leads/route";
import {
  validateUpdatesSignup,
  validateLeadCapture,
  UPDATES_LEAD_SOURCE,
} from "../src/lib/leadScoring";
import { composeLeadAcknowledgment } from "../src/lib/leadFirstResponse";
import { FOUNDER_ACCOUNT_ID, FOUNDER_SLUG } from "../src/lib/founder";

// ---------------------------------------------------------------------------
// In-memory PostgREST stub (pattern: smoke-founder-routing-leads.ts).
// Any URL outside the dummy Supabase host throws.
// ---------------------------------------------------------------------------

interface LeadRow extends Record<string, unknown> {
  id: string;
}
const leads: LeadRow[] = [];
const optOuts = new Set<string>(["opted-out@example.invalid"]);
let leadSeq = 0;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function wantsSingle(headers: HeadersInit | undefined): boolean {
  const h = new Headers(headers);
  return (h.get("accept") ?? "").includes("vnd.pgrst.object");
}

function matchesFilters(row: Record<string, unknown>, params: URLSearchParams): boolean {
  for (const [key, value] of params.entries()) {
    if (["select", "order", "limit", "offset"].includes(key)) continue;
    const dot = value.indexOf(".");
    if (dot < 0) continue;
    const op = value.slice(0, dot);
    const val = value.slice(dot + 1);
    const cell = row[key];
    if (op === "eq" && String(cell ?? "") !== val) return false;
    if (op === "ilike" && String(cell ?? "").toLowerCase() !== val.toLowerCase()) return false;
  }
  return true;
}

async function stubFetch(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  const url =
    typeof input === "string"
      ? new URL(input)
      : input instanceof URL
        ? input
        : new URL(input.url);
  const method = (
    init?.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  if (url.hostname !== "smoke-test.supabase.co") {
    throw new Error(`smoke stub refused a real network call to ${url.hostname}`);
  }
  let body: unknown;
  const rawBody = init?.body ?? (input instanceof Request ? await input.text() : undefined);
  if (typeof rawBody === "string" && rawBody) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      body = rawBody;
    }
  }
  const headers = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  const single = wantsSingle(headers);
  const rest = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
  if (!rest) throw new Error(`smoke stub: unexpected Supabase path ${url.pathname}`);
  const table = rest[1];

  if (table === "professional_profiles" && method === "GET") {
    const slug = url.searchParams.get("slug");
    if (slug === `eq.${FOUNDER_SLUG}`) {
      const rows = [{ id: "profile-smoke-founder", account_id: FOUNDER_ACCOUNT_ID }];
      return single ? jsonResponse(rows[0]) : jsonResponse(rows);
    }
    return single ? jsonResponse({}, 406) : jsonResponse([]);
  }
  if (table === "preparer_leads") {
    if (method === "GET") {
      const rows = leads.filter((r) => matchesFilters(r, url.searchParams));
      if (single) {
        return rows.length ? jsonResponse(rows[0]) : jsonResponse({}, 406);
      }
      return jsonResponse(rows);
    }
    if (method === "POST") {
      const row = { ...(body as Record<string, unknown>), id: `lead-smoke-${++leadSeq}` } as LeadRow;
      leads.push(row);
      return single ? jsonResponse(row) : jsonResponse([row]);
    }
    if (method === "PATCH") {
      const idParam = url.searchParams.get("id") ?? "";
      const id = idParam.startsWith("eq.") ? idParam.slice(3) : idParam;
      const row = leads.find((r) => r.id === id);
      if (row) Object.assign(row, body as Record<string, unknown>);
      return jsonResponse([]);
    }
  }
  if (table === "email_opt_outs" && method === "GET") {
    const email = (url.searchParams.get("email") ?? "").replace(/^eq\./, "");
    const rows = optOuts.has(email) ? [{ id: "optout-smoke-1" }] : [];
    if (single) return rows.length ? jsonResponse(rows[0]) : jsonResponse({}, 406);
    return jsonResponse(rows);
  }
  // audit_log and anything else: plain insert, empty result.
  return jsonResponse([]);
}

function signupBody(overrides: Record<string, unknown> = {}) {
  return {
    updatesSignup: true,
    fullName: "Fake Subscriber",
    email: "fake-subscriber@example.invalid",
    phone: "772-555-0100",
    preferredLanguage: "en",
    smsOptIn: true,
    ...overrides,
  };
}

async function post(body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const req = new Request("https://smoke-test.invalid/api/leads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await postLead(req);
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

async function main() {
  globalThis.fetch = stubFetch as typeof fetch;
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // --- 1. Validation (pure) ---------------------------------------------
  check("validator accepts a full signup", validateUpdatesSignup(signupBody()).smsOptIn === true);
  check(
    "validator: blank phone becomes null, never invented",
    validateUpdatesSignup(signupBody({ phone: "" })).phone === null
  );
  check(
    "validator: phone without the tick is stored but not text consent",
    validateUpdatesSignup(signupBody({ smsOptIn: false })).smsOptIn === false
  );
  for (const [label, bad] of [
    ["missing name", signupBody({ fullName: " " })],
    ["missing email", signupBody({ email: "" })],
    ["bad email", signupBody({ email: "not-an-email" })],
    ["short phone", signupBody({ phone: "123" })],
    ["unsupported language", signupBody({ preferredLanguage: "fr" })],
  ] as const) {
    let threw = false;
    try {
      validateUpdatesSignup(bad);
    } catch {
      threw = true;
    }
    check(`validator rejects ${label}`, threw);
  }

  // --- 2. Route validation failures save nothing -------------------------
  const before = leads.length;
  const badRes = await post(signupBody({ email: "nope" }));
  check("route: bad email → 400", badRes.status === 400);
  check("route: bad email → nothing inserted", leads.length === before);

  // --- 3. A valid signup inserts ONE labelled row ------------------------
  const ok = await post(signupBody());
  check("route: valid signup → 201", ok.status === 201);
  check("route: response flags updatesSignup", ok.data.updatesSignup === true);
  check("route: response not deduplicated", ok.data.deduplicated === false);
  check("exactly one lead row exists", leads.length === before + 1);
  const row = leads[leads.length - 1];
  check("row lead_source is homepage_updates", row.lead_source === UPDATES_LEAD_SOURCE);
  check("row routed to the founder", row.preparer_id === FOUNDER_ACCOUNT_ID);
  check("row phone stored", row.phone === "772-555-0100");
  check("row has no quoted fee", row.quoted_fee_cents === null);
  check("row has no follow-up date", row.follow_up_date === null);
  check(
    "row notes record the text opt-in",
    String(row.notes).includes("Text updates: OPTED IN")
  );
  const fr = ok.data.firstResponse as { status: string };
  check(
    "first response honest: SES unconfigured → not_configured, never 'sent'",
    fr.status === "not_configured"
  );

  // --- 4. Phoneless signup saves with phone null --------------------------
  const noPhone = await post(
    signupBody({ email: "fake-nophone@example.invalid", phone: null, smsOptIn: false })
  );
  check("route: phoneless signup → 201", noPhone.status === 201);
  const npRow = leads[leads.length - 1];
  check("phoneless row phone is null", npRow.phone === null);
  check(
    "phoneless row notes say no phone given",
    String(npRow.notes).includes("no phone given")
  );

  // --- 5. Dedupe: same email updates in place -----------------------------
  const countBeforeDupe = leads.length;
  const dupe = await post(signupBody({ fullName: "Fake Subscriber Renamed", phone: "" }));
  check("route: repeat signup → 200", dupe.status === 200);
  check("route: repeat signup flagged deduplicated", dupe.data.deduplicated === true);
  check("dedupe created NO new row", leads.length === countBeforeDupe);
  check("dedupe kept the same lead id", dupe.data.leadId === row.id);
  check("dedupe updated the name", row.full_name === "Fake Subscriber Renamed");
  check(
    "dedupe kept the earlier phone (blank does not erase)",
    row.phone === "772-555-0100"
  );
  check(
    "dedupe notes record the refresh",
    String(row.notes).includes("Updates signup refreshed on")
  );
  const dupeFr = dupe.data.firstResponse as { status: string };
  check("dedupe sends no second welcome", dupeFr.status === "skipped_duplicate");

  // --- 6. Suppression: the opt-out wins -----------------------------------
  const supp = await post(signupBody({ email: "opted-out@example.invalid" }));
  check("route: opted-out signup still saves honestly (201)", supp.status === 201);
  const suppFr = supp.data.firstResponse as { status: string };
  check("opted-out address → firstResponse 'suppressed'", suppFr.status === "suppressed");

  // --- 7. Welcome copy: trilingual, no promised schedule ------------------
  for (const lang of ["en", "es", "ht"] as const) {
    const ack = composeLeadAcknowledgment({
      fullName: "Fake Subscriber",
      preferredLanguage: lang,
      serviceRequested: "other",
      formCode: null,
      updatesSignup: true,
    });
    check(`welcome composed in ${lang}`, ack.composed && ack.language === lang);
    check(
      `welcome (${lang}) carries the unsubscribe path`,
      ack.body.includes("/app/unsubscribe")
    );
    check(
      `welcome (${lang}) promises no schedule`,
      !/every (week|month)|each (week|month)|weekly|monthly update/i.test(ack.body)
    );
  }
  const intakeAck = composeLeadAcknowledgment({
    fullName: "Fake Subscriber",
    preferredLanguage: "en",
    serviceRequested: "other",
    formCode: null,
  });
  check(
    "intake acknowledgment unchanged (no updates copy without the flag)",
    intakeAck.subject.includes("enquiry")
  );

  // --- 8. Intake path untouched -------------------------------------------
  let intakeThrew = false;
  try {
    validateLeadCapture({ fullName: "Fake", email: "fake@example.invalid" });
  } catch {
    intakeThrew = true;
  }
  check("intake validation still refuses a phoneless enquiry", intakeThrew);

  // --- 9. Static homepage wiring -------------------------------------------
  const here = dirname(fileURLToPath(import.meta.url));
  const html = readFileSync(join(here, "..", "..", "static-site", "index.html"), "utf8");
  check("homepage has the #updates section", html.includes('id="updates"'));
  check("homepage form posts updatesSignup", html.includes("updatesSignup:true"));
  check(
    "homepage posts to the existing lead route",
    html.includes("https://immigration.niptei.com/app/api/leads")
  );
  check("invitation card exists", html.includes('id="updCard"'));
  check(
    "card dismissal remembered in localStorage",
    html.includes("itfw-updates-v1") && html.includes("localStorage")
  );
  check(
    "fail-honest message names the fallback email",
    html.includes("nipteiapp@gmail.com instead")
  );
  for (let n = 606; n <= 625; n++) {
    const key = `mhx${n}`;
    const entries = (html.match(new RegExp(`${key}:`, "g")) ?? []).length;
    check(`dictionary key ${key} exists in ES and HT`, entries === 2);
    check(`homepage references ${key}`, html.includes(`"${key}"`));
  }
  const sectionStart = html.indexOf('id="updates"');
  const sectionEnd = html.indexOf("<!-- PRICES -->", sectionStart);
  const section = html.slice(sectionStart, sectionEnd);
  check("signup copy carries no price", !/\$\d/.test(section));
  const cardStart = html.indexOf('id="updCard"');
  const card = html.slice(cardStart, html.indexOf("UPDATES-CARD:END", cardStart));
  check("invitation card copy carries no price", !/\$\d/.test(card));

  console.log(`\n${passed} checks passed`);
}

main().catch((e) => {
  console.error("SMOKE FAILED:", e);
  process.exit(1);
});
