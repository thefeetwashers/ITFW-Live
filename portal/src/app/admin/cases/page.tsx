"use client";

import Link from "next/link";
import AssignedCasesSection from "@/components/comms/AssignedCasesSection";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";

// Admin — All Cases (read-only).
//
// §7a decided Dec 3, 2026: the admin sees ALL cases. The list below
// is the shared AssignedCasesSection reading GET /api/my-cases with
// the signed-in session token; the server returns every case for an
// admin account (no column filter) and only their own/assigned cases
// for clients and professionals. No case is edited from here.
export default function AdminCasesPage() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
      <BackOfficeSidebar />
      <main className="cmd-scope min-w-0 flex-1 px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          All Cases — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every case on the platform, read-only. Admin visibility was
          approved Dec 3, 2026 (§7a) — clients still see only their own
          cases and professionals only cases assigned to them.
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
        <Link href="/admin/payments" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/cases" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Money Ladder (Example)
        </Link>
      </nav>

      <p className="mb-6 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Immigration with NIPTEI is not a law firm and is not affiliated with
        USCIS. We provide clerical and educational help only — no approval is
        guaranteed. Only a licensed attorney or a DOJ-Accredited Representative
        can give legal advice or represent a client (8 CFR 292.1).
      </p>

      <AssignedCasesSection title="All cases" />

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </footer>
    </main>
    </div>
  );
}
