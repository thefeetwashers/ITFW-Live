// Books & Taxes — PURE aggregation for the back office's books
// (back-office #4, Dec 12, 2026). Companion to lib/reporting.ts:
// reporting.ts aggregates the live dashboards; this module builds
// the PERIOD / TAX view and the exports.
//
// The law, unchanged from lib/reporting.ts: service fees and USCIS
// government fees are ALWAYS separate columns, never one total.
// USCIS money is a pass-through the client pays toward their
// filing — it is shown so the books reconcile, and it is NEVER
// counted as revenue. Net service revenue = service fees paid
// + Desk fees paid − refunds − expenses. Nothing else is ever
// added into it.
//
// Every function takes the rows it aggregates. Empty input returns
// zeroed months with isEmpty: true — the panel shows an honest
// empty state and NEVER invents a number.
//
// Houses: provider_id on invoices / expenses / refund_records.
// NULL provider_id = the Main House (the founder's own operation),
// the same convention the generic checkout invoice insert uses.
// Desk fees (filing_desk_cases, migration 0062) are Main House
// revenue — the Desk is the founder's operation serving attorneys —
// and are read only when that table exists.

export interface BooksInvoiceRow {
  id: string;
  provider_id: string | null;
  service_fee_cents: number;
  uscis_fee_cents: number;
  status: string; // invoice_status: draft | open | pending | paid | void | refunded | past_due
  paid_at: string | null;
  created_at: string;
}

export interface BooksRefundRow {
  provider_id: string | null;
  amount_refunded_cents: number; // the DELTA this refund event added (0065)
  refunded_at: string;
}

export interface BooksExpenseRow {
  id: string;
  provider_id: string | null;
  category: string;
  description: string;
  amount_cents: number;
  incurred_on: string; // YYYY-MM-DD
}

export interface BooksDeskFeeRow {
  fee_cents: number;
  fee_status: string; // unpaid | paid
  updated_at: string; // month proxy for the paid moment (0062 has no fee_paid_at)
}

export interface MonthBooks {
  month: string; // YYYY-MM
  serviceFeesPaidCents: number;
  deskFeesPaidCents: number;
  refundsCents: number;
  expensesCents: number;
  /** service + desk − refunds − expenses. The only "net" here. */
  netServiceCents: number;
  /** Pass-through, shown for reconciliation — NEVER revenue. */
  uscisFeesCollectedCents: number;
}

export interface HouseBooks {
  providerId: string | null;
  months: MonthBooks[];
  totals: Omit<MonthBooks, "month">;
  isEmpty: boolean;
}

function monthKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  return m ? `${m[1]}-${m[2]}` : null;
}

function emptyMonth(month: string): MonthBooks {
  return {
    month,
    serviceFeesPaidCents: 0,
    deskFeesPaidCents: 0,
    refundsCents: 0,
    expensesCents: 0,
    netServiceCents: 0,
    uscisFeesCollectedCents: 0,
  };
}

export function yearMonths(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

/**
 * Build one house's year view. Rows passed in must already be
 * scoped to this house (the API scopes; this function also filters
 * defensively on provider_id for invoice/refund/expense rows).
 * Desk fee rows are Main House only — pass them only for the
 * providerId === null house.
 */
export function buildHouseBooks(input: {
  providerId: string | null;
  year: number;
  invoices: BooksInvoiceRow[];
  refunds: BooksRefundRow[];
  expenses: BooksExpenseRow[];
  deskFees?: BooksDeskFeeRow[];
}): HouseBooks {
  const { providerId, year } = input;
  const months = new Map<string, MonthBooks>(
    yearMonths(year).map((m) => [m, emptyMonth(m)])
  );
  const inYear = (key: string | null): key is string =>
    key !== null && key.startsWith(`${year}-`) && months.has(key);
  let touched = false;

  for (const inv of input.invoices) {
    if ((inv.provider_id ?? null) !== providerId) continue;
    if (inv.status !== "paid" && inv.status !== "refunded") continue;
    const key = monthKey(inv.paid_at ?? inv.created_at);
    if (!inYear(key)) continue;
    const row = months.get(key)!;
    row.serviceFeesPaidCents += inv.service_fee_cents || 0;
    row.uscisFeesCollectedCents += inv.uscis_fee_cents || 0;
    touched = true;
  }
  for (const r of input.refunds) {
    if ((r.provider_id ?? null) !== providerId) continue;
    const key = monthKey(r.refunded_at);
    if (!inYear(key)) continue;
    months.get(key)!.refundsCents += r.amount_refunded_cents || 0;
    touched = true;
  }
  for (const e of input.expenses) {
    if ((e.provider_id ?? null) !== providerId) continue;
    const key = monthKey(e.incurred_on);
    if (!inYear(key)) continue;
    months.get(key)!.expensesCents += e.amount_cents || 0;
    touched = true;
  }
  if (providerId === null) {
    for (const d of input.deskFees ?? []) {
      if (d.fee_status !== "paid") continue;
      const key = monthKey(d.updated_at);
      if (!inYear(key)) continue;
      months.get(key)!.deskFeesPaidCents += d.fee_cents || 0;
      touched = true;
    }
  }

  const list = Array.from(months.values());
  const totals = emptyMonth(`${year}`);
  for (const m of list) {
    m.netServiceCents =
      m.serviceFeesPaidCents + m.deskFeesPaidCents - m.refundsCents - m.expensesCents;
    totals.serviceFeesPaidCents += m.serviceFeesPaidCents;
    totals.deskFeesPaidCents += m.deskFeesPaidCents;
    totals.refundsCents += m.refundsCents;
    totals.expensesCents += m.expensesCents;
    totals.uscisFeesCollectedCents += m.uscisFeesCollectedCents;
  }
  totals.netServiceCents =
    totals.serviceFeesPaidCents +
    totals.deskFeesPaidCents -
    totals.refundsCents -
    totals.expensesCents;

  return {
    providerId,
    months: list,
    totals: {
      serviceFeesPaidCents: totals.serviceFeesPaidCents,
      deskFeesPaidCents: totals.deskFeesPaidCents,
      refundsCents: totals.refundsCents,
      expensesCents: totals.expensesCents,
      netServiceCents: totals.netServiceCents,
      uscisFeesCollectedCents: totals.uscisFeesCollectedCents,
    },
    isEmpty: !touched,
  };
}

// ---------------------------------------------------------------------------
// Refund math for the webhook handler (pure, so the smoke can prove
// the idempotency without Stripe or a database).
// ---------------------------------------------------------------------------

/** Stripe reports amount_refunded CUMULATIVELY on the charge. The
 *  books record only what THIS event added. A replayed event (same
 *  cumulative) adds 0 and writes nothing. */
export function refundDeltaCents(
  previousCumulativeCents: number,
  eventCumulativeCents: number
): number {
  return Math.max(0, eventCumulativeCents - previousCumulativeCents);
}

export function isFullRefund(cumulativeCents: number, chargeAmountCents: number): boolean {
  return chargeAmountCents > 0 && cumulativeCents >= chargeAmountCents;
}

// ---------------------------------------------------------------------------
// CSV exports. QuickBooks-shaped for invoices (the QBO invoice
// import column names); plain tables for expenses and the tax
// summary. The fee separation survives export: a USCIS fee is its
// own line, labelled pass-through, never merged into the service
// line.
// ---------------------------------------------------------------------------

export function csvEscape(value: string | number | null | undefined): string {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvRow(values: Array<string | number | null | undefined>): string {
  return values.map(csvEscape).join(",");
}

function dollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

export interface BooksInvoiceCsvRow extends BooksInvoiceRow {
  client_name: string | null;
  house_label: string;
  description: string;
  form_code: string | null;
  due_at: string | null;
}

export function invoicesToQuickBooksCsv(rows: BooksInvoiceCsvRow[]): string {
  const header = csvRow([
    "InvoiceNo",
    "Customer",
    "InvoiceDate",
    "DueDate",
    "Item(Product/Service)",
    "ItemDescription",
    "ItemQuantity",
    "ItemRate",
    "ItemAmount",
    "Status",
    "House",
  ]);
  const lines: string[] = [header];
  for (const r of rows) {
    const invoiceDate = (r.paid_at ?? r.created_at).slice(0, 10);
    const dueDate = r.due_at ? r.due_at.slice(0, 10) : invoiceDate;
    const customer = r.client_name ?? "Client (name not recorded)";
    if (r.service_fee_cents > 0) {
      lines.push(
        csvRow([
          r.id,
          customer,
          invoiceDate,
          dueDate,
          "Preparation service",
          r.description,
          1,
          dollars(r.service_fee_cents),
          dollars(r.service_fee_cents),
          r.status,
          r.house_label,
        ])
      );
    }
    if (r.uscis_fee_cents > 0) {
      lines.push(
        csvRow([
          r.id,
          customer,
          invoiceDate,
          dueDate,
          "USCIS government fee (pass-through — not revenue)",
          r.description,
          1,
          dollars(r.uscis_fee_cents),
          dollars(r.uscis_fee_cents),
          r.status,
          r.house_label,
        ])
      );
    }
  }
  return lines.join("\r\n") + "\r\n";
}

export function expensesToCsv(rows: BooksExpenseRow[], houseLabel: string): string {
  const lines = [csvRow(["Date", "Category", "Description", "Amount", "House"])];
  for (const r of rows) {
    lines.push(
      csvRow([r.incurred_on, r.category, r.description, dollars(r.amount_cents), houseLabel])
    );
  }
  return lines.join("\r\n") + "\r\n";
}

export function taxSummaryToCsv(
  houses: Array<{ label: string; books: HouseBooks }>,
  year: number
): string {
  const lines = [
    csvRow([
      "Year",
      "Month",
      "House",
      "Service fees paid",
      "Desk fees paid",
      "Refunds",
      "Expenses",
      "Net service revenue",
      "USCIS fees collected (pass-through — not revenue)",
    ]),
  ];
  for (const { label, books } of houses) {
    for (const m of books.months) {
      lines.push(
        csvRow([
          year,
          m.month,
          label,
          dollars(m.serviceFeesPaidCents),
          dollars(m.deskFeesPaidCents),
          dollars(m.refundsCents),
          dollars(m.expensesCents),
          dollars(m.netServiceCents),
          dollars(m.uscisFeesCollectedCents),
        ])
      );
    }
    const t = books.totals;
    lines.push(
      csvRow([
        year,
        "TOTAL",
        label,
        dollars(t.serviceFeesPaidCents),
        dollars(t.deskFeesPaidCents),
        dollars(t.refundsCents),
        dollars(t.expensesCents),
        dollars(t.netServiceCents),
        dollars(t.uscisFeesCollectedCents),
      ])
    );
  }
  return lines.join("\r\n") + "\r\n";
}
