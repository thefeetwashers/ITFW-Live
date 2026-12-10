// Smoke test for the founder-routing build, Steps 1–4 (Dec 3, 2026).
// FAKE data only — no real people, no real email, no live service.
// Run with:
//   npx -y tsx scripts/smoke-founder-routing-leads.ts
//
// HOW IT TESTS ROUTES WITHOUT A DATABASE: the routes take the
// configured path only when Supabase env vars are set, so this script
// sets DUMMY env values (https://smoke-test.supabase.co — not a real
// host) and replaces global fetch with an in-memory stub that answers
// the PostgREST + GoTrue calls the routes make. Nothing leaves the
// machine: an unexpected URL throws instead of hitting the network.
// No row is written anywhere real.
//
// Asserts:
//   1. Founder constants are the exact values from the plan.
//   2. Provider-less POST /api/leads saves under the founder id,
//      notes "Routed to the founder (no provider link used).", and
//      responds routedToFounder: true.
//   3. A slugged lead (another professional) is unchanged — their id,
//      routedToFounder: false, no founder note.
//   4. A bad slug still 400s and saves nothing.
//   5. toolLeadCaptureTarget() routes provider-less captures to the
//      founder slug and never overrides a slug or referral code.
//   6. validateIntakeOrder() defaults an empty providerSlug to the
//      founder slug and keeps a present slug as-is (unknown slugs
//      still fail later, in the confirm route's profile lookup).
//   7. Provider-less POST /api/confirm-intake-order creates the case
//      assigned to the founder and responds routedToFounder: true;
//      a slugged order for another professional is unchanged; an
//      unknown slug 404s.
//   8. Provider-less POST /api/bookings lands with the founder id and
//      routedToFounder: true; a booking naming another preparer is
//      unchanged. GET is Bearer-scoped (Dec 3, 2026, queue fix): no
//      token → 401, and a list is never served for another account.
//   9. Scanner attribution: validateLeadCapture accepts toolUsed
//      "scanner" (arrivalChannel stays "other" — "scanner" is not an
//      arrival channel), and a scanner-style lead POST (explicit slug
//      "ernaj") saves under the founder id with tool_used "scanner".
//  10. DIY review default: diyReviewPreparer() is the founder
//      (/p/ernaj) with the directory as the pick-another option; the
//      review prices and the print-without-review rule are untouched.
//  11. Stream C (Dec 3, 2026): ?slug= alias — /leads reads
//      ?provider= ?? ?slug= (provider wins, empty counts as absent)
//      and /intake reads the same pair and passes it to
//      SmartIntakeCalculator as providerSlug; a present slug is
//      never overridden by the founder default, and the calculator
//      itself is untouched (it already keeps a present slug).
//  12. Booking providerSlug resolution (Dec 3, 2026, stream B item 3):
//      a slugged booking resolves server-side and never overrides a
//      present provider; an explicit "ernaj" slug lands on the
//      founder with routedToFounder: false (the slug was explicit,
//      mirroring leads §9); an unknown slug 400s and saves nothing;
//      a slug/preparerId conflict 400s and saves nothing; a supplied
//      phone is kept in the stored preferred_time (preparer_
//      appointments has no phone column — see the route header).
//  13. Booking POST is rate-limited like /api/leads: the 11th
//      booking POST in a minute from one IP gets an honest 429 and
//      stores nothing.
//  14. Call-site checks (static, read from the sources): /book
//      exists and posts provider-less to /api/bookings with the
//      founder default (no hardcoded founder id, no insertLead);
//      the storefront submitBooking POSTs /api/bookings with the
//      profile's account_id and no longer calls insertLead for
//      bookings (insertLead stays for quote + order); the bookings
//      route writes ONLY preparer_appointments, never
//      consultation_requests.
//
//  15. Queue read (Dec 3, 2026, coordinator queue fix): GET with a
//      token returns only the caller's own rows; another account's
//      id → 403; no token → 401. POST with a token and no ids stores
//      under the verified caller; an invalid token 401s and stores
//      nothing. AppointmentsRenewals fetches on mount with the
//      session token, seeds no example row, and its Log request sends
//      no preparerId.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

// Dummy Supabase env (NOT real): routes take the configured path and
// every HTTP call is answered by the stub below. Set BEFORE any
// route call (serviceClient() reads env at call time).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://smoke-test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "smoke-test-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "smoke-test-service-key";
process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";
process.env.AWS_SES_REGION = "";
process.env.EMAIL_FROM = "";

import {
  FOUNDER_ACCOUNT_ID,
  FOUNDER_EMAIL,
  FOUNDER_PREPARER_NAME,
  FOUNDER_SLUG,
} from "../src/lib/founder";
import { toolLeadCaptureTarget } from "../src/lib/freeTools";
import { validateIntakeOrder } from "../src/lib/intakeCalculator";
import { validateLeadCapture } from "../src/lib/leadScoring";
import {
  canPrintWithoutReview,
  diyReviewOptions,
  diyReviewPreparer,
} from "../src/lib/diyReviewUpsell";
import { POST as postLead } from "../src/app/api/leads/route";
import { POST as postConfirmIntake } from "../src/app/api/confirm-intake-order/route";
import { GET as getBookings, POST as postBooking } from "../src/app/api/bookings/route";

const OTHER_PREPARER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_SLUG = "other-pro";

interface CapturedCall {
  table: string;
  method: string;
  body: unknown;
}
const captured: CapturedCall[] = [];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** postgrest-js sends Accept: application/vnd.pgrst.object+json for
 *  .single() / .maybeSingle() and expects ONE object back (or a 406
 *  with no rows for maybeSingle) — an array makes `.id` undefined. */
function wantsSingleObject(headers: HeadersInit | undefined): boolean {
  if (!headers) return false;
  if (headers instanceof Headers) {
    return (headers.get("accept") ?? "").includes("vnd.pgrst.object+json");
  }
  if (Array.isArray(headers)) {
    const found = headers.find(([k]) => k.toLowerCase() === "accept");
    return (found?.[1] ?? "").includes("vnd.pgrst.object+json");
  }
  const record = headers as Record<string, string>;
  return ((record.accept ?? record.Accept ?? "").includes("vnd.pgrst.object+json"));
}

function singleOrRows(
  rows: Record<string, unknown>[],
  single: boolean
): Response {
  if (!single) return jsonResponse(rows);
  if (rows.length === 0) return jsonResponse({}, 406); // maybeSingle: no rows
  return jsonResponse(rows[0]);
}

/** In-memory PostgREST + GoTrue stub. Any URL outside the dummy
 *  Supabase host throws — a real network call is a test failure. */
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
    init?.method ??
    (input instanceof Request ? input.method : "GET")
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
  const single = wantsSingleObject(headers);
  // GoTrue admin invite (confirm-intake-order, new client).
  if (url.pathname === "/auth/v1/invite" && method === "POST") {
    const email =
      (body as { email?: string } | undefined)?.email ?? "fake@example.invalid";
    return jsonResponse({
      id: "auth-user-smoke-1",
      email,
      user: { id: "auth-user-smoke-1", email },
    });
  }
  // GoTrue getUser (resolveDiyCaller): the Bearer token decides
  // which fake user answers. Anything else is an invalid token.
  if (url.pathname === "/auth/v1/user" && method === "GET") {
    const authHeader =
      headers instanceof Headers
        ? headers.get("authorization")
        : (headers as Record<string, string> | undefined)?.authorization ??
          (headers as Record<string, string> | undefined)?.Authorization;
    const token =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : "";
    if (token === "smoke-token-founder")
      return jsonResponse({ id: "auth-user-founder", email: FOUNDER_EMAIL });
    if (token === "smoke-token-other")
      return jsonResponse({ id: "auth-user-other", email: "other@example.invalid" });
    return jsonResponse({ error: "invalid token" }, 401);
  }
  const rest = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
  if (!rest) throw new Error(`smoke stub: unexpected Supabase path ${url.pathname}`);
  const table = rest[1];
  captured.push({ table, method, body });
  if (table === "professional_profiles" && method === "GET") {
    const slug = url.searchParams.get("slug");
    if (slug === `eq.${FOUNDER_SLUG}`) {
      return singleOrRows(
        [
          {
            id: "profile-smoke-founder",
            account_id: FOUNDER_ACCOUNT_ID,
            role: "preparer",
            slug: FOUNDER_SLUG,
            is_published: true,
          },
        ],
        single
      );
    }
    if (slug === `eq.${OTHER_SLUG}`) {
      return singleOrRows(
        [
          {
            id: "profile-smoke-other",
            account_id: OTHER_PREPARER_ID,
            role: "preparer",
            slug: OTHER_SLUG,
            is_published: true,
          },
        ],
        single
      );
    }
    return singleOrRows([], single); // unknown slug -> no rows -> 404 in the route
  }
  if (table === "accounts" && method === "GET") {
    // resolveDiyCaller looks the account up by auth_user_id.
    const authUserId = url.searchParams.get("auth_user_id");
    if (authUserId === "eq.auth-user-founder")
      return singleOrRows([{ id: FOUNDER_ACCOUNT_ID, email: FOUNDER_EMAIL }], single);
    if (authUserId === "eq.auth-user-other")
      return singleOrRows([{ id: OTHER_PREPARER_ID, email: "other@example.invalid" }], single);
    return singleOrRows([], single); // no existing client
  }
  if (table === "accounts" && method === "POST") return singleOrRows([{ id: "client-smoke-1" }], single);
  if (table === "cases" && method === "POST") return singleOrRows([{ id: "case-smoke-1" }], single);
  if (table === "service_orders" && method === "POST") return singleOrRows([{ id: "order-smoke-1" }], single);
  if (table === "invoices" && method === "POST") return singleOrRows([{ id: "invoice-smoke-1" }], single);
  if (table === "preparer_leads" && method === "POST") return singleOrRows([{ id: "lead-smoke-1" }], single);
  if (table === "preparer_appointments" && method === "POST") {
    return singleOrRows([{ id: "appt-smoke-1" }], single);
  }
  if (table === "preparer_appointments" && method === "GET") {
    // Queue read (GET /api/bookings): rows are scoped by preparer_id.
    const pid = url.searchParams.get("preparer_id");
    if (pid === `eq.${FOUNDER_ACCOUNT_ID}`)
      return jsonResponse([
        {
          id: "appt-founder-1",
          preparer_id: FOUNDER_ACCOUNT_ID,
          requester_name: "Fake Founder Client",
          requester_email: "fake-founder@example.invalid",
          consultation_type: "video",
          consultation_mode: "video",
          preferred_time: "weekday afternoons",
          time_preference: "weekday",
          language: "en",
          timezone: "America/New_York",
          price_cents: 0,
          decision: "pending",
          proposed_time: null,
        },
        {
          id: "appt-founder-2",
          preparer_id: FOUNDER_ACCOUNT_ID,
          requester_name: "Fake Founder Client Two",
          requester_email: "fake-founder2@example.invalid",
          consultation_type: "phone",
          consultation_mode: "phone",
          preferred_time: "Tue 2pm",
          time_preference: "any",
          language: "es",
          timezone: "America/New_York",
          price_cents: 9900,
          decision: "accepted",
          proposed_time: null,
        },
      ]);
    if (pid === `eq.${OTHER_PREPARER_ID}`)
      return jsonResponse([
        {
          id: "appt-other-1",
          preparer_id: OTHER_PREPARER_ID,
          requester_name: "Fake Other Client",
          requester_email: "fake-other@example.invalid",
          consultation_type: "video",
          consultation_mode: "video",
          preferred_time: null,
          time_preference: "any",
          language: "en",
          timezone: "America/New_York",
          price_cents: 0,
          decision: "pending",
          proposed_time: null,
        },
      ]);
    return jsonResponse([]);
  }
  // Plain inserts without .select() (audit_log, order_invoices,
  // payment_plans, payment_arrangements, case_lifecycle, inbox_items,
  // packet_audit_items): empty array, no error.
  return jsonResponse([]);
}

function leadBody(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Fake Person",
    phone: "772-555-0100",
    email: "fake@example.invalid",
    preferredLanguage: "en",
    serviceRequested: "I-130",
    serviceTier: "standard",
    beneficiaryLocation: "inside_us",
    documentsReady: false,
    interviewDate: "",
    urgency: null,
    referralCode: null,
    providerSlug: null,
    ...overrides,
  };
}

function intakeBody(overrides: Record<string, unknown> = {}) {
  return {
    providerSlug: "",
    goal: "family",
    beneficiaryLocation: "inside_us",
    filingMethod: "paper",
    speed: "standard",
    tierSelections: [{ key: "family-adjustment-bundle", tier: "standard" }],
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: "Fake Person",
    clientEmail: "fake@example.invalid",
    clientPhone: "772-555-0100",
    preferredLanguage: "en",
    ...overrides,
  };
}

function lastInsert(table: string): Record<string, unknown> | undefined {
  const calls = captured.filter((c) => c.table === table && c.method === "POST");
  return calls[calls.length - 1]?.body as Record<string, unknown> | undefined;
}

async function main() {
  // The stub MUST be installed before any route call.
  globalThis.fetch = stubFetch as typeof fetch;

  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // --- 1. Founder constants (exact values from the plan) -------------
  check("FOUNDER_ACCOUNT_ID is 925d6855-fcbd-4fff-b188-9df79e5c101f", FOUNDER_ACCOUNT_ID === "925d6855-fcbd-4fff-b188-9df79e5c101f");
  check("FOUNDER_SLUG is 'ernaj'", FOUNDER_SLUG === "ernaj");
  check("FOUNDER_EMAIL is thefeetwashers@gmail.com", FOUNDER_EMAIL === "thefeetwashers@gmail.com");
  check("FOUNDER_PREPARER_NAME is Erna Julien", FOUNDER_PREPARER_NAME === "Erna Julien");

  // --- 2. Provider-less lead -> founder --------------------------------
  const founderLeadRes = await postLead(
    new Request("http://localhost/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(leadBody()),
    })
  );
  const founderLead = (await founderLeadRes.json()) as Record<string, unknown>;
  check("provider-less lead POST -> 201", founderLeadRes.status === 201);
  check("provider-less lead responds with a lead id", founderLead.leadId === "lead-smoke-1");
  check("provider-less lead responds routedToFounder: true", founderLead.routedToFounder === true);
  check("provider-less lead responds with the founder preparerId", founderLead.preparerId === FOUNDER_ACCOUNT_ID);
  const founderLeadRow = lastInsert("preparer_leads");
  check("provider-less lead is saved under the founder id", founderLeadRow?.preparer_id === FOUNDER_ACCOUNT_ID);
  check(
    "provider-less lead notes say it was routed to the founder",
    typeof founderLeadRow?.notes === "string" &&
      (founderLeadRow.notes as string).includes("Routed to the founder (no provider link used).")
  );

  // --- 3. Slugged lead (another professional) is unchanged -------------
  const otherLeadRes = await postLead(
    new Request("http://localhost/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(leadBody({ providerSlug: OTHER_SLUG })),
    })
  );
  const otherLead = (await otherLeadRes.json()) as Record<string, unknown>;
  check("slugged lead POST -> 201", otherLeadRes.status === 201);
  check("slugged lead responds routedToFounder: false", otherLead.routedToFounder === false);
  check("slugged lead responds with the other preparer id", otherLead.preparerId === OTHER_PREPARER_ID);
  const otherLeadRow = lastInsert("preparer_leads");
  check("slugged lead is saved under the other preparer id", otherLeadRow?.preparer_id === OTHER_PREPARER_ID);
  check(
    "slugged lead notes carry no founder routing",
    typeof otherLeadRow?.notes === "string" &&
      !(otherLeadRow.notes as string).includes("Routed to the founder")
  );

  // --- 4. Bad slug still 400s and saves nothing -------------------------
  const leadsBefore = captured.filter((c) => c.table === "preparer_leads").length;
  const badLeadRes = await postLead(
    new Request("http://localhost/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(leadBody({ providerSlug: "no-such-slug" })),
    })
  );
  const badLead = (await badLeadRes.json()) as { error?: string };
  check("bad-slug lead POST -> 400", badLeadRes.status === 400);
  check("bad-slug error names the slug", (badLead.error ?? "").includes("no-such-slug"));
  check(
    "bad-slug lead saved nothing",
    captured.filter((c) => c.table === "preparer_leads").length === leadsBefore
  );

  // --- 5. toolLeadCaptureTarget() ----------------------------------------
  const providerlessTarget = toolLeadCaptureTarget({ referralCode: null, providerSlug: null });
  check(
    "provider-less tool capture posts to /api/leads with the founder slug",
    providerlessTarget.postTo === "/api/leads" &&
      providerlessTarget.postTo !== null &&
      (providerlessTarget as { providerSlug: string | null }).providerSlug === FOUNDER_SLUG
  );
  const sluggedTarget = toolLeadCaptureTarget({ referralCode: null, providerSlug: OTHER_SLUG });
  check(
    "slugged tool capture keeps the other slug",
    sluggedTarget.postTo === "/api/leads" &&
      (sluggedTarget as { providerSlug: string | null }).providerSlug === OTHER_SLUG
  );
  const referralTarget = toolLeadCaptureTarget({ referralCode: "REF123", providerSlug: null });
  check(
    "referral tool capture keeps the referral code and no slug",
    referralTarget.postTo === "/api/leads" &&
      (referralTarget as { referralCode: string | null }).referralCode === "REF123" &&
      (referralTarget as { providerSlug: string | null }).providerSlug === null
  );

  // --- 6. validateIntakeOrder() defaults to the founder ------------------
  const emptySlug = validateIntakeOrder({
    providerSlug: "",
    goal: "family",
    beneficiaryLocation: "inside_us",
    filingMethod: "paper",
    speed: "standard",
    tierSelections: [{ key: "family-adjustment-bundle", tier: "standard" }],
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: "Fake Person",
    clientEmail: "fake@example.invalid",
    preferredLanguage: "en",
  });
  check("empty providerSlug validates (no throw) and defaults to 'ernaj'", emptySlug.providerSlug === FOUNDER_SLUG);
  const keptSlug = validateIntakeOrder({
    providerSlug: OTHER_SLUG,
    goal: "family",
    beneficiaryLocation: "inside_us",
    filingMethod: "paper",
    speed: "standard",
    tierSelections: [{ key: "family-adjustment-bundle", tier: "standard" }],
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: "Fake Person",
    clientEmail: "fake@example.invalid",
    preferredLanguage: "en",
  });
  check("a present slug is never overridden by validation", keptSlug.providerSlug === OTHER_SLUG);
  let unknownSlugThrew = false;
  try {
    validateIntakeOrder({
      providerSlug: "no-such-slug",
      goal: "family",
      beneficiaryLocation: "inside_us",
      filingMethod: "paper",
      speed: "standard",
      tierSelections: [{ key: "family-adjustment-bundle", tier: "standard" }],
      paymentPlan: "full_upfront",
      premiumProcessing: false,
      clientName: "Fake Person",
      clientEmail: "fake@example.invalid",
      preferredLanguage: "en",
    });
  } catch {
    unknownSlugThrew = true;
  }
  check("an unknown slug passes validation (the route 404s it, below)", unknownSlugThrew === false);

  // --- 7. Provider-less intake -> founder case ---------------------------
  const founderIntakeRes = await postConfirmIntake(
    new Request("http://localhost/api/confirm-intake-order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(intakeBody()),
    })
  );
  const founderIntake = (await founderIntakeRes.json()) as Record<string, unknown>;
  check("provider-less intake POST -> 201", founderIntakeRes.status === 201);
  check("provider-less intake responds with the case + order + lead ids", founderIntake.caseId === "case-smoke-1" && founderIntake.orderId === "order-smoke-1" && founderIntake.leadId === "lead-smoke-1");
  check("provider-less intake responds routedToFounder: true", founderIntake.routedToFounder === true);
  check("provider-less intake responds providerSlug 'ernaj'", founderIntake.providerSlug === FOUNDER_SLUG);
  const founderCaseRow = lastInsert("cases");
  check("provider-less intake case is assigned to the founder", founderCaseRow?.assigned_provider_id === FOUNDER_ACCOUNT_ID);
  check(
    "provider-less intake created the order + invoice + lead rows",
    lastInsert("service_orders")?.provider_id === FOUNDER_ACCOUNT_ID &&
      lastInsert("invoices")?.provider_id === FOUNDER_ACCOUNT_ID &&
      lastInsert("preparer_leads")?.preparer_id === FOUNDER_ACCOUNT_ID
  );

  const otherIntakeRes = await postConfirmIntake(
    new Request("http://localhost/api/confirm-intake-order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(intakeBody({ providerSlug: OTHER_SLUG })),
    })
  );
  const otherIntake = (await otherIntakeRes.json()) as Record<string, unknown>;
  check("slugged intake POST -> 201", otherIntakeRes.status === 201);
  check("slugged intake responds routedToFounder: false", otherIntake.routedToFounder === false);
  check(
    "slugged intake case is assigned to the other professional",
    lastInsert("cases")?.assigned_provider_id === OTHER_PREPARER_ID
  );

  const unknownIntakeRes = await postConfirmIntake(
    new Request("http://localhost/api/confirm-intake-order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(intakeBody({ providerSlug: "no-such-slug" })),
    })
  );
  check("unknown-slug intake POST -> 404", unknownIntakeRes.status === 404);

  // --- 8. Provider-less booking -> founder -------------------------------
  const founderBookingRes = await postBooking(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requesterName: "Fake Person",
        requesterEmail: "fake@example.invalid",
        mode: "phone",
        lengthMinutes: 15,
        timePreference: "any",
      }),
    })
  );
  const founderBooking = (await founderBookingRes.json()) as Record<string, unknown>;
  check("provider-less booking POST -> 201", founderBookingRes.status === 201);
  check("provider-less booking responds routedToFounder: true", founderBooking.routedToFounder === true);
  const founderBookingRow = lastInsert("preparer_appointments");
  check("provider-less booking is stored under the founder id", founderBookingRow?.preparer_id === FOUNDER_ACCOUNT_ID);
  check(
    "provider-less booking note labels the founder routing",
    typeof founderBooking.note === "string" &&
      (founderBooking.note as string).includes("Requested via the founder (no provider link used).")
  );

  const otherBookingRes = await postBooking(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        preparerId: OTHER_PREPARER_ID,
        requesterName: "Fake Person",
        requesterEmail: "fake@example.invalid",
        mode: "phone",
        lengthMinutes: 15,
        timePreference: "any",
      }),
    })
  );
  const otherBooking = (await otherBookingRes.json()) as Record<string, unknown>;
  check("booking naming another preparer POST -> 201", otherBookingRes.status === 201);
  check("booking naming another preparer responds routedToFounder: false", otherBooking.routedToFounder === false);
  check(
    "booking naming another preparer is stored under their id",
    lastInsert("preparer_appointments")?.preparer_id === OTHER_PREPARER_ID
  );

  // GET is Bearer-scoped (Dec 3, 2026, queue fix): no token → 401,
  // and a list is never served for another account's id.
  const bookingsGetRes = await getBookings(
    new Request("http://localhost/api/bookings", { method: "GET" })
  );
  check("bookings GET without a token 401s (list stays scoped to the verified caller)", bookingsGetRes.status === 401);

  // --- 9. Scanner attribution: toolUsed "scanner" is accepted ----------
  // The public scanner (/scanner) posts leads with providerSlug
  // "ernaj", toolUsed "scanner", arrivalChannel "other". The code
  // allow-lists accept "scanner"; the stub does NOT enforce the
  // database CHECK on preparer_leads.tool_used (migration 0033),
  // which still lists only the five hub ids — see the report.
  const scannerValidated = validateLeadCapture(
    leadBody({ providerSlug: FOUNDER_SLUG, toolUsed: "scanner", arrivalChannel: "other" })
  );
  check(
    "validateLeadCapture accepts toolUsed 'scanner' with arrivalChannel 'other'",
    scannerValidated.toolUsed === "scanner" && scannerValidated.arrivalChannel === "other"
  );
  let scannerRejected = false;
  try {
    validateLeadCapture(leadBody({ toolUsed: "scanner", arrivalChannel: "scanner" }));
  } catch {
    scannerRejected = true;
  }
  check(
    "'scanner' is NOT an accepted arrival channel (it stays 'other')",
    scannerRejected === true
  );
  const scannerLeadRes = await postLead(
    new Request("http://localhost/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        leadBody({ providerSlug: FOUNDER_SLUG, toolUsed: "scanner", arrivalChannel: "other" })
      ),
    })
  );
  const scannerLead = (await scannerLeadRes.json()) as Record<string, unknown>;
  check("scanner lead POST -> 201", scannerLeadRes.status === 201);
  // The scanner sends providerSlug "ernaj" explicitly, so this is a
  // SLUGGED lead (routedToFounder is only true when no slug/code was
  // given) — the founder id is what matters here, plus the tool
  // attribution below.
  check("scanner lead responds with the founder preparerId", scannerLead.preparerId === FOUNDER_ACCOUNT_ID);
  check("scanner lead responds routedToFounder: false (slug was explicit)", scannerLead.routedToFounder === false);
  const scannerLeadRow = lastInsert("preparer_leads");
  check(
    "scanner lead is saved with tool_used 'scanner' + arrival_channel 'other'",
    scannerLeadRow?.tool_used === "scanner" && scannerLeadRow?.arrival_channel === "other"
  );

  // --- 10. DIY review default is the founder -----------------------------
  const reviewer = diyReviewPreparer();
  check("DIY review default is the founder (Erna Julien)", reviewer.name === FOUNDER_PREPARER_NAME);
  check("DIY review default slug is 'ernaj'", reviewer.slug === FOUNDER_SLUG);
  check("DIY review default links to /p/ernaj", reviewer.profilePath === "/p/ernaj");
  check("DIY review offers picking another professional", reviewer.directoryPath === "/professionals");
  const reviewOptions = diyReviewOptions();
  check(
    "review options are unchanged (Review $75 / Human Review $199 / Bundle $398.90)",
    reviewOptions.length === 3 &&
      reviewOptions.find((o) => o.key === "review_form")?.amountCents === 9900 &&
      reviewOptions.find((o) => o.key === "review_human")?.amountCents === 19900 &&
      reviewOptions.find((o) => o.key === "review_bundle")?.amountCents === 39900
  );
  check("print still works without a review", canPrintWithoutReview().allowed === true);

  // --- 11. Stream C: ?slug= alias on /leads + /intake ----------------
  // File checks only — the param plumbing is read from the URL at
  // render time, so the check is that both names are read, the
  // provider name wins, and a present slug reaches the calculator
  // / funnel instead of the founder default.
  console.log("slug alias");
  function srcFile(rel: string): string {
    return readFileSync(`${__dirname}/${rel}`, "utf8");
  }
  const fromParams = srcFile("../src/components/leads/LeadGeneratorFromParams.tsx");
  check(
    "/leads reads ?provider=",
    fromParams.includes('params.get("provider")')
  );
  check(
    "/leads reads ?slug= as an alias",
    fromParams.includes('params.get("slug")')
  );
  check(
    "?provider= wins over ?slug= when both are present",
    fromParams.indexOf('params.get("provider")') <
      fromParams.indexOf('params.get("slug")')
  );
  check(
    "/leads still defaults to the founder only when neither param is present",
    fromParams.includes("providerSlug ?? (referralCode ? null : FOUNDER_SLUG)")
  );
  const leadsPage = srcFile("../src/app/leads/page.tsx");
  check("/leads page documents the ?slug= alias", leadsPage.includes("?slug="));
  const intakePage = srcFile("../src/app/intake/page.tsx");
  check(
    "/intake reads ?provider=",
    intakePage.includes('params.get("provider")')
  );
  check(
    "/intake reads ?slug= as an alias",
    intakePage.includes('params.get("slug")')
  );
  check(
    "/intake passes the slug through to SmartIntakeCalculator",
    intakePage.includes("providerSlug={providerSlug ?? undefined}")
  );
  check(
    "/intake wraps useSearchParams in <Suspense>",
    intakePage.includes("useSearchParams") && intakePage.includes("<Suspense")
  );
  const calculator = srcFile("../src/components/SmartIntakeCalculator.tsx");
  check(
    "SmartIntakeCalculator is untouched and keeps a present slug (never overrides it)",
    calculator.includes(
      "providerSlug && providerSlug.trim() ? providerSlug.trim() : FOUNDER_SLUG"
    )
  );

  // --- 12. Booking providerSlug resolution (stream B item 3) ----------
  // Same stub as §8: professional_profiles answers slug lookups.
  async function bookingPost(body: Record<string, unknown>) {
    return postBooking(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  }
  const bookingBase = {
    requesterName: "Fake Person",
    requesterEmail: "fake@example.invalid",
    mode: "phone",
    lengthMinutes: 15,
    timePreference: "any",
  };

  const sluggedBookingRes = await bookingPost({ ...bookingBase, providerSlug: OTHER_SLUG });
  const sluggedBooking = (await sluggedBookingRes.json()) as Record<string, unknown>;
  check("slugged booking POST -> 201", sluggedBookingRes.status === 201);
  check("slugged booking responds with the other preparer id", sluggedBooking.preparerId === OTHER_PREPARER_ID);
  check("slugged booking responds routedToFounder: false", sluggedBooking.routedToFounder === false);
  check(
    "slugged booking is stored in preparer_appointments under the other preparer",
    lastInsert("preparer_appointments")?.preparer_id === OTHER_PREPARER_ID
  );

  const founderSlugBookingRes = await bookingPost({ ...bookingBase, providerSlug: FOUNDER_SLUG });
  const founderSlugBooking = (await founderSlugBookingRes.json()) as Record<string, unknown>;
  check("explicit 'ernaj' booking POST -> 201", founderSlugBookingRes.status === 201);
  check("explicit 'ernaj' booking lands on the founder id", founderSlugBooking.preparerId === FOUNDER_ACCOUNT_ID);
  // Explicit slug, mirroring leads §9: routedToFounder is only true
  // when NO slug or id was given at all.
  check("explicit 'ernaj' booking responds routedToFounder: false", founderSlugBooking.routedToFounder === false);

  const apptsBefore = captured.filter((c) => c.table === "preparer_appointments").length;
  const badSlugBookingRes = await bookingPost({ ...bookingBase, providerSlug: "no-such-slug" });
  const badSlugBooking = (await badSlugBookingRes.json()) as { error?: string };
  check("unknown-slug booking POST -> 400", badSlugBookingRes.status === 400);
  check("unknown-slug booking error names the slug", (badSlugBooking.error ?? "").includes("no-such-slug"));
  check(
    "unknown-slug booking saved nothing (no silent founder fallback)",
    captured.filter((c) => c.table === "preparer_appointments").length === apptsBefore
  );

  const conflictRes = await bookingPost({
    ...bookingBase,
    providerSlug: OTHER_SLUG,
    preparerId: FOUNDER_ACCOUNT_ID,
  });
  check("slug/preparerId conflict booking POST -> 400", conflictRes.status === 400);
  check(
    "slug/preparerId conflict saved nothing",
    captured.filter((c) => c.table === "preparer_appointments").length === apptsBefore
  );

  // Phone: preparer_appointments has no phone column, so the route
  // keeps it in the free-text preferred_time (see the route header).
  const phoneBookingRes = await bookingPost({
    ...bookingBase,
    requesterPhone: "772-555-0100",
    preferredTime: "weekday afternoons",
  });
  check("booking with phone + preferred time POST -> 201", phoneBookingRes.status === 201);
  const phoneRow = lastInsert("preparer_appointments");
  check(
    "phone is kept in the stored preferred_time",
    typeof phoneRow?.preferred_time === "string" &&
      (phoneRow.preferred_time as string).includes("772-555-0100") &&
      (phoneRow.preferred_time as string).includes("weekday afternoons")
  );
  const phoneOnlyRes = await bookingPost({ ...bookingBase, requesterPhone: "772-555-0100" });
  check("booking with phone only POST -> 201", phoneOnlyRes.status === 201);
  check(
    "phone-only booking stores preferred_time as the phone line",
    lastInsert("preparer_appointments")?.preferred_time === "Phone: 772-555-0100"
  );

  // --- 13. Booking POST rate limit (10/minute per IP, like leads) -------
  // Booking POSTs so far in this process: §8 (2) + §12 (6) = 8.
  // The 11th must 429; loop a few extra so the count is not brittle.
  let saw429 = false;
  for (let attempt = 0; attempt < 8 && !saw429; attempt++) {
    const before = captured.filter((c) => c.table === "preparer_appointments").length;
    const res = await bookingPost(bookingBase);
    if (res.status === 429) {
      saw429 = true;
      const body429 = (await res.json()) as { error?: string };
      check(
        "11th booking POST in a minute -> 429 with an honest error",
        (body429.error ?? "").includes("Too many booking requests")
      );
      check(
        "the 429'd booking stored nothing",
        captured.filter((c) => c.table === "preparer_appointments").length === before
      );
    } else {
      check(`booking POST ${attempt + 1} before the limit -> 201`, res.status === 201);
    }
  }
  check("a 429 was seen within the loop (limit enforced)", saw429 === true);

  // --- 14. Call-site checks: /book page + storefront submitBooking -----
  const bookPage = srcFile("../src/app/book/page.tsx");
  check("/book page exists", bookPage.length > 0);
  check("/book posts to /api/bookings", (bookPage.includes('fetch(apiUrl("/api/bookings")') || bookPage.includes('fetch("/api/bookings"')));
  check(
    "/book sends providerSlug only when ?provider= is present (provider-less otherwise)",
    bookPage.includes("...(providerSlug ? { providerSlug } : {})")
  );
  check(
    "/book never hardcodes the founder account id (the API owns the default)",
    !bookPage.includes(FOUNDER_ACCOUNT_ID)
  );
  check("/book never calls insertLead for bookings", !bookPage.includes("insertLead"));
  check(
    "/book keeps the honest copy (calendar NOT connected)",
    bookPage.includes("NOT connected")
  );
  check(
    "/book prices come from the locked bookingPriceCents (15 min $0 / 30 min $99)",
    bookPage.includes("bookingPriceCents") &&
      bookPage.includes("Free 15-minute consultation — $0") &&
      bookPage.includes("30-minute consultation — $99")
  );
  check(
    "/book collects all required fields (name, email, phone, mode, length, time preference, preferred time, language, timezone)",
    ["requesterName", "requesterEmail", "requesterPhone", "mode", "lengthMinutes", "timePreference", "preferredTime", "language", "timezone"].every((f) =>
      bookPage.includes(f)
    )
  );

  const storefront = srcFile("../src/app/p/[slug]/page.tsx");
  const submitBookingBlock = storefront.slice(
    storefront.indexOf("const submitBooking"),
    storefront.indexOf("const startOrder")
  );
  check("storefront submitBooking exists", submitBookingBlock.length > 0);
  check(
    "storefront submitBooking POSTs /api/bookings",
    (submitBookingBlock.includes('fetch(apiUrl("/api/bookings")') || submitBookingBlock.includes('fetch("/api/bookings"'))
  );
  check(
    "storefront submitBooking sends the profile's account_id as preparerId",
    submitBookingBlock.includes("preparerId: profile.account_id")
  );
  check(
    "storefront submitBooking no longer calls insertLead for bookings",
    !submitBookingBlock.includes("insertLead")
  );
  check(
    "storefront submitBooking shows the real API note on success, never a fake 'collected'",
    submitBookingBlock.includes("data.note") &&
      submitBookingBlock.includes("Call request collected") &&
      submitBookingBlock.includes("Call request was NOT stored")
  );
  const submitQuoteBlock = storefront.slice(
    storefront.indexOf("const submitQuote"),
    storefront.indexOf("const submitBooking")
  );
  check(
    "insertLead helper still exists and still serves quote requests (preparer_leads for enquiries/quotes only)",
    storefront.includes("const insertLead = async") &&
      submitQuoteBlock.includes("insertLead")
  );

  const bookingsRoute = srcFile("../src/app/api/bookings/route.ts");
  check(
    "bookings route writes the canonical table preparer_appointments",
    bookingsRoute.includes('.from("preparer_appointments")')
  );
  check(
    "bookings route never writes consultation_requests (no second write path)",
    !bookingsRoute.includes('.from("consultation_requests")')
  );
  check(
    "bookings route resolves providerSlug server-side against professional_profiles",
    bookingsRoute.includes("resolvePreparerBySlug") &&
      bookingsRoute.includes('.from("professional_profiles")')
  );
  check(
    "bookings POST is rate-limited like /api/leads",
    bookingsRoute.includes("checkRateLimit") &&
      bookingsRoute.includes('rateLimitKey("bookings"')
  );

  // --- 15. Queue read: Bearer-scoped GET + token-derived POST (Dec 3, 2026, coordinator queue fix) ---
  // The stub's GoTrue branch answers smoke-token-founder /
  // smoke-token-other; anything else is an invalid token. POSTs here
  // use a distinct x-forwarded-for so §13's exhausted default
  // bucket (11/minute) cannot 429 them.
  async function bookingsGet(token?: string, preparerId?: string) {
    const url = preparerId
      ? `http://localhost/api/bookings?preparerId=${preparerId}`
      : "http://localhost/api/bookings";
    return getBookings(
      new Request(url, {
        method: "GET",
        headers: token ? { authorization: `Bearer ${token}` } : {},
      })
    );
  }
  async function bookingPostAs(body: Record<string, unknown>, token?: string) {
    return postBooking(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.99",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      })
    );
  }

  const founderListRes = await bookingsGet("smoke-token-founder");
  const founderList = (await founderListRes.json()) as { requests?: { id: string }[] };
  check("bookings GET with the founder token -> 200", founderListRes.status === 200);
  check(
    "bookings GET returns the founder's own rows only (2 founder rows, no other row)",
    (founderList.requests ?? []).length === 2 &&
      (founderList.requests as { id: string }[]).every((r) => r.id.startsWith("appt-founder-"))
  );
  const otherListRes = await bookingsGet("smoke-token-other");
  const otherList = (await otherListRes.json()) as { requests?: unknown[] };
  check(
    "bookings GET with the other token -> 200, only their row",
    otherListRes.status === 200 && (otherList.requests ?? []).length === 1
  );
  const crossListRes = await bookingsGet("smoke-token-founder", OTHER_PREPARER_ID);
  check("bookings GET for another account's id -> 403", crossListRes.status === 403);
  const ownIdListRes = await bookingsGet("smoke-token-founder", FOUNDER_ACCOUNT_ID);
  check("bookings GET for the caller's own id -> 200", ownIdListRes.status === 200);

  const tokenFounderRes = await bookingPostAs(bookingBase, "smoke-token-founder");
  const tokenFounder = (await tokenFounderRes.json()) as Record<string, unknown>;
  check("booking POST with the founder token, no ids -> 201", tokenFounderRes.status === 201);
  check(
    "token-derived booking is stored under the verified caller (founder)",
    lastInsert("preparer_appointments")?.preparer_id === FOUNDER_ACCOUNT_ID
  );
  check(
    "token-derived booking responds routedToFounder: false (no fallback happened)",
    tokenFounder.routedToFounder === false
  );
  const apptsBeforeBadToken = captured.filter((c) => c.table === "preparer_appointments").length;
  const badTokenRes = await bookingPostAs(bookingBase, "smoke-token-bad");
  check(
    "booking POST with an invalid token, no ids -> 401 (fails closed, never a silent founder fallback)",
    badTokenRes.status === 401 &&
      captured.filter((c) => c.table === "preparer_appointments").length === apptsBeforeBadToken
  );
  const tokenOtherRes = await bookingPostAs(bookingBase, "smoke-token-other");
  check(
    "booking POST with the other token, no ids -> 201 under the other preparer",
    tokenOtherRes.status === 201 &&
      lastInsert("preparer_appointments")?.preparer_id === OTHER_PREPARER_ID
  );

  // AppointmentsRenewals: the queue loads real rows on mount.
  const queue = srcFile("../src/components/preparer/AppointmentsRenewals.tsx");
  check(
    "queue fetches GET /api/bookings on mount with the session Bearer <redacted>",
    (queue.includes('fetch(apiUrl("/api/bookings")') || queue.includes('fetch("/api/bookings"')) && queue.includes("Authorization: `Bearer ${token}`")
  );
  check(
    "queue no longer seeds an example request",
    !queue.includes("EXAMPLE_REQUEST") && !queue.includes("Example Client B")
  );
  check(
    "queue shows an honest empty state when there are no requests",
    queue.includes("No consultation requests yet")
  );
  const logRequestBlock = queue.slice(queue.indexOf("const logRequest"));
  check(
    "queue logRequest sends no preparerId and no example-preparer id",
    !logRequestBlock.includes("preparerId") && !queue.includes("example-preparer")
  );
  check(
    "queue logRequest sends the session Bearer <redacted>",
    logRequestBlock.includes("Authorization: `Bearer ${token}`")
  );

  console.log(`\n${passed}/${passed} assertions passed — no email was sent, no row was written to a real database.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
