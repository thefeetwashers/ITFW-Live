"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

// Admin — Complaints queue (back-office #13, Dec 12, 2026).
//
// What clients filed from their portal, in the open. The founder
// works the queue: mark under review, resolve or dismiss WITH
// the resolution written down. For a complaint about a
// storefront case, "Open the logged grant" writes the
// admin_case_access_log row FIRST (Two-House Law (d), migration
// 0068) — only then can the case's contents be opened, and the
// preparer can see the access. No grant button exists for
// platform complaints (there is no case to open).

interface Complaint {
  id: string;
  client_id: string;
  case_id: string | null;
  provider_id: string | null;
  subject: string;
  body: string;
  status: string;
  resolution_note: string | null;
  access_grant_id: string | null;
  created_at: string;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; complaints: Complaint[]; pending: boolean };

const NAV = [
  { href: "/admin", label: "Owner" },
  { href: "/admin/verifications", label: "Verification Queue" },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/payments", label: "Payments & Subscriptions" },
  { href: "/admin/books", label: "Books & Taxes" },
  { href: "/admin/complaints", label: "Complaints", active: true },
  { href: "/admin/audit", label: "Audit Log" },
  { href: "/admin/cases", label: "All Cases" },
  { href: "/admin/money-ladder", label: "Money Ladder (Example)" },
];

export default function AdminComplaintsPage() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const fetchComplaints = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setLoad({ kind: "error", message: "Supabase is not connected in this build, so complaints cannot be read." });
      return;
    }
    const { data: sessionData } = await sb.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setLoad({ kind: "signed_out" });
      return;
    }
    try {
      const res = await fetch(apiUrl("/api/complaints"), { headers: { Authorization: `Bearer ${token}` } });
      const json = (await res.json().catch(() => null)) as
        | { ok: boolean; complaints: Complaint[]; migrationPending?: boolean }
        | { error?: string }
        | null;
      if (!res.ok || !json || !("ok" in json)) {
        setLoad({ kind: "error", message: (json && "error" in json && json.error) || "Complaints could not be read." });
        return;
      }
      setLoad({ kind: "ready", complaints: json.complaints, pending: Boolean(json.migrationPending) });
    } catch {
      setLoad({ kind: "error", message: "Complaints could not be read." });
    }
  }, []);

  useEffect(() => {
    void fetchComplaints();
  }, [fetchComplaints]);

  async function token(): Promise<string | null> {
    const sb = getSupabase();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  }

  async function setStatus(c: Complaint, status: string) {
    const t = await token();
    if (!t) return;
    setBusy(c.id);
    setNotice(null);
    const res = await fetch(apiUrl("/api/complaints"), {
      method: "PATCH",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, status, resolutionNote: resolutions[c.id] ?? "" }),
    });
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) setNotice(json?.error ?? "The status could not be changed.");
    else await fetchComplaints();
    setBusy(null);
  }

  async function openGrant(c: Complaint) {
    const t = await token();
    if (!t) return;
    setBusy(c.id);
    setNotice(null);
    const res = await fetch(apiUrl("/api/complaints/grant"), {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ complaintId: c.id }),
    });
    const json = (await res.json().catch(() => null)) as { error?: string; note?: string } | null;
    if (!res.ok) setNotice(json?.error ?? "The grant could not be opened.");
    else {
      setNotice(json?.note ?? "Grant logged.");
      await fetchComplaints();
    }
    setBusy(null);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Complaints — Founder / Admin only</h1>
        <p className="mt-1 text-sm text-slate-600">
          Filed by clients from their own portal, recorded exactly as written. A storefront
          case&apos;s contents open only through the logged grant — written first, visible to
          the preparer.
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

      {notice && (
        <p role="status" className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          {notice}
        </p>
      )}
      {load.kind === "loading" && <p className="text-sm text-slate-500">Loading complaints…</p>}
      {load.kind === "signed_out" && <p className="text-sm text-slate-500">Sign in to see the complaints queue.</p>}
      {load.kind === "error" && <p className="text-sm text-red-700">{load.message}</p>}
      {load.kind === "ready" && (
        <>
          {load.pending && (
            <p className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Complaints turn on when migration 0070 is run (founder, Sitting A). Nothing can be
              filed or read until then.
            </p>
          )}
          {!load.pending && load.complaints.length === 0 && (
            <p className="text-sm text-slate-500">No complaints filed. The queue fills from real client filings only.</p>
          )}
          <ul className="space-y-3">
            {load.complaints.map((c) => (
              <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-slate-900">{c.subject}</p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    {c.status.replace(/_/g, " ")} · {new Date(c.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{c.body}</p>
                <p className="mt-2 text-xs text-slate-500">
                  {c.case_id ? "About a case" : "About the platform"} ·{" "}
                  {c.provider_id ? "About a storefront house" : "Main House / platform"}
                  {c.access_grant_id ? " · access grant logged" : ""}
                </p>
                {c.resolution_note && (
                  <p className="mt-2 rounded bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    Resolution: {c.resolution_note}
                  </p>
                )}
                {(c.status === "open" || c.status === "under_review") && (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    <label className="block text-xs font-medium text-slate-600">
                      Resolution (required to close)
                      <textarea
                        value={resolutions[c.id] ?? ""}
                        onChange={(e) => setResolutions((r) => ({ ...r, [c.id]: e.target.value }))}
                        rows={2}
                        className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
                        placeholder="What was done about it, in plain words the client can be told."
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {c.status === "open" && (
                        <button type="button" disabled={busy === c.id} onClick={() => void setStatus(c, "under_review")} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                          Mark under review
                        </button>
                      )}
                      <button type="button" disabled={busy === c.id} onClick={() => void setStatus(c, "resolved")} className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                        Resolve
                      </button>
                      <button type="button" disabled={busy === c.id} onClick={() => void setStatus(c, "dismissed")} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                        Dismiss
                      </button>
                      {c.case_id && !c.access_grant_id && (
                        <button type="button" disabled={busy === c.id} onClick={() => void openGrant(c)} className="rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                          Open the logged grant for this case
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
