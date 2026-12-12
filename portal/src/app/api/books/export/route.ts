import {
  booksServiceClient,
  housesPresent,
  loadBooksData,
  resolveBooksCaller,
  resolveBooksScope,
} from "@/lib/booksServer";
import {
  buildHouseBooks,
  expensesToCsv,
  invoicesToQuickBooksCsv,
  taxSummaryToCsv,
  type BooksInvoiceCsvRow,
} from "@/lib/books";
import { NextResponse } from "next/server";

// Books & Taxes — CSV export (back-office #4, Dec 12, 2026).
//
// GET ?kind=invoices|expenses|summary&year=YYYY[&providerId=]
// Same gate and scope as /api/books: a professional exports only
// their own house; owner mode exports every house or one chosen
// house. Invoices export in QuickBooks invoice-import shape, with
// the service fee and the USCIS pass-through as SEPARATE lines —
// the fee separation survives the export. The summary export is
// the tax-year view itself (month × house, refunds and expenses
// in, USCIS column labelled pass-through — not revenue).
//
// Nothing is exported that the caller could not see in the panel.

export const dynamic = "force-dynamic";

function parseYear(raw: string | null): number {
  const now = new Date().getUTCFullYear();
  if (!raw) return now;
  const y = Number(raw);
  if (!Number.isInteger(y) || y < 2020 || y > now + 1) return now;
  return y;
}

function csvResponse(csv: string, filename: string): Response {
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request) {
  const admin = booksServiceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "The books are not connected yet (Supabase is not configured)." },
      { status: 501 }
    );
  }
  const gate = await resolveBooksCaller(req, admin);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") ?? "summary";
  if (!["invoices", "expenses", "summary"].includes(kind)) {
    return NextResponse.json({ error: "kind must be invoices, expenses or summary." }, { status: 400 });
  }
  const year = parseYear(url.searchParams.get("year"));
  const scope = resolveBooksScope(gate.caller, url.searchParams.get("providerId"));
  if (!scope.ok) {
    return NextResponse.json({ error: scope.error }, { status: 403 });
  }
  const data = await loadBooksData(admin, scope.providerIds);
  const houseIds = scope.providerIds === "all" ? housesPresent(data) : scope.providerIds;

  if (kind === "summary") {
    const houses = houseIds.map((providerId) => ({
      label: data.houseLabels.get(providerId) ?? "House (name not recorded)",
      books: buildHouseBooks({
        providerId,
        year,
        invoices: data.invoices,
        refunds: data.refunds,
        expenses: data.expenses,
        deskFees: providerId === null ? data.deskFees : [],
      }),
    }));
    return csvResponse(taxSummaryToCsv(houses, year), `books-tax-summary-${year}.csv`);
  }

  if (kind === "expenses") {
    // Houses with no expenses in the year are skipped (their
    // header alone would just repeat); the House column carries
    // the label on every row. If NO house has rows, the file is
    // the header alone — an honest empty export.
    const parts: string[] = [];
    for (const providerId of houseIds) {
      const label = data.houseLabels.get(providerId) ?? "House (name not recorded)";
      const rows = data.expenses.filter(
        (e) => (e.provider_id ?? null) === providerId && e.incurred_on.startsWith(`${year}-`)
      );
      if (rows.length > 0) parts.push(expensesToCsv(rows, label).trimEnd());
    }
    if (parts.length === 0) parts.push(expensesToCsv([], "No expenses recorded"));
    return csvResponse(parts.join("\r\n") + "\r\n", `books-expenses-${year}.csv`);
  }

  // kind === "invoices": enrich with client names + descriptions.
  const invoiceIds = data.invoices
    .filter((i) => (i.paid_at ?? i.created_at).startsWith(`${year}-`))
    .map((i) => i.id);
  const detail = new Map<
    string,
    { client_id: string | null; description: string; form_code: string | null; due_at: string | null }
  >();
  if (invoiceIds.length > 0) {
    const { data: rows } = await admin
      .from("invoices")
      .select("id, client_id, description, form_code, due_at")
      .in("id", invoiceIds);
    for (const r of (rows ?? []) as Array<{
      id: string;
      client_id: string | null;
      description: string;
      form_code: string | null;
      due_at: string | null;
    }>) {
      detail.set(r.id, r);
    }
  }
  const clientIds = Array.from(new Set(Array.from(detail.values()).map((d) => d.client_id).filter(Boolean))) as string[];
  const clientNames = new Map<string, string>();
  if (clientIds.length > 0) {
    const { data: rows } = await admin.from("accounts").select("id, full_name").in("id", clientIds);
    for (const a of (rows ?? []) as Array<{ id: string; full_name: string | null }>) {
      if (a.full_name) clientNames.set(a.id, a.full_name);
    }
  }
  const csvRows: BooksInvoiceCsvRow[] = data.invoices
    .filter((i) => (i.paid_at ?? i.created_at).startsWith(`${year}-`))
    .map((i) => {
      const d = detail.get(i.id);
      return {
        ...i,
        client_name: d?.client_id ? clientNames.get(d.client_id) ?? null : null,
        house_label: data.houseLabels.get(i.provider_id ?? null) ?? "House (name not recorded)",
        description: d?.description ?? "",
        form_code: d?.form_code ?? null,
        due_at: d?.due_at ?? null,
      };
    });
  return csvResponse(invoicesToQuickBooksCsv(csvRows), `books-invoices-quickbooks-${year}.csv`);
}
