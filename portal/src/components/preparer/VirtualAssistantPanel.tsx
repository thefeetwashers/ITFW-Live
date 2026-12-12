"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

// Office Assistant panel (Dec 12, 2026) — everything the virtual
// assistant does, visible in one place:
//   * the Morning Office Brief (owner-only data; the email leg goes
//     through the same SES + suppression gates as every VA send),
//   * the automation roster with the founder's PAUSE switches
//     (read-only for tenant professionals),
//   * the draft queue — drafts wait for a human; the assistant
//     never sends one,
//   * the recent activity feed, read from the real stores
//     (notification_logs + audit_log) by the activity API.
// Nothing here invents state: every number comes from the APIs,
// and an API refusal is shown as a refusal, not as a zero.

type AutomationState = {
  id: string;
  label: string;
  audience: string;
  mode: "auto" | "draft";
  description: string;
  senderNote: string;
  enabled: boolean;
};

type ActivityAction = {
  at: string;
  source: "email_log" | "audit";
  kind: string;
  status: string;
  caseId: string | null;
};

type DraftRow = {
  id: string;
  caseId: string;
  subject: string;
  templateId: string | null;
  needsAttorneyReview: boolean;
  vaCreated: boolean;
  createdAt: string;
};

type BriefSectionView = {
  id: string;
  title: string;
  count: number;
  lines: string[];
  emptyNote: string;
  unavailable?: string;
};

type BriefView = {
  headline: string;
  windowLabel: string;
  sections: BriefSectionView[];
};

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

async function api<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const token = await authToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, body };
}

function statusChip(status: string) {
  const s = status.toLowerCase();
  const base = "rounded px-2 py-0.5 text-xs font-semibold";
  if (s === "sent" || s === "on") return `${base} bg-emerald-100 text-emerald-900`;
  if (s === "queued" || s === "not_configured" || s === "suppressed")
    return `${base} bg-amber-100 text-amber-900`;
  if (s === "failed") return `${base} bg-rose-100 text-rose-900`;
  if (s === "paused" || s === "off") return `${base} bg-slate-200 text-slate-700`;
  return `${base} bg-sky-100 text-sky-900`;
}

export default function VirtualAssistantPanel() {
  const [automations, setAutomations] = useState<AutomationState[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [settingsNote, setSettingsNote] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const [actions, setActions] = useState<ActivityAction[]>([]);
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [activityError, setActivityError] = useState<string | null>(null);

  const [brief, setBrief] = useState<BriefView | null>(null);
  const [briefState, setBriefState] = useState<"loading" | "ready" | "owner-only" | "error">("loading");
  const [briefEmail, setBriefEmail] = useState<{ status: string; detail: string } | null>(null);
  const [briefSending, setBriefSending] = useState(false);

  const loadSettings = useCallback(async () => {
    const { status, body } = await api<{
      ok: boolean;
      automations?: AutomationState[];
      canEditSettings?: boolean;
      note?: string;
      error?: string;
    }>("/api/virtual-assistant/settings");
    if (status === 200 && body.ok && body.automations) {
      setAutomations(body.automations);
      setCanEdit(Boolean(body.canEditSettings));
      setSettingsNote(body.note ?? null);
      setSettingsError(null);
    } else {
      setSettingsError(body.error ?? "The assistant's settings could not be read.");
    }
  }, []);

  const loadActivity = useCallback(async () => {
    const { status, body } = await api<{
      ok: boolean;
      actions?: ActivityAction[];
      drafts?: DraftRow[];
      error?: string;
    }>("/api/virtual-assistant/activity");
    if (status === 200 && body.ok) {
      setActions(body.actions ?? []);
      setDrafts(body.drafts ?? []);
      setActivityError(null);
    } else {
      setActivityError(body.error ?? "The assistant's activity could not be read.");
    }
  }, []);

  const loadBrief = useCallback(async () => {
    const { status, body } = await api<{ ok: boolean; brief?: BriefView; error?: string }>(
      "/api/virtual-assistant/brief",
    );
    if (status === 200 && body.ok && body.brief) {
      setBrief(body.brief);
      setBriefState("ready");
    } else if (status === 403) {
      setBriefState("owner-only");
    } else {
      setBriefState("error");
    }
  }, []);

  useEffect(() => {
    void loadSettings();
    void loadActivity();
    void loadBrief();
  }, [loadSettings, loadActivity, loadBrief]);

  async function toggleAutomation(a: AutomationState) {
    setToggling(a.id);
    const { status, body } = await api<{ ok: boolean; error?: string }>(
      "/api/virtual-assistant/settings",
      { method: "POST", body: JSON.stringify({ automationId: a.id, enabled: !a.enabled }) },
    );
    setToggling(null);
    if (status === 200 && body.ok) {
      setAutomations((prev) =>
        prev.map((row) => (row.id === a.id ? { ...row, enabled: !a.enabled } : row)),
      );
      void loadActivity();
    } else {
      setSettingsError(body.error ?? "The switch could not be saved. Nothing was changed.");
    }
  }

  async function emailBrief() {
    setBriefSending(true);
    const { status, body } = await api<{
      ok: boolean;
      brief?: BriefView;
      email?: { status: string; detail: string };
      error?: string;
    }>("/api/virtual-assistant/brief", { method: "POST", body: JSON.stringify({}) });
    setBriefSending(false);
    if (status === 200 && body.ok) {
      if (body.brief) setBrief(body.brief);
      setBriefEmail(body.email ?? null);
      void loadActivity();
    } else {
      setBriefEmail({ status: "failed", detail: body.error ?? "The brief email could not be attempted." });
    }
  }

  return (
    <section aria-labelledby="va-panel-heading" className="space-y-4">
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h2 id="va-panel-heading" className="text-lg font-semibold">
          Office Assistant
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          The assistant handles receipts, scheduling and reminders — logistics only, always
          signed <em>Immigration with NIPTEI · Office Assistant</em>. A person reviews every
          document and every case. Anything with judgment is drafted for a human and never
          sent by the assistant.
        </p>
      </div>

      {/* Morning Office Brief */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Morning Office Brief</h3>
          {briefState === "ready" && (
            <button
              type="button"
              onClick={emailBrief}
              disabled={briefSending}
              className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {briefSending ? "Sending…" : "Email me this brief"}
            </button>
          )}
        </div>
        {briefState === "loading" && <p className="mt-2 text-sm text-slate-500">Reading the office…</p>}
        {briefState === "owner-only" && (
          <p className="mt-2 text-sm text-slate-600">
            The brief is owner-only — it rolls up every house. The founder sees it here when
            she signs in.
          </p>
        )}
        {briefState === "error" && (
          <p className="mt-2 text-sm text-rose-700">The brief could not be built right now.</p>
        )}
        {briefState === "ready" && brief && (
          <>
            <p className="mt-2 text-sm font-medium">{brief.headline}</p>
            <p className="text-xs text-slate-500">Window: {brief.windowLabel}.</p>
            <ul className="mt-3 space-y-2">
              {brief.sections.map((s) => (
                <li key={s.id} className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{s.title}</span>
                    <span className="text-xs text-slate-500">{s.unavailable ? "unavailable" : `${s.count}`}</span>
                  </div>
                  {s.unavailable ? (
                    <p className="mt-1 text-xs text-amber-800">{s.unavailable}</p>
                  ) : s.count === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">{s.emptyNote}</p>
                  ) : (
                    <ul className="mt-1 list-disc pl-5 text-xs text-slate-600">
                      {s.lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {briefEmail && (
              <p className="mt-3 text-sm">
                <span className={statusChip(briefEmail.status)}>{briefEmail.status}</span>{" "}
                <span className="text-slate-600">{briefEmail.detail}</span>
              </p>
            )}
          </>
        )}
      </div>

      {/* Automations + pause switches */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h3 className="font-semibold">Automations</h3>
        <p className="mt-1 text-sm text-slate-600">
          {canEdit
            ? "You can pause any automation. A paused automation records “paused by office” and sends nothing."
            : "Pause switches belong to the founder. You are seeing the live states."}
        </p>
        {settingsNote && <p className="mt-2 text-sm text-amber-800">{settingsNote}</p>}
        {settingsError && <p className="mt-2 text-sm text-rose-700">{settingsError}</p>}
        <ul className="mt-3 space-y-2">
          {automations.map((a) => (
            <li key={a.id} className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{a.label}</span>
                <span className="flex items-center gap-2">
                  <span className={statusChip(a.mode === "auto" ? "sent" : "draft")}>
                    {a.mode === "auto" ? "Auto-send" : "Draft only"}
                  </span>
                  <span className={statusChip(a.enabled ? "on" : "paused")}>
                    {a.enabled ? "On" : "Paused"}
                  </span>
                  <button
                    type="button"
                    disabled={!canEdit || toggling === a.id}
                    onClick={() => void toggleAutomation(a)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium disabled:opacity-40"
                    title={canEdit ? undefined : "Only the founder can pause an automation"}
                  >
                    {toggling === a.id ? "Saving…" : a.enabled ? "Pause" : "Resume"}
                  </button>
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{a.description}</p>
              <p className="mt-1 text-xs text-slate-500">{a.senderNote}</p>
            </li>
          ))}
        </ul>
      </div>

      {/* Draft queue */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h3 className="font-semibold">Drafts waiting for a human</h3>
        <p className="mt-1 text-sm text-slate-600">
          A human edits and sends every draft from the case composer — the assistant never
          sends a draft. RFE drafts keep their attorney-review gate.
        </p>
        {drafts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No drafts are waiting.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {drafts.map((d) => (
              <li key={d.id} className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{d.subject || "(no subject)"}</span>
                  <span className="flex items-center gap-2">
                    {d.vaCreated && <span className={statusChip("draft")}>Assistant draft</span>}
                    {d.needsAttorneyReview && (
                      <span className={statusChip("queued")}>Attorney review</span>
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {d.templateId ? `Template: ${d.templateId} · ` : ""}
                  Case {d.caseId.slice(0, 8)}… · {new Date(d.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Activity feed */}
      <div className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
        <h3 className="font-semibold">Recent activity</h3>
        {activityError && <p className="mt-2 text-sm text-rose-700">{activityError}</p>}
        {actions.length === 0 && !activityError ? (
          <p className="mt-2 text-sm text-slate-500">Nothing yet — the assistant has not acted.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {actions.map((a, i) => (
              <li
                key={`${a.at}-${i}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-3 text-sm"
              >
                <span>
                  <span className="font-mono text-xs">{a.kind}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {a.caseId ? `Case ${a.caseId.slice(0, 8)}…` : "Office"} ·{" "}
                    {a.at ? new Date(a.at).toLocaleString() : ""}
                  </span>
                </span>
                {a.status && <span className={statusChip(a.status)}>{a.status}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
