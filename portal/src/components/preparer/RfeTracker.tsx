// RFE tracker — preparer dashboard, CLERICAL CHECKLIST ONLY.
// An RFE (Request for Evidence) deadline is tracked here and the
// preparer organises the documents USCIS asked for. The LEGAL RESPONSE
// content belongs to an attorney — a preparer never writes an RFE/NOID
// legal brief. Every RFE shows the "Get an attorney" button.
// Red-flag / waiver / asylum cases (I-601, I-601A, I-212, I-589,
// Complex RFE/NOID, VAWA / U / T) show the warning + the buttons —
// NEVER a lock on the client.
//
// Real data only (Dec 11, 2026): the client's own RFE uploads
// (rfe_uploads) and the preparer's clerical checklist items come
// from GET /api/preparer-rfe for the open assigned case. No example
// RFE is rendered anywhere.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { GetAnAttorneyButtons, UplBadge } from "@/components/preparer/UplBadge";

const RED_FLAG_CASES = [
  { form: "I-601", label: "I-601 waiver (grounds of inadmissibility)" },
  { form: "I-601A", label: "I-601A provisional unlawful-presence waiver" },
  { form: "I-212", label: "I-212 permission to reapply after removal" },
  { form: "I-589", label: "I-589 asylum — clerical prep only, never legal advice" },
  { form: "Complex RFE/NOID", label: "Complex RFE or Notice of Intent to Deny" },
  { form: "VAWA / U / T", label: "VAWA, U visa, or T visa — red-flag case" },
] as const;

interface RfeUpload {
  id: string;
  caseId: string;
  deadline: string | null;
  status: string;
  checklist: unknown;
  createdAt: string;
}

interface RfeItem {
  id: string;
  caseId: string;
  rfeLabel: string;
  deadline: string | null;
  checklistItem: string;
  isCollected: boolean;
  documentsUploaded: boolean;
  attorneyReferralSuggested: boolean;
}

function daysLeft(deadline: string): number {
  const ms = new Date(`${deadline.slice(0, 10)}T00:00:00Z`).getTime() - Date.now();
  return Math.ceil(ms / 86400000);
}

/** The client upload's jsonb checklist, rendered read-only. Items
 *  may be plain strings or objects with a label/text field. */
function checklistLines(checklist: unknown): string[] {
  if (!Array.isArray(checklist)) return [];
  return checklist
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object") {
        const o = entry as Record<string, unknown>;
        for (const k of ["label", "item", "text", "name"]) {
          if (typeof o[k] === "string") return o[k] as string;
        }
      }
      return null;
    })
    .filter((s): s is string => Boolean(s));
}

async function bearerToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function RfeTracker({
  caseId,
  caseLabel,
}: {
  caseId: string | null;
  caseLabel?: string;
}) {
  const [uploads, setUploads] = useState<RfeUpload[]>([]);
  const [items, setItems] = useState<RfeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flagForm, setFlagForm] = useState<string>(RED_FLAG_CASES[0].form);
  const [newLabel, setNewLabel] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [newItem, setNewItem] = useState("");

  const load = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await bearerToken();
      if (!token) {
        setError("Sign in first — the RFE record could not be read, so nothing is shown.");
        return;
      }
      const res = await fetch(apiUrl(`/api/preparer-rfe?caseId=${encodeURIComponent(caseId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as { ok?: boolean; uploads?: RfeUpload[]; items?: RfeItem[] };
      if (!res.ok || !body.ok) {
        setError("The RFE record could not be read — nothing is shown. Try again in a moment.");
        return;
      }
      setUploads(Array.isArray(body.uploads) ? body.uploads : []);
      setItems(Array.isArray(body.items) ? body.items : []);
    } catch {
      setError("The RFE record could not be read — nothing is shown. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const write = useCallback(
    async (fn: (token: string) => Promise<Response>): Promise<boolean> => {
      if (!caseId || busy) return false;
      setBusy(true);
      setWriteError(null);
      try {
        const token = await bearerToken();
        if (!token) {
          setWriteError("Sign in first — that change was not saved.");
          return false;
        }
        const res = await fn(token);
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
        if (!res.ok || !body.ok) {
          setWriteError("That change could not be saved — it is not on the case. Try again in a moment.");
          return false;
        }
        await load();
        return true;
      } catch {
        setWriteError("That change could not be saved — it is not on the case. Try again in a moment.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [caseId, busy, load]
  );

  const headers = (token: string) => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  });

  const patchItem = (id: string, patch: Partial<Pick<RfeItem, "isCollected" | "documentsUploaded" | "attorneyReferralSuggested">>) =>
    void write((token) =>
      fetch(apiUrl("/api/preparer-rfe"), {
        method: "PATCH",
        headers: headers(token),
        body: JSON.stringify({ id, ...patch }),
      })
    );

  // Group the preparer's items by RFE label + deadline, in the order
  // the server returned them.
  const groups: { key: string; rfeLabel: string; deadline: string | null; items: RfeItem[] }[] = [];
  for (const item of items) {
    const key = `${item.rfeLabel}||${item.deadline ?? ""}`;
    const existing = groups.find((g) => g.key === key);
    if (existing) existing.items.push(item);
    else groups.push({ key, rfeLabel: item.rfeLabel, deadline: item.deadline, items: [item] });
  }

  return (
    <section
      aria-labelledby="rfe-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="rfe-heading" className="text-lg font-semibold">
        RFE Upload &amp; Deadline Countdown — Clerical Checklist Only
      </h2>
      <UplBadge />
      <p className="mt-2 text-sm text-slate-600">
        The preparer organises the documents USCIS asked for and tracks the
        deadline. The legal response itself is the attorney&apos;s work — a
        preparer never writes an RFE/NOID legal brief.
        {caseLabel ? ` Case: ${caseLabel}.` : ""}
      </p>

      {!caseId ? (
        <p role="status" className="mt-3 rounded border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">
          Pick an assigned case — the RFE record lives on the case.
        </p>
      ) : loading ? (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading this case&apos;s RFE record…
        </p>
      ) : error ? (
        <div className="mt-3">
          <p role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
            {error}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-400"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {writeError ? (
            <p role="alert" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
              {writeError}
            </p>
          ) : null}

          {uploads.length === 0 && items.length === 0 ? (
            <p role="status" className="mt-3 rounded border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">
              No RFE on file for this case. When USCIS sends one, the client&apos;s upload
              appears here and you can build the clerical checklist.
            </p>
          ) : null}

          {uploads.map((u) => {
            const left = u.deadline ? daysLeft(u.deadline) : null;
            const lines = checklistLines(u.checklist);
            return (
              <article key={u.id} className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold">RFE uploaded by the client</p>
                {u.deadline ? (
                  <p className={`mt-1 text-sm font-semibold ${left !== null && left <= 30 ? "text-red-700" : "text-slate-700"}`}>
                    Deadline: {u.deadline.slice(0, 10)} —{" "}
                    {left !== null && left >= 0 ? `${left} day(s) left` : "deadline passed"}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-slate-700">No deadline recorded on this upload.</p>
                )}
                <p className="mt-1 text-sm text-slate-700">Status: {u.status}</p>
                {lines.length > 0 ? (
                  <>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-slate-500">uploaded by the client in the portal</p>
                  </>
                ) : null}
                <div className="mt-3">
                  <GetAnAttorneyButtons reason="an RFE response" />
                </div>
              </article>
            );
          })}

          {groups.map((g) => {
            const left = g.deadline ? daysLeft(g.deadline) : null;
            const collected = g.items.filter((i) => i.isCollected).length;
            return (
              <article key={g.key} className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-semibold">{g.rfeLabel}</p>
                {g.deadline ? (
                  <p className={`mt-1 text-sm font-semibold ${left !== null && left <= 30 ? "text-red-700" : "text-slate-700"}`}>
                    Deadline: {g.deadline.slice(0, 10)} —{" "}
                    {left !== null && left >= 0 ? `${left} day(s) left` : "deadline passed"}
                  </p>
                ) : null}
                <ul className="mt-2 space-y-1">
                  {g.items.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={i.isCollected}
                        disabled={busy}
                        onChange={() => patchItem(i.id, { isCollected: !i.isCollected })}
                        aria-label={i.checklistItem}
                      />
                      <span className={`flex-1 ${i.isCollected ? "line-through text-slate-500" : ""}`}>
                        {i.checklistItem}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => patchItem(i.id, { documentsUploaded: !i.documentsUploaded })}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
                      >
                        {i.documentsUploaded ? "Documents uploaded ✓" : "Mark documents uploaded"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void write((token) =>
                            fetch(
                              apiUrl(`/api/preparer-rfe?id=${encodeURIComponent(i.id)}&caseId=${encodeURIComponent(caseId)}`),
                              { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
                            )
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-600">
                  {collected} of {g.items.length} checklist item(s) collected.
                </p>
                <div className="mt-3">
                  <GetAnAttorneyButtons reason="an RFE response" />
                </div>
              </article>
            );
          })}

          <h3 className="mt-5 text-sm font-semibold">Add a clerical checklist item</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="RFE label (e.g. RFE — I-485 evidence)"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              aria-label="RFE deadline"
              className="rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <input
              type="text"
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              placeholder="Checklist item (document to collect)"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={busy || !newLabel.trim() || !newDeadline || !newItem.trim()}
              onClick={async () => {
                const ok = await write((token) =>
                  fetch(apiUrl("/api/preparer-rfe"), {
                    method: "POST",
                    headers: headers(token),
                    body: JSON.stringify({
                      caseId,
                      rfeLabel: newLabel.trim(),
                      deadline: newDeadline || undefined,
                      checklistItem: newItem.trim(),
                    }),
                  })
                );
                if (ok) setNewItem("");
              }}
              className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              Add item
            </button>
          </div>
        </>
      )}

      <h3 className="mt-5 text-sm font-semibold">
        Red-flag cases — show the warning + the buttons, never a lock
      </h3>
      <label className="mt-2 block text-sm">
        <span className="font-medium">Case type that needs legal help</span>
        <select
          value={flagForm}
          onChange={(e) => setFlagForm(e.target.value)}
          className="mt-1 w-full max-w-sm rounded border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {RED_FLAG_CASES.map((c) => (
            <option key={c.form} value={c.form}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-2">
        <GetAnAttorneyButtons
          reason={RED_FLAG_CASES.find((c) => c.form === flagForm)?.label ?? flagForm}
        />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        The client keeps full access to their case and documents while a
        referral is pending. A preparer never blocks a form or a client
        because the case needs an attorney.
      </p>
    </section>
  );
}
