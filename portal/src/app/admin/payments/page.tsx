"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import {apiUrl, appPath} from "@/lib/apiPath";
import type {
  AdminPaidInvoiceRow,
  AdminSubscriptionRow,
} from "@/lib/adminVerifications";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";

// Admin — Payments & Subscriptions (read-only, from
// GET /api/admin/payments). Subscriptions come from
// public.subscriptions (migration 0037 — written by the Stripe
// webhook from a verified Stripe event only); paid invoices come
// from public.invoices. No Stripe call is made from this page and
// no admin write action exists here. Amounts are the stored
// invoice cents, formatted as dollars — no price is invented.
type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      subscriptions: AdminSubscriptionRow[];
      subscriptionCounts: Record<string, number>;
      paidInvoices: AdminPaidInvoiceRow[];
    };

function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function AdminPaymentsPage() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so payments cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/admin/payments"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          subscriptions?: AdminSubscriptionRow[];
          subscriptionCounts?: Record<string, number>;
          paidInvoices?: AdminPaidInvoiceRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setLoad({
            kind: "error",
            message: body.error ?? "Payments could not be read.",
          });
          return;
        }
        setLoad({
          kind: "ready",
          subscriptions: body.subscriptions ?? [],
          subscriptionCounts: body.subscriptionCounts ?? {},
          paidInvoices: body.paidInvoices ?? [],
        });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "Payments could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
      <BackOfficeSidebar />
      <main className="min-w-0 flex-1 px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Payments &amp; Subscriptions — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Subscription records written by the Stripe webhook and paid
          invoices on file. Read-only — Stripe Dashboard stays the tool
          for refunds and disputes.
        </p>
      </header>

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Admin views">
        <Link href="/admin" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Owner
        </Link>
        <Link href="/admin/verifications" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Verification Queue
        </Link>
        <Link href="/admin/clients" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Clients
        </Link>
        <Link href="/admin/payments" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/cases" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Money Ladder (Example)
        </Link>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Loading payments…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
          Sign in with your founder account — or the admin spare key — to
          see payments.{" "}
          <a className="font-semibold text-blue-700 underline" href={appPath("/login")}>
            Sign in →
          </a>
        </p>
      )}
      {load.kind === "error" && (
        <p className="rounded border border-red-300 bg-red-50 px-4 py-6 text-sm text-red-800">
          {load.message}
        </p>
      )}
      {load.kind === "ready" && (
        <div className="space-y-8">
          <section>
            <h2 className="mb-2 text-lg font-semibold text-slate-900">
              Subscriptions ({load.subscriptions.length})
            </h2>
            {Object.keys(load.subscriptionCounts).length > 0 && (
              <p className="mb-3 text-sm text-slate-600">
                {Object.entries(load.subscriptionCounts)
                  .map(([status, n]) => `${status}: ${n}`)
                  .join(" · ")}
              </p>
            )}
            {load.subscriptions.length === 0 ? (
              <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-500">
                No subscription records yet — rows appear here only after
                a verified Stripe subscription checkout.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="px-3 py-2 font-semibold">Account</th>
                      <th className="px-3 py-2 font-semibold">Plan</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Stripe subscription</th>
                      <th className="px-3 py-2 font-semibold">Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.subscriptions.map((s) => (
                      <tr key={s.id} className="border-b border-slate-100">
                        <td className="px-3 py-2 text-slate-700">
                          <span className="font-medium text-slate-900">
                            {s.accountName ?? "—"}
                          </span>
                          <br />
                          <span className="text-xs text-slate-500">
                            {s.accountEmail ?? s.accountId}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-700">{s.plan}</td>
                        <td className="px-3 py-2 text-slate-700">{s.status}</td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-700">
                          {s.stripeSubscriptionId ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.paidAt ? s.paidAt.slice(0, 10) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-lg font-semibold text-slate-900">
              Recent paid invoices ({load.paidInvoices.length})
            </h2>
            {load.paidInvoices.length === 0 ? (
              <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-500">
                No paid invoices on file yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="px-3 py-2 font-semibold">Description</th>
                      <th className="px-3 py-2 font-semibold">Form</th>
                      <th className="px-3 py-2 font-semibold">Service fee</th>
                      <th className="px-3 py-2 font-semibold">USCIS fee</th>
                      <th className="px-3 py-2 font-semibold">Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.paidInvoices.map((inv) => (
                      <tr key={inv.id} className="border-b border-slate-100">
                        <td className="px-3 py-2 text-slate-700">{inv.description}</td>
                        <td className="px-3 py-2 text-slate-700">{inv.formCode ?? "—"}</td>
                        <td className="px-3 py-2 text-slate-700">{dollars(inv.serviceFeeCents)}</td>
                        <td className="px-3 py-2 text-slate-700">{dollars(inv.uscisFeeCents)}</td>
                        <td className="px-3 py-2 text-slate-700">
                          {inv.paidAt ? inv.paidAt.slice(0, 10) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </footer>
    </main>
    </div>
  );
}
