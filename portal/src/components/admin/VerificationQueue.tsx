"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { VerificationQueueRow } from "@/lib/adminVerifications";
import EoirRosterLinks from "@/components/EoirRosterLinks";

import {apiUrl, appPath} from "@/lib/apiPath";
type Filter = "all" | "pending" | "verified" | "rejected" | "expired";

interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  rowName: string;
  reason: string;
  timestamp: string;
}

type RowState = VerificationQueueRow & {
  rejectReason?: string;
  moreInfoNote?: string;
  deciding?: boolean;
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "verified", label: "Verified" },
  { id: "rejected", label: "Rejected" },
  { id: "expired", label: "Expired" },
];

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

function roleLabel(role: VerificationQueueRow["role"]): string {
  if (role === "attorney") return "Licensed Attorney";
  if (role === "nonprofit") return "DOJ-Accredited Nonprofit";
  return "Document Preparer";
}

export default function VerificationQueue() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [rows, setRows] = useState<RowState[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [infoId, setInfoId] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so the verification queue cannot be read.",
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
        const res = await fetch(apiUrl("/api/admin/verifications"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          rows?: VerificationQueueRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok) {
          setLoad({
            kind: "error",
            message:
              body.error ?? "The verification queue could not be read.",
          });
          return;
        }
        setRows((body.rows ?? []) as RowState[]);
        setLoad({ kind: "ready" });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The verification queue could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRows = useMemo(
    () =>
      filter === "all"
        ? rows
        : rows.filter((r) => r.verificationStatus === filter),
    [filter, rows]
  );

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: rows.length,
      pending: 0,
      verified: 0,
      rejected: 0,
      expired: 0,
    };
    for (const r of rows) {
      if (r.verificationStatus in c) {
        c[r.verificationStatus as Filter] += 1;
      }
    }
    return c;
  }, [rows]);

  const log = (action: string, row: RowState, reason: string) => {
    setAudit((prev) => [
      {
        id: prev.length + 1,
        actor: "Admin",
        action,
        rowName: row.fullName,
        reason,
        timestamp: new Date().toLocaleString(),
      },
      ...prev,
    ]);
  };

  async function decide(
    row: RowState,
    action: "approve" | "reject" | "request_more_info",
    notes: string | null
  ) {
    setActionError(null);
    const sb = getSupabase();
    if (!sb) {
      setActionError("Supabase is not connected — nothing was changed.");
      return;
    }
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      setActionError("Your session ended — sign in again. Nothing was changed.");
      return;
    }
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, deciding: true } : r))
    );
    try {
      const res = await fetch(apiUrl("/api/admin/verifications"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ accountId: row.id, action, notes }),
      });
      const body = (await res.json()) as {
        ok?: boolean;
        error?: string;
        account?: { verificationStatus?: string; verificationNotes?: string | null };
      };
      if (!res.ok || !body.ok) {
        setActionError(body.error ?? "The decision could not be saved. Nothing was changed.");
        return;
      }
      const nextStatus = body.account?.verificationStatus ?? row.verificationStatus;
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? {
                ...r,
                deciding: false,
                verificationStatus: nextStatus,
                isVerified: nextStatus === "verified",
                notes: body.account?.verificationNotes ?? r.notes,
                rejectReason:
                  action === "reject" ? (notes ?? undefined) : r.rejectReason,
                moreInfoNote:
                  action === "request_more_info"
                    ? "More info requested by Admin."
                    : r.moreInfoNote,
              }
            : r
        )
      );
      log(
        action === "approve"
          ? "Approve"
          : action === "reject"
            ? "Reject"
            : "Request more info",
        row,
        notes ?? "—"
      );
      setRejectingId(null);
      setRejectReason("");
      setInfoId(null);
      setInfoNote("");
    } catch {
      setActionError("The decision could not be saved — the request failed. Nothing was changed.");
    } finally {
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, deciding: false } : r))
      );
    }
  }

  if (load.kind === "loading") {
    return <p className="text-sm text-slate-600">Loading the verification queue…</p>;
  }
  if (load.kind === "signed_out") {
    return (
      <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
        Sign in with your founder account — or the admin spare key — to
        see the verification queue.{" "}
        <a className="font-semibold text-blue-700 underline" href={appPath("/login")}>
          Sign in →
        </a>
      </p>
    );
  }
  if (load.kind === "error") {
    return (
      <p className="rounded border border-red-300 bg-red-50 px-4 py-6 text-sm text-red-800">
        {load.message}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
        <strong>Self-verification is blocked.</strong> You cannot approve
        your own account — the server refuses any decision on your own
        account, whichever of your two logins you used, and the database
        trigger in migration 0001 blocks verification changes from anyone
        who is not an admin or the founder. Your own
        account never appears in this queue.
      </div>

      {actionError && (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {actionError}
        </p>
      )}

      <div>
        <p className="mb-2 text-sm font-medium text-slate-700">
          Check the official source before approving a nonprofit:
        </p>
        <EoirRosterLinks compact />
      </div>

      <div
        role="group"
        aria-label="Filter verification queue"
        className="flex flex-wrap gap-2"
      >
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={
              "rounded-full border px-3 py-1.5 text-sm font-medium " +
              (filter === f.id
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:border-blue-400")
            }
          >
            {f.label} ({counts[f.id]})
          </button>
        ))}
      </div>

      {visibleRows.length === 0 ? (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-500">
          No pending verifications. The queue lists preparer, attorney and
          DOJ nonprofit accounts waiting for review — when there are none,
          there is nothing to decide.
        </p>
      ) : (
        <ul className="space-y-4">
          {visibleRows.map((row) => {
            const isPending = row.verificationStatus === "pending";
            return (
              <li
                key={row.id}
                className="rounded-lg border border-slate-300 bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {row.fullName}
                    </h3>
                    <p className="text-sm text-slate-600">
                      {roleLabel(row.role)} · Submitted{" "}
                      {row.submitted ? row.submitted.slice(0, 10) : "—"}
                    </p>
                    <p className="text-sm text-slate-600">{row.email}</p>
                  </div>
                  <span
                    className={
                      "rounded-full px-2.5 py-1 text-xs font-semibold " +
                      (row.verificationStatus === "verified"
                        ? "bg-green-100 text-green-800"
                        : row.verificationStatus === "rejected"
                          ? "bg-red-100 text-red-800"
                          : row.verificationStatus === "expired"
                            ? "bg-slate-200 text-slate-700"
                            : "bg-amber-100 text-amber-800")
                    }
                  >
                    {row.verificationStatus}
                  </span>
                </div>

                <dl className="mt-3 space-y-1 text-sm text-slate-700">
                  {row.barNumber && (
                    <>
                      <div className="flex gap-2">
                        <dt className="font-medium">Bar number:</dt>
                        <dd>{row.barNumber}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-medium">State(s):</dt>
                        <dd>{row.barStates.join(", ")}</dd>
                      </div>
                    </>
                  )}
                  {row.eoirNumber && (
                    <>
                      <div className="flex gap-2">
                        <dt className="font-medium">EOIR number:</dt>
                        <dd>{row.eoirNumber}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-medium">Accreditation level:</dt>
                        <dd>{row.accreditationLevel}</dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="font-medium">Accreditation expiry:</dt>
                        <dd>{row.accreditationExpiry}</dd>
                      </div>
                    </>
                  )}
                  {row.notes && (
                    <div className="flex gap-2">
                      <dt className="font-medium">Notes:</dt>
                      <dd>{row.notes}</dd>
                    </div>
                  )}
                  {row.rejectReason && (
                    <div className="flex gap-2 text-red-800">
                      <dt className="font-medium">Rejection reason:</dt>
                      <dd>{row.rejectReason}</dd>
                    </div>
                  )}
                  {row.moreInfoNote && (
                    <div className="flex gap-2 text-amber-800">
                      <dt className="font-medium">Follow-up:</dt>
                      <dd>{row.moreInfoNote}</dd>
                    </div>
                  )}
                </dl>

                {isPending && (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={row.deciding}
                        onClick={() => decide(row, "approve", null)}
                        className="rounded bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={row.deciding}
                        onClick={() => {
                          setRejectingId(row.id);
                          setRejectReason("");
                        }}
                        className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={row.deciding}
                        onClick={() => {
                          setInfoId(row.id);
                          setInfoNote("");
                        }}
                        className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Request more info
                      </button>
                    </div>
                    {rejectingId === row.id && (
                      <div className="space-y-2 rounded border border-red-200 bg-red-50 p-3">
                        <label className="block text-sm font-medium text-slate-700">
                          Reason for rejection (required)
                          <input
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="e.g. Bar number could not be confirmed"
                          />
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={!rejectReason.trim() || row.deciding}
                            onClick={() => decide(row, "reject", rejectReason.trim())}
                            className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Confirm rejection
                          </button>
                          <button
                            type="button"
                            onClick={() => setRejectingId(null)}
                            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    {infoId === row.id && (
                      <div className="space-y-2 rounded border border-amber-200 bg-amber-50 p-3">
                        <label className="block text-sm font-medium text-slate-700">
                          What do you need from them? (required)
                          <input
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                            value={infoNote}
                            onChange={(e) => setInfoNote(e.target.value)}
                            placeholder="e.g. Please upload a clearer copy of your bar card"
                          />
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={!infoNote.trim() || row.deciding}
                            onClick={() => decide(row, "request_more_info", infoNote.trim())}
                            className="rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Send request
                          </button>
                          <button
                            type="button"
                            onClick={() => setInfoId(null)}
                            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <section aria-label="Audit log" className="rounded-lg border border-slate-300 bg-white p-4">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Audit Log</h2>
        <p className="mb-3 text-xs text-slate-500">
          Actions taken in this visit only — this list is not saved to
          the database. The decision itself is saved on the account
          (verified by, verified at, notes).
        </p>
        {audit.length === 0 ? (
          <p className="text-sm text-slate-500">
            No actions yet. Approve, reject, or request more info on a pending
            row and it will appear here.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {audit.map((entry) => (
              <li
                key={entry.id}
                className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <span className="font-medium">{entry.actor}</span> —{" "}
                <span className="font-medium">{entry.action}</span> —{" "}
                {entry.rowName}
                {entry.reason !== "—" && (
                  <>
                    {" "}
                    — Reason: <span>{entry.reason}</span>
                  </>
                )}{" "}
                <span className="text-slate-500">({entry.timestamp})</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
