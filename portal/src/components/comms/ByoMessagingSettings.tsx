// BYO Messaging settings — Twilio / SMSGate / TextBee / WhatsApp.
// Each company, firm, agency, document preparer or other
// professional connects their OWN account and serves their own
// clients with it. One company's credentials are never visible to,
// or usable by, another company.
//
// SECURITY (read before changing):
//  * Credentials are posted to /api/byo/messaging/connect and
//    encrypted server-side (AES-256-GCM, MSG_ENCRYPTION_KEY) —
//    they are NEVER stored in component state after submit, NEVER
//    shown back (label + last 4 only), NEVER logged, NEVER emailed.
//  * Test-send goes ONLY to the professional's OWN phone, and only
//    after connect. Never to a client until connected + tested.
//  * WhatsApp needs an APPROVED Meta template — business-initiated
//    messages without one are refused by the server, never sent.
//  * Without an account id the panel is informational only: a
//    credential cannot be stored without an account to key it to.
//    On the register page the account id is filled in automatically
//    once registration succeeds; in the back office the professional
//    pastes it from their registration confirmation.
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MESSAGING_PROVIDER_DEFS,
  type MessagingProvider,
} from "@/lib/byoMessagingDefs";

export type MessagingConnectionStatus = {
  provider: MessagingProvider;
  status: string;
  testStatus: string;
  label: string | null;
  keyLast4: string | null;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  lastTestedAt: string | null;
};

const PROVIDER_KEYS = Object.keys(MESSAGING_PROVIDER_DEFS) as MessagingProvider[];

export default function ByoMessagingSettings(props: {
  accountId: string | null;
  profileLabel: string;
}) {
  const [accountId, setAccountId] = useState<string | null>(props.accountId);
  const [pastedId, setPastedId] = useState("");
  const [conns, setConns] = useState<Record<string, MessagingConnectionStatus> | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({});
  const [ownPhone, setOwnPhone] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setAccountId(props.accountId);
  }, [props.accountId]);

  const loadStatus = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/byo/messaging/status?accountId=${encodeURIComponent(id)}`);
      const data = (await res.json()) as {
        connections?: MessagingConnectionStatus[];
        error?: string;
      };
      if (!res.ok) {
        setNotice(data.error ?? "Connection status could not be read.");
        return;
      }
      const next: Record<string, MessagingConnectionStatus> = {};
      for (const c of data.connections ?? []) next[c.provider] = c;
      setConns(next);
    } catch {
      setNotice("Connection status could not be read — the route could not be reached.");
    }
  }, []);

  useEffect(() => {
    if (accountId) void loadStatus(accountId);
  }, [accountId, loadStatus]);

  async function connect(key: MessagingProvider) {
    if (!accountId) return;
    const def = MESSAGING_PROVIDER_DEFS[key];
    const values: Record<string, string> = {};
    for (const f of def.connectFields) {
      values[f.id] = drafts[`${key}:${f.id}`] ?? "";
    }
    setBusy(`connect:${key}`);
    try {
      const res = await fetch("/api/byo/messaging/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, provider: key, values }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; label?: string | null; keyLast4?: string | null; note?: string };
      if (!res.ok) {
        setNotice(`${def.name}: ${data.error ?? "could not be connected."}`);
        return;
      }
      // Clear secrets from the form immediately — they are never
      // kept in component state after submit.
      setDrafts((d) => {
        const next = { ...d };
        for (const f of def.connectFields) delete next[`${key}:${f.id}`];
        return next;
      });
      setNotice(`${def.name}: connected${data.label ? ` (${data.label})` : ""}${data.keyLast4 ? ` — key ${data.keyLast4}` : ""}. ${data.note ?? "Test-send to your own phone next — never to a client until connected + tested."}`);
      await loadStatus(accountId);
    } catch {
      setNotice("Connect failed — the route could not be reached. Nothing was saved.");
    }
    setBusy(null);
  }

  async function disconnect(key: MessagingProvider) {
    if (!accountId) return;
    setBusy(`disconnect:${key}`);
    try {
      const res = await fetch("/api/byo/messaging/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, provider: key }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice(!res.ok ? `${MESSAGING_PROVIDER_DEFS[key].name}: ${data.error ?? "could not be disconnected."}` : `${MESSAGING_PROVIDER_DEFS[key].name}: disconnected. The stored credentials were deleted.`);
      await loadStatus(accountId);
    } catch {
      setNotice("Disconnect failed — the route could not be reached.");
    }
    setBusy(null);
  }

  async function testSend(key: MessagingProvider) {
    if (!accountId) return;
    if (!ownPhone.trim()) {
      setNotice("Enter YOUR OWN phone first — test-send goes only to your own phone, never to a client.");
      return;
    }
    setBusy(`test:${key}`);
    try {
      const res = await fetch("/api/byo/messaging/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, provider: key, ownPhone: ownPhone.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; status?: string; testStatus?: string };
      setNotice(
        !res.ok
          ? `${MESSAGING_PROVIDER_DEFS[key].name}: ${data.error ?? "test-send failed."}`
          : `${MESSAGING_PROVIDER_DEFS[key].name}: test message ${data.status ?? "sent"} to your own phone (test: ${data.testStatus ?? "?"}) — no client was contacted.`
      );
      await loadStatus(accountId);
    } catch {
      setNotice("Test-send failed — the route could not be reached. Nothing was sent.");
    }
    setBusy(null);
  }

  return (
    <section aria-label="Your messaging accounts (BYO)" className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <h3 className="text-base font-semibold">Your Messaging — Bring Your Own (BYO)</h3>
      <p className="mt-1 text-xs text-slate-600">
        {props.profileLabel}. Connect YOUR OWN Twilio, SMSGate, TextBee, or WhatsApp account and serve your own clients with it. Your
        credentials are encrypted on the server and never shown back — label + last 4 only — never in logs, never in chat. One
        company&apos;s credentials are never visible to, or usable by, another company. There is no platform SMS fallback: without a
        connected provider, sends return “not configured”.
      </p>
      {!accountId && (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="font-semibold">No account connected yet — a credential cannot be stored without an account to key it to.</p>
          <p className="mt-1">If you already registered, paste your account id from your registration confirmation to activate connecting here:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              type="text"
              value={pastedId}
              onChange={(e) => setPastedId(e.target.value)}
              placeholder="Account id (UUID)"
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const id = pastedId.trim();
                if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
                  setAccountId(id);
                  setNotice("Account id set — loading your messaging connections.");
                } else {
                  setNotice("That does not look like an account id (UUID). Copy it from your registration confirmation.");
                }
              }}
              className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
            >
              Use this account id
            </button>
          </div>
        </div>
      )}
      {accountId && (
        <label className="mt-3 block text-sm">
          <span className="font-medium">Your own phone (for test-send only)</span>
          <input type="tel" value={ownPhone} onChange={(e) => setOwnPhone(e.target.value)} placeholder="+1 …"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm" />
        </label>
      )}
      <ul className="mt-3 space-y-3">
        {PROVIDER_KEYS.map((key) => {
          const def = MESSAGING_PROVIDER_DEFS[key];
          const conn = conns?.[key];
          const connected = conn?.status === "connected";
          return (
            <li key={key} className="rounded border border-slate-200 p-3">
              <p className="text-sm font-bold">
                {def.name}{" "}
                <span className={connected ? "text-green-700" : "text-amber-700"}>
                  {connected ? "● CONNECTED" : "○ NOT CONNECTED"}
                </span>
                {connected && conn?.label && <span className="ml-2 font-mono text-xs font-normal">{conn.label}</span>}
                {connected && conn?.keyLast4 && <span className="ml-2 font-mono text-xs font-normal">key {conn.keyLast4}</span>}
                {connected && <span className="ml-2 text-xs font-normal">test: {conn?.testStatus ?? "not_tested"}</span>}
              </p>
              <p className="mt-1 text-xs text-slate-600">{def.whatItDoes}</p>
              {!connected && <p className="mt-1 text-xs font-semibold text-amber-800">{def.notConnectedLabel}</p>}
              {key === "whatsapp" && (
                <p className="mt-1 text-xs font-semibold text-slate-700">
                  WhatsApp rule: business-initiated messages REQUIRE an approved Meta template — no template, no send.
                </p>
              )}
              <div className="mt-2 space-y-1">
                {def.connectFields.map((f) => (
                  <label key={f.id} className="block text-xs">
                    <span className="font-medium">{f.label}</span>
                    <input
                      type={f.secret ? "password" : "text"}
                      autoComplete="off"
                      disabled={!accountId || connected}
                      value={drafts[`${key}:${f.id}`] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [`${key}:${f.id}`]: e.target.value }))}
                      placeholder={f.placeholder}
                      className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-50"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {!connected ? (
                  <button
                    type="button"
                    disabled={!accountId || busy === `connect:${key}`}
                    onClick={() => void connect(key)}
                    className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {busy === `connect:${key}` ? "Connecting…" : "Connect (encrypted, server-side only)"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy === `test:${key}`}
                      onClick={() => void testSend(key)}
                      className="rounded bg-blue-700 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {busy === `test:${key}` ? "Testing…" : "Send test to my own phone"}
                    </button>
                    <button
                      type="button"
                      disabled={busy === `disconnect:${key}`}
                      onClick={() => void disconnect(key)}
                      className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    >
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {notice && <p role="status" className="mt-3 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">{notice}</p>}
    </section>
  );
}
