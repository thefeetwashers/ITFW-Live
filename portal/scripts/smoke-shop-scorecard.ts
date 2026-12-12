// Smoke test: SHOP QUALITY SCORECARD (Dec 12, 2026 — Expert
// Additions Round 2, item 4). Run with:
//   npx -y tsx scripts/smoke-shop-scorecard.ts
//
// FAKE DATA ONLY. No real Supabase call is made: the lib is driven
// through an in-memory fake AdminClient (the smoke-owner-view
// pattern) whose tables are rows built in this script, and the
// route is called with Supabase env cleared (501, fail closed).
//
// Proves:
//   1. The owner gate: founder + admin pass; tenant 403; none 401.
//   2. Real tallies: case counts, PAID-order counts (open invoices
//      never counted), and the retake rate — 1 retake of 4 reviewed
//      = 25% for the founder fixture; 0 of 1 = 0% for the attorney.
//   3. The empty denominator: a shop with NO reviewed documents
//      gets retakeRatePct null ("collecting"), never 0%.
//   4. Desk + sign-off tallies land on the right shops when their
//      tables answer; when filing_desk_cases answers 42P01 the
//      whole Desk block reports not_live and shows no number, and
//      a non-schema failure reports unreadable — never a guess.
//   5. Complaints are NEVER a number: complaintCount is null on
//      every row and the collecting note is in the body.
//   6. Frame only: no shop row carries a content key (no file
//      names, no amounts, no messages) — the row key set is exact.
//   7. Route 501 fail-closed + the page is noindex + the Owner
//      landing links the scorecard.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import {
  getShopScorecard,
  type ShopScorecard,
  type ShopScorecardRow,
} from "../src/lib/shopScorecard";
import type {
  AdminClient,
  AdminCaller,
  DbResult,
} from "../src/lib/adminVerifications";
import { GET as scorecardGet } from "../src/app/api/admin/shop-scorecard/route";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

type Row = Record<string, unknown>;

class FakeQuery {
  constructor(private readonly result: DbResult) {}
  insert(): FakeQuery {
    return this;
  }
  update(): FakeQuery {
    return this;
  }
  select(): FakeQuery {
    return this;
  }
  eq(): FakeQuery {
    return this;
  }
  in(): FakeQuery {
    return this;
  }
  order(): FakeQuery {
    return this;
  }
  limit(): FakeQuery {
    return this;
  }
  async single(): Promise<DbResult> {
    return this.result;
  }
  async maybeSingle(): Promise<DbResult> {
    return this.result;
  }
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?:
      | ((value: DbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.result).then(onfulfilled, onrejected);
  }
}

function fakeAdmin(
  tables: Record<string, Row[]>,
  errors: Record<string, { message: string; code?: string } | null> = {}
): AdminClient {
  return {
    from(table: string) {
      const err = errors[table] ?? null;
      return new FakeQuery({
        data: err ? null : (tables[table] ?? []),
        error: err,
      }) as never;
    },
  } as unknown as AdminClient;
}

const ATTY = "attorney-account-1";
const PREP2 = "preparer-account-2";

function baseTables(): Record<string, Row[]> {
  return {
    professional_profiles: [
      {
        account_id: FOUNDER_ACCOUNT_ID,
        company_name: "Main House",
        slug: "ernaj",
        role: "preparer",
        subscription_plan: "",
        subscription_status: "",
        current_period_end: null,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        account_id: ATTY,
        company_name: "Atty Law",
        slug: "atty-law",
        role: "attorney",
        subscription_plan: "attorney_monthly",
        subscription_status: "active",
        current_period_end: "2027-01-01T00:00:00Z",
        created_at: "2026-02-01T00:00:00Z",
      },
      {
        account_id: PREP2,
        company_name: "New Prep",
        slug: "new-prep",
        role: "preparer",
        subscription_plan: "preparer_monthly",
        subscription_status: "trialing",
        current_period_end: null,
        created_at: "2026-03-01T00:00:00Z",
      },
    ],
    accounts: [
      { id: FOUNDER_ACCOUNT_ID, full_name: "Erna Julien", verification_status: "verified", is_verified: true },
      { id: ATTY, full_name: "Ann Attorney", verification_status: "verified", is_verified: true },
      { id: PREP2, full_name: "Paul Preparer", verification_status: "pending", is_verified: false },
    ],
    cases: [
      { id: "c1", assigned_provider_id: FOUNDER_ACCOUNT_ID },
      { id: "c2", assigned_provider_id: FOUNDER_ACCOUNT_ID },
      { id: "c3", assigned_provider_id: ATTY },
      { id: "c4", assigned_provider_id: PREP2 },
    ],
    invoices: [
      { case_id: "c1", status: "paid" },
      { case_id: "c1", status: "paid" },
      { case_id: "c2", status: "open" },
      { case_id: "c3", status: "paid" },
      { case_id: "c4", status: "paid" },
    ],
    documents: [
      { case_id: "c1", review_status: "accepted" },
      { case_id: "c1", review_status: "accepted" },
      { case_id: "c1", review_status: "accepted" },
      { case_id: "c1", review_status: "retake_requested" },
      { case_id: "c2", review_status: "under_review" },
      { case_id: "c3", review_status: "accepted" },
    ],
    filing_desk_cases: [
      { attorney_id: ATTY, status: "returned", fee_status: "paid" },
      { attorney_id: ATTY, status: "received", fee_status: "unpaid" },
    ],
    supervisor_signoffs: [
      { supervisor_account_id: ATTY, status: "approved" },
      { supervisor_account_id: ATTY, status: "approved" },
      { supervisor_account_id: ATTY, status: "submitted" },
    ],
  };
}

const FOUNDER: AdminCaller = { accountId: FOUNDER_ACCOUNT_ID, role: "preparer" };
const ADMIN: AdminCaller = { accountId: "admin-account-id", role: "admin" };
const TENANT: AdminCaller = { accountId: PREP2, role: "preparer" };

function shop(body: Record<string, unknown>, accountId: string): ShopScorecardRow {
  const card = body.scorecard as ShopScorecard;
  const found = card.shops.find((s) => s.accountId === accountId);
  assert.ok(found, `shop ${accountId} exists`);
  return found as ShopScorecardRow;
}

async function main() {
  // --- 1. Gate -------------------------------------------------------
  {
    const none = await getShopScorecard(fakeAdmin(baseTables()), null);
    check("no caller -> 401", none.status === 401);
    const tenant = await getShopScorecard(fakeAdmin(baseTables()), TENANT);
    check("tenant -> 403 with no scorecard", tenant.status === 403 && !("scorecard" in tenant.body));
    const admin = await getShopScorecard(fakeAdmin(baseTables()), ADMIN);
    check("admin -> 200", admin.status === 200);
  }

  // --- 2–3, 5–6. Full fixture ---------------------------------------
  {
    const { status, body } = await getShopScorecard(fakeAdmin(baseTables()), FOUNDER);
    check("founder -> 200", status === 200);
    const card = body.scorecard as ShopScorecard;

    const founder = shop(body, FOUNDER_ACCOUNT_ID);
    check("founder sorts first + isFounder", card.shops[0].accountId === FOUNDER_ACCOUNT_ID && founder.isFounder);
    check("founder case count 2", founder.caseCount === 2);
    check("founder paid orders 2 (open invoice not counted)", founder.paidOrderCount === 2);
    check(
      "founder retake rate 25% (1 of 4 reviewed)",
      founder.documents.reviewed === 4 &&
        founder.documents.retakes === 1 &&
        founder.documents.retakeRatePct === 25
    );

    const atty = shop(body, ATTY);
    check("attorney paid orders 1", atty.paidOrderCount === 1);
    check(
      "attorney retake rate 0% (0 of 1 reviewed)",
      atty.documents.reviewed === 1 && atty.documents.retakeRatePct === 0
    );
    check(
      "attorney desk tallies (2 sent, 1 returned, 1 fee paid, 1 unpaid)",
      atty.desk !== null &&
        atty.desk.cases === 2 &&
        atty.desk.completed === 1 &&
        atty.desk.feesPaid === 1 &&
        atty.desk.feesUnpaid === 1
    );
    check(
      "attorney sign-off tallies (2 approved, 1 waiting)",
      atty.signoff !== null &&
        atty.signoff.approved === 2 &&
        atty.signoff.submitted === 1 &&
        atty.signoff.returned === 0
    );
    check("founder desk is null (not an attorney)", founder.desk === null);

    const prep2 = shop(body, PREP2);
    check(
      "no reviewed documents -> retake rate null (collecting)",
      prep2.documents.reviewed === 0 && prep2.documents.retakeRatePct === null
    );

    check(
      "complaints are never a number",
      card.shops.every((s) => s.complaintCount === null) &&
        card.complaintsNote.includes("no complaint record")
    );
    check(
      "desk + sign-off tables report live",
      card.deskTable === "live" && card.signoffTable === "live"
    );

    const allowedKeys = new Set([
      "accountId", "companyName", "ownerName", "slug", "role", "isFounder",
      "verificationStatus", "isVerified", "rentPlan", "rentStatus",
      "rentPeriodEnd", "caseCount", "paidOrderCount", "documents", "desk",
      "signoff", "complaintCount",
    ]);
    check(
      "frame only: shop rows carry exactly the frame keys",
      card.shops.every((s) =>
        Object.keys(s).every((k) => allowedKeys.has(k))
      )
    );
    const serialized = JSON.stringify(body);
    check(
      "no content leaks in the body (no file names / amounts)",
      !serialized.includes("file_name") &&
        !serialized.includes("service_fee") &&
        !serialized.includes("retake_note")
    );
  }

  // --- 4. Optional tables degrade honestly ---------------------------
  {
    const { body } = await getShopScorecard(
      fakeAdmin(baseTables(), {
        filing_desk_cases: { message: "relation does not exist", code: "42P01" },
        supervisor_signoffs: { message: "connection reset" },
      }),
      FOUNDER
    );
    const card = body.scorecard as ShopScorecard;
    check("desk table 42P01 -> not_live", card.deskTable === "not_live");
    check("sign-off failure -> unreadable", card.signoffTable === "unreadable");
    check(
      "no desk/sign-off numbers anywhere when not live",
      card.shops.every((s) => s.desk === null && s.signoff === null)
    );
    check(
      "core tallies still read",
      shop(body, FOUNDER_ACCOUNT_ID).caseCount === 2
    );
  }

  // --- 7. Route + source guards ---------------------------------------
  {
    const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const savedService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    const res = await scorecardGet(new Request("http://localhost/api/admin/shop-scorecard"));
    check("route 501 with Supabase unconfigured", res.status === 501);
    process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = savedService;
  }
  {
    const page = file("../src/app/admin/shop-scorecard/page.tsx");
    check("page is noindex", page.includes("index: false"));
    const landing = file("../src/components/admin/OwnerLanding.tsx");
    check("owner landing links the scorecard", landing.includes("/admin/shop-scorecard"));
    const lib = file("../src/lib/shopScorecard.ts");
    check(
      "lib never selects a content column",
      !lib.includes("file_name") &&
        !lib.includes("retake_note") &&
        !lib.includes("service_fee_cents")
    );
  }

  console.log(`\n${passed} assertions passed — shop quality scorecard.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
