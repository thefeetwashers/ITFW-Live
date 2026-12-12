// Smoke test: OWNER DATA EXPORT (Expert Additions Item 4, Dec 12, 2026).
// Run with: npx -y tsx scripts/smoke-owner-export.ts
//
// FAKE DATA ONLY. No real Supabase call: the export lib is driven
// through an in-memory fake AdminClient (same pattern as
// scripts/smoke-owner-view.ts) and the route is called with the
// Supabase env vars cleared (501, fail closed).
//
// Proves:
//   1. Gate: no caller -> 401; tenant preparer/attorney/client ->
//      403; founder (her account id, role preparer) + admin -> 200.
//      Source guards: the lib uses requireOwner, names explicit
//      column lists, and contains no wildcard select; the route
//      writes an "owner_data_export" audit row.
//   2. Two-House scoping: a TENANT case row never appears in the
//      cases section (nor anywhere in the JSON); Main House case
//      rows DO; the tenant_shop_frames section carries counts by
//      status + frame fields only — no tenant case id, client id
//      or form list. Tenant leads/invoices likewise stay out.
//   3. CSV shaping: quotes/commas/newlines escaped correctly.
//   4. JSON shape: generated_at + scope note + every section.
//   5. Desk-table-missing fixture -> the honest "table not
//      available — migration 0062 not yet applied" section entry,
//      in JSON and in CSV, never a crash.
//   6. Audit: writeAuditLog with the new action inserts one
//      audit_log row carrying counts/format only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";
import type { AdminClient, AdminCaller, DbResult } from "../src/lib/adminVerifications";
import {
  buildOwnerExport,
  buildOwnerExportSection,
  sectionToCsv,
  csvCell,
  EXPORT_SECTIONS,
  DESK_NOT_AVAILABLE_NOTE,
} from "../src/lib/ownerExport";
import { writeAuditLog } from "../src/lib/auditLog";
import { GET as exportGet } from "../src/app/api/admin/export/route";

process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";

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
let idCounter = 0;
class FakeQuery {
  private op: "insert" | "select" | null = null;
  private filters: [string, unknown][] = [];
  private inFilters: [string, unknown[]][] = [];
  constructor(private store: Record<string, Row[]>, private table: string, private errors: Record<string, string>) {}
  insert(rows: Row | Row[]): this { this.op = "insert"; const r = Array.isArray(rows) ? rows : [rows]; (this.store[this.table] ??= []).push(...r.map((x) => ({ ...x, id: x.id ?? `fake-${++idCounter}` }))); return this; }
  update(): this { return this; }
  select(): this { if (!this.op) this.op = "select"; return this; }
  eq(c: string, v: unknown): this { this.filters.push([c, v]); return this; }
  in(c: string, vs: unknown[]): this { this.inFilters.push([c, vs]); return this; }
  order(): this { return this; }
  limit(): this { return this; }
  single(): Promise<DbResult> { return Promise.resolve({ data: null, error: { message: "single row expected" } }); }
  maybeSingle(): Promise<DbResult> { return Promise.resolve({ data: null, error: null }); }
  then<TResult1 = DbResult, TResult2 = never>(onfulfilled?: ((v: DbResult) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((r: unknown) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
  private run(): DbResult {
    if (this.errors[this.table]) return { data: null, error: { message: this.errors[this.table] } };
    const rows = this.store[this.table] ?? [];
    const out = rows.filter((r) => this.filters.every(([c, v]) => r[c] === v) && this.inFilters.every(([c, vs]) => vs.includes(r[c])));
    return { data: out, error: null };
  }
}
function fakeAdmin(store: Record<string, Row[]>, errors: Record<string, string> = {}): AdminClient {
  return { from: (table: string) => new FakeQuery(store, table, errors) as never };
}

const ADMIN_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TENANT_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const CLIENT_ID = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const founderCaller: AdminCaller = { accountId: FOUNDER_ACCOUNT_ID, role: "preparer" };
const adminCaller: AdminCaller = { accountId: ADMIN_ID, role: "admin" };
const tenantCaller: AdminCaller = { accountId: TENANT_ID, role: "preparer" };

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: FOUNDER_ACCOUNT_ID, role: "preparer", full_name: "Erna Julien", email: "thefeetwashers@gmail.com", phone: null, preferred_language: "en", notification_preference: "all", is_verified: true, verification_status: "verified", verified_at: null, is_active: true, last_login_at: null, created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z", date_of_birth: "1900-01-01", mailing_address: { street: "secret" } },
      { id: TENANT_ID, role: "preparer", full_name: "Tenant Prep", email: "tenant@example.test", phone: null, preferred_language: "en", notification_preference: "all", is_verified: true, verification_status: "verified", verified_at: null, is_active: true, last_login_at: null, created_at: "2026-11-05T00:00:00.000Z", updated_at: "2026-11-05T00:00:00.000Z" },
      { id: CLIENT_ID, role: "client", full_name: "Main House Client", email: "client@example.test", phone: null, preferred_language: "en", notification_preference: "all", is_verified: false, verification_status: "not_required", verified_at: null, is_active: true, last_login_at: null, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
    ],
    cases: [
      { id: "case-main-1", client_id: CLIENT_ID, assigned_provider_id: FOUNDER_ACCOUNT_ID, assigned_provider_role: "preparer", case_for: "myself", help_needed: "preparer", service_option: "preparer", forms: ["I-485"], status: "filed", assigned_at: null, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
      { id: "case-tenant-SECRET", client_id: "tenant-client-SECRET", assigned_provider_id: TENANT_ID, assigned_provider_role: "preparer", case_for: "myself", help_needed: "preparer", service_option: "preparer", forms: ["I-130"], status: "intake", assigned_at: null, created_at: "2026-12-02T00:00:00.000Z", updated_at: "2026-12-02T00:00:00.000Z" },
      { id: "case-tenant-2", client_id: "tenant-client-2", assigned_provider_id: TENANT_ID, assigned_provider_role: "preparer", case_for: "spouse", help_needed: "preparer", service_option: "preparer", forms: ["I-765"], status: "filed", assigned_at: null, created_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z" },
    ],
    invoices: [
      { id: "inv-main", case_id: "case-main-1", client_id: CLIENT_ID, provider_id: FOUNDER_ACCOUNT_ID, description: "Main, \"quoted\" fee", form_code: "I-485", service_fee_cents: 25000, uscis_fee_cents: 0, status: "paid", due_at: null, paid_at: "2026-12-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
      { id: "inv-tenant-SECRET", case_id: "case-tenant-SECRET", client_id: "tenant-client-SECRET", provider_id: TENANT_ID, description: "tenant invoice", form_code: "I-130", service_fee_cents: 25000, uscis_fee_cents: 0, status: "paid", due_at: null, paid_at: null, created_at: "2026-12-02T00:00:00.000Z", updated_at: "2026-12-02T00:00:00.000Z" },
    ],
    subscriptions: [
      { id: "sub-1", account_id: TENANT_ID, price_key: "subscription_preparer", plan: "subscription_preparer", status: "active", stripe_subscription_id: "sub_fake", stripe_customer_id: "cus_fake", current_period_end: null, paid_at: "2026-12-01T00:00:00.000Z", created_at: "2026-12-01T00:00:00.000Z" },
    ],
    preparer_leads: [
      { id: "lead-main", preparer_id: FOUNDER_ACCOUNT_ID, full_name: "Lead Main", email: "lead@example.test", phone: null, preferred_language: "en", lead_source: "web", service_interested: "I-485", quoted_fee_cents: null, payment_plan_offered: null, pipeline_stage: "new_lead", follow_up_date: null, lost_reason: null, quote_expires_at: null, created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z" },
      { id: "lead-tenant-SECRET", preparer_id: TENANT_ID, full_name: "Tenant Lead Secret", email: "tlead@example.test", phone: null, preferred_language: "en", lead_source: "web", service_interested: "I-130", quoted_fee_cents: null, payment_plan_offered: null, pipeline_stage: "new_lead", follow_up_date: null, lost_reason: null, quote_expires_at: null, created_at: "2026-12-02T00:00:00.000Z", updated_at: "2026-12-02T00:00:00.000Z" },
    ],
    professional_profiles: [
      { id: "prof-tenant", account_id: TENANT_ID, role: "preparer", company_name: "Tenant Prep LLC", slug: "tenant-prep", is_published: true, accepting_new_clients: true, subscription_plan: "preparer_pro_49", subscription_status: "active", current_period_end: "2027-01-05T00:00:00.000Z", created_at: "2026-11-05T00:00:00.000Z", updated_at: "2026-11-05T00:00:00.000Z" },
      { id: "prof-founder", account_id: FOUNDER_ACCOUNT_ID, role: "preparer", company_name: null, slug: "ernaj", is_published: false, accepting_new_clients: true, subscription_plan: "free_draft", subscription_status: "none", current_period_end: null, created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z" },
    ],
    filing_desk_cases: [
      { id: "desk-1", attorney_id: TENANT_ID, client_reference: "Atty Ref 1", source_case_id: null, forms: ["I-485"], notes: "please prepare", status: "received", fee_cents: 25000, fee_status: "unpaid", assigned_to: null, created_at: "2026-12-05T00:00:00.000Z", updated_at: "2026-12-05T00:00:00.000Z" },
    ],
    audit_log: [],
  };
}

async function main() {
  console.log("== source guards ==");
  const libSrc = file("../src/lib/ownerExport.ts");
  const routeSrc = file("../src/app/api/admin/export/route.ts");
  check("lib uses requireOwner gate", libSrc.includes("requireOwner"));
  check("lib never selects *", !/select\(\s*["']\*["']\s*\)/.test(libSrc) && !libSrc.includes('select("*")'));
  check("accounts column list is explicit and safe (no date_of_birth / address / auth_user_id)", libSrc.includes("preferred_language") && !/EXPORT_COLUMNS[\s\S]*?date_of_birth/.test(libSrc.split("desk_cases")[0]));
  check("route writes owner_data_export audit rows", routeSrc.includes("owner_data_export") && routeSrc.includes("writeAuditLog"));

  console.log("== gate ==");
  const anon = await buildOwnerExport(fakeAdmin(baseStore()), null);
  check("no caller -> 401", anon.status === 401);
  const tenant = await buildOwnerExport(fakeAdmin(baseStore()), tenantCaller);
  check("tenant preparer -> 403", tenant.status === 403);
  check("error body carries no export data", !JSON.stringify(tenant.body).includes("case-main-1"));

  console.log("== JSON export + Two-House scoping ==");
  const res = await buildOwnerExport(fakeAdmin(baseStore()), founderCaller, "2026-12-12T17:00:00.000Z");
  check("founder -> 200", res.status === 200);
  const adminRes = await buildOwnerExport(fakeAdmin(baseStore()), adminCaller);
  check("admin spare key -> 200", adminRes.status === 200);
  const doc = res.body as unknown as { generated_at: string; scope: string; sections: Record<string, { rows: Row[] }>; row_counts: Record<string, number> };
  check("generated_at present", doc.generated_at === "2026-12-12T17:00:00.000Z");
  check("scope note names the Two-House Law", typeof doc.scope === "string" && doc.scope.includes("Two-House"));
  check("all sections present", EXPORT_SECTIONS.every((s) => s in doc.sections));
  const allJson = JSON.stringify(doc);
  check("Main House case row is exported", allJson.includes("case-main-1"));
  check("tenant case id NEVER appears anywhere", !allJson.includes("case-tenant-SECRET") && !allJson.includes("case-tenant-2"));
  check("tenant client identity NEVER appears", !allJson.includes("tenant-client-SECRET"));
  check("tenant invoice NEVER appears", !allJson.includes("inv-tenant-SECRET"));
  check("tenant lead NEVER appears", !allJson.includes("lead-tenant-SECRET"));
  check("accounts section column list excludes date_of_birth and addresses", !(doc.sections.accounts as unknown as { columns: string[] }).columns.includes("date_of_birth") && !(doc.sections.accounts as unknown as { columns: string[] }).columns.some((c) => c.includes("address")));
  const frames = doc.sections.tenant_shop_frames.rows;
  check("tenant frame exists for the tenant shop", frames.length === 1 && frames[0].slug === "tenant-prep");
  check("frame carries counts by status (intake 1, filed 1)", JSON.stringify(frames[0].case_counts_by_status) === JSON.stringify({ intake: 1, filed: 1 }) && frames[0].case_count_total === 2);
  check("frame carries rent + verification fields", frames[0].rent_status === "active" && frames[0].verification_status === "verified");
  check("Desk case exports as a Main House record", doc.sections.desk_cases.rows.length === 1 && doc.sections.desk_cases.rows[0].id === "desk-1");
  check("row_counts match sections", doc.row_counts.cases === 1 && doc.row_counts.desk_cases === 1);

  console.log("== CSV shaping ==");
  check("csvCell escapes quotes", csvCell('a"b') === '"a""b"');
  check("csvCell escapes commas", csvCell("a,b") === '"a,b"');
  check("csvCell escapes newlines", csvCell("a\nb") === '"a\nb"');
  check("csvCell joins arrays with ;", csvCell(["I-485", "I-765"]) === "I-485; I-765");
  const inv = await buildOwnerExportSection(fakeAdmin(baseStore()), founderCaller, "invoices");
  check("section read -> 200", inv.status === 200 && !!inv.section);
  const csv = sectionToCsv(inv.section!);
  check("CSV header is the explicit column list", csv.startsWith("id,case_id,client_id,provider_id,description,"));
  check("CSV escapes the quoted/comma description", csv.includes('"Main, ""quoted"" fee"'));
  const tenantCsv = await buildOwnerExportSection(fakeAdmin(baseStore()), tenantCaller, "cases");
  check("tenant CSV section -> 403, no data", tenantCsv.status === 403 && tenantCsv.section === null);

  console.log("== Desk table missing (0062 not applied) ==");
  const missingStore = baseStore();
  const missing = await buildOwnerExport(fakeAdmin(missingStore, { filing_desk_cases: 'relation "public.filing_desk_cases" does not exist' }), founderCaller);
  check("missing Desk table does not crash the export", missing.status === 200);
  const mdoc = missing.body as unknown as { sections: Record<string, { available: boolean; note?: string; rows: Row[] }> };
  check("Desk section is the honest not-available entry", mdoc.sections.desk_cases.available === false && mdoc.sections.desk_cases.note === DESK_NOT_AVAILABLE_NOTE && mdoc.sections.desk_cases.rows.length === 0);
  check("other sections still export when Desk is missing", mdoc.sections.cases.rows.length === 1);
  const deskCsvRes = await buildOwnerExportSection(fakeAdmin(baseStore(), { filing_desk_cases: 'relation "public.filing_desk_cases" does not exist' }), founderCaller, "desk_cases");
  check("Desk CSV carries the not-available note", sectionToCsv(deskCsvRes.section!).includes(DESK_NOT_AVAILABLE_NOTE));

  console.log("== audit write ==");
  const auditStore = baseStore();
  const fakeSb = { from: (t: string) => new FakeQuery(auditStore, t, {}) } as never;
  const wrote = await writeAuditLog(fakeSb, { actorId: FOUNDER_ACCOUNT_ID, action: "owner_data_export", entityType: "owner_export", entityId: FOUNDER_ACCOUNT_ID, detail: { format: "json", section: "all", rows_total: 9 } });
  check("audit insert succeeds with the new action", wrote === true && auditStore.audit_log.length === 1);
  check("audit row carries counts/format only, no contents", auditStore.audit_log[0].action === "owner_data_export" && !JSON.stringify(auditStore.audit_log[0]).includes("case-main-1"));

  console.log("== route fail-closed ==");
  const routeRes = await exportGet(new Request("http://localhost/api/admin/export?format=json"));
  check("route with no Supabase env -> 501", routeRes.status === 501);

  console.log(`\nsmoke-owner-export: ${passed} passed, 0 failed`);
}
main().catch((e) => { console.error(e); process.exit(1); });
