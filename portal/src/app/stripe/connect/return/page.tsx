// /stripe/connect/return — Stripe sends the professional back here
// after Stripe-hosted onboarding.
//
// The ?account= value in the link is validated against the signed-in
// caller (GET /api/me): a link for a different account is refused
// and nothing about that account is shown. The live Stripe status
// is then read (GET /api/stripe/connect/status) — "CONNECTED" here
// means Stripe reports charges_enabled AND payouts_enabled, and
// payouts are never claimed live until Stripe says so.
//
// If onboarding is still incomplete, the page says so honestly and
// links back to the back office, where the professional can continue
// onboarding from the Connect Stripe panel.
//
// Dec 12, 2026: a signed-out visitor landing here (Stripe sent
// them, but their session is gone) is sent to /login with a
// returnTo back to THIS page — query string included — instead of
// being left on a bare "sign in first" message. Same treatment as
// the refresh page.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { validateReturnAccount } from "@/lib/stripeConnectDefs";

import { apiUrl, appPath } from "@/lib/apiPath";
type StatusBody = {
  ok?: boolean;
  status?: string;
  stripeAccountIdMasked?: string | null;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  error?: string;
};

function backOfficeForRole(role: string | null): string {
  if (role === "attorney" || role === "nonprofit") return "/legal-back-office";
  if (role === "preparer") return "/preparer-dashboard";
  return "/portal";
}

export default function StripeConnectReturnPage() {
  const [state, setState] = useState<"checking" | "redirecting" | "done" | "error">("checking");
  const [message, setMessage] = useState<string>("Checking your Stripe connection…");
  const [status, setStatus] = useState<StatusBody | null>(null);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const queryAccount = params.get("account");
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) {
          setState("error");
          setMessage("Stripe could not be checked — Supabase is not connected in this build. Sign in and open the Connect Stripe panel in your back office.");
        }
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        // Signed out: go sign in, then come straight back here —
        // the login page honours ?returnTo= for safe same-origin
        // paths, and this page's own path + query is one.
        if (!cancelled) {
          setState("redirecting");
          setMessage("Sending you to sign in — you will come straight back here to see your Stripe status.");
          const here = window.location.pathname + window.location.search;
          window.location.assign(appPath(`/login?returnTo=${encodeURIComponent(here)}`));
        }
        return;
      }
      let me: { ok?: boolean; accountId?: string; role?: string; error?: string } | null = null;
      try {
        const res = await fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${token}` } });
        me = (await res.json()) as { ok?: boolean; accountId?: string; role?: string; error?: string };
      } catch {
        if (!cancelled) {
          setState("error");
          setMessage("Your role could not be checked — the request failed. Open the Connect Stripe panel in your back office to check the status.");
        }
        return;
      }
      if (cancelled) return;
      if (!me?.ok || !me.accountId) {
        setState("error");
        setMessage(me?.error ?? "Your login could not be verified. Sign in again, then open the Connect Stripe panel in your back office.");
        return;
      }
      setRole(me.role ?? null);
      const validation = validateReturnAccount(me.accountId, queryAccount);
      if (!validation.ok) {
        setState("error");
        setMessage(validation.error);
        return;
      }
      let body: StatusBody | null = null;
      try {
        const res = await fetch(apiUrl("/api/stripe/connect/status"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        body = (await res.json()) as StatusBody;
      } catch {
        setState("error");
        setMessage("Stripe status could not be read — the route could not be reached. Open the Connect Stripe panel in your back office to check it.");
        return;
      }
      if (cancelled) return;
      if (!body?.ok) {
        setState("error");
        setMessage(body?.error ?? "Stripe status could not be read. Open the Connect Stripe panel in your back office to check it.");
        return;
      }
      setStatus(body);
      setState("done");
      setMessage(
        body.status === "connected"
          ? "Your Stripe account is connected — your clients pay you directly through it, and payouts are enabled. NIPTEI never holds your money and takes no cut of your fees."
          : "Stripe onboarding is not finished yet — Stripe still needs more from you. Your account is linked, but payouts are not live until Stripe reports them enabled. Continue from the Connect Stripe panel in your back office."
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-900">
      <h1 className="text-xl font-bold">Stripe onboarding</h1>
      <p className="mt-2 text-sm text-slate-600">
        {state === "checking" ? "Checking your Stripe connection…" : message}
      </p>
      {state === "done" && status && (
        <ul className="mt-4 space-y-1 rounded border border-slate-200 bg-white p-4 text-sm">
          <li>
            Status:{" "}
            <strong>
              {status.status === "connected" ? "● CONNECTED" : "◐ ONBOARDING INCOMPLETE"}
            </strong>
            {status.stripeAccountIdMasked && (
              <span className="ml-2 font-mono text-xs">{status.stripeAccountIdMasked}</span>
            )}
          </li>
          <li>Charges enabled: {status.chargesEnabled ? "yes" : "no"}</li>
          <li>Payouts enabled: {status.payoutsEnabled ? "yes" : "no"}</li>
          <li>Details submitted: {status.detailsSubmitted ? "yes" : "no"}</li>
        </ul>
      )}
      <p className="mt-6 text-sm">
        <Link href={backOfficeForRole(role)} className="font-semibold text-blue-700 underline">
          Back to your back office
        </Link>
      </p>
    </main>
  );
}
