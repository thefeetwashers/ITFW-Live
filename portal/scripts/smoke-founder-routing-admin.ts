// Smoke test: founder-routing admin surface (Dec 3, 2026) —
// Step 0 code support + §7a full admin case visibility + Step 6
// real verification queue and admin read views.
// Run with:
//   npx -y tsx scripts/smoke-founder-routing-admin.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-stripe.ts.)
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made
// and no live write happens: the verification / clients / payments
// logic is driven through the shared lib functions with an
// in-memory fake AdminClient (same shape as the minimal client in
// src/lib/adminVerifications.ts, following the
// scripts/smoke-webhook-fix.ts pattern), and the routes are called
// with Supabase env vars cleared (501, fail closed) or pointed at
// a fake host (401 before any DB read). No account is created, no
// password is used, nothing is charged.
//
// Proves:
//   1. Step 0 (verified from code, not invented): the login route
//      refuses a Google token for founder/admin accounts
//      server-side; /api/me returns the stored accounts.role;
//      redirectAfterLogin sends admin/founder to
//      /admin/verifications; paywall decidePaidAccess allows
//      admin/founder (support access).
//   2. §7a: myCasesScope gives admin/founder the full ("admin")
//      scope — NOT a 403 — while client/law_student still scope to
//      client_id and preparer/attorney/nonprofit still scope to
//      assigned_provider_id, and an unknown role is still denied.
//      canViewCase (frame) returns true for founder_admin and is
//      unchanged for client / preparer / teacher. NOTE Dec 10, 2026:
//      the TWO-HOUSE LAW superseded §7a for case CONTENTS —
//      canViewCaseContents now returns FALSE for founder_admin on a
//      storefront case with no logged grant (asserted below; full
//      matrix in scripts/smoke-tenant-isolation.ts). myCasesScope
//      itself is server scope, not changed by this script's stream.
//   3. Verification queue API gates non-admins with 403 (and no
//      caller with 401) on list, decide, clients and payments;
//      an admin list returns pending preparer/attorney/nonprofit
//      rows only (verified, client and admin rows excluded).
//   4. Self-approval is blocked: deciding the admin's own account
//      returns 403 and changes nothing.
//   5. Verification POST sets all five fields: approve writes
//      verification_status 'verified', is_verified true,
//      verified_at, verified_by (the admin id) and
//      verification_notes; reject writes 'rejected', is_verified
//      false, verified_at null, verified_by and the reason.
//      request_more_info updates only the notes and leaves the
//      status pending.
//   6. Route level (fail closed): GET/POST /api/admin/verifications
//      with Supabase env cleared -> 501; with a fake host and no
//      token -> 401. GET /api/my-cases with no token -> 401.
//   7. Locked prices untouched: LOCKED_STRIPE_PRICE_COUNT is 132.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { myCasesScope } from "../src/lib/caseReadiness";
import {
  canViewCase,
  canViewCaseContents,
  canViewCaseFrame,
} from "../src/lib/isolation";
import { redirectAfterLogin } from "../src/lib/loginCodes";
import { decidePaidAccess, type PaidAccessEvidence } from "../src/lib/paywall";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  buildVerificationUpdate,
  decideVerification,
  getMoneyLadderExample,
  listAdminClients,
  listAdminPayments,
  listVerificationQueue,
  requireAdmin,
  type AdminClient,
  type AdminCaller,
  type DbResult,
  type MoneyLadderExample,
} from "../src/lib/adminVerifications";
import { GET as verificationsGet, POST as verificationsPost } from "../src/app/api/admin/verifications/route";
import { GET as moneyLadderGet } from "../src/app/api/admin/money-ladder/route";
import { GET as myCasesGet } from "../src/app/api/my-cases/route";
import { GET as meGet } from "../src/app/api/me/route";

// No live backends in this test: clear the env vars the routes read.
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.STRIPE_SECRET_KEY = "";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

// ---------------------------------------------------------------------------
// In-memory fake Supabase admin client (same shape as the minimal
// AdminClient the admin-verifications lib needs; adapted from
// scripts/smoke-webhook-fix.ts, plus .in() and .order()).
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
let idCounter = 0;

class FakeQuery {
  private op: "insert" | "update" | "select" | null = null;
  private insertRows: Row[] = [];
  private updateValues: Row = {};
  private filters: [string, unknown][] = [];
  private inFilters: [string, unknown[]][] = [];
  private orderBy: { column: string; ascending: boolean } | null = null;
  private singleMode: "single" | "maybeSingle" | null = null;
  private limitN: number | null = null;

  constructor(
    private store: Record<string, Row[]>,
    private table: string
  ) {}

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(values: Row): this {
    this.op = "update";
    this.updateValues = values;
    return this;
  }
  select(_columns?: string): this {
    if (this.op !== "update") this.op = "select";
    return this;
  }
  eq(column: string, value: unknown): this {
    this.filters.push([column, value]);
    return this;
  }
  in(column: string, values: unknown[]): this {
    this.inFilters.push([column, values]);
    return this;
  }
  order(column: string, options?: { ascending?: boolean }): this {
    this.orderBy = { column, ascending: options?.ascending !== false };
    return this;
  }
  single(): this {
    this.singleMode = "single";
    return this;
  }
  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private run(): DbResult {
    const rows = this.store[this.table] ?? (this.store[this.table] = []);
    const match = (r: Row) =>
      this.filters.every(([c, v]) => r[c] === v) &&
      this.inFilters.every(([c, vs]) => vs.includes(r[c]));
    if (this.op === "insert") {
      const inserted = this.insertRows.map((r) => ({
        ...r,
        id: r.id ?? `fake-${++idCounter}`,
      }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }
    if (this.op === "update") {
      const targets = rows.filter(match);
      for (const t of targets) Object.assign(t, this.updateValues);
      return { data: targets, error: null };
    }
    let out = rows.filter(match);
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      out = [...out].sort((a, b) => {
        const av = String(a[column] ?? "");
        const bv = String(b[column] ?? "");
        return ascending ? (av < bv ? -1 : av > bv ? 1 : 0) : av < bv ? 1 : av > bv ? -1 : 0;
      });
    }
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    if (this.singleMode === "single") {
      return out.length === 1
        ? { data: out[0], error: null }
        : { data: null, error: { message: "single row expected" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: out[0] ?? null, error: null };
    }
    return { data: out, error: null };
  }
}

function fakeAdmin(store: Record<string, Row[]>): AdminClient {
  return {
    from: (table: string) => new FakeQuery(store, table) as never,
  };
}

const ADMIN_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const PREPARER_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ATTORNEY_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const NONPROFIT_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const CLIENT_ID = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const VERIFIED_PREPARER_ID = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const NOW = "2026-12-03T16:00:00.000Z";

const adminCaller: AdminCaller = { accountId: ADMIN_ID, role: "admin" };
const preparerCaller: AdminCaller = { accountId: PREPARER_ID, role: "preparer" };
const clientCaller: AdminCaller = { accountId: CLIENT_ID, role: "client" };

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: ADMIN_ID, full_name: "Admin", email: "nipteiapp@gmail.com", phone: null, role: "admin", verification_status: "not_required", is_verified: false, is_active: true, created_at: "2026-12-03T00:00:00.000Z" },
      { id: PREPARER_ID, full_name: "Pending Preparer", email: "prep@example.test", phone: "555-0100", role: "preparer", verification_status: "pending", is_verified: false, verification_notes: null, is_active: true, created_at: "2026-12-01T00:00:00.000Z" },
      { id: ATTORNEY_ID, full_name: "Pending Attorney", email: "atty@example.test", phone: null, role: "attorney", verification_status: "pending", is_verified: false, verification_notes: null, is_active: true, created_at: "2026-12-02T00:00:00.000Z" },
      { id: NONPROFIT_ID, full_name: "Pending Nonprofit", email: "np@example.test", phone: null, role: "nonprofit", verification_status: "pending", is_verified: false, verification_notes: null, is_active: true, created_at: "2026-12-02T12:00:00.000Z" },
      { id: CLIENT_ID, full_name: "Some Client", email: "client@example.test", phone: null, role: "client", verification_status: "not_required", is_verified: false, is_active: true, created_at: "2026-12-01T00:00:00.000Z" },
      { id: VERIFIED_PREPARER_ID, full_name: "Verified Preparer", email: "verified@example.test", phone: null, role: "preparer", verification_status: "verified", is_verified: true, verified_at: "2026-11-20T00:00:00.000Z", verified_by: ADMIN_ID, verification_notes: "Approved.", is_active: true, created_at: "2026-11-01T00:00:00.000Z" },
    ],
    professional_profiles: [
      { account_id: PREPARER_ID, bar_number: null, bar_states: [], eoir_number: null, accreditation_level: null, accreditation_expiry: null },
      { account_id: ATTORNEY_ID, bar_number: "FL-12345", bar_states: ["Florida"], eoir_number: null, accreditation_level: null, accreditation_expiry: null },
      { account_id: NONPROFIT_ID, bar_number: null, bar_states: [], eoir_number: "EOIR-999", accreditation_level: "Full", accreditation_expiry: "2027-06-30" },
    ],
    subscriptions: [
      { id: "sub-1", account_id: PREPARER_ID, price_key: "subscription_preparer", price_id: "price_fake_prep", plan: "subscription_preparer", status: "active", stripe_subscription_id: "sub_fake_1", stripe_customer_id: "cus_fake_1", stripe_checkout_session_id: "cs_fake_1", current_period_end: null, paid_at: "2026-12-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" },
      { id: "sub-2", account_id: CLIENT_ID, price_key: "member_monthly", price_id: "price_fake_member", plan: "member_monthly", status: "past_due", stripe_subscription_id: "sub_fake_2", stripe_customer_id: "cus_fake_2", stripe_checkout_session_id: "cs_fake_2", current_period_end: null, paid_at: "2026-11-15T00:00:00.000Z", created_at: "2026-11-15T00:00:00.000Z" },
    ],
    invoices: [
      { id: "inv-1", case_id: "case-fake-1", client_id: CLIENT_ID, description: "DIY — I-485", form_code: "I-485", service_fee_cents: 2500, uscis_fee_cents: 0, status: "paid", paid_at: "2026-12-01T00:00:00.000Z" },
      { id: "inv-2", case_id: "case-fake-1", client_id: CLIENT_ID, description: "Draft invoice", form_code: null, service_fee_cents: 99900, uscis_fee_cents: 0, status: "draft", paid_at: null },
    ],
  };
}

async function main() {
  // 1) Step 0 — verified from code.
  console.log("step 0: admin login + role + redirect (code checks)");
  const loginSrc = file("../src/app/api/auth/login/route.ts");
  check(
    "login route refuses a Google token for founder/admin server-side (403)",
    loginSrc.includes('accountRole === "founder" || accountRole === "admin"') &&
      loginSrc.includes("Founder/Admin login is email + code only")
  );
  const meSrc = file("../src/app/api/me/route.ts");
  check(
    "/api/me returns the stored accounts role",
    meSrc.includes('select("id, role, verification_status")') &&
      meSrc.includes("role: row.role")
  );
  check(
    "redirectAfterLogin sends admin to /app/admin/verifications",
    redirectAfterLogin("admin") === "/app/admin/verifications"
  );
  check(
    "redirectAfterLogin sends founder to /app/admin/verifications",
    redirectAfterLogin("founder") === "/app/admin/verifications"
  );
  check(
    "redirectAfterLogin still sends preparer to /app/preparer-dashboard and client to /app/portal",
    redirectAfterLogin("preparer") === "/app/preparer-dashboard" &&
      redirectAfterLogin("client") === "/app/portal"
  );
  const paywallEvidence: PaidAccessEvidence = {
    role: "admin",
    professionalSubscriptionStatus: null,
    subscriptionCurrentPeriodEnd: null,
    paidInvoiceCount: 0,
    accountVerified: false,
  };
  check(
    "paywall allows admin/founder (support access) — paywall.ts not edited here",
    decidePaidAccess(paywallEvidence, "interview_prep").allowed === true &&
      decidePaidAccess({ ...paywallEvidence, role: "founder" }, "interview_prep").allowed === true
  );
  check(
    "paywall.ts still contains the admin/founder bypass",
    file("../src/lib/paywall.ts").includes("Platform admin / founder access (support)")
  );

  // 2) §7a — case scope + isolation.
  console.log("section 7a: admin case visibility");
  check("myCasesScope admin -> full admin scope (not denied)", myCasesScope("admin").kind === "admin");
  check("myCasesScope founder -> full admin scope", myCasesScope("founder").kind === "admin");
  check(
    "myCasesScope client + law_student still -> client_id only",
    myCasesScope("client").kind === "client" &&
      (myCasesScope("client") as { column: string }).column === "client_id" &&
      myCasesScope("law_student").kind === "client"
  );
  check(
    "myCasesScope preparer/attorney/nonprofit still -> assigned_provider_id only",
    myCasesScope("preparer").kind === "provider" &&
      (myCasesScope("preparer") as { column: string }).column === "assigned_provider_id" &&
      myCasesScope("attorney").kind === "provider" &&
      myCasesScope("nonprofit").kind === "provider"
  );
  check(
    "myCasesScope unknown role still denied",
    myCasesScope("nobody").kind === "denied"
  );
  check(
    "my-cases route has no admin 403 branch any more",
    !file("../src/app/api/my-cases/route.ts").includes("Admin case access is not enabled")
  );
  const fakeCase = { id: "case-1", clientId: CLIENT_ID, assignedProviderId: PREPARER_ID };
  // UPDATED Dec 10, 2026 — TWO-HOUSE LAW supersedes §7a: founder_admin
  // keeps FRAME visibility of all cases (canViewCase is the legacy
  // frame alias), but CONTENTS of a storefront case now require a
  // logged complaint/support grant. Full matrix:
  // scripts/smoke-tenant-isolation.ts.
  check(
    "canViewCase founder_admin -> true FRAME (all cases; legacy alias = frame)",
    canViewCase({ accountId: ADMIN_ID, role: "founder_admin" }, fakeCase) === true &&
      canViewCaseFrame({ accountId: ADMIN_ID, role: "founder_admin" }, fakeCase) === true
  );
  check(
    "canViewCaseContents founder_admin -> FALSE for a storefront case with no logged grant (Two-House Law)",
    canViewCaseContents({ accountId: ADMIN_ID, role: "founder_admin" }, fakeCase) === false
  );
  check(
    "canViewCase client sees only own case",
    canViewCase({ accountId: CLIENT_ID, role: "client" }, fakeCase) === true &&
      canViewCase({ accountId: "other-client", role: "client" }, fakeCase) === false
  );
  check(
    "canViewCase preparer sees only assigned case",
    canViewCase({ accountId: PREPARER_ID, role: "preparer" }, fakeCase) === true &&
      canViewCase({ accountId: "other-prep", role: "preparer" }, fakeCase) === false
  );
  check(
    "canViewCase teacher still sees no cases",
    canViewCase({ accountId: "teacher-1", role: "teacher" }, fakeCase) === false
  );

  // 3) Verification queue — gating + listing.
  console.log("verification queue: gating + listing");
  check("requireAdmin allows admin", requireAdmin(adminCaller) === null);
  check("requireAdmin blocks a preparer", requireAdmin(preparerCaller) !== null);
  check("requireAdmin blocks no caller", requireAdmin(null) !== null);
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const listed = await listVerificationQueue(admin, adminCaller);
    check("admin list returns 200", listed.status === 200);
    const rows = (listed.body.rows as { id: string; role: string; verificationStatus: string; barNumber: string | null; eoirNumber: string | null }[]) ?? [];
    check(
      "queue lists exactly the 3 pending preparer/attorney/nonprofit rows",
      rows.length === 3 &&
        rows.some((r) => r.id === PREPARER_ID) &&
        rows.some((r) => r.id === ATTORNEY_ID) &&
        rows.some((r) => r.id === NONPROFIT_ID)
    );
    check(
      "queue excludes the verified preparer, the client and the admin",
      !rows.some((r) => r.id === VERIFIED_PREPARER_ID) &&
        !rows.some((r) => r.id === CLIENT_ID) &&
        !rows.some((r) => r.id === ADMIN_ID)
    );
    check(
      "queue rows carry profile evidence (bar / EOIR)",
      rows.find((r) => r.id === ATTORNEY_ID)?.barNumber === "FL-12345" &&
        rows.find((r) => r.id === NONPROFIT_ID)?.eoirNumber === "EOIR-999"
    );
    const blocked = await listVerificationQueue(admin, preparerCaller);
    check("non-admin list -> 403", blocked.status === 403);
    const noCaller = await listVerificationQueue(admin, null);
    check("no caller list -> 401", noCaller.status === 401);
  }

  // 4) Self-approval is blocked.
  console.log("self-approval block");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const self = await decideVerification(
      admin,
      adminCaller,
      { accountId: ADMIN_ID, action: "approve", notes: null },
      NOW
    );
    check("deciding own account -> 403", self.status === 403);
    check(
      "self-approval error says self-verification is blocked",
      String((self.body as { error?: string }).error ?? "").includes("cannot approve your own account")
    );
    const adminRow = store.accounts.find((a) => a.id === ADMIN_ID);
    check(
      "admin row unchanged after blocked self-approval",
      adminRow?.verification_status === "not_required" && adminRow?.is_verified === false
    );
    const selfReject = await decideVerification(
      admin,
      adminCaller,
      { accountId: ADMIN_ID, action: "reject", notes: "x" },
      NOW
    );
    check("rejecting own account is blocked too", selfReject.status === 403);
  }

  // 5) Verification POST sets all five fields.
  console.log("verification decisions: five fields");
  {
    const approveUpdate = buildVerificationUpdate({
      action: "approve",
      adminAccountId: ADMIN_ID,
      notes: "Bar confirmed.",
      nowIso: NOW,
    });
    check(
      "approve update sets all five fields",
      !("error" in approveUpdate) &&
        (approveUpdate as Row).verification_status === "verified" &&
        (approveUpdate as Row).is_verified === true &&
        (approveUpdate as Row).verified_at === NOW &&
        (approveUpdate as Row).verified_by === ADMIN_ID &&
        (approveUpdate as Row).verification_notes === "Bar confirmed."
    );
    const store = baseStore();
    const admin = fakeAdmin(store);
    const approved = await decideVerification(
      admin,
      adminCaller,
      { accountId: ATTORNEY_ID, action: "approve", notes: "Bar confirmed." },
      NOW
    );
    check("approve returns 200", approved.status === 200);
    const row = store.accounts.find((a) => a.id === ATTORNEY_ID);
    check(
      "approve wrote all five fields on the stored row",
      row?.verification_status === "verified" &&
        row?.is_verified === true &&
        row?.verified_at === NOW &&
        row?.verified_by === ADMIN_ID &&
        row?.verification_notes === "Bar confirmed."
    );
    const rejected = await decideVerification(
      admin,
      adminCaller,
      { accountId: NONPROFIT_ID, action: "reject", notes: "EOIR number could not be confirmed." },
      NOW
    );
    check("reject returns 200", rejected.status === 200);
    const rejRow = store.accounts.find((a) => a.id === NONPROFIT_ID);
    check(
      "reject wrote all five fields on the stored row",
      rejRow?.verification_status === "rejected" &&
        rejRow?.is_verified === false &&
        rejRow?.verified_at === null &&
        rejRow?.verified_by === ADMIN_ID &&
        rejRow?.verification_notes === "EOIR number could not be confirmed."
    );
    const moreInfo = await decideVerification(
      admin,
      adminCaller,
      { accountId: PREPARER_ID, action: "request_more_info", notes: "Please upload a clearer bar card." },
      NOW
    );
    check("request_more_info returns 200", moreInfo.status === 200);
    const infoRow = store.accounts.find((a) => a.id === PREPARER_ID);
    check(
      "request_more_info updates only the notes and leaves status pending",
      infoRow?.verification_status === "pending" &&
        infoRow?.is_verified === false &&
        infoRow?.verification_notes === "Please upload a clearer bar card."
    );
    const nonAdmin = await decideVerification(
      admin,
      preparerCaller,
      { accountId: PREPARER_ID, action: "approve", notes: null },
      NOW
    );
    check("non-admin decide -> 403", nonAdmin.status === 403);
    const missing = await decideVerification(
      admin,
      adminCaller,
      { accountId: "no-such-id", action: "approve", notes: null },
      NOW
    );
    check("unknown account -> 404", missing.status === 404);
    const badAction = await decideVerification(
      admin,
      adminCaller,
      { accountId: PREPARER_ID, action: "delete", notes: null },
      NOW
    );
    check("unknown action -> 400", badAction.status === 400);
    const noReason = await decideVerification(
      admin,
      adminCaller,
      { accountId: PREPARER_ID, action: "reject", notes: "  " },
      NOW
    );
    check("reject without a reason -> 400", noReason.status === 400);
    const clientTarget = await decideVerification(
      admin,
      adminCaller,
      { accountId: CLIENT_ID, action: "approve", notes: null },
      NOW
    );
    check("client account is not a verification target -> 400", clientTarget.status === 400);
    const alreadyVerified = await decideVerification(
      admin,
      adminCaller,
      { accountId: VERIFIED_PREPARER_ID, action: "approve", notes: null },
      NOW
    );
    check("approving an already-verified account -> 400", alreadyVerified.status === 400);
  }

  // 6) Admin read views — gating + content.
  console.log("admin read views: clients + payments");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const clients = await listAdminClients(admin, adminCaller);
    check("admin clients list returns 200", clients.status === 200);
    const rows = (clients.body.rows as { id: string }[]) ?? [];
    check("clients list returns all accounts", rows.length === 6);
    const clientsBlocked = await listAdminClients(admin, preparerCaller);
    check("non-admin clients list -> 403", clientsBlocked.status === 403);
    const payments = await listAdminPayments(admin, adminCaller);
    check("admin payments view returns 200", payments.status === 200);
    const subs = (payments.body.subscriptions as { accountEmail: string | null; status: string }[]) ?? [];
    check(
      "payments view lists subscriptions with the account email joined",
      subs.length === 2 && subs.some((s) => s.accountEmail === "prep@example.test")
    );
    const counts = payments.body.subscriptionCounts as Record<string, number>;
    check(
      "payments view counts subscriptions by status",
      counts.active === 1 && counts.past_due === 1
    );
    const paid = (payments.body.paidInvoices as { formCode: string | null; serviceFeeCents: number }[]) ?? [];
    check(
      "payments view lists only paid invoices (draft excluded)",
      paid.length === 1 && paid[0].formCode === "I-485" && paid[0].serviceFeeCents === 2500
    );
    const paymentsBlocked = await listAdminPayments(admin, preparerCaller);
    check("non-admin payments view -> 403", paymentsBlocked.status === 403);
  }

  // 7) Route level — fail closed, then auth.
  console.log("route level: fail closed + auth");
  {
    const noAuthReq = new Request("http://localhost/api/admin/verifications");
    const res501 = await verificationsGet(noAuthReq);
    check("GET /api/admin/verifications with Supabase unconfigured -> 501", res501.status === 501);
    const ladder501 = await moneyLadderGet(noAuthReq);
    check("GET /api/admin/money-ladder with Supabase unconfigured -> 501", ladder501.status === 501);
    const post501 = await verificationsPost(
      new Request("http://localhost/api/admin/verifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: PREPARER_ID, action: "approve" }),
      })
    );
    check("POST /api/admin/verifications with Supabase unconfigured -> 501", post501.status === 501);
    const me501 = await meGet(noAuthReq);
    check("GET /api/me with Supabase unconfigured -> 501", me501.status === 501);
    const myCases501 = await myCasesGet(noAuthReq);
    check("GET /api/my-cases with Supabase unconfigured -> 501", myCases501.status === 501);
  }
  {
    // Fake host: the token check fails offline, so the route answers
    // 401 before any DB read (same pattern as smoke-real-cases.ts).
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-key";
    const noToken = new Request("http://localhost/api/admin/verifications");
    const res401 = await verificationsGet(noToken);
    check("GET /api/admin/verifications with no token -> 401", res401.status === 401);
    const garbage = new Request("http://localhost/api/admin/verifications", {
      headers: { Authorization: "Bearer fake-token" },
    });
    const res401b = await verificationsGet(garbage);
    check("GET /api/admin/verifications with a garbage token -> 401", res401b.status === 401);
    const myCases401 = await myCasesGet(noToken);
    check("GET /api/my-cases with no token -> 401", myCases401.status === 401);
  }

  // 8) Locked prices untouched.
  console.log("locked prices");
  check("LOCKED_STRIPE_PRICE_COUNT is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  // 9) Money Ladder example — admin only, served from the server.
  // The example was removed from the public static site on Dec 3,
  // 2026; only the admin login may see it, at /admin/money-ladder,
  // fetched from GET /api/admin/money-ladder after the server gate.
  console.log("money ladder example: admin-only gate");
  {
    // Lib level: the gate is EXECUTED with fake callers.
    const admin = getMoneyLadderExample(adminCaller);
    check("admin money-ladder -> 200", admin.status === 200);
    const ex = (admin.body as { ok: boolean; example?: MoneyLadderExample })
      .example;
    check(
      "admin money-ladder returns the four ladder rows with the locked figures",
      !!ex &&
        ex.rows.length === 4 &&
        ex.rows[0].total === "$2,500" &&
        ex.rows[1].total === "+$2,970" &&
        ex.rows[2].total === "+$2,352" &&
        ex.rows[3].total === "+$9,990" &&
        ex.total === "$17,812 — not $2,500"
    );
    check(
      "admin money-ladder example is labelled example, not a promise, not real records",
      !!ex &&
        ex.disclaimer.includes("not a promise and not a guarantee") &&
        ex.notRealRecordsNote.includes("not real revenue")
    );
    const prepBlocked = getMoneyLadderExample(preparerCaller);
    check("preparer money-ladder -> 403", prepBlocked.status === 403);
    check(
      "preparer money-ladder body carries no example",
      !("example" in prepBlocked.body)
    );
    const clientBlocked = getMoneyLadderExample(clientCaller);
    check("client money-ladder -> 403", clientBlocked.status === 403);
    check(
      "client money-ladder body carries no example",
      !("example" in clientBlocked.body)
    );
    const anonBlocked = getMoneyLadderExample(null);
    check("signed-out money-ladder -> 401", anonBlocked.status === 401);
    // Route level: no token / garbage token -> 401 (fake env is set
    // by section 7, so the token check fails offline, before any
    // read — same pattern as the verifications route checks).
    const noToken = new Request("http://localhost/api/admin/money-ladder");
    const res401 = await moneyLadderGet(noToken);
    check("GET /api/admin/money-ladder with no token -> 401", res401.status === 401);
    const garbage = new Request("http://localhost/api/admin/money-ladder", {
      headers: { Authorization: "Bearer <redacted>" },
    });
    const res401b = await moneyLadderGet(garbage);
    check(
      "GET /api/admin/money-ladder with a garbage token -> 401",
      res401b.status === 401
    );
    // The page never holds the example: it fetches it, and its source
    // contains no example figure — nothing leaks through the bundle.
    const pageSrc = file("../src/app/admin/money-ladder/page.tsx");
    check(
      "money-ladder page fetches the example from the API route",
      (pageSrc.includes('fetch(apiUrl("/api/admin/money-ladder")') || pageSrc.includes('fetch("/api/admin/money-ladder"'))
    );
    check(
      "money-ladder page source holds no example figure",
      !pageSrc.includes("17,812") &&
        !pageSrc.includes("$2,970") &&
        !pageSrc.includes("$2,352") &&
        !pageSrc.includes("$9,990")
    );
    check(
      "money-ladder page imports the example type only, never the data",
      pageSrc.includes("import type { MoneyLadderExample }") &&
        !pageSrc.includes("getMoneyLadderExample")
    );
    // The public static site no longer contains the example at all,
    // but keeps the honest-earnings list that follows it.
    const staticSite = file("../../static-site/index.html");
    check(
      "public static site has no money-ladder example",
      !staticSite.includes("what 100 DIY clients can become") &&
        !staticSite.includes("17,812") &&
        !staticSite.includes("laddertable")
    );
    check(
      "public static site keeps the honest-earnings list",
      staticSite.includes("Every honest way this platform earns")
    );
  }

  console.log(`\n${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
