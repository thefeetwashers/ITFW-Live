"use client";

import { useMemo } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import BooksTaxesPanel from "@/components/admin/BooksTaxesPanel";

// Admin — Books & Taxes (back-office #4, Dec 12, 2026).
// The period / tax view: year by month, per house, with the
// expense log and CSV exports (QuickBooks-shaped invoices).
// Service fees and USCIS fees are never one pile; refunds reach
// the books the day Stripe reports them (charge.refunded). The
// panel itself is shared with the preparer Revenue tab — there it
// shows only that preparer's own house (the API scopes it).

export default function AdminBooksPage() {
  const supabaseLive = useMemo(() => getSupabase() !== null, []);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Books &amp; Taxes — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          The money, by month and by house. Our fee and the government&apos;s fee stay in
          separate columns everywhere — including in the exports.
        </p>
      </header>

      {!supabaseLive && (
        <p className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Supabase is not connected in this build, so the books cannot load.
        </p>
      )}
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
        <Link href="/admin/payments" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/books" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          Books &amp; Taxes
        </Link>
        <Link href="/admin/cases" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Money Ladder (Example)
        </Link>
      </nav>

      <BooksTaxesPanel />
    </main>
  );
}
