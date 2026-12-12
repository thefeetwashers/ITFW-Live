"use client";

import { useEffect, useState } from "react";
import {
  bundleCompletion,
  matchBundleForCase,
  type BundleCompletionOverride,
} from "@/lib/bundleCompletion";
import type { AuditItem } from "@/lib/audit";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import { apiUrl } from "@/lib/apiPath";
import { PORTAL_COPY } from "@/lib/portalCopy";
import { usePortalLang } from "@/components/portal/usePortalLang";

// Bundle Completion Check — Stream 4, Addition A (founder Dec 3,
// 2026 ~4:27 PM). The cheatsheet as the LIVE completion checklist
// for the bundle on a real case: every form + every "proof to
// gather" document, checked against the real packet audit
// (packet_audit_items) + the case's invoices (fee paid?).
//
// The case is NOT marked ready for filing until every item is
// complete. A preparer may override with a recorded note + reason —
// never silently; the override shows here with who/when/why and can
// be revoked. Clients see the state but never the override form.
export default function BundleCompletionCheck({
  caseSummary,
  canOverride,
}: {
  caseSummary: MyCaseSummary;
  /** True for the assigned preparer / admin — never for the client. */
  canOverride: boolean;
}) {
  // Portal i18n framework (Dec 12, 2026): the three checklist
  // state words read lib/portalCopy in the reader's language.
  const checklistCopy = PORTAL_COPY[usePortalLang()].checklist;
  const bundle = matchBundleForCase(caseSummary.forms);
  const [override, setOverride] = useState<BundleCompletionOverride | null>(null);
  const [overrideLoaded, setOverrideLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const auditItems: AuditItem[] = (caseSummary.auditItems ?? []).map(
    (r, i) => ({
      id: `db-${i}`,
      rule: r.rule as AuditItem["rule"],
      label: r.label,
      weight: 0,
      status: r.status as AuditItem["status"],
      blocking: r.blocking,
    })
  );
  const completion = bundle
    ? bundleCompletion({
        bundle,
        auditItems,
        invoices: caseSummary.invoices.map((inv) => ({
          formCode: inv.formCode,
          status: inv.status,
          paidAt: inv.paidAt,
        })),
      })
    : null;

  // The override is loaded once per case — it lives in
  // bundle_completion_overrides (migration 0054), not in the case row.
  useEffect(() => {
    if (!bundle) return;
    let cancelled = false;
    void fetch(
      apiUrl(`/api/cases/${encodeURIComponent(caseSummary.id)}/bundle-completion-override`)
    )
      .then(async (res) => {
        if (cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
          override?: BundleCompletionOverride | null;
        };
        if (data.override) setOverride(data.override);
      })
      .catch(() => {
        // No override shown — the live check still stands.
      })
      .finally(() => {
        if (!cancelled) setOverrideLoaded(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseSummary.id, bundle?.id]);

  // No bundle matches this case's forms — nothing to check.
  if (!bundle || !completion) return null;

  const submitOverride = async () => {
    if (!reason.trim()) {
      setError("A reason is required — an override is never recorded silently.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        apiUrl(`/api/cases/${encodeURIComponent(caseSummary.id)}/bundle-completion-override`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bundleId: bundle.id,
            reason: reason.trim(),
            note: note.trim() || undefined,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        override?: BundleCompletionOverride;
      };
      if (!res.ok || !data.ok || !data.override) {
        setError(data.error ?? "Could not record the override. Nothing was saved.");
        return;
      }
      setOverride(data.override);
      setShowForm(false);
      setReason("");
      setNote("");
    } catch {
      setError("Could not record the override. Nothing was saved.");
    } finally {
      setSaving(false);
    }
  };

  const revokeOverride = async () => {
    if (!override) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        apiUrl(`/api/cases/${encodeURIComponent(caseSummary.id)}/bundle-completion-override`),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ overrideId: override.id }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not revoke the override.");
        return;
      }
      setOverride(null);
    } catch {
      setError("Could not revoke the override.");
    } finally {
      setSaving(false);
    }
  };

  const stateBadge = (state: string) =>
    state === "complete"
      ? "bg-green-100 text-green-800"
      : state === "in_progress"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";
  const stateLabel = (state: string) =>
    state === "complete"
      ? checklistCopy.complete
      : state === "in_progress"
        ? checklistCopy.inProgress
        : checklistCopy.missing;

  return (
    <div className="mt-3 rounded border border-slate-300 bg-white p-3">
      <p className="text-sm font-bold">
        Bundle completion — {completion.bundleName}:{" "}
        {completion.completeCount} of {completion.totalCount} complete
      </p>
      {!completion.audited && (
        <p className="mt-1 text-sm text-slate-600">
          No packet audit has run for this case yet — every item shows
          missing until the audit runs. Nothing here is a filing
          promise.
        </p>
      )}
      {completion.readyToFile ? (
        <p className="mt-1 rounded bg-green-100 px-2 py-1 text-sm font-semibold text-green-800">
          Ready for filing — every form and document in this bundle is
          complete.
        </p>
      ) : override ? (
        <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
          Marked ready by preparer override — reason: {override.reason}
          {override.note ? ` — ${override.note}` : ""} (recorded{" "}
          {new Date(override.createdAt).toLocaleDateString()}). The
          items below are still incomplete; the override does not hide
          them.
        </p>
      ) : (
        <p className="mt-1 rounded bg-red-50 px-2 py-1 text-sm text-red-800">
          Not ready for filing — every item must be complete first.
        </p>
      )}
      <ul className="mt-2 space-y-1">
        {completion.items.map((item) => (
          <li
            key={`${item.kind}-${item.label}`}
            className="flex flex-wrap items-start gap-2 text-sm"
          >
            <span
              className={`rounded px-2 py-0.5 text-xs font-semibold ${stateBadge(item.state)}`}
            >
              {stateLabel(item.state)}
            </span>
            <span>
              <strong>
                {item.kind === "form" ? item.label : "Document"}
              </strong>
              {item.kind === "form" ? ` — ${item.detail}` : `: ${item.label}`}
              {item.kind === "form" &&
                item.feePaid !== null &&
                (item.feePaid ? (
                  <span className="text-green-700"> · fee paid</span>
                ) : (
                  <span className="text-red-700"> · fee not paid</span>
                ))}
              <span className="block text-xs text-slate-600">{item.reason}</span>
            </span>
          </li>
        ))}
      </ul>
      {canOverride && !completion.readyToFile && !override && (
        <div className="mt-3">
          {!showForm ? (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm font-semibold"
            >
              Mark ready by override (recorded, with a reason)
            </button>
          ) : (
            <div className="rounded border border-amber-300 bg-amber-50 p-3">
              <label className="block text-sm font-semibold" htmlFor={`override-reason-${caseSummary.id}`}>
                Why is this case ready despite incomplete items? (required)
              </label>
              <input
                id={`override-reason-${caseSummary.id}`}
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                placeholder="e.g. I-765 fee receipt is on file with the office, not yet in the vault"
              />
              <label className="mt-2 block text-sm font-semibold" htmlFor={`override-note-${caseSummary.id}`}>
                Extra note (optional)
              </label>
              <input
                id={`override-note-${caseSummary.id}`}
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              />
              {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={submitOverride}
                  disabled={saving}
                  className="rounded bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Recording…" : "Record override"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {canOverride && override && (
        <button
          type="button"
          onClick={revokeOverride}
          disabled={saving}
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
        >
          Revoke override
        </button>
      )}
      {error && !showForm && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
