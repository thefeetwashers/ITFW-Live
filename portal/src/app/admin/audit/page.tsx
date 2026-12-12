"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

// Admin — Audit Log viewer (back-office #13, Dec 12, 2026).
//
// The audit log has been written everywhere (app writes via
// lib/auditLog.ts, database triggers from migration 0003) and
// read nowhere — until this page. Founder/admin only (the API
// enforces requireOwner), read-only, filterable by house, case,
// actor and action prefix. Details hold ids/codes/statuses only
// — the write side scrubs PII and money out before storing.

interface AuditEntry {
  id: string;
  actorId: string | null;
  actor: { name: string; email: string; role: string } | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  caseId: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; entries: AuditEntry[] };

const NAV = [
  { href: "/admin", label: "Owner" },
  { href: "/admin/verifications", label: "Verification Queue" },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/payments", label: "Payments & Subscriptions" },
  { href: "/admin/books", label: "Books & Taxes" },
  { href: "/admin/complaints", label: "Complaints" },
  { href: "/admin/audit", label: "Audit Log", active: true },
  { href: "/admin/cases", label: "All Cases" },
  { href: "/admin/money-ladder", label: "Money Ladder (Example)" },
];

export default function AdminAuditPage() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [house, setHouse] = useState("");
  const [caseId, setCaseId] = useState("");
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");

  const fetchEntries = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setLoad({ kind: "error", message: "Supabase is not connected in this build, so the audit log cannot be read." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLoad({ kind: "signed_out" });
      return;
    }
    const params = new URLSearchParams();
    if (house.trim()) params.set("house", house.trim());
    if (caseId.trim()) params.set("caseId", caseId.trim());
    if (actor.trim()) params.set("actor", actor.trim());
    if (action.trim()) params.set("action", action.trim());
    try {
      const res = await fetch(apiUrl(`/api/admin/audit?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => null)) as { ok: boolean; entries: AuditEntry[] } | { error?: string } | null;
      if (!res.ok || !json || !("ok" in json)) {
        setLoad({ kind: "error", message: (json && "error" in json && json.error) || "The audit log could not be read." });
        return;
      }
      setLoad({ kind: "ready", entries: json.entries });
    } catch {
      setLoad({ kind: "error", message: "The audit log could not be read." });
    }
  }, [house, caseId, actor, action]);

  useEffect(() => {
    void fetchEntries();
  }, [fetchEntries]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Audit Log — Founder / Admin only</h1>
        <p className="mt-1 text-sm text-slate-600">
          Every recorded action, newest first. Read-only — the log is the record, and a record
          is never edited. Details hold ids, codes and statuses only, never PII or money.
        </p>
      </header>
      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Admin views">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={
              item.active
                ? "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white"
                : "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400"
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="mb-4 flex flex-wrap gap-2">
        <label className="text-xs font-medium text-slate-600">
          House (account id)
          <input value={house} onChange={(e) => setHouse(e.target.value)} placeholder="account uuid" className="mt-0.5 block w-56 rounded border border-slate-300 px-2 py-1 text-sm" />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Case id
          <input value={caseId} onChange={(e) => setCaseId(e.target.value)} placeholder="case uuid" className="mt-0.5 block w-56 rounded border border-slate-300 px-2 py-1 text-sm" />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Actor (account id)
          <input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="account uuid" className="mt-0.5 block w-56 rounded border border-slate-300 px-2 py-1 text-sm" />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Action starts with
          <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. supervisor_" className="mt-0.5 block w-44 rounded border border-slate-300 px-2 py-1 text-sm" />
        </label>
      </div>

      {load.kind === "loading" && <p className="text-sm text-slate-500">Loading the log…</p>}
      {load.kind === "signed_out" && <p className="text-sm text-slate-500">Sign in to see the audit log.</p>}
      {load.kind === "error" && <p className="text-sm text-red-700">{load.message}</p>}
      {load.kind === "ready" && (
        <>
          {load.entries.length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries match. The log fills from real recorded actions only.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="px-3 py-2 font-semibold">When</th>
                    <th className="px-3 py-2 font-semibold">Actor</th>
                    <th className="px-3 py-2 font-semibold">Action</th>
                    <th className="px-3 py-2 font-semibold">Entity</th>
                    <th className="px-3 py-2 font-semibold">Case</th>
                    <th className="px-3 py-2 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {load.entries.map((e) => (
                    <tr key={e.id} className="border-b border-slate-100 align-top">
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{new Date(e.createdAt).toLocaleString()}</td>
                      <td className="px-3 py-2">
                        {e.actor ? (
                          <>
                            <span className="font-medium text-slate-800">{e.actor.name}</span>
                            <span className="block text-xs text-slate-500">{e.actor.role}</span>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">{e.actorRole || "system"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{e.action}</td>
                      <td className="px-3 py-2 text-xs">{e.entityType}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{e.caseId ? e.caseId.slice(0, 8) + "…" : "—"}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{JSON.stringify(e.detail)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
