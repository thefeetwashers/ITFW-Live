// Lead follow-up queue — LIVE (back-office #3, Dec 12, 2026).
// Until today this panel rendered hard-coded example rows in
// local state while the real data sat one fetch away. It
// now reads GET /api/leads (the signed-in preparer's own leads,
// RLS-scoped), writes follow-up date / quote expiry / stage / lost
// reason through PATCH /api/leads, keeps the per-lead contact
// history in lead_activity (migration 0071, via
// /api/leads/activity), and converts an accepted quote into an
// existing case through POST /api/leads/convert — one tap, and a
// case is still never invented (the convert route requires a real
// caseId, and an expired quote blocks until re-confirmed here).
//
// Honest states throughout: signed-out, not-configured (501),
// empty (the API's own emptyState text), and — until migration
// 0071 runs — the contact history says it is not switched on yet
// instead of pretending to save.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

interface LeadRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  preferred_language: string;
  lead_source: string | null;
  service_interested: string | null;
  quoted_fee_cents: number | null;
  pipeline_stage: string;
  follow_up_date: string | null;
  quote_expires_at: string | null;
  lost_reason: string | null;
  notes: string | null;
  case_id: string | null;
  lead_score: number | null;
  created_at: string;
  followUp?: { kind: string; label: string };
}

interface ActivityRow {
  id: string;
  kind: string;
  body: string;
  created_at: string;
}

interface CaseOption {
  id: string;
  label: string;
}

const LOST_REASONS = [
  "Chose another provider",
  "Price — could not afford the prep fee",
  "Decided not to file yet",
  "No response after 3 follow-ups",
  "Referred to an attorney (complex case)",
  "Other",
] as const;

const STAGE_LABELS: Record<string, string> = {
  new_lead: "New lead",
  quote_sent: "Quote sent",
  payment_pending: "Payment pending",
  converted: "Converted",
  lost: "Lost",
};

const ACTIVITY_KINDS = [
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "text", label: "Text" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "note", label: "Note" },
] as const;

function feeLabel(cents: number | null): string {
  if (cents == null) return "No prep fee quoted yet";
  return `$${(cents / 100).toFixed(2)} prep fee quoted`;
}

function datePart(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function LeadFollowUp() {
  const [state, setState] = useState<"loading" | "signed-out" | "unavailable" | "error" | "ready">("loading");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [emptyState, setEmptyState] = useState<string | null>(null);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [cases, setCases] = useState<CaseOption[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = await authToken();
    if (!token) {
      setState("signed-out");
      return;
    }
    try {
      const meRes = await fetch(apiUrl("/api/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const me = (await meRes.json()) as { accountId?: string };
      if (!meRes.ok || !me.accountId) {
        setState("error");
        setErrorText("Your account could not be read, so your leads are not shown.");
        return;
      }
      const res = await fetch(apiUrl(`/api/leads?preparerId=${encodeURIComponent(me.accountId)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as {
        leads?: LeadRow[];
        emptyState?: string | null;
        error?: string;
      };
      if (res.status === 501) {
        setState("unavailable");
        return;
      }
      if (!res.ok) {
        setState("error");
        setErrorText(body.error ?? "Your leads could not be read.");
        return;
      }
      setLeads(Array.isArray(body.leads) ? body.leads : []);
      setEmptyState(body.emptyState ?? null);
      setState("ready");
      // Case options for the convert control — my own cases only.
      const casesRes = await fetch(apiUrl("/api/my-cases"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (casesRes.ok) {
        const casesBody = (await casesRes.json()) as {
          cases?: Array<{
            id: string;
            forms?: string[];
            caseFor?: string;
            client?: { fullName?: string } | null;
          }>;
        };
        setCases(
          (casesBody.cases ?? []).map((c) => ({
            id: c.id,
            label: `${c.client?.fullName ?? c.caseFor ?? "Case"} — ${(c.forms ?? []).join(" + ") || "case"}`,
          }))
        );
      }
    } catch {
      setState("error");
      setErrorText("Your leads could not be read. Try again in a moment.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patchLead = useCallback(
    async (leadId: string, patch: Record<string, unknown>) => {
      const token = await authToken();
      if (!token) return { ok: false, error: "You are signed out." };
      const res = await fetch(apiUrl("/api/leads"), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, ...patch }),
      });
      const body = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) return { ok: false, error: body.error ?? "The change was not saved." };
      return { ok: true, note: body.note };
    },
    []
  );

  const updateLocal = (id: string, patch: Partial<LeadRow>) =>
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const today = new Date().toISOString().slice(0, 10);

  return (
    <section
      aria-labelledby="lead-followup-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="lead-followup-heading" className="text-lg font-semibold">
        Lead Follow-Up — Quotes, Reminders &amp; Contact History
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Your real leads from preparer_leads — nobody else&apos;s. A quote states the
        prep fee and, separately, the government fee; an expired quote must be
        re-confirmed before it can convert, and conversion always attaches a real
        case — a case is never invented here.
      </p>

      {state === "loading" && <p className="mt-3 text-sm text-slate-600">Reading your leads…</p>}
      {state === "signed-out" && (
        <p className="mt-3 text-sm text-amber-800">Sign in to see your lead queue.</p>
      )}
      {state === "unavailable" && (
        <p className="mt-3 text-sm text-amber-800">
          Lead capture is not configured on this deployment yet, so no leads can be
          shown. Nothing is hidden — there is simply no database connection.
        </p>
      )}
      {state === "error" && (
        <p className="mt-3 text-sm text-red-700">{errorText ?? "Your leads could not be read."}</p>
      )}
      {state === "ready" && leads.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">
          {emptyState ?? "No leads yet — share your referral link to bring in your first enquiry."}
        </p>
      )}

      {state === "ready" && leads.length > 0 && (
        <ul className="mt-3 space-y-3">
          {leads.map((l) => (
            <LeadCard
              key={l.id}
              lead={l}
              today={today}
              cases={cases}
              patchLead={patchLead}
              updateLocal={updateLocal}
              setNotice={setNotice}
              reload={load}
            />
          ))}
        </ul>
      )}
      {notice && (
        <p role="status" className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          {notice}
        </p>
      )}
    </section>
  );
}

function LeadCard({
  lead: l,
  today,
  cases,
  patchLead,
  updateLocal,
  setNotice,
  reload,
}: {
  lead: LeadRow;
  today: string;
  cases: CaseOption[];
  patchLead: (leadId: string, patch: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; note?: string }>;
  updateLocal: (id: string, patch: Partial<LeadRow>) => void;
  setNotice: (s: string | null) => void;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [convertCaseId, setConvertCaseId] = useState("");
  const [reconfirm, setReconfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const quoteExpired =
    l.pipeline_stage !== "converted" &&
    l.pipeline_stage !== "lost" &&
    !!l.quote_expires_at &&
    datePart(l.quote_expires_at) < today;
  const followKind = l.followUp?.kind ?? "none";

  const saveStage = async (stage: string, lostReason?: string) => {
    setBusy(true);
    const r = await patchLead(l.id, { pipelineStage: stage, ...(lostReason ? { lostReason } : {}) });
    setBusy(false);
    if (!r.ok) {
      setNotice(r.error ?? "The stage was not saved.");
      return;
    }
    updateLocal(l.id, {
      pipeline_stage: stage,
      lost_reason: stage === "lost" ? (lostReason ?? l.lost_reason) : null,
    });
    setNotice(r.note ?? "Saved.");
  };

  const convert = async () => {
    if (!convertCaseId) {
      setNotice("Pick the real case this lead converts into — a case is never invented here.");
      return;
    }
    if (quoteExpired && !reconfirm) {
      setNotice("This quote has expired. Re-confirm the quote first, then convert.");
      return;
    }
    setBusy(true);
    const token = await authToken();
    if (!token) {
      setBusy(false);
      setNotice("You are signed out.");
      return;
    }
    const res = await fetch(apiUrl("/api/leads/convert"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: l.id, caseId: convertCaseId, quoteReconfirmed: reconfirm }),
    });
    const body = (await res.json()) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setNotice(body.error ?? "Conversion did not happen. Nothing was changed.");
      return;
    }
    setNotice("Lead converted — the case is open on your pipeline.");
    await reload();
  };

  return (
    <li className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
      <p>
        <strong>{l.full_name}</strong> — {l.service_interested ?? "Service not stated"} —{" "}
        {feeLabel(l.quoted_fee_cents)}
        {l.lead_score != null && <> · Lead score {l.lead_score}</>}
      </p>
      <p className="mt-1 text-xs text-slate-600">
        {l.email}
        {l.phone ? (
          <>
            {" · "}
            <a href={`tel:${l.phone.replace(/[^+\d]/g, "")}`} className="text-blue-700 underline">
              {l.phone}
            </a>
          </>
        ) : null}{" "}
        · Language: {l.preferred_language}
        {l.lead_source ? ` · Source: ${l.lead_source}` : ""} · Arrived{" "}
        {new Date(l.created_at).toLocaleDateString()}
      </p>
      <p className="mt-1">
        Quote expires:{" "}
        <strong className={quoteExpired ? "text-red-700" : ""}>
          {datePart(l.quote_expires_at) || "not set"}
          {quoteExpired ? " — EXPIRED (re-confirm before converting; never invent a price)" : ""}
        </strong>{" "}
        · Follow-up:{" "}
        <strong className={followKind === "overdue" ? "text-red-700" : followKind === "due" ? "text-amber-800" : ""}>
          {l.followUp?.label ?? (l.follow_up_date ?? "not set")}
        </strong>{" "}
        · Stage: <strong>{STAGE_LABELS[l.pipeline_stage] ?? l.pipeline_stage}</strong>
        {l.pipeline_stage === "converted" && l.case_id && <> · Case attached</>}
      </p>
      {l.notes && <p className="mt-1 text-xs text-slate-600">Intake notes: {l.notes}</p>}
      {l.pipeline_stage === "lost" && l.lost_reason && (
        <p className="mt-1 text-xs text-slate-600">Lost reason recorded: {l.lost_reason}</p>
      )}

      {l.pipeline_stage !== "converted" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs">
            Quote expiry
            <input
              type="date"
              defaultValue={datePart(l.quote_expires_at)}
              disabled={busy}
              onChange={async (e) => {
                const v = e.target.value;
                const r = await patchLead(l.id, {
                  quoteExpiresAt: v ? new Date(`${v}T23:59:59Z`).toISOString() : null,
                });
                if (!r.ok) setNotice(r.error ?? "Quote expiry was not saved.");
                else updateLocal(l.id, { quote_expires_at: v || null });
              }}
              className="rounded border border-slate-300 px-1 py-0.5 text-xs"
            />
          </label>
          <label className="flex items-center gap-1 text-xs">
            Follow-up date
            <input
              type="date"
              defaultValue={l.follow_up_date ?? ""}
              disabled={busy}
              onChange={async (e) => {
                const v = e.target.value;
                const r = await patchLead(l.id, { followUpDate: v || null });
                if (!r.ok) setNotice(r.error ?? "Follow-up date was not saved.");
                else updateLocal(l.id, { follow_up_date: v || null });
              }}
              className="rounded border border-slate-300 px-1 py-0.5 text-xs"
            />
          </label>
          {l.pipeline_stage !== "lost" ? (
            <>
              <select
                defaultValue=""
                disabled={busy}
                aria-label="Change stage"
                onChange={async (e) => {
                  const v = e.target.value;
                  if (v) await saveStage(v);
                  e.target.value = "";
                }}
                className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
              >
                <option value="">Change stage…</option>
                <option value="new_lead">New lead</option>
                <option value="quote_sent">Quote sent</option>
                <option value="payment_pending">Payment pending</option>
              </select>
              <select
                defaultValue=""
                disabled={busy}
                aria-label="Lost-lead reason"
                onChange={async (e) => {
                  const reason = e.target.value;
                  if (reason) await saveStage("lost", reason);
                  e.target.value = "";
                }}
                className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
              >
                <option value="">Mark lost — choose a reason…</option>
                {LOST_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveStage("quote_sent")}
              className="rounded bg-slate-700 px-2 py-1 text-xs font-semibold text-white"
            >
              Reopen lead
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className="rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white"
          >
            {showHistory ? "Hide history" : "Contact history"}
          </button>
        </div>
      )}

      {l.pipeline_stage !== "converted" && l.pipeline_stage !== "lost" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
          <label className="flex items-center gap-1 text-xs">
            Convert into case
            <select
              value={convertCaseId}
              onChange={(e) => setConvertCaseId(e.target.value)}
              className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
            >
              <option value="">Pick the real case…</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
          {quoteExpired && (
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={reconfirm}
                onChange={(e) => setReconfirm(e.target.checked)}
              />
              I re-confirmed this expired quote with the client
            </label>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void convert()}
            className="rounded bg-emerald-700 px-2 py-1 text-xs font-semibold text-white"
          >
            Accept quote → open case
          </button>
          {cases.length === 0 && (
            <span className="text-xs text-slate-600">
              No open case to attach yet — create the case from intake first; conversion
              never invents one.
            </span>
          )}
        </div>
      )}

      {showHistory && <LeadHistory leadId={l.id} setNotice={setNotice} />}
    </li>
  );
}

function LeadHistory({
  leadId,
  setNotice,
}: {
  leadId: string;
  setNotice: (s: string | null) => void;
}) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [kind, setKind] = useState<string>("call");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const loadHistory = useCallback(async () => {
    const token = await authToken();
    if (!token) return;
    const res = await fetch(apiUrl(`/api/leads/activity?leadId=${encodeURIComponent(leadId)}`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setRows([]);
      return;
    }
    const body = (await res.json()) as {
      activities?: ActivityRow[];
      migrationPending?: boolean;
    };
    setRows(Array.isArray(body.activities) ? body.activities : []);
    setMigrationPending(body.migrationPending === true);
  }, [leadId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const add = async () => {
    if (!text.trim()) {
      setNotice("Write what happened first — an empty history entry helps no one.");
      return;
    }
    setSaving(true);
    const token = await authToken();
    if (!token) {
      setSaving(false);
      setNotice("You are signed out.");
      return;
    }
    const res = await fetch(apiUrl("/api/leads/activity"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ leadId, kind, body: text.trim() }),
    });
    const body = (await res.json()) as { error?: string; migrationPending?: boolean };
    setSaving(false);
    if (!res.ok) {
      if (body.migrationPending) setMigrationPending(true);
      setNotice(body.error ?? "The entry was not saved.");
      return;
    }
    setText("");
    await loadHistory();
  };

  return (
    <div className="mt-2 border-t border-slate-200 pt-2">
      <p className="text-xs font-semibold">Contact history — calls, emails, texts, notes</p>
      {migrationPending && (
        <p className="mt-1 text-xs text-amber-800">
          Contact history turns on when migration 0071 is run (founder, Sitting A).
          Until then entries are not saved — this panel will not pretend otherwise.
        </p>
      )}
      {rows === null && <p className="mt-1 text-xs text-slate-600">Reading history…</p>}
      {rows !== null && rows.length === 0 && !migrationPending && (
        <p className="mt-1 text-xs text-slate-600">Nothing logged yet — the first call, email or note lands here.</p>
      )}
      {rows !== null && rows.length > 0 && (
        <ul className="mt-1 space-y-1">
          {rows.map((r) => (
            <li key={r.id} className="text-xs text-slate-700">
              <strong>{r.kind}</strong> · {new Date(r.created_at).toLocaleString()} — {r.body}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label="Contact kind"
          className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
        >
          {ACTIVITY_KINDS.map((k) => (
            <option key={k.value} value={k.value}>{k.label}</option>
          ))}
        </select>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What happened? (e.g. Called — left voicemail)"
          className="min-w-56 flex-1 rounded border border-slate-300 px-2 py-0.5 text-xs"
        />
        <button
          type="button"
          disabled={saving}
          onClick={() => void add()}
          className="rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white"
        >
          Log contact
        </button>
      </div>
    </div>
  );
}
