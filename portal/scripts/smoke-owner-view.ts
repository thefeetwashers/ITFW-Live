// Smoke test: ONE LOGIN, TWO VIEWS (founder decision, Dec 12, 2026).
// Run with:
//   npx -y tsx scripts/smoke-owner-view.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-stripe.ts.)
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made:
// the owner-gated lib functions are driven through an in-memory fake
// AdminClient (same pattern as scripts/smoke-founder-routing-admin.ts)
// and the new routes are called with Supabase env vars cleared (501,
// fail closed). No account is created, nothing is charged.
//
// Proves:
//   1. requireOwner passes for the admin account AND for the
//      founder's own account (matched by FOUNDER_ACCOUNT_ID, role
//      'preparer'), and refuses every other preparer / attorney /
//      client and a null caller. requireAdmin is UNCHANGED: it still
//      blocks the founder's preparer account, and the cheatsheet's
//      own composition (requireAdmin + founder widening) still
//      serves the founder and still refuses a tenant preparer.
//   2. From the FOUNDER login (founder account id, role 'preparer'):
//      the verification queue lists and decides (five fields,
//      verified_by = the founder account), the clients list, the
//      payments view and the Money Ladder example all answer 200 —
//      the surfaces she used to need the second login for. The admin
//      login answers 200 on the same functions (spare key intact).
//      A tenant preparer / attorney / client gets 403 on every one,
//      and no caller gets 401. Self-decision is still blocked (403)
//      from the founder login too.
//   3. The shop-frame list (listShopFrames): founder + admin get
//      frame rows (existence, public page, rent status, case COUNT,
//      complaintFlags null with the honest note); no case-content
//      key appears anywhere in the body; tenants get 403.
//   4. Route level (fail closed): GET /api/admin/shops and
//      GET /api/me with Supabase env cleared -> 501.
//   5. Wiring, from source: /api/me computes isFounder server-side;
//      OwnerViewSwitch shows only for isFounder/admin and carries
//      the plain words "Preparer view" / "Owner view";
//      CommandCenterNav mounts it; the Owner landing exists and
//      links (never copies) the gathered surfaces; the admin pages
//      no longer instruct anyone to "Sign in as the admin".
//   6. Locked prices untouched: LOCKED_STRIPE_PRICE_COUNT is 59.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import {
  decideVerification,
  getMoneyLadderExample,
  listAdminClients,
  listAdminPayments,
  listShopFrames,
  listVerificationQueue,
  requireAdmin,
  requireOwner,
  type AdminClient,
  type AdminCaller,
  type DbResult,
} from "../src/lib/adminVerifications";
import { getOwnerCheatsheet } from "../src/lib/ownerCheatsheet";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { GET as shopsGet } from "../src/app/api/admin/shops/route";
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
// AdminClient in src/lib/adminVerifications.ts; adapted from
// scripts/smoke-founder-routing-admin.ts).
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
const TENANT_PREPARER_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ATTORNEY_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const CLIENT_ID = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const NOW = "2026-12-12T15:00:00.000Z";

const adminCaller: AdminCaller = { accountId: ADMIN_ID, role: "admin" };
// The founder's real session shape: HER account id, role 'preparer'.
const founderCaller: AdminCaller = { accountId: FOUNDER_ACCOUNT_ID, role: "preparer" };
const tenantCaller: AdminCaller = { accountId: TENANT_PREPARER_ID, role: "preparer" };
const attorneyCaller: AdminCaller = { accountId: ATTORNEY_ID, role: "attorney" };
const clientCaller: AdminCaller = { accountId: CLIENT_ID, role: "client" };

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: ADMIN_ID, full_name: "Admin", email: "nipteiapp@gmail.com", phone: null, role: "admin", verification_status: "not_required", is_verified: false, is_active: true, created_at: "2026-12-03T00:00:00.000Z" },
      { id: FOUNDER_ACCOUNT_ID, full_name: "Erna Julien", email: "thefeetwashers@gmail.com", phone: null, role: "preparer", verification_status: "verified", is_verified: true, is_active: true, created_at: "2026-11-01T00:00:00.000Z" },
      { id: TENANT_PREPARER_ID, full_name: "Tenant Preparer", email: "tenant@example.test", phone: null, role: "preparer", verification_status: "verified", is_verified: true, verification_notes: null, is_active: true, created_at: "2026-11-05T00:00:00.000Z" },
      { id: ATTORNEY_ID, full_name: "Pending Attorney", email: "atty@example.test", phone: null, role: "attorney", verification_status: "pending", is_verified: false, verification_notes: null, is_active: true, created_at: "2026-12-02T00:00:00.000Z" },
      { id: CLIENT_ID, full_name: "Some Client", email: "client@example.test", phone: null, role: "client", verification_status: "not_required", is_verified: false, is_active: true, created_at: "2026-12-01T00:00:00.000Z" },
    ],
    professional_profiles: [
      { account_id: FOUNDER_ACCOUNT_ID, company_name: null, slug: "ernaj", role: "preparer", is_published: false, subscription_plan: "free_draft", subscription_status: "none", current_period_end: null, created_at: "2026-11-01T00:00:00.000Z" },
      { account_id: TENANT_PREPARER_ID, company_name: "Tenant Prep LLC", slug: "tenant-prep", role: "preparer", is_published: true, subscription_plan: "preparer_monthly", subscription_status: "active", current_period_end: "2027-01-05T00:00:00.000Z", created_at: "2026-11-05T00:00:00.000Z" },
    ],
    subscriptions: [
      { id: "sub-1", account_id: TENANT_PREPARER_ID, price_key: "subscription_preparer", price_id: "price_fake_prep", plan: "subscription_preparer", status: "active", stripe_subscription_id: "sub_fake_1", stripe_customer_id: "cus_fake_1", stripe_checkout_session_id: "cs_fake_1", current_period_end: null, paid_at: "2026-12-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" },
    ],
    invoices: [
      { id: "inv-1", case_id: "case-fake-1", client_id: CLIENT_ID, description: "DIY — I-485", form_code: "I-485", service_fee_cents: 2500, uscis_fee_cents: 0, status: "paid", paid_at: "2026-12-01T00:00:00.000Z" },
    ],
    cases: [
      { id: "case-1", assigned_provider_id: TENANT_PREPARER_ID },
      { id: "case-2", assigned_provider_id: TENANT_PREPARER_ID },
      { id: "case-3", assigned_provider_id: FOUNDER_ACCOUNT_ID },
      { id: "case-4", assigned_provider_id: null },
    ],
  };
}

async function main() {
  // 1) The gates.
  console.log("owner gate: founder + admin pass, everyone else refused");
  check("requireOwner passes for the admin account", requireOwner(adminCaller) === null);
  check(
    "requireOwner passes for the founder's own account (id match, role preparer)",
    requireOwner(founderCaller) === null
  );
  check("requireOwner refuses a tenant preparer", requireOwner(tenantCaller) !== null);
  check("requireOwner refuses an attorney", requireOwner(attorneyCaller) !== null);
  check("requireOwner refuses a client", requireOwner(clientCaller) !== null);
  check("requireOwner refuses no caller", requireOwner(null) !== null);
  check(
    "requireAdmin is unchanged: still blocks the founder's preparer account",
    requireAdmin(founderCaller) !== null
  );
  check("requireAdmin still passes for the admin account", requireAdmin(adminCaller) === null);
  check(
    "cheatsheet composition intact: founder gets the cheatsheet (200)",
    getOwnerCheatsheet(founderCaller).status === 200
  );
  check(
    "cheatsheet composition intact: tenant preparer is refused (403)",
    getOwnerCheatsheet(tenantCaller).status === 403
  );
  check(
    "cheatsheet composition intact: admin gets the cheatsheet (200)",
    getOwnerCheatsheet(adminCaller).status === 200
  );

  // 2) The widened surfaces from the founder login.
  console.log("owner surfaces from the founder login");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const queue = await listVerificationQueue(admin, founderCaller);
    check("founder: verification queue lists (200)", queue.status === 200);
    const rows = (queue.body.rows as { id: string }[]) ?? [];
    check(
      "founder: queue holds exactly the pending attorney",
      rows.length === 1 && rows[0].id === ATTORNEY_ID
    );
    const decided = await decideVerification(
      admin,
      founderCaller,
      { accountId: ATTORNEY_ID, action: "approve", notes: "Bar confirmed." },
      NOW
    );
    check("founder: verification decision saves (200)", decided.status === 200);
    const row = store.accounts.find((a) => a.id === ATTORNEY_ID);
    check(
      "founder: decision wrote all five fields with verified_by = the founder account",
      row?.verification_status === "verified" &&
        row?.is_verified === true &&
        row?.verified_at === NOW &&
        row?.verified_by === FOUNDER_ACCOUNT_ID &&
        row?.verification_notes === "Bar confirmed."
    );
    const self = await decideVerification(
      admin,
      founderCaller,
      { accountId: FOUNDER_ACCOUNT_ID, action: "approve", notes: null },
      NOW
    );
    check("founder: deciding her OWN account is still blocked (403)", self.status === 403);
    const clients = await listAdminClients(admin, founderCaller);
    check("founder: clients list answers (200)", clients.status === 200);
    const payments = await listAdminPayments(admin, founderCaller);
    check("founder: payments view answers (200)", payments.status === 200);
    const ladder = getMoneyLadderExample(founderCaller);
    check("founder: Money Ladder example answers (200)", ladder.status === 200);
    check(
      "founder: Money Ladder body carries the example",
      "example" in ladder.body
    );
  }
  {
    // The spare key: the admin login reaches the same surfaces.
    const store = baseStore();
    const admin = fakeAdmin(store);
    check(
      "admin (spare key): queue + clients + payments + ladder all still 200",
      (await listVerificationQueue(admin, adminCaller)).status === 200 &&
        (await listAdminClients(admin, adminCaller)).status === 200 &&
        (await listAdminPayments(admin, adminCaller)).status === 200 &&
        getMoneyLadderExample(adminCaller).status === 200
    );
  }
  {
    // Tenants and clients are refused everywhere; no caller -> 401.
    const store = baseStore();
    const admin = fakeAdmin(store);
    for (const [label, caller] of [
      ["tenant preparer", tenantCaller],
      ["attorney", attorneyCaller],
      ["client", clientCaller],
    ] as const) {
      check(
        `${label}: queue 403, clients 403, payments 403, ladder 403`,
        (await listVerificationQueue(admin, caller)).status === 403 &&
          (await listAdminClients(admin, caller)).status === 403 &&
          (await listAdminPayments(admin, caller)).status === 403 &&
          getMoneyLadderExample(caller).status === 403
      );
    }
    check(
      "no caller: queue 401, ladder 401",
      (await listVerificationQueue(admin, null)).status === 401 &&
        getMoneyLadderExample(null).status === 401
    );
    const ladderBlocked = getMoneyLadderExample(tenantCaller);
    check(
      "tenant ladder refusal carries no example",
      !("example" in ladderBlocked.body)
    );
  }

  // 3) Shop frames.
  console.log("shop frames: frame only, founder + admin");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const frames = await listShopFrames(admin, founderCaller);
    check("founder: shop frames answer (200)", frames.status === 200);
    const shops = (frames.body.shops as Record<string, unknown>[]) ?? [];
    check("shop frames list both profiles", shops.length === 2);
    check(
      "founder row is first and flagged Main House (isFounder)",
      shops[0]?.accountId === FOUNDER_ACCOUNT_ID && shops[0]?.isFounder === true
    );
    const tenant = shops.find((s) => s.accountId === TENANT_PREPARER_ID);
    check(
      "tenant frame carries existence, public page, rent status and case count",
      !!tenant &&
        tenant.publicPath === "/p/tenant-prep" &&
        tenant.isPublished === true &&
        tenant.rentStatus === "active" &&
        tenant.caseCount === 2
    );
    check(
      "every frame reports complaintFlags null (no flag store exists)",
      shops.every((s) => s.complaintFlags === null)
    );
    check(
      "the body carries the honest complaint-flags note",
      String(frames.body.complaintFlagsNote ?? "").includes("no complaint-flag record")
    );
    const serialized = JSON.stringify(frames.body);
    check(
      "no case contents anywhere in the frame body (no documents/messages/invoices keys)",
      !serialized.includes('"documents"') &&
        !serialized.includes('"messages"') &&
        !serialized.includes('"invoices"')
    );
    check(
      "admin (spare key): shop frames answer (200)",
      (await listShopFrames(admin, adminCaller)).status === 200
    );
    check(
      "tenant preparer: shop frames refused (403)",
      (await listShopFrames(admin, tenantCaller)).status === 403
    );
    check(
      "no caller: shop frames refused (401)",
      (await listShopFrames(admin, null)).status === 401
    );
  }

  // 4) Route level — fail closed.
  console.log("route level: fail closed");
  {
    const res = await shopsGet(new Request("http://localhost/api/admin/shops"));
    check("GET /api/admin/shops with Supabase unconfigured -> 501", res.status === 501);
    const meRes = await meGet(new Request("http://localhost/api/me"));
    check("GET /api/me with Supabase unconfigured -> 501", meRes.status === 501);
  }

  // 5) Wiring, from source.
  console.log("wiring: /api/me, the switch, the landing, the wording");
  {
    const meSrc = file("../src/app/api/me/route.ts");
    check(
      "/api/me computes isFounder server-side from the account row",
      meSrc.includes("isFounder: isFounderAccountId(row.id)")
    );
    const switchSrc = file("../src/components/owner/OwnerViewSwitch.tsx");
    check(
      "the switch carries the plain words 'Preparer view' and 'Owner view'",
      switchSrc.includes("Preparer view") && switchSrc.includes("Owner view")
    );
    check(
      "the switch shows only for isFounder or an admin role (from /api/me)",
      switchSrc.includes('body.role === "admin"') &&
        switchSrc.includes("body.isFounder === true") &&
        switchSrc.includes('apiUrl("/api/me")')
    );
    check(
      "the switch renders nothing for every other session (fail closed)",
      switchSrc.includes("if (!visible) return null;")
    );
    const navSrc = file("../src/components/preparer/CommandCenterNav.tsx");
    check(
      "CommandCenterNav mounts the switch in Preparer view",
      navSrc.includes("OwnerViewSwitch") && navSrc.includes('active="preparer"')
    );
    const landingSrc = file("../src/components/admin/OwnerLanding.tsx");
    check(
      "the Owner landing stands in Owner view and links the gathered surfaces (no copies)",
      landingSrc.includes('active="owner"') &&
        landingSrc.includes('href="/admin/verifications"') &&
        landingSrc.includes('href="/admin/cheatsheet"') &&
        landingSrc.includes('href="/admin/clients"') &&
        landingSrc.includes('href="/admin/payments"') &&
        landingSrc.includes('href="/admin/money-ladder"') &&
        landingSrc.includes('href="/preparer-dashboard"')
    );
    check(
      "the Owner landing states the Two-House frame rule and the spare key",
      landingSrc.includes("Two-House Law") && landingSrc.includes("spare")
    );
    check(
      "the Owner landing reads the shop frames from the owner-gated route",
      landingSrc.includes('apiUrl("/api/admin/shops")')
    );
    const adminPages = [
      "../src/app/admin/cheatsheet/page.tsx",
      "../src/app/admin/money-ladder/page.tsx",
      "../src/app/admin/clients/page.tsx",
      "../src/app/admin/payments/page.tsx",
      "../src/components/admin/VerificationQueue.tsx",
    ];
    check(
      "no owner surface still instructs 'Sign in as the admin'",
      adminPages.every((p) => !file(p).includes("Sign in as the admin"))
    );
    check(
      "the money-ladder page no longer says only the admin login sees it",
      !file("../src/app/admin/money-ladder/page.tsx").includes(
        "only the admin login sees"
      )
    );
    check(
      "every admin page nav now carries the Owner pill",
      [
        "../src/app/admin/verifications/page.tsx",
        "../src/app/admin/clients/page.tsx",
        "../src/app/admin/payments/page.tsx",
        "../src/app/admin/cases/page.tsx",
        "../src/app/admin/money-ladder/page.tsx",
        "../src/app/admin/cheatsheet/page.tsx",
      ].every((p) => file(p).includes('href="/admin"'))
    );
  }

  // 6) Locked prices untouched.
  check(
    "LOCKED_STRIPE_PRICE_COUNT is 59 (prices untouched)",
    LOCKED_STRIPE_PRICE_COUNT === 59
  );

  console.log(`\n${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
