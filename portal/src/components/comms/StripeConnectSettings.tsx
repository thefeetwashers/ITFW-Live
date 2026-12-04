// Connect Stripe — BYO Stripe Connect for professionals.
//
// Each document preparer, attorney or DOJ-accredited nonprofit
// connects their OWN Stripe account and their clients pay them
// directly through it. One professional's Stripe account is never
// visible to, or usable by, another professional.
//
// SECURITY (read before changing):
//  * The caller is identified server-side by their Supabase Auth
//    access token (Authorization: Bearer <token>) — the routes
//    derive the account id from the token, never from the request.
//    No account id is ever sent from this component.
//  * The Stripe account id is masked (acct_•••• + last 4) in every
//    API response and is never shown in full here.
//  * Status is checked LIVE against Stripe on every refresh —
//    "CONNECTED" here means Stripe reports charges_enabled AND
//    payouts_enabled. Payouts are never claimed live until Stripe
//    says so.
//  * Onboarding opens in a new tab on Stripe's own pages. The
//    portal never sees the professional's ID, bank details, or tax
//    information.
//  * Disconnect clears only the stored link on the profile — it
//    NEVER deletes the Stripe account itself.
//  * Clients and students never see this panel (it is mounted in
//    the professional back offices only).
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

import { apiUrl } from "@/lib/apiPath";
export type StripeConnectState = {
  status: "not_connected" | "onboarding_incomplete" | "connected";
  stripeAccountIdMasked: string | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  onboardedAt: string | null;
  note?: string;
};

export default function StripeConnectSettings(props: { profileLabel: string }) {
  const [state, setState] = useState<StripeConnectState | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setSignedIn(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      if (cancelled) return;
      setToken(data.session?.access_token ?? null);
      setSignedIn(Boolean(data.session?.access_token));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadStatus = useCallback(async (accessToken: string) => {
    try {
      const res = await fetch(apiUrl("/api/stripe/connect/status"), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await res.json()) as StripeConnectState & { error?: string };
      if (!res.ok) {
        setNotice(data.error ?? "Stripe connection status could not be read.");
        return;
      }
      setState(data);
      if (data.note) setNotice(data.note);
    } catch {
      setNotice("Stripe connection status could not be read — the route could not be reached.");
    }
  }, []);

  useEffect(() => {
    if (token) void loadStatus(token);
  }, [token, loadStatus]);

  async function connect() {
    if (!token) return;
    setBusy("connect");
    try {
      const res = await fetch(apiUrl("/api/stripe/connect/create"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string; onboardingUrl?: string; note?: string };
      if (!res.ok) {
        setNotice(data.error ?? "Stripe onboarding could not be started.");
        return;
      }
      if (data.note) setNotice(data.note);
      if (data.onboardingUrl) {
        window.open(data.onboardingUrl, "_blank", "noopener,noreferrer");
        setNotice(
          "Stripe onboarding opened in a new tab. Finish it on Stripe's pages, then come back here and press “Check status” — payouts are not live until Stripe reports them enabled."
        );
      }
      await loadStatus(token);
    } catch {
      setNotice("Stripe onboarding could not be started — the route could not be reached. Nothing was created.");
    }
    setBusy(null);
  }

  async function disconnect() {
    if (!token) return;
    setBusy("disconnect");
    try {
      const res = await fetch(apiUrl("/api/stripe/connect/disconnect"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string; note?: string };
      setNotice(
        !res.ok
          ? (data.error ?? "Could not be disconnected.")
          : (data.note ?? "Disconnected. Your Stripe account itself was NOT deleted.")
      );
      await loadStatus(token);
    } catch {
      setNotice("Disconnect failed — the route could not be reached. Nothing was changed.");
    }
    setBusy(null);
  }

  const connected = state?.status === "connected";
  const incomplete = state?.status === "onboarding_incomplete";

  return (
    <section aria-label="Connect your Stripe account (BYO)" className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
      <h3 className="text-base font-semibold">Connect Stripe — Get Paid Directly</h3>
      <p className="mt-1 text-xs text-slate-600">
        {props.profileLabel}. Your clients pay you directly through your own Stripe account. NIPTEI never holds your money and takes no
        cut of your fees. Stripe hosts the onboarding — the portal never sees your ID, bank details, or tax information.
      </p>
      {signedIn === false && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          Sign in to connect your Stripe account — your connection is keyed to your signed-in account, never to a pasted id.
        </p>
      )}
      {signedIn === true && (
        <>
          <p className="mt-3 text-sm font-bold">
            Stripe{" "}
            <span className={connected ? "text-green-700" : incomplete ? "text-amber-700" : "text-amber-700"}>
              {connected ? "● CONNECTED" : incomplete ? "◐ ONBOARDING INCOMPLETE" : "○ NOT CONNECTED"}
            </span>
            {state?.stripeAccountIdMasked && (
              <span className="ml-2 font-mono text-xs font-normal">{state.stripeAccountIdMasked}</span>
            )}
          </p>
          {state && (
            <ul className="mt-2 space-y-0.5 text-xs text-slate-700">
              <li>Charges enabled: {state.chargesEnabled ? "yes" : "no"}</li>
              <li>Payouts enabled: {state.payoutsEnabled ? "yes" : "no — payouts are not live until Stripe reports them enabled"}</li>
              <li>Details submitted: {state.detailsSubmitted ? "yes" : "no"}</li>
              {state.onboardedAt && <li>Connected since: {new Date(state.onboardedAt).toLocaleDateString()}</li>}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {!connected && (
              <button
                type="button"
                disabled={busy === "connect"}
                onClick={() => void connect()}
                className="rounded bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy === "connect" ? "Starting…" : incomplete ? "Continue Stripe onboarding" : "Connect your Stripe account"}
              </button>
            )}
            <button
              type="button"
              disabled={!token || busy === "status"}
              onClick={async () => {
                if (!token) return;
                setBusy("status");
                await loadStatus(token);
                setBusy(null);
              }}
              className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-50"
            >
              {busy === "status" ? "Checking…" : "Check status"}
            </button>
            {(connected || incomplete) && (
              <button
                type="button"
                disabled={busy === "disconnect"}
                onClick={() => void disconnect()}
                className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold disabled:opacity-50"
              >
                {busy === "disconnect" ? "Disconnecting…" : "Disconnect"}
              </button>
            )}
          </div>
          {(connected || incomplete) && (
            <p className="mt-2 text-xs text-slate-600">
              Disconnect removes the link from your portal profile only — your Stripe account itself is NOT deleted and stays open in
              Stripe.
            </p>
          )}
        </>
      )}
      {notice && <p role="status" className="mt-3 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">{notice}</p>}
    </section>
  );
}
