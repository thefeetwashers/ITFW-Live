import { NextResponse } from "next/server";
import {
  booksServiceClient,
  housesPresent,
  loadBooksData,
  resolveBooksCaller,
  resolveBooksScope,
} from "@/lib/booksServer";
import { buildHouseBooks, type BooksExpenseRow } from "@/lib/books";
import { isMissingSchemaError, safeDbError } from "@/lib/apiErrors";

// Books & Taxes (back-office #4, Dec 12, 2026).
//
// GET — the period / tax view: one year, by month, per house.
// Service fees, Desk fees, refunds and expenses are separate
// columns; USCIS fees ride along as a pass-through column that is
// never revenue (lib/books.ts law). A professional sees only their
// own house; owner mode (admin role or the founder account) sees
// every house or one chosen house (?providerId=, "main" for the
// Main House).
//
// POST / DELETE — the expense log (expense_entries, migration
// 0065). Until 0065 runs, POST answers 501 migrationPending and
// the GET view flags pending.expenses — the section states its
// state honestly instead of pretending to save.
//
// The refund side needs no write endpoint here: refunds are
// recorded by the Stripe webhook's charge.refunded handler the
// day they happen (lib/webhookRecords.recordChargeRefunded).

export const dynamic = "force-dynamic";

const EXPENSE_CATEGORIES = [
  "stripe_fees",
  "postage",
  "software",
  "office",
  "travel",
  "education",
  "filing_supplies",
  "other",
] as const;

function parseYear(raw: string | null): number {
  const now = new Date().getUTCFullYear();
  if (!raw) return now;
  const y = Number(raw);
  if (!Number.isInteger(y) || y < 2020 || y > now + 1) return now;
  return y;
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
  const year = parseYear(url.searchParams.get("year"));
  const scope = resolveBooksScope(gate.caller, url.searchParams.get("providerId"));
  if (!scope.ok) {
    return NextResponse.json({ error: scope.error }, { status: 403 });
  }
  const data = await loadBooksData(admin, scope.providerIds);
  const houseIds =
    scope.providerIds === "all" ? housesPresent(data) : scope.providerIds;
  const houses = houseIds.map((providerId) => ({
    providerId,
    label: data.houseLabels.get(providerId) ?? "House (name not recorded)",
    books: buildHouseBooks({
      providerId,
      year,
      invoices: data.invoices,
      refunds: data.refunds,
      expenses: data.expenses,
      deskFees: providerId === null ? data.deskFees : [],
    }),
    expenses: data.expenses.filter(
      (e) => (e.provider_id ?? null) === providerId && e.incurred_on.startsWith(`${year}-`)
    ),
  }));
  return NextResponse.json({
    ok: true,
    year,
    ownerMode: gate.caller.ownerMode,
    pending: data.pending,
    houses,
    note: "Service fees and USCIS government fees are always separate columns. USCIS fees are a pass-through — collected for the client's filing, never revenue.",
  });
}

export async function POST(req: Request) {
  const admin = booksServiceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "The books are not connected yet (Supabase is not configured). Nothing was saved." },
      { status: 501 }
    );
  }
  const gate = await resolveBooksCaller(req, admin);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const category = typeof body.category === "string" ? body.category : "";
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
    return NextResponse.json({ error: "Unknown expense category. Nothing was saved." }, { status: 400 });
  }
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!description || description.length > 300) {
    return NextResponse.json(
      { error: "An expense needs a short description (up to 300 characters). Nothing was saved." },
      { status: 400 }
    );
  }
  const amountCents = body.amountCents;
  if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0) {
    return NextResponse.json(
      { error: "The amount must be a positive whole number of cents. Nothing was saved." },
      { status: 400 }
    );
  }
  const incurredOn = typeof body.incurredOn === "string" ? body.incurredOn : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(incurredOn) || Number.isNaN(Date.parse(incurredOn))) {
    return NextResponse.json(
      { error: "incurredOn must be a YYYY-MM-DD date. Nothing was saved." },
      { status: 400 }
    );
  }

  // Whose expense: professionals log to their own house only;
  // owner mode may log to the Main House (default) or a named house.
  let providerId: string | null;
  if (!gate.caller.ownerMode) {
    providerId = gate.caller.accountId;
  } else if (body.providerId === undefined || body.providerId === null || body.providerId === "main") {
    providerId = null;
  } else if (typeof body.providerId === "string") {
    providerId = body.providerId;
  } else {
    return NextResponse.json({ error: "providerId must be a house id or \"main\". Nothing was saved." }, { status: 400 });
  }

  const { data, error } = await admin
    .from("expense_entries")
    .insert({
      provider_id: providerId,
      category,
      description,
      amount_cents: amountCents,
      incurred_on: incurredOn,
      created_by: gate.caller.accountId,
    })
    .select("id, provider_id, category, description, amount_cents, incurred_on")
    .single();
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            "The expense log is not switched on yet — migration 0065 (expense_entries) has not been run (founder, Sitting A). Nothing was saved.",
          migrationPending: true,
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The expense could not be saved.", undefined, error) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, expense: data as BooksExpenseRow });
}

export async function DELETE(req: Request) {
  const admin = booksServiceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "The books are not connected yet (Supabase is not configured). Nothing was deleted." },
      { status: 501 }
    );
  }
  const gate = await resolveBooksCaller(req, admin);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ error: "An expense id is required. Nothing was deleted." }, { status: 400 });
  }
  const { data: row, error: readError } = await admin
    .from("expense_entries")
    .select("id, provider_id")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    if (isMissingSchemaError(readError)) {
      return NextResponse.json(
        { error: "The expense log is not switched on yet — migration 0065 has not been run. Nothing was deleted.", migrationPending: true },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: safeDbError("The expense could not be read. Nothing was deleted.", undefined, readError) },
      { status: 500 }
    );
  }
  if (!row) {
    return NextResponse.json({ error: "No expense with that id. Nothing was deleted." }, { status: 404 });
  }
  const owner = (row as { provider_id: string | null }).provider_id ?? null;
  if (!gate.caller.ownerMode && owner !== gate.caller.accountId) {
    return NextResponse.json(
      { error: "That expense belongs to another house. Nothing was deleted." },
      { status: 403 }
    );
  }
  const { error: deleteError } = await admin.from("expense_entries").delete().eq("id", id);
  if (deleteError) {
    return NextResponse.json(
      { error: safeDbError("The expense could not be deleted.", undefined, deleteError) },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, deletedId: id });
}
