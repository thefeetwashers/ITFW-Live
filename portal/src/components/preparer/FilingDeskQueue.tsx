"use client";

// FilingDeskQueue — the founder/preparer side of the Filing Desk
// (Part 7, Dec 11, 2026). Incoming Desk cases from attorneys and
// DOJ representatives, DISTINCT from Main House cases: the client
// is the attorney's, the Desk case carries only the attorney's
// reference, forms, notes and the documents the attorney sent.
// Visibility is the API's rule, not this component's: founder /
// admin see the whole queue; a preparer sees only the Desk cases
// assigned to them. Status moves follow the locked flow
// (Received → In preparation → Ready / Returned); the founder
// assigns cases and marks the attorney's fee paid.

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import {
  DESK_STATUS_LABELS,
  isDeskStatus,
  nextDeskStatuses,
  type DeskStatus,
} from "@/lib/filingDesk";

type QueueCase = {
  id: string;
  clientReference: string;
  forms: string[];
  notes: string | null;
  status: string;
  feeCents: number;
  feeStatus: string;
  documentCount: number;
  assignedTo: string | null;
  attorneyName?: string;
  createdAt: string;
};

async function token(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;

export default function FilingDeskQueue() {
  const [cases, setCases] = useState<QueueCase[] | null>(null);
  const [preparers, setPreparers] = useState<{ id: string; name: string }[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const t = await token();
    if (!t) return;
    const res = await fetch("/api/filing-desk?view=queue", {
      headers: { Authorization: `Bearer ${t}` },
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      cases?: QueueCase[];
      preparers?: { id: string; name: string }[];
      isAdmin?: boolean;
    } | null;
    if (!res.ok || !json?.ok) {
      setError(json?.error ?? "The Desk queue could not be loaded.");
      setCases([]);
      return;
    }
    setError(null);
    setCases(json.cases ?? []);
    setPreparers(json.preparers ?? []);
    setIsAdmin(Boolean(json.isAdmin));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = async (id: string, body: Record<string, unknown>) => {
    const t = await token();
    if (!t) return;
    const res = await fetch("/api/filing-desk", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...body }),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !json?.ok) {
      setError(json?.error ?? "That change could not be saved.");
      return;
    }
    await load();
  };

  return (
    <section aria-label="Filing Desk queue" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-base font-semibold">Filing Desk queue</h3>
      <p className="mt-1 text-sm text-slate-600">
        Cases attorneys and DOJ representatives sent to the Desk — their
        clients stay theirs; these are NOT Main House cases. The Desk fee is
        the attorney&apos;s: $250 per form, recorded on each case.
      </p>
      {error && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>
      )}
      {cases === null ? (
        <p className="mt-3 text-sm text-slate-500">Loading…</p>
      ) : cases.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          {isAdmin
            ? "No Desk cases yet. When an attorney sends a case, it lands here as Received."
            : "No Desk cases are assigned to you right now. The founder assigns Desk cases from this queue."}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
          {cases.map((c) => {
            const status: DeskStatus | null = isDeskStatus(c.status) ? c.status : null;
            const next = status ? nextDeskStatuses(status) : [];
            return (
              <li key={c.id} className="px-3 py-3 text-sm">
                <div>
                  <b>{c.clientReference}</b>
                  {c.attorneyName ? <span className="text-slate-600"> — sent by {c.attorneyName}</span> : null}
                </div>
                <div className="mt-1 text-slate-600">
                  {c.forms.join(", ")} · Desk fee <span className="cc-num">{money(c.feeCents)}</span> ({c.feeStatus}) ·{" "}
                  {c.documentCount} document{c.documentCount === 1 ? "" : "s"} ·{" "}
                  Status:{" "}
                  <span
                    className={
                      "cc-chip " +
                      (status === "ready" || status === "returned"
                        ? "cc-chip-ready"
                        : "cc-chip-pending")
                    }
                  >
                    {status ? DESK_STATUS_LABELS[status] : c.status}
                  </span>
                </div>
                {c.notes && <p className="mt-1 text-slate-600">Notes: {c.notes}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {next.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void patch(c.id, { status: s })}
                      className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold"
                    >
                      Move to {DESK_STATUS_LABELS[s]}
                    </button>
                  ))}
                  {isAdmin && c.feeStatus !== "paid" && (
                    <button
                      type="button"
                      onClick={() => void patch(c.id, { feeStatus: "paid" })}
                      className="rounded border border-emerald-600 px-2 py-1 text-xs font-semibold text-emerald-700"
                    >
                      Mark fee paid
                    </button>
                  )}
                  {isAdmin && preparers.length > 0 && (
                    <select
                      value={c.assignedTo ?? ""}
                      onChange={(e) => void patch(c.id, { assignedTo: e.target.value || null })}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                      aria-label="Assign this Desk case"
                    >
                      <option value="">Unassigned</option>
                      {preparers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
