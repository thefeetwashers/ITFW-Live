"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import type { HouseBooks, BooksExpenseRow } from "@/lib/books";

// Books & Taxes (back-office #4, Dec 12, 2026).
//
// The period / tax view over GET /api/books: one year by month,
// per house. Service fees, Desk fees, refunds and expenses are
// separate columns; USCIS fees are a pass-through column that is
// NEVER revenue (the lib/books.ts law, printed on the panel).
// The expense log writes through POST /api/books and deletes
// through DELETE /api/books — until migration 0065 runs, the API
// answers migrationPending and this panel says exactly that
// instead of pretending to save. Exports download the same
// numbers as CSV (QuickBooks-shaped for invoices).

interface HouseView {
  providerId: string | null;
  label: string;
  books: HouseBooks;
  expenses: BooksExpenseRow[];
}

interface BooksResponse {
  ok: boolean;
  year: number;
  ownerMode: boolean;
  pending: { expenses: boolean; refunds: boolean; desk: boolean };
  houses: HouseView[];
  note: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: BooksResponse };

const CATEGORY_LABELS: Record<string, string> = {
  stripe_fees: "Stripe fees",
  postage: "Postage & shipping",
  software: "Software",
  office: "Office",
  travel: "Travel",
  education: "Education & training",
  filing_supplies: "Filing supplies",
  other: "Other",
};

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function BooksTaxesPanel() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  const fetchBooks = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setLoad({ kind: "error", message: "Supabase is not connected in this build, so the books cannot be read." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLoad({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl(`/api/books?year=${year}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as BooksResponse | { error?: string } | null;
      if (!res.ok || !json || !("ok" in json)) {
        setLoad({
          kind: "error",
          message:
            (json && "error" in json && json.error) ||
            "The books could not be loaded. Nothing was changed.",
        });
        return;
      }
      setLoad({ kind: "ready", data: json as BooksResponse });
    } catch {
      setLoad({ kind: "error", message: "The books could not be loaded. Nothing was changed." });
    }
  }, [year]);

  useEffect(() => {
    void fetchBooks();
  }, [fetchBooks, reloadKey]);

  async function download(kind: "invoices" | "expenses" | "summary", providerId: string | null | undefined) {
    const sb = getSupabase();
    if (!sb) return;
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    const params = new URLSearchParams({ kind, year: String(year) });
    if (providerId !== undefined) params.set("providerId", providerId === null ? "main" : providerId);
    const res = await fetch(apiUrl(`/api/books/export?${params.toString()}`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `books-${kind}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-label="Books and taxes" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Books &amp; Taxes</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            The year by month. Our service fee and the USCIS government fee are always separate
            columns — USCIS money is a pass-through for the client&apos;s filing, never revenue.
            Refunds are recorded the day Stripe reports them.
          </p>
        </div>
        <label className="text-xs font-medium text-slate-600">
          Tax year{" "}
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded border border-slate-300 px-2 py-1 text-sm"
          >
            {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {load.kind === "loading" && <p className="mt-4 text-sm text-slate-500">Loading the books…</p>}
      {load.kind === "signed_out" && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Sign in to see the books.
        </p>
      )}
      {load.kind === "error" && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{load.message}</p>
      )}

      {load.kind === "ready" && (
        <div className="mt-4 space-y-6">
          {load.data.pending.expenses && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              The expense log turns on when migration 0065 is run (founder, Sitting A). Until then
              expenses cannot be saved — the view below shows income and refunds only, and says so.
            </p>
          )}
          {load.data.pending.refunds && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              The refund ledger turns on when migration 0065 is run (founder, Sitting A). Refunds
              issued at Stripe before then are real but not yet visible here.
            </p>
          )}
          {load.data.pending.desk && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Filing Desk fees join the books when migration 0062 is run (founder, Sitting A).
            </p>
          )}

          {load.data.houses.length === 0 && (
            <p className="text-sm text-slate-500">
              No money moved in {load.data.year} yet — no paid invoices, refunds or expenses are
              recorded. The books fill in from real payments only.
            </p>
          )}

          {load.data.houses.map((house) => (
            <HouseSection
              key={house.providerId ?? "main"}
              house={house}
              year={load.data.year}
              expensesPending={load.data.pending.expenses}
              onChanged={() => setReloadKey((k) => k + 1)}
              onDownload={(kind) => void download(kind, house.providerId)}
            />
          ))}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void download("summary", undefined)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-400"
            >
              Download tax summary CSV (all houses in view)
            </button>
            <button
              type="button"
              onClick={() => void download("invoices", undefined)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-400"
            >
              Download invoices CSV (QuickBooks shape)
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function HouseSection({
  house,
  year,
  expensesPending,
  onChanged,
  onDownload,
}: {
  house: HouseView;
  year: number;
  expensesPending: boolean;
  onChanged: () => void;
  onDownload: (kind: "invoices" | "expenses" | "summary") => void;
}) {
  const { books } = house;
  const [category, setCategory] = useState("postage");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [incurredOn, setIncurredOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [formState, setFormState] = useState<{ kind: "idle" | "saving" | "error" | "saved"; message?: string }>({
    kind: "idle",
  });

  async function token(): Promise<string | null> {
    const sb = getSupabase();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  }

  async function addExpense() {
    const t = await token();
    if (!t) return;
    const dollarsValue = Number(amount);
    if (!description.trim() || !Number.isFinite(dollarsValue) || dollarsValue <= 0) {
      setFormState({ kind: "error", message: "Add a description and a positive amount." });
      return;
    }
    setFormState({ kind: "saving" });
    try {
      const res = await fetch(apiUrl("/api/books"), {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          description: description.trim(),
          amountCents: Math.round(dollarsValue * 100),
          incurredOn,
          providerId: house.providerId === null ? "main" : house.providerId,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setFormState({ kind: "error", message: json?.error ?? "The expense could not be saved." });
        return;
      }
      setDescription("");
      setAmount("");
      setFormState({ kind: "saved", message: "Expense saved." });
      onChanged();
    } catch {
      setFormState({ kind: "error", message: "The expense could not be saved." });
    }
  }

  async function deleteExpense(id: string) {
    const t = await token();
    if (!t) return;
    const res = await fetch(apiUrl(`/api/books?id=${encodeURIComponent(id)}`), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${t}` },
    });
    if (res.ok) onChanged();
  }

  const t = books.totals;
  return (
    <div className="rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <h4 className="text-sm font-bold text-slate-800">{house.label}</h4>
        <div className="flex gap-2">
          <button type="button" onClick={() => onDownload("summary")} className="text-xs font-semibold text-blue-700 underline">
            Tax summary CSV
          </button>
          <button type="button" onClick={() => onDownload("expenses")} className="text-xs font-semibold text-blue-700 underline">
            Expenses CSV
          </button>
        </div>
      </div>

      {books.isEmpty ? (
        <p className="px-3 py-3 text-sm text-slate-500">
          No money moved for this house in {year} yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="px-3 py-2 text-left font-semibold">Month</th>
                <th className="px-3 py-2 font-semibold">Service fees paid</th>
                <th className="px-3 py-2 font-semibold">Desk fees</th>
                <th className="px-3 py-2 font-semibold">Refunds</th>
                <th className="px-3 py-2 font-semibold">Expenses</th>
                <th className="px-3 py-2 font-semibold">Net service</th>
                <th className="px-3 py-2 font-semibold">USCIS pass-through</th>
              </tr>
            </thead>
            <tbody>
              {books.months.map((m) => (
                <tr key={m.month} className="border-b border-slate-100">
                  <td className="px-3 py-1.5 text-left font-medium text-slate-700">
                    {MONTH_NAMES[Number(m.month.slice(5)) - 1]} {m.month.slice(0, 4)}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums">{dollars(m.serviceFeesPaidCents)}</td>
                  <td className="px-3 py-1.5 tabular-nums">{dollars(m.deskFeesPaidCents)}</td>
                  <td className="px-3 py-1.5 tabular-nums">{dollars(m.refundsCents)}</td>
                  <td className="px-3 py-1.5 tabular-nums">{dollars(m.expensesCents)}</td>
                  <td className="px-3 py-1.5 font-semibold tabular-nums">{dollars(m.netServiceCents)}</td>
                  <td className="px-3 py-1.5 tabular-nums text-slate-500">{dollars(m.uscisFeesCollectedCents)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold">
                <td className="px-3 py-2 text-left">Year total</td>
                <td className="px-3 py-2 tabular-nums">{dollars(t.serviceFeesPaidCents)}</td>
                <td className="px-3 py-2 tabular-nums">{dollars(t.deskFeesPaidCents)}</td>
                <td className="px-3 py-2 tabular-nums">{dollars(t.refundsCents)}</td>
                <td className="px-3 py-2 tabular-nums">{dollars(t.expensesCents)}</td>
                <td className="px-3 py-2 tabular-nums">{dollars(t.netServiceCents)}</td>
                <td className="px-3 py-2 tabular-nums text-slate-500">{dollars(t.uscisFeesCollectedCents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t border-slate-200 px-3 py-3">
        <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500">Expense log</h5>
        {expensesPending ? (
          <p className="mt-1 text-sm text-slate-500">
            Not switched on yet — migration 0065 (founder, Sitting A) creates the expense table.
            Nothing can be saved until then.
          </p>
        ) : (
          <>
            {house.expenses.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">No expenses logged for {year} yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {house.expenses.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                    <span className="text-slate-700">
                      <span className="font-medium">{e.incurred_on}</span> ·{" "}
                      {CATEGORY_LABELS[e.category] ?? e.category} · {e.description}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums">{dollars(e.amount_cents)}</span>
                      <button
                        type="button"
                        onClick={() => void deleteExpense(e.id)}
                        className="text-xs font-semibold text-red-600 underline"
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs font-medium text-slate-600">
                Date
                <input
                  type="date"
                  value={incurredOn}
                  onChange={(e) => setIncurredOn(e.target.value)}
                  className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Category
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex-1 text-xs font-medium text-slate-600">
                Description
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What was it for?"
                  className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Amount ($)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-0.5 block w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <button
                type="button"
                onClick={() => void addExpense()}
                disabled={formState.kind === "saving"}
                className="rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {formState.kind === "saving" ? "Saving…" : "Add expense"}
              </button>
            </div>
            {formState.kind === "error" && (
              <p className="mt-2 text-sm text-red-700">{formState.message}</p>
            )}
            {formState.kind === "saved" && (
              <p className="mt-2 text-sm text-emerald-700">{formState.message}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
