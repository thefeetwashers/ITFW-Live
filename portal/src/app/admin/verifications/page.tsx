"use client";

import { useMemo } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import VerificationQueue from "@/components/admin/VerificationQueue";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";

export default function AdminVerificationsPage() {
  const supabaseLive = useMemo(() => getSupabase() !== null, []);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
      <BackOfficeSidebar />
      <main className="min-w-0 flex-1 px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Verification Queue — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review attorney and DOJ-Accredited Nonprofit submissions. Questions?
          Email{" "}
          <a
            className="text-blue-600 underline"
            href="mailto:nipteiapp@gmail.com"
          >
            nipteiapp@gmail.com
          </a>{" "}
          or call{" "}
          <a className="text-blue-600 underline" href="tel:+17729716129">
            (772) 971-6129
          </a>
          .
        </p>
      </header>

      {!supabaseLive && (
        <p className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Supabase is not connected in this build, so the queue cannot load.
        </p>
      )}
      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Admin views">
        <Link href="/admin" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Owner
        </Link>
        <Link href="/admin/verifications" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          Verification Queue
        </Link>
        <Link href="/admin/clients" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Clients
        </Link>
        <Link href="/admin/payments" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/cases" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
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

      <VerificationQueue />

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </footer>
    </main>
    </div>
  );
}
