// Google Connections — professional dashboard panel (client component).
// Connects the professional's OWN Google account (BYO): one consent
// grants Calendar + Drive + Gmail, and the portal stores the tokens
// encrypted server-side (google_connections.enc_tokens, migration
// 0040) — never plaintext, never in the browser. The platform never
// holds a shared Google account, and the Google password is never
// stored (OAuth only). Platform email stays AWS SES.
// Dec 1, 2026: wired to the real endpoints
// (POST /api/google-connections/connect, GET /api/google-connections/
// status, POST /api/google-connections/disconnect). Until the
// founder finishes the Google Cloud OAuth client setup, every
// product shows "Not connected" with the setup steps — never a
// claim of connection.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  GOOGLE_PRODUCTS,
  GOOGLE_SETUP_NOT_DONE_NOTE,
  defaultGoogleConnections,
  googleConnectionLabel,
  type GoogleConnection,
  type GoogleProduct,
} from "@/lib/googleIntegrations";

interface StatusConnection extends GoogleConnection {
  label: string;
  tokenValid: boolean | null;
}

async function sessionToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

/** The honest not-connected state, built from the defaults —
//  used when a VERIFIED disconnect has removed the rows, so the
//  panel state comes from the disconnect result itself instead of
//  from a later re-read that may serve a stale Connected
//  (Dec 3, 2026: the panel kept showing Connected after a
//  verified 3→0 delete). */
function disconnectedStatusConnections(): StatusConnection[] {
  return defaultGoogleConnections().map((c) => ({
    ...c,
    label: googleConnectionLabel(c),
    tokenValid: null,
  }));
}

export default function GoogleConnectionsPanel({
  accountId: accountIdProp,
  profileId,
}: {
  accountId: string | null;
  profileId?: string | null;
}) {
  const [accountId, setAccountId] = useState(accountIdProp);
  const [connections, setConnections] = useState<StatusConnection[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [setupNotDone, setSetupNotDone] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [googlePhone, setGooglePhone] = useState("");
  const [contactSaved, setContactSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(true);
  // "loading" until the status call answers: the per-product
  // "Not connected" labels must NOT render while the status is
  // still unknown — a fresh load showed "Not connected" for a
  // connection that existed, and only flipped to "Connected" after
  // the page sat idle (live-test defect, Dec 1, 2026).
  // "unverified" when the sign-in itself could not be verified
  // (no token / 401): that is not "not connected" either, and is
  // said plainly instead of showing the not-connected labels.
  const [statusState, setStatusState] = useState<"loading" | "loaded" | "unverified">("loading");
  const statusRetryRef = useRef(false);
  // Why the status reads the way it does (from the status route:
  // which login was checked, how many rows were found). A bare
  // "Not connected" hid a saved connection for 9+ minutes in the
  // Dec 1, 2026 live re-test — the panel must say what it checked.
  const [diagnosis, setDiagnosis] = useState<string | null>(null);
  const [statusAccountEmail, setStatusAccountEmail] = useState<string | null>(null);
  const [rowsFound, setRowsFound] = useState<number | null>(null);
  // The account id the status was read for (public.accounts.id,
  // the canonical key — see src/lib/googleOAuth.ts). Shown in the
  // diagnosis so a status read for the WRONG login is visible
  // instead of a bare "Not connected" (Dec 1, 2026 live-test
  // defect: the panel said 0 rows found while 3 connected rows
  // existed under the preparer's accounts.id).
  const [resolvedAccountId, setResolvedAccountId] = useState<string | null>(null);
  // Set when the stored rows could not be read at all — that is
  // NOT "not connected", and the panel must say so instead of the
  // Not connected labels.
  const [readError, setReadError] = useState<string | null>(null);
  // The server's service-key diagnostic (from the status route):
  // a misconfigured service key silently empties server-side
  // reads. It was returned by the API since Dec 3, 2026 but never
  // rendered — the live symptom "no serviceKeyProblem diagnostic"
  // was vacuous, because the panel could not show it even when
  // the API reported one.
  const [serviceKeyProblem, setServiceKeyProblem] = useState<string | null>(null);
  // True when the primary (browser session) read found zero rows
  // but a server cross-check found the stored connection — the
  // status shown comes from the cross-check, and the diagnosis
  // says so (Dec 3, 2026 — Test Two live regression).
  const [readCrossChecked, setReadCrossChecked] = useState(false);
  // After a ?google=connected redirect the rows were just saved,
  // but the sign-in may still be settling — re-check once after a
  // short delay when the first read still shows nothing connected.
  const connectedRetryRef = useRef(false);

  const loadStatus = useCallback(async (): Promise<StatusConnection[] | null> => {
    const token = await sessionToken();
    if (!token) {
      // Fresh load: the browser session may not be restored yet.
      // Retry once after a short delay before concluding the user
      // is signed out — the first attempt can run before the
      // session is back in storage.
      if (!statusRetryRef.current) {
        statusRetryRef.current = true;
        window.setTimeout(() => {
          void loadStatus();
        }, 2000);
        return null;
      }
      setSignedIn(false);
      setStatusState("unverified");
      setNote("Sign in to see your Google connections.");
      return null;
    }
    setSignedIn(true);
    try {
      // cache: "no-store" — this is a LIVE status endpoint. The
      // server also sends Cache-Control: no-store, but the client
      // fetch must opt out on its side too: a cached
      // pre-disconnect response served to the re-read after a
      // disconnect kept the panel showing Connected (with the
      // "verified live with Google just now" note) after the rows
      // were deleted, even after a full reload (Dec 3, 2026).
      // Never trust a stored copy for live status.
      const res = await fetch(apiUrl("/api/google-connections/status"), {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        accountId?: string;
        accountEmail?: string | null;
        connections?: StatusConnection[];
        note?: string;
        setupNotDone?: boolean;
        rowsFound?: number;
        diagnosis?: string;
        readError?: string;
        resolvedAccountId?: string;
        serviceKeyProblem?: string | null;
        readCrossChecked?: boolean;
      };
      if (res.ok && data.connections) {
        setConnections(data.connections);
        setStatusState("loaded");
        if (data.accountId) setAccountId(data.accountId);
        if (data.setupNotDone) setSetupNotDone(true);
        if (data.note) setNote(data.note);
        setDiagnosis(typeof data.diagnosis === "string" && data.diagnosis ? data.diagnosis : null);
        setStatusAccountEmail(typeof data.accountEmail === "string" ? data.accountEmail : null);
        setRowsFound(typeof data.rowsFound === "number" ? data.rowsFound : null);
        setReadError(typeof data.readError === "string" && data.readError ? data.readError : null);
        setResolvedAccountId(typeof data.resolvedAccountId === "string" ? data.resolvedAccountId : null);
        setServiceKeyProblem(typeof data.serviceKeyProblem === "string" && data.serviceKeyProblem ? data.serviceKeyProblem : null);
        setReadCrossChecked(data.readCrossChecked === true);
        return data.connections;
      }
      if (res.status === 401) {
        // The sign-in could not be verified — clear the state
        // instead of leaving a stale Connected on screen (Dec 3,
        // 2026: a failed re-read after a verified disconnect left
        // the panel showing Connected). The unverified label below
        // is the honest state here, not the read-error label.
        setConnections(null);
        setStatusState("unverified");
        setNote("Your sign-in could not be verified — sign in again to see your Google connections.");
        setDiagnosis(null);
        setReadError(null);
        setRowsFound(null);
        setResolvedAccountId(null);
        setServiceKeyProblem(null);
        setReadCrossChecked(false);
        return null;
      }
      // Any other failure: the stored rows may exist — a failed
      // read is NOT "not connected", and it must not leave a stale
      // Connected on screen either. Clear the state and say the
      // read failed, so the per-product label reads "Status could
      // not be read" instead of the old Connected.
      setConnections(null);
      setStatusState("loaded");
      setNote(data.error ?? "Google connection status could not be read.");
      setDiagnosis(null);
      setReadError("The Google connection status could not be read — try again.");
      setRowsFound(null);
      setResolvedAccountId(null);
      setServiceKeyProblem(null);
      setReadCrossChecked(false);
      return null;
    } catch {
      // A read that never answered must clear the state too —
      // same reason as above: never render a stale Connected.
      setConnections(null);
      setStatusState("loaded");
      setNote("Could not reach the server. No connection status is shown.");
      setDiagnosis(null);
      setReadError("The Google connection status could not be read — try again.");
      setRowsFound(null);
      setResolvedAccountId(null);
      setServiceKeyProblem(null);
      setReadCrossChecked(false);
      return null;
    }
  }, []);

  useEffect(() => {
    // After the Google callback redirects back, show the result once
    // and clean the query string so a reload does not repeat it.
    const params = new URLSearchParams(window.location.search);
    const result = params.get("google");
    if (result === "connected") {
      setNote("Your Google account is connected — Calendar, Drive and Gmail are live.");
    } else if (result === "error") {
      const detail = params.get("google_detail");
      setNote(
        detail === "denied"
          ? "Google connection was not completed — you declined the consent screen. Nothing was connected."
          : detail === "state"
            ? "Google connection could not be verified (the sign-in expired) — please try again. Nothing was connected."
            : "Google connection failed — please try again. Nothing was connected."
      );
    }
    if (result) {
      params.delete("google");
      params.delete("google_detail");
      const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState(null, "", next);
    }
    // After a ?google=connected redirect the rows were just saved
    // by the callback — if this first read still shows nothing
    // connected, re-check once after a short delay (the sign-in
    // may still be settling) instead of leaving a stale
    // "Not connected" on screen.
    void loadStatus().then((conns) => {
      if (
        result === "connected" &&
        !connectedRetryRef.current &&
        conns &&
        !conns.some((c) => c.status === "connected")
      ) {
        connectedRetryRef.current = true;
        window.setTimeout(() => {
          void loadStatus();
        }, 3000);
      }
    });
  }, [loadStatus]);

  // Resolve the account id from the signed-in session when the page
  // did not pass one (PreparerDashboard passes the real account id
  // from /api/my-cases; null falls back to this /api/me derivation).
  // The server never trusts an account id from the client —
  // every connect/disconnect call is Bearer-verified.
  useEffect(() => {
    if (accountId) return;
    let cancelled = false;
    void (async () => {
      const token = await sessionToken();
      if (!token || cancelled) return;
      try {
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as { ok?: boolean; accountId?: string };
        if (!cancelled && res.ok && data.accountId) setAccountId(data.accountId);
      } catch {
        // loadStatus already reports the sign-in state.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const requestConnect = async () => {
    const token = await sessionToken();
    if (!token) {
      setNote("Sign in first — then connect your Google account.");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(apiUrl("/api/google-connections/connect"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ returnTo: window.location.pathname }),
      });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      setNote(data.error ?? "Google could not be connected. Nothing was connected.");
    } catch {
      setNote("Could not reach the server. Nothing was connected.");
    } finally {
      setBusy(false);
    }
  };

  const requestDisconnect = async () => {
    const token = await sessionToken();
    if (!token) {
      setNote("Sign in first — then disconnect your Google account.");
      return;
    }
    // Apply the honest not-connected state from a VERIFIED
    // disconnect response (see the verified branch below). The
    // disconnect route fails closed on the delete counts, so its
    // ok:true + rowsDeleted + rowsRemaining: 0 is proof the rows
    // are gone — stronger evidence than any later status re-read.
    const applyDisconnected = (noteText: string) => {
      setConnections(disconnectedStatusConnections());
      setStatusState("loaded");
      setRowsFound(0);
      setDiagnosis(null);
      setReadCrossChecked(false);
      setReadError(null);
      setNote(noteText);
    };
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(apiUrl("/api/google-connections/disconnect"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        note?: string;
        rowsDeleted?: number;
        rowsRemaining?: number;
      };
      if (res.ok && data.ok) {
        const removed = typeof data.rowsDeleted === "number" ? data.rowsDeleted : 0;
        const remaining = typeof data.rowsRemaining === "number" ? data.rowsRemaining : null;
        const disconnectNote = data.note ?? "Your Google account is disconnected.";
        // A disconnect that removed 0 rows while products showed
        // connected is not a disconnect, even if the status
        // re-read looks clean (Dec 3, 2026: the disconnect
        // reported success while 3 rows remained — the re-read
        // used the same client as the delete and saw the same
        // empty result). The deleted count is the check the
        // re-read cannot replace.
        if (anyConnected && removed === 0) {
          setNote(
            "Disconnect may not have completed — no stored connection rows were removed. Try disconnecting again."
          );
        } else if (remaining === 0 && removed > 0) {
          // VERIFIED disconnect: the rows are gone, so the panel
          // state comes from THIS response — not from a later
          // re-read. Dec 3, 2026: the panel kept showing
          // Connected after a verified 3→0 delete, because the
          // re-read served a stale pre-disconnect response and
          // the panel trusted it over the disconnect result. The
          // re-read below is only a confirmation: it runs with
          // cache: no-store, and only a FRESH connected re-read
          // can contradict the verified delete.
          applyDisconnected(disconnectNote);
          const after = await loadStatus();
          if (after?.some((c) => c.status === "connected")) {
            // A fresh re-read shows connected — the rows really
            // remain. loadStatus already restored the connected
            // state; say so instead of trusting the success note.
            setNote(
              "Disconnect may not have completed — your Google account still shows connected. Try disconnecting again."
            );
          } else if (after === null) {
            // The confirmation re-read failed — keep the verified
            // disconnect result, not the read failure: the rows
            // were verified deleted.
            applyDisconnected(disconnectNote);
          }
          // A fresh not-connected re-read: loadStatus already set
          // the not-connected state and its note; nothing more.
        } else {
          // ok:true but the counts do not verify a removal (the
          // route fails closed, so this should not happen) — fall
          // back to trusting the re-read.
          const after = await loadStatus();
          // Verify the disconnect actually took: if the reloaded
          // status still shows a connected product, the stored rows
          // were not removed — say so instead of trusting the success
          // note (live-test defect, Dec 1, 2026 — the token was
          // revoked at Google but the rows stayed 'connected').
          if (after?.some((c) => c.status === "connected")) {
            setNote(
              "Disconnect may not have completed — your Google account still shows connected. Try disconnecting again."
            );
          } else {
            setNote(disconnectNote);
          }
        }
      } else {
        setNote(data.error ?? "Google could not be disconnected. Nothing was changed.");
      }
    } catch {
      setNote("Could not reach the server. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const saveContact = async () => {
    setBusy(true);
    setContactSaved(false);
    setNote(null);
    try {
      const res = await fetch(apiUrl("/api/google-connections"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_contact", accountId, profileId, googleEmail, googlePhone }),
      });
      const data = (await res.json()) as { error?: string; ok?: boolean };
      if (res.ok && data.ok) {
        setContactSaved(true);
      } else {
        setNote(data.error ?? "Your Google contact details could not be saved.");
      }
    } catch {
      setNote("Could not reach the server. Nothing was saved.");
    } finally {
      setBusy(false);
    }
  };

  const anyConnected = connections?.some((c) => c.status === "connected") ?? false;
  const needsReconnect =
    connections?.some((c) => c.status === "connected" && c.tokenValid === false) ?? false;

  return (
    <section
      aria-labelledby="google-connections-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="google-connections-heading" className="text-lg font-semibold">
        Google Calendar, Drive &amp; Gmail
      </h2>
      <p className="mt-1 text-sm text-slate-700">
        Connect YOUR Google account — the platform never holds a shared
        Google account, and your Google password is never stored (OAuth
        only). One connection covers Calendar, Drive and Gmail together.
        {setupNotDone
          ? " Google Cloud OAuth setup is not done yet, so every product below shows “Not connected” until the founder finishes it."
          : ""}
      </p>
      {!signedIn ? (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Sign in to connect your Google account.
        </p>
      ) : null}
      {needsReconnect ? (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          Connected, but Google refused the stored credentials — reconnect
          your Google account below. Nothing is sent until you reconnect.
        </p>
      ) : null}
      <ul className="mt-3 space-y-3">
        {GOOGLE_PRODUCTS.map((p) => {
          const conn =
            connections?.find((c) => c.product === p.product) ?? null;
          // While the status has not answered yet, say "Checking…"
          // — never the "Not connected" label for a connection that
          // may exist. Same when the sign-in could not be verified.
          // And when the stored rows could not be READ at all, say
          // that — never the "Not connected" label for a read
          // failure (Dec 1, 2026: the read failed silently and the
          // panel reported "Not connected (0 rows found)" while 3
          // connected rows existed).
          const label = readError
            ? "Status could not be read — try again."
            : conn
              ? conn.label
              : statusState === "loading"
                ? "Checking your Google connection…"
                : statusState === "unverified"
                  ? "Status could not be verified — sign in again."
                  : p.notConnectedLabel;
          const connected = conn?.status === "connected" && !!conn.connectedAt;
          const granted = conn?.scopes ?? [];
          return (
            <li key={p.product} className="rounded border border-slate-200 p-3">
              <p className="font-medium">{p.name}</p>
              <p className="mt-1 text-sm text-slate-700">{p.whatItDoes}</p>
              <p className="mt-1 text-sm">
                <span className="font-medium">Scopes needed: </span>
                {p.scopes.join(", ")}
              </p>
              <p className="text-sm text-slate-600">
                {p.scopePlainEnglish.join(" · ")}
              </p>
              {granted.length > 0 ? (
                <p className="mt-1 text-sm text-slate-600">
                  <span className="font-medium">Scopes connected: </span>
                  {granted.join(", ")}
                </p>
              ) : null}
              {conn?.googleAccountEmail ? (
                <p className="mt-1 text-sm text-slate-600">
                  Google account: {conn.googleAccountEmail}
                </p>
              ) : null}
              <p className="mt-1 text-sm font-medium">{label}</p>
              {connected && conn?.tokenValid === false ? (
                <p className="mt-1 text-sm font-medium text-amber-800">
                  Token refused by Google — reconnect below.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || anyConnected}
          onClick={() => void requestConnect()}
          className="rounded bg-blue-700 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
        >
          {anyConnected ? "Google connected" : "Connect your Google account"}
        </button>
        {anyConnected ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void requestDisconnect()}
            className="rounded border border-slate-300 px-3 py-1 text-sm font-medium disabled:opacity-50"
          >
            Disconnect Google
          </button>
        ) : null}
      </div>
      {statusState === "loaded" && !setupNotDone && diagnosis && (!anyConnected || readCrossChecked) ? (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            {statusAccountEmail ? `Status checked for ${statusAccountEmail}. ` : ""}
            {diagnosis}
            {rowsFound !== null && !readError ? ` (${rowsFound} row${rowsFound === 1 ? "" : "s"} found.)` : ""}
          </p>
          {resolvedAccountId ? (
            <p className="mt-1">
              Account checked: {resolvedAccountId.slice(0, 8)}… — if this is not the account that connected Google, sign in as that account and check again.
            </p>
          ) : null}
          {readError ? (
            <p className="mt-1 font-medium">
              This does not mean you are not connected — the stored connection could not be read. Check again.
            </p>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadStatus()}
            className="mt-2 rounded border border-slate-300 bg-white px-3 py-1 text-sm font-medium text-slate-700 disabled:opacity-50"
          >
            Check again
          </button>
        </div>
      ) : null}
      {serviceKeyProblem ? (
        <div className="mt-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-medium">Server configuration problem — connection status may be incomplete.</p>
          <p className="mt-1">{serviceKeyProblem}</p>
        </div>
      ) : null}
      {setupNotDone ? (
        <p className="mt-3 text-sm text-slate-600">{GOOGLE_SETUP_NOT_DONE_NOTE}</p>
      ) : null}

      <h3 className="mt-4 font-semibold">Your Google contact details</h3>
      <p className="mt-1 text-sm text-slate-700">
        Your own Google email address and phone number, for your profile.
        Entered by you — never scraped.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="text-sm">
          Google email{" "}
          <input
            type="email"
            value={googleEmail}
            onChange={(e) => setGoogleEmail(e.target.value)}
            placeholder="you@gmail.com"
            className="rounded border border-slate-300 px-2 py-1"
          />
        </label>
        <label className="text-sm">
          Phone{" "}
          <input
            type="tel"
            value={googlePhone}
            onChange={(e) => setGooglePhone(e.target.value)}
            placeholder="+1 …"
            className="rounded border border-slate-300 px-2 py-1"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void saveContact()}
          className="rounded bg-blue-700 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
        >
          Save contact details
        </button>
      </div>
      {contactSaved ? (
        <p className="mt-2 text-sm font-medium text-green-800">
          Your Google contact details were saved.
        </p>
      ) : null}
      {note ? (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {note}
        </p>
      ) : null}
    </section>
  );
}
