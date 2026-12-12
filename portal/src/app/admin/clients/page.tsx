"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import type { AdminClientRow } from "@/lib/adminVerifications";

import {apiUrl, appPath} from "@/lib/apiPath";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";
// Admin — Clients (read-only list from GET /api/admin/clients).
// Names + contact + role + verification only. No admin write
// action exists on this view.
type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; rows: AdminClientRow[] };

export default function AdminClientsPage() {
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
              "Supabase is not connected in this build, so the client list cannot be read.",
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
        const res = await fetch(apiUrl("/api/admin/clients"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          rows?: AdminClientRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setLoad({
            kind: "error",
            message: body.error ?? "The client list could not be read.",
          });
          return;
        }
        setLoad({ kind: "ready", rows: body.rows ?? [] });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The client list could not be read — the request failed.",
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
          Clients — Founder / Admin only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every account on the platform, read-only. Newest first, 100 max.
        </p>
      </header>

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Admin views">
        <Link href="/admin" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Owner
        </Link>
        <Link href="/admin/verifications" className="rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400">
          Verification Queue
        </Link>
        <Link href="/admin/clients" className="rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white">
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

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Loading clients…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
          Sign in with your founder account — or the admin spare key — to
          see the client list.{" "}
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
      {load.kind === "ready" &&
        (load.rows.length === 0 ? (
          <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-500">
            No accounts yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-3 py-2 font-semibold">Name</th>
                  <th className="px-3 py-2 font-semibold">Email</th>
                  <th className="px-3 py-2 font-semibold">Phone</th>
                  <th className="px-3 py-2 font-semibold">Role</th>
                  <th className="px-3 py-2 font-semibold">Verification</th>
                  <th className="px-3 py-2 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody>
                {load.rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="px-3 py-2 font-medium text-slate-900">{r.fullName}</td>
                    <td className="px-3 py-2 text-slate-700">{r.email}</td>
                    <td className="px-3 py-2 text-slate-700">{r.phone ?? "—"}</td>
                    <td className="px-3 py-2 text-slate-700">{r.role}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {r.verificationStatus}
                      {r.isVerified ? " ✓" : ""}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {r.createdAt ? r.createdAt.slice(0, 10) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </footer>
    </main>
    </div>
  );
}
