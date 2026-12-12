// Smoke — Books & Taxes (back-office #4, Dec 12, 2026).
//
// Proves, without Stripe or a database:
//  1. The fee separation law in the period view: service fees and
//     USCIS fees land in DIFFERENT columns; USCIS money never
//     enters net service revenue.
//  2. Refund delta math: a replay adds 0; partial-then-rest sums
//     to the full amount; isFullRefund only at the full amount.
//  3. The QuickBooks CSV keeps the two fees on separate lines and
//     labels the USCIS line pass-through.
//  4. The tax summary CSV carries refunds/expenses and the
//     labelled pass-through column.
//  5. Source guards: the webhook route handles charge.refunded via
//     recordChargeRefunded; the handler flips only 'paid' invoices
//     and treats 23505 as a replay; migration 0065 creates both
//     tables with the unique idempotency key; the books API is
//     house-scoped (professional = own house, another house = 403).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildHouseBooks,
  expensesToCsv,
  invoicesToQuickBooksCsv,
  isFullRefund,
  refundDeltaCents,
  taxSummaryToCsv,
  type BooksInvoiceCsvRow,
} from "../src/lib/books";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

// ---- 1. fee separation in the period view -------------------------------
{
  const books = buildHouseBooks({
    providerId: null,
    year: 2026,
    invoices: [
      {
        id: "inv-1",
        provider_id: null,
        service_fee_cents: 25000,
        uscis_fee_cents: 144000,
        status: "paid",
        paid_at: "2026-03-04T10:00:00Z",
        created_at: "2026-03-01T10:00:00Z",
      },
      {
        id: "inv-2",
        provider_id: "11111111-1111-1111-1111-111111111111", // another house — excluded
        service_fee_cents: 99900,
        uscis_fee_cents: 99900,
        status: "paid",
        paid_at: "2026-03-04T10:00:00Z",
        created_at: "2026-03-01T10:00:00Z",
      },
      {
        id: "inv-3",
        provider_id: null,
        service_fee_cents: 25000,
        uscis_fee_cents: 0,
        status: "open", // not paid — excluded
        paid_at: null,
        created_at: "2026-03-02T10:00:00Z",
      },
    ],
    refunds: [
      { provider_id: null, amount_refunded_cents: 5000, refunded_at: "2026-03-20T10:00:00Z" },
    ],
    expenses: [
      {
        id: "exp-1",
        provider_id: null,
        category: "postage",
        description: "Certified mail",
        amount_cents: 1200,
        incurred_on: "2026-03-11",
      },
    ],
    deskFees: [{ fee_cents: 25000, fee_status: "paid", updated_at: "2026-03-15T10:00:00Z" }],
  });
  const march = books.months[2];
  assert.equal(march.serviceFeesPaidCents, 25000);
  assert.equal(march.uscisFeesCollectedCents, 144000);
  assert.equal(march.deskFeesPaidCents, 25000);
  assert.equal(march.refundsCents, 5000);
  assert.equal(march.expensesCents, 1200);
  // Net service = 25000 + 25000 − 5000 − 1200 = 43800. The $1,440
  // USCIS pass-through is NOT in it.
  assert.equal(march.netServiceCents, 43800);
  assert.equal(books.totals.netServiceCents, 43800);
  ok("period view separates service / USCIS / desk / refunds / expenses; net excludes USCIS");
}

// ---- 2. refund delta math -------------------------------------------------
{
  assert.equal(refundDeltaCents(0, 5000), 5000);
  assert.equal(refundDeltaCents(5000, 5000), 0, "a replay adds nothing");
  assert.equal(refundDeltaCents(5000, 25000), 20000);
  assert.equal(refundDeltaCents(25000, 5000), 0, "an older cumulative never goes negative");
  assert.equal(isFullRefund(25000, 25000), true);
  assert.equal(isFullRefund(5000, 25000), false);
  assert.equal(isFullRefund(0, 0), false);
  ok("refund deltas are replay-safe and full-refund is exact");
}

// ---- 3. QuickBooks CSV keeps the fees apart --------------------------------
{
  const rows: BooksInvoiceCsvRow[] = [
    {
      id: "inv-1",
      provider_id: null,
      service_fee_cents: 25000,
      uscis_fee_cents: 144000,
      status: "paid",
      paid_at: "2026-03-04T10:00:00Z",
      created_at: "2026-03-01T10:00:00Z",
      client_name: "Example Client",
      house_label: "Main House — Immigration with NIPTEI",
      description: "I-485 preparation",
      form_code: "I-485",
      due_at: null,
    },
  ];
  const csv = invoicesToQuickBooksCsv(rows);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3, "header + two item lines");
  assert.ok(lines[1].includes("Preparation service"));
  assert.ok(lines[1].includes("250.00"));
  assert.ok(lines[2].includes("USCIS government fee (pass-through — not revenue)"));
  assert.ok(lines[2].includes("1440.00"));
  ok("QuickBooks CSV: service line and pass-through line are separate");
}

// ---- 4. tax summary + expenses CSV ------------------------------------------
{
  const books = buildHouseBooks({
    providerId: null,
    year: 2026,
    invoices: [],
    refunds: [{ provider_id: null, amount_refunded_cents: 5000, refunded_at: "2026-03-20T10:00:00Z" }],
    expenses: [],
  });
  const csv = taxSummaryToCsv([{ label: "Main House", books }], 2026);
  assert.ok(csv.includes("USCIS fees collected (pass-through — not revenue)"));
  assert.ok(csv.includes("TOTAL"));
  assert.ok(csv.includes("50.00"));
  const expCsv = expensesToCsv(
    [{ id: "e1", provider_id: null, category: "postage", description: "Mail, certified", amount_cents: 1200, incurred_on: "2026-03-11" }],
    "Main House"
  );
  assert.ok(expCsv.includes('"Mail, certified"'), "CSV escaping holds");
  ok("tax summary CSV + expenses CSV carry the honest labels");
}

// ---- 5. source guards ---------------------------------------------------------
{
  const route = read("src/app/api/stripe/webhook/route.ts");
  assert.ok(route.includes('event.type === "charge.refunded"'), "webhook route handles charge.refunded");
  assert.ok(route.includes("recordChargeRefunded"), "route calls the record function");

  const records = read("src/lib/webhookRecords.ts");
  assert.ok(records.includes("export async function recordChargeRefunded"));
  assert.ok(records.includes("refundDeltaCents(previousCumulative, cumulative)"));
  assert.ok(records.includes('invoiceRow.status === "paid"'), "only a paid invoice flips");
  assert.ok(records.includes('"23505"'), "unique-key replay is handled");
  assert.ok(records.includes('status: "refunded"'), "full refund flips the invoice");

  const migration = read("../supabase/migrations/0065_itfw_books_expenses_refunds.sql");
  assert.ok(migration.includes("create table public.expense_entries"));
  assert.ok(migration.includes("create table public.refund_records"));
  assert.ok(migration.includes("unique (stripe_charge_id, cumulative_refunded_cents)"));
  assert.ok(migration.includes("amount_refunded_cents integer not null check (amount_refunded_cents > 0)"));

  const booksRoute = read("src/app/api/books/route.ts");
  assert.ok(booksRoute.includes("resolveBooksScope"), "books API is house-scoped");
  assert.ok(booksRoute.includes("migrationPending"), "expense POST degrades honestly until 0065");
  const booksServer = read("src/lib/booksServer.ts");
  assert.ok(booksServer.includes("Those are another house"), "another house's books are refused");
  ok("webhook refund handler + migration 0065 + house-scoped books API are wired");
}

console.log(`\nsmoke-books-taxes: ${n} checks passed`);
