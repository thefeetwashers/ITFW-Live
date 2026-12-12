// Owner Data Export — "your file is yours," applied upward
// (Expert Additions Bundle, Item 4; founder-approved Dec 12, 2026).
//
// The founder can download EVERYTHING the platform holds for her
// business in one JSON document, or one CSV per section, from
// GET /api/admin/export. The gate is requireOwner() from
// src/lib/adminVerifications.ts: role 'admin' (the admin account,
// the spare key) OR the founder's own account id. Everyone else is
// refused 401/403, fail-closed, exactly like its sibling routes.
//
// TWO-HOUSE SCOPING (the law, Dec 10, 2026 — not a preference):
//   * MAIN HOUSE records export IN FULL: cases assigned to the
//     founder preparer account (FOUNDER_ACCOUNT_ID, the Main House
//     assignment target), leads whose preparer is the founder, and
//     invoices whose provider is the founder.
//   * TENANT shops' cases export as FRAMES ONLY: per-shop case
//     counts by status plus the shop frame fields (existence,
//     public page slug, verification, rent plan/status/period) —
//     the same frame GET /api/admin/shops shows. Tenant case
//     contents, documents, messages and client identities are NEVER
//     selected for a tenant: the frame tally reads only
//     cases.assigned_provider_id + cases.status.
//   * Filing Desk cases are the founder's OWN operation (attorneys
//     send cases TO her Desk), so they export as Main House
//     records. BUT migration 0062 is WRITTEN, NOT APPLIED by the
//     founder yet: if filing_desk_cases is missing at runtime the
//     Desk section degrades to an explicit "table not available —
//     migration 0062 not yet applied" entry — never a crash, never
//     an empty section pretending completeness.
//   * Accounts export with EXPLICIT SAFE COLUMNS ONLY: no password
//     hashes (none exist in this table), no auth tokens, no API
//     keys, no session data, no date of birth, no addresses, no
//     verification notes. Every section below names its column list
//     literally — there is no select * anywhere in this lib.
//   * Subscriptions (shop rent) export for every shop: rent is the
//     owner's own platform revenue, already shown frame-wide by
//     GET /api/admin/payments. Stripe ids are record ids, not keys.
//
// Every function takes the minimal AdminClient shape (the same
// pattern as src/lib/adminVerifications.ts): the real service-role
// client satisfies it, and the smoke passes an in-memory fake. No
// live Supabase call is made here except through the client passed
// in. Every export (either format, any section) is audit-logged by
// the route via src/lib/auditLog.ts (action "owner_data_export",
// counts + format + scope only — never row contents).

import {
  requireOwner,
  type AdminCaller,
  type AdminClient,
} from "./adminVerifications";
import { FOUNDER_ACCOUNT_ID } from "./founder";

export const EXPORT_SCOPE_NOTE =
  "Two-House Law scoping: Main House records (assigned to the founder preparer account) export in full; tenant shops export as frames only (per-shop case counts by status + shop frame fields) — tenant case contents, documents and client identities are never exported. Accounts use safe columns only (no hashes, tokens, keys, DOB or addresses).";

export const DESK_NOT_AVAILABLE_NOTE =
  "table not available — migration 0062 not yet applied";

const LIMIT = 5000;

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null =>
  typeof v === "string" && v ? v : null;
const boolOrFalse = (v: unknown): boolean => v === true;

/** Explicit column lists — the ONLY columns ever selected. */
export const EXPORT_COLUMNS = {
  accounts:
    "id, role, full_name, email, phone, preferred_language, notification_preference, is_verified, verification_status, verified_at, is_active, last_login_at, created_at, updated_at",
  cases:
    "id, client_id, assigned_provider_id, assigned_provider_role, case_for, help_needed, service_option, forms, status, embassy_post_code, immigrant_fee_paid, immigrant_fee_paid_at, us_entry_at, assigned_at, created_at, updated_at",
  invoices:
    "id, case_id, client_id, provider_id, description, form_code, service_fee_cents, uscis_fee_cents, status, due_at, paid_at, created_at, updated_at",
  subscriptions:
    "id, account_id, price_key, plan, status, stripe_subscription_id, stripe_customer_id, current_period_end, paid_at, created_at",
  leads:
    "id, preparer_id, full_name, email, phone, preferred_language, lead_source, service_interested, quoted_fee_cents, payment_plan_offered, pipeline_stage, follow_up_date, lost_reason, quote_expires_at, created_at, updated_at",
  professionals:
    "id, account_id, role, company_name, slug, is_published, accepting_new_clients, subscription_plan, subscription_status, current_period_end, created_at, updated_at",
  desk_cases:
    "id, attorney_id, client_reference, source_case_id, forms, notes, status, fee_cents, fee_status, assigned_to, created_at, updated_at",
} as const;

export const EXPORT_SECTIONS = [
  "accounts",
  "cases",
  "invoices",
  "subscriptions",
  "leads",
  "professionals",
  "tenant_shop_frames",
  "desk_cases",
] as const;
export type ExportSection = (typeof EXPORT_SECTIONS)[number];

export function isExportSection(v: string | null): v is ExportSection {
  return !!v && (EXPORT_SECTIONS as readonly string[]).includes(v);
}

function gate(caller: AdminCaller | null): { status: number; body: { ok: false; error: string } } | null {
  const error = requireOwner(caller);
  if (!error) return null;
  return { status: caller ? 403 : 401, body: { ok: false, error } };
}

export type ExportSectionResult =
  | { available: true; columns: string[]; rows: Row[] }
  | { available: false; note: string; columns: string[]; rows: [] };

const cols = (s: string): string[] => s.split(",").map((c) => c.trim());

async function readAccounts(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("accounts").select(EXPORT_COLUMNS.accounts).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("accounts");
  return { available: true, columns: cols(EXPORT_COLUMNS.accounts), rows: asRows(data) };
}

async function readMainHouseCases(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("cases").select(EXPORT_COLUMNS.cases).eq("assigned_provider_id", FOUNDER_ACCOUNT_ID).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("cases");
  return { available: true, columns: cols(EXPORT_COLUMNS.cases), rows: asRows(data) };
}

async function readMainHouseInvoices(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("invoices").select(EXPORT_COLUMNS.invoices).eq("provider_id", FOUNDER_ACCOUNT_ID).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("invoices");
  return { available: true, columns: cols(EXPORT_COLUMNS.invoices), rows: asRows(data) };
}

async function readSubscriptions(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("subscriptions").select(EXPORT_COLUMNS.subscriptions).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("subscriptions");
  return { available: true, columns: cols(EXPORT_COLUMNS.subscriptions), rows: asRows(data) };
}

async function readMainHouseLeads(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("preparer_leads").select(EXPORT_COLUMNS.leads).eq("preparer_id", FOUNDER_ACCOUNT_ID).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("leads");
  return { available: true, columns: cols(EXPORT_COLUMNS.leads), rows: asRows(data) };
}

async function readProfessionals(admin: AdminClient): Promise<ExportSectionResult> {
  const { data, error } = await admin.from("professional_profiles").select(EXPORT_COLUMNS.professionals).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error("professionals");
  return { available: true, columns: cols(EXPORT_COLUMNS.professionals), rows: asRows(data) };
}

/** Tenant frames ONLY: profile frame fields + per-shop case counts
 *  by status. The cases read selects ONLY assigned_provider_id and
 *  status — no tenant case row ever leaves this function. */
async function readTenantFrames(admin: AdminClient): Promise<ExportSectionResult> {
  const columns = ["account_id", "slug", "company_name", "role", "is_published", "verification_status", "is_verified", "rent_plan", "rent_status", "rent_period_end", "case_count_total", "case_counts_by_status"];
  const { data: profileData, error: profileError } = await admin
    .from("professional_profiles")
    .select("account_id, company_name, slug, role, is_published, subscription_plan, subscription_status, current_period_end, created_at")
    .order("created_at", { ascending: true })
    .limit(LIMIT);
  if (profileError) throw new Error("tenant_shop_frames");
  const profiles = asRows(profileData).filter((p) => str(p.account_id) !== FOUNDER_ACCOUNT_ID);
  const accountById = new Map<string, Row>();
  const ids = Array.from(new Set(profiles.map((p) => str(p.account_id)).filter(Boolean)));
  if (ids.length > 0) {
    const { data: accountData } = await admin.from("accounts").select("id, verification_status, is_verified").in("id", ids);
    for (const a of asRows(accountData)) accountById.set(str(a.id), a);
  }
  const { data: caseData, error: caseError } = await admin.from("cases").select("assigned_provider_id, status");
  if (caseError) throw new Error("tenant_shop_frames");
  const counts = new Map<string, { total: number; byStatus: Record<string, number> }>();
  for (const c of asRows(caseData)) {
    const pid = str(c.assigned_provider_id);
    if (!pid || pid === FOUNDER_ACCOUNT_ID) continue;
    const entry = counts.get(pid) ?? { total: 0, byStatus: {} };
    entry.total += 1;
    const st = str(c.status) || "unknown";
    entry.byStatus[st] = (entry.byStatus[st] ?? 0) + 1;
    counts.set(pid, entry);
  }
  const rows: Row[] = profiles.map((p) => {
    const accountId = str(p.account_id);
    const account = accountById.get(accountId);
    const entry = counts.get(accountId) ?? { total: 0, byStatus: {} };
    return {
      account_id: accountId,
      slug: str(p.slug),
      company_name: strOrNull(p.company_name),
      role: str(p.role),
      is_published: boolOrFalse(p.is_published),
      verification_status: account ? str(account.verification_status) : "",
      is_verified: account ? boolOrFalse(account.is_verified) : false,
      rent_plan: str(p.subscription_plan),
      rent_status: str(p.subscription_status),
      rent_period_end: strOrNull(p.current_period_end),
      case_count_total: entry.total,
      case_counts_by_status: entry.byStatus,
    };
  });
  return { available: true, columns, rows };
}

function isMissingTable(message: string): boolean {
  return /filing_desk_cases/.test(message) && /(does not exist|42P01|not found|schema cache)/i.test(message);
}

async function readDeskCases(admin: AdminClient): Promise<ExportSectionResult> {
  const columns = cols(EXPORT_COLUMNS.desk_cases);
  const { data, error } = await admin.from("filing_desk_cases").select(EXPORT_COLUMNS.desk_cases).order("created_at", { ascending: true }).limit(LIMIT);
  if (error) {
    if (isMissingTable(error.message)) {
      return { available: false, note: DESK_NOT_AVAILABLE_NOTE, columns, rows: [] };
    }
    throw new Error("desk_cases");
  }
  return { available: true, columns, rows: asRows(data) };
}

const READERS: Record<ExportSection, (a: AdminClient) => Promise<ExportSectionResult>> = {
  accounts: readAccounts,
  cases: readMainHouseCases,
  invoices: readMainHouseInvoices,
  subscriptions: readSubscriptions,
  leads: readMainHouseLeads,
  professionals: readProfessionals,
  tenant_shop_frames: readTenantFrames,
  desk_cases: readDeskCases,
};

export type OwnerExportDocument = {
  ok: true;
  generated_at: string;
  scope: string;
  sections: Record<ExportSection, ExportSectionResult>;
  row_counts: Record<ExportSection, number>;
};

/** GET /api/admin/export?format=json — everything at once. */
export async function buildOwnerExport(
  admin: AdminClient,
  caller: AdminCaller | null,
  nowIso: string = new Date().toISOString()
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = gate(caller);
  if (gated) return gated;
  try {
    const sections = {} as Record<ExportSection, ExportSectionResult>;
    const row_counts = {} as Record<ExportSection, number>;
    for (const name of EXPORT_SECTIONS) {
      sections[name] = await READERS[name](admin);
      row_counts[name] = sections[name].rows.length;
    }
    const doc: OwnerExportDocument = { ok: true, generated_at: nowIso, scope: EXPORT_SCOPE_NOTE, sections, row_counts };
    return { status: 200, body: doc as unknown as Record<string, unknown> };
  } catch {
    return { status: 502, body: { ok: false, error: "The export could not be read." } };
  }
}

/** One section only — backs the CSV download (and JSON single-section reads in tests). */
export async function buildOwnerExportSection(
  admin: AdminClient,
  caller: AdminCaller | null,
  section: ExportSection
): Promise<{ status: number; section: ExportSectionResult | null; error: string | null }> {
  const gated = gate(caller);
  if (gated) return { status: gated.status, section: null, error: gated.body.error };
  try {
    return { status: 200, section: await READERS[section](admin), error: null };
  } catch {
    return { status: 502, section: null, error: "The export section could not be read." };
  }
}

// ---------------------------------------------------------------------------
// CSV shaping — correct escaping for quotes, commas and newlines.
// Arrays join with "; "; objects are JSON; null/undefined are empty.
// ---------------------------------------------------------------------------
export function csvCell(value: unknown): string {
  let s: string;
  if (value === null || value === undefined) s = "";
  else if (Array.isArray(value)) s = value.map(String).join("; ");
  else if (typeof value === "object") s = JSON.stringify(value);
  else s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function sectionToCsv(section: ExportSectionResult): string {
  if (!section.available) {
    return `note\n${csvCell(section.note ?? DESK_NOT_AVAILABLE_NOTE)}\n`;
  }
  const lines = [section.columns.map(csvCell).join(",")];
  for (const row of section.rows) {
    lines.push(section.columns.map((c) => csvCell(row[c])).join(","));
  }
  return lines.join("\n") + "\n";
}
