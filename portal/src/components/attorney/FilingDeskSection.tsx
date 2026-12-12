"use client";

// FilingDeskSection — the Attorney/DOJ side of the Filing Desk
// (Part 7, Dec 11, 2026). The attorney sends a case (their own
// client reference, the form codes, notes, and — via the existing
// upload path — a source case they are assigned to, whose
// uploaded documents travel with the referral), watches the fee
// the server computed at the locked $250/form, and follows the
// status flow on their own Desk cases. Their clients stay theirs:
// nothing here names a client account, and the Desk fee is the
// attorney's own — no client money passes through.

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import {
  DESK_STATUS_LABELS,
  FILING_DESK_FEE_PER_FORM_CENTS,
  deskFeeCents,
  isDeskStatus,
} from "@/lib/filingDesk";

type DeskCase = {
  id: string;
  clientReference: string;
  forms: string[];
  notes: string | null;
  status: string;
  feeCents: number;
  feeStatus: string;
  documentCount: number;
  createdAt: string;
};

type MyCase = { id: string; forms?: string[]; status?: string };

async function token(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;

export default function FilingDeskSection() {
  const [cases, setCases] = useState<DeskCase[] | null>(null);
  const [myCases, setMyCases] = useState<MyCase[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [forms, setForms] = useState<string[]>([""]);
  const [notes, setNotes] = useState("");
  const [sourceCaseId, setSourceCaseId] = useState("");
  const [sending, setSending] = useState(false);
  // One submission key per send (no-duplicates rule, Dec 11,
  // 2026): a double-tap or a retried request carries the same key,
  // and the Desk API returns the case that already saved instead
  // of creating a twin. The key rotates only after a send succeeds.
  const submissionKeyRef = useRef<string | null>(null);
  const submissionKey = () => {
    if (!submissionKeyRef.current) {
      submissionKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `desk-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return submissionKeyRef.current;
  };

  const load = useCallback(async () => {
    const t = await token();
    if (!t) return;
    const res = await fetch("/api/filing-desk?view=attorney", {
      headers: { Authorization: `Bearer ${t}` },
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      cases?: DeskCase[];
    } | null;
    if (!res.ok || !json?.ok) {
      setError(json?.error ?? "Your Desk cases could not be loaded.");
      setCases([]);
      return;
    }
    setError(null);
    setCases(json.cases ?? []);
  }, []);

  useEffect(() => {
    void load();
    (async () => {
      const t = await token();
      if (!t) return;
      const res = await fetch("/api/my-cases", {
        headers: { Authorization: `Bearer ${t}` },
      });
      const json = (await res.json().catch(() => null)) as {
        cases?: MyCase[];
      } | null;
      if (json?.cases) setMyCases(json.cases);
    })();
  }, [load]);

  const cleanForms = forms.map((f) => f.trim()).filter(Boolean);
  const feePreview = deskFeeCents(cleanForms);

  // Desk fee totals (Dec 12, 2026, portal elevation Phase 2):
  // derived from the loaded case list — the attorney sees what the
  // Desk has charged them in total, what is still unpaid and what
  // is paid, without a second API. fee_status is "paid" / "unpaid"
  // (the route's own vocabulary); anything not "paid" counts as
  // unpaid, matching the founder queue's mark-paid rule.
  const feeTotals = (cases ?? []).reduce(
    (acc, c) => {
      acc.total += c.feeCents;
      if (c.feeStatus === "paid") acc.paid += c.feeCents;
      else acc.unpaid += c.feeCents;
      return acc;
    },
    { total: 0, unpaid: 0, paid: 0 },
  );

  const send = async () => {
    setNotice(null);
    setError(null);
    const t = await token();
    if (!t) {
      setError("Sign in to send a case to the Desk.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/filing-desk", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${t}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientReference: reference,
          forms: cleanForms,
          notes: notes || undefined,
          sourceCaseId: sourceCaseId || undefined,
          submissionKey: submissionKey(),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        deskCase?: DeskCase;
      } | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error ?? "The Desk case could not be sent.");
        return;
      }
      setNotice(
        `Sent to the Filing Desk — fee ${money(json.deskCase?.feeCents ?? feePreview)} (${cleanForms.length} form${cleanForms.length === 1 ? "" : "s"} × ${money(FILING_DESK_FEE_PER_FORM_CENTS)}), payable by you under the Filing Desk agreement. Status: Received.`,
      );
      submissionKeyRef.current = null;
      setReference("");
      setForms([""]);
      setNotes("");
      setSourceCaseId("");
      await load();
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <p className="text-sm text-slate-600">
        Send us a case and the Desk completes the forms clerically, under your
        direction, at <b>{money(FILING_DESK_FEE_PER_FORM_CENTS)} per form</b>,
        flat — the fee is yours under the Filing Desk agreement, never your
        client&apos;s, and no client money passes through the Desk. Your
        client stays your client: send your own reference for them, not their
        name or account.
      </p>

      <div className="mt-4 grid gap-3">
        <label className="text-sm">
          <span className="font-medium">Client reference</span>{" "}
          <span className="text-slate-500">(your own label — e.g. “Matter 24-118”)</span>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            maxLength={120}
          />
        </label>
        <div className="text-sm">
          <span className="font-medium">Forms for the Desk to prepare</span>
          {forms.map((f, i) => (
            <div key={i} className="mt-1 flex gap-2">
              <input
                value={f}
                onChange={(e) =>
                  setForms(forms.map((x, j) => (j === i ? e.target.value : x)))
                }
                placeholder="Form code — e.g. I-485"
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
              {forms.length > 1 && (
                <button
                  type="button"
                  onClick={() => setForms(forms.filter((_, j) => j !== i))}
                  className="rounded border border-slate-300 px-2 text-slate-600"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => setForms([...forms, ""])}
            className="mt-2 rounded border border-slate-300 px-3 py-1 text-sm"
          >
            + Add a form
          </button>
          <p className="mt-1 text-slate-600">
            Desk fee: {cleanForms.length} ×{" "}
            <span className="cc-num">{money(FILING_DESK_FEE_PER_FORM_CENTS)}</span> ={" "}
            <b className="cc-num">{money(feePreview)}</b> — computed again on the server when you send.
          </p>
        </div>
        {myCases.length > 0 && (
          <label className="text-sm">
            <span className="font-medium">Attach documents from one of your platform cases</span>{" "}
            <span className="text-slate-500">(optional — the documents already uploaded on that case travel with the referral)</span>
            <select
              value={sourceCaseId}
              onChange={(e) => setSourceCaseId(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            >
              <option value="">No source case</option>
              {myCases.map((c) => (
                <option key={c.id} value={c.id}>
                  Case {(c.forms ?? []).join(", ") || c.id.slice(0, 8)} — {c.status ?? ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-sm">
          <span className="font-medium">Notes for the Desk</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
            rows={3}
            maxLength={4000}
          />
        </label>
        <div>
          <button
            type="button"
            onClick={send}
            disabled={sending || !reference.trim() || cleanForms.length === 0}
            className="rounded bg-niptei-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {sending ? "Sending…" : "Send to the Filing Desk"}
          </button>
        </div>
      </div>

      {notice && (
        <p className="mt-3 rounded border border-emerald-600 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>
      )}
      {error && (
        <p className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <h3 className="mt-5 text-sm font-semibold">Your Desk cases</h3>
      {cases !== null && cases.length > 0 && (
        <p className="mt-2 text-sm text-slate-600">
          Desk fees so far: <span className="cc-num">{money(feeTotals.total)}</span>{" "}
          total · <span className="cc-num">{money(feeTotals.unpaid)}</span> unpaid ·{" "}
          <span className="cc-num">{money(feeTotals.paid)}</span> paid.
        </p>
      )}
      {cases === null ? (
        <p className="mt-2 text-sm text-slate-500">Loading…</p>
      ) : cases.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">
          No Desk cases yet. Cases you send appear here with their status —
          Received → In preparation → Ready / Returned to you.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200 rounded border border-slate-200">
          {cases.map((c) => (
            <li key={c.id} className="px-3 py-2 text-sm">
              <span className="font-medium">{c.clientReference}</span> — {c.forms.join(", ")} ·{" "}
              <span className="cc-num">{money(c.feeCents)}</span> ({c.feeStatus}) · {c.documentCount} document
              {c.documentCount === 1 ? "" : "s"} ·{" "}
              <span
                className={
                  "cc-chip " +
                  (c.status === "ready"
                    ? "cc-chip-ready"
                    : c.status === "returned"
                      ? "cc-chip-example"
                      : "cc-chip-pending")
                }
              >
                {isDeskStatus(c.status) ? DESK_STATUS_LABELS[c.status] : c.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
