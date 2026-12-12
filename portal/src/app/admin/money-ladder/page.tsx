"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import type { MoneyLadderExample } from "@/lib/adminVerifications";

import {apiUrl, appPath} from "@/lib/apiPath";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";
// Admin — Money Ladder example (founder / admin only).
//
// The DIY money-ladder example was removed from the public static
// site on Dec 3, 2026 — the founder is the only person who may see
// it. This page does NOT contain the example text or figures: it
// fetches them from GET /api/admin/money-ladder, which serves them
// only after the server-side owner gate (Bearer <redacted> → account
// row; role 'admin' OR the founder's own account id — Dec 12, 2026).
// A signed-in tenant preparer or client gets a 403
// from that route and sees an error here — never the example. The
// page source itself holds no example figure, so nothing leaks
// through the client bundle either.
//
// The example is fixed arithmetic using prices already published on
// the site. It is an EXAMPLE, not real records and not a promise:
// real revenue, client counts, and subscription totals live in
// Reporting and are read from the live database.
type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; example: MoneyLadderExample };

export default function AdminMoneyLadderPage() {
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
              "Supabase is not connected in this build, so the example cannot be read.",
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
        const res = await fetch(apiUrl("/api/admin/money-ladder"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          example?: MoneyLadderExample;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.example) {
          setLoad({
            kind: "error",
            message: body.error ?? "The example could not be read.",
          });
          return;
        }
        setLoad({ kind: "ready", example: body.example });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The example could not be read. Try again.",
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
          Money Ladder — Example Only — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          The worked example of what 100 DIY clients can become. Removed
          from the public site on Dec 3, 2026 — only the founder&apos;s own
          login (or the admin spare key) sees this page.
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
        <Link href="/admin/cases" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
          Money Ladder (Example)
        </Link>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Loading the example…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
          Sign in with your founder account — or the admin spare key — to
          see this example.{" "}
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
        <div className="rounded-lg border-2 border-amber-500 bg-white px-5 py-6">
          <h2 className="text-lg font-semibold text-slate-900">
            {load.example.title}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            <b>{load.example.disclaimer}</b>
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-3 py-2 font-semibold">Step</th>
                  <th className="px-3 py-2 font-semibold">Math</th>
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {load.example.rows.map((row) => (
                  <tr key={row.step} className="border-b border-slate-100">
                    <td className="px-3 py-2 text-slate-700">{row.step}</td>
                    <td className="px-3 py-2 text-slate-700">{row.math}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">
                      {row.total}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={2} className="px-3 py-2 font-semibold text-slate-900">
                    {load.example.totalLabel}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-900">
                    {load.example.total}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {load.example.notRealRecordsNote} Real records are in{" "}
            <Link href="/admin/payments" className="font-semibold underline">
              Payments &amp; Subscriptions
            </Link>
            .
          </p>
        </div>
      )}
    </main>
    </div>
  );
}
