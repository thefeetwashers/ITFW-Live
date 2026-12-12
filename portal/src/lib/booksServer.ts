// Books & Taxes — server helpers (back-office #4, Dec 12, 2026).
//
// The gate and the data loading shared by /api/books and
// /api/books/export. Aggregation itself is pure (lib/books.ts);
// this module only decides WHOSE books a caller may see and reads
// the rows.
//
// Whose books:
//  - Owner mode (role 'admin' OR the founder account): every
//    house, or one chosen house. The founder's own operation is
//    the Main House (provider_id NULL — the convention generic
//    checkout invoices already use).
//  - A professional (preparer / attorney / nonprofit / law
//    student): their own house only. provider_id is their account
//    id, the same key their cases and invoices already carry.
//  - Anyone else (clients): no books at all, 403.
//
// Reads degrade honestly: expense_entries / refund_records
// (migration 0065) and filing_desk_cases (migration 0062) may not
// exist yet — a missing table sets a pending flag and contributes
// zero rows; the panel prints the gate instead of a fake zero.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { isMissingSchemaError } from "@/lib/apiErrors";
import type {
  BooksDeskFeeRow,
  BooksExpenseRow,
  BooksInvoiceRow,
  BooksRefundRow,
} from "@/lib/books";

export type BooksAdmin = SupabaseClient;

export function booksServiceClient(): BooksAdmin | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface BooksCaller {
  accountId: string;
  role: string;
  ownerMode: boolean;
}

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

export async function resolveBooksCaller(
  req: Request,
  admin: BooksAdmin
): Promise<
  | { ok: true; caller: BooksCaller }
  | { ok: false; status: number; error: string }
> {
  const resolved = await resolveDiyCaller(req);
  if (!resolved.ok) {
    return { ok: false, status: resolved.status, error: resolved.error };
  }
  const { data, error } = await admin
    .from("accounts")
    .select("id, role")
    .eq("id", resolved.accountId)
    .maybeSingle();
  if (error || !data) {
    return { ok: false, status: 403, error: "No Immigration account exists for this login." };
  }
  const row = data as { id: string; role: string };
  const ownerMode = row.role === "admin" || isFounderAccountId(row.id);
  if (!ownerMode && !PROFESSIONAL_ROLES.includes(row.role)) {
    return {
      ok: false,
      status: 403,
      error: "The books belong to the business side — this login has no books to show.",
    };
  }
  return { ok: true, caller: { accountId: row.id, role: row.role, ownerMode } };
}

/**
 * Resolve the house scope for a request. Owner mode: no
 * providerId param = every house; "main" = the Main House (null);
 * a uuid = that house. Professional: always their own house, and
 * asking for another house is a 403, never a silent swap.
 */
export function resolveBooksScope(
  caller: BooksCaller,
  providerIdParam: string | null
): { ok: true; providerIds: Array<string | null> | "all" } | { ok: false; error: string } {
  if (!caller.ownerMode) {
    if (providerIdParam && providerIdParam !== caller.accountId) {
      return { ok: false, error: "Those are another house's books. Nothing was shown." };
    }
    return { ok: true, providerIds: [caller.accountId] };
  }
  if (!providerIdParam) return { ok: true, providerIds: "all" };
  if (providerIdParam === "main") return { ok: true, providerIds: [null] };
  return { ok: true, providerIds: [providerIdParam] };
}

export interface BooksData {
  invoices: BooksInvoiceRow[];
  refunds: BooksRefundRow[];
  expenses: BooksExpenseRow[];
  deskFees: BooksDeskFeeRow[];
  houseLabels: Map<string | null, string>;
  pending: { expenses: boolean; refunds: boolean; desk: boolean };
}

const ROW_CAP = 10000;

export async function loadBooksData(
  admin: BooksAdmin,
  providerIds: Array<string | null> | "all"
): Promise<BooksData> {
  const pending = { expenses: false, refunds: false, desk: false };

  const invoicesQuery = admin
    .from("invoices")
    .select("id, provider_id, service_fee_cents, uscis_fee_cents, status, paid_at, created_at")
    .order("created_at", { ascending: false })
    .limit(ROW_CAP);
  const { data: invoiceData } = await invoicesQuery;
  let invoices = (invoiceData ?? []) as BooksInvoiceRow[];

  let refunds: BooksRefundRow[] = [];
  {
    const { data, error } = await admin
      .from("refund_records")
      .select("provider_id, amount_refunded_cents, refunded_at")
      .order("refunded_at", { ascending: false })
      .limit(ROW_CAP);
    if (error) {
      if (isMissingSchemaError(error)) pending.refunds = true;
    } else {
      refunds = (data ?? []) as BooksRefundRow[];
    }
  }

  let expenses: BooksExpenseRow[] = [];
  {
    const { data, error } = await admin
      .from("expense_entries")
      .select("id, provider_id, category, description, amount_cents, incurred_on")
      .order("incurred_on", { ascending: false })
      .limit(ROW_CAP);
    if (error) {
      if (isMissingSchemaError(error)) pending.expenses = true;
    } else {
      expenses = (data ?? []) as BooksExpenseRow[];
    }
  }

  // Desk fees are Main House revenue; read them only when the
  // Main House is in scope.
  let deskFees: BooksDeskFeeRow[] = [];
  const mainInScope = providerIds === "all" || providerIds.includes(null);
  if (mainInScope) {
    const { data, error } = await admin
      .from("filing_desk_cases")
      .select("fee_cents, fee_status, updated_at")
      .limit(ROW_CAP);
    if (error) {
      if (isMissingSchemaError(error)) pending.desk = true;
    } else {
      deskFees = (data ?? []) as BooksDeskFeeRow[];
    }
  }

  // Scope filter (owner "all" = every house, no filter).
  if (providerIds !== "all") {
    const wanted = new Set(providerIds.map((p) => p ?? "__main__"));
    const keep = (p: string | null) => wanted.has(p ?? "__main__");
    invoices = invoices.filter((r) => keep(r.provider_id ?? null));
    refunds = refunds.filter((r) => keep(r.provider_id ?? null));
    expenses = expenses.filter((r) => keep(r.provider_id ?? null));
  }

  // House labels from the accounts table — real names only.
  const ids = new Set<string>();
  for (const r of [...invoices, ...refunds, ...expenses]) {
    if (r.provider_id) ids.add(r.provider_id);
  }
  const houseLabels = new Map<string | null, string>();
  houseLabels.set(null, "Main House — Immigration with NIPTEI");
  if (ids.size > 0) {
    const { data } = await admin
      .from("accounts")
      .select("id, full_name")
      .in("id", Array.from(ids));
    for (const a of (data ?? []) as Array<{ id: string; full_name: string | null }>) {
      houseLabels.set(a.id, a.full_name ?? "House (name not recorded)");
    }
  }
  ids.forEach((id) => {
    if (!houseLabels.has(id)) houseLabels.set(id, "House (name not recorded)");
  });

  return { invoices, refunds, expenses, deskFees, houseLabels, pending };
}

/** The distinct houses present in the loaded rows, Main House first. */
export function housesPresent(data: BooksData): Array<string | null> {
  const seen = new Set<string | null>();
  for (const r of [...data.invoices, ...data.refunds, ...data.expenses]) {
    seen.add(r.provider_id ?? null);
  }
  const list = Array.from(seen);
  list.sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)));
  return list;
}
