// /stripe/connect/refresh — Stripe sends the professional back
// here when onboarding was not finished (expired link,
// closed tab, missing step).
//
// Dec 12, 2026 rework: Stripe used to send people to a URL built
// on the portal's vercel.app domain WITHOUT the /app base path,
// which 404'd (the base is now pinned to the canonical domain in
// lib/stripeConnect.ts). This page itself also dead-ended too
// often. Now:
//   * Signed out -> sent to /login with a returnTo back to THIS
//     page (query string included), so signing in lands them
//     right back here — never a 404, never a bare error.
//   * Signed in, link belongs to the caller -> the live Stripe
//     status is checked first (GET /api/stripe/connect/status).
//     Already connected -> the page says so, with the live flags.
//     Not finished -> a FRESH onboarding link is created
//     (POST /api/stripe/connect/create reuses their existing
//     connected account — nothing is created twice) and the
//     browser is sent straight back into Stripe onboarding. A
//     manual button + link stay on the page as the fallback if
//     the automatic send does not happen.
//   * Link belongs to a different account, or the ?account=
//     value is not an account id -> refused plainly
//     (validateReturnAccount), nothing about that account is
//     shown, and the door back to the back office stays on the
//     page — payment setup lives in its Connect Stripe panel.
"use client";

import { useEffect, useRef, useState } from "react";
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

export default function StripeConnectRefreshPage() {
  const [state, setState] = useState<"checking" | "redirecting" | "ready" | "connected" | "error">("checking");
  const [message, setMessage] = useState<string>("Checking your Stripe connection…");
  const [status, setStatus] = useState<StatusBody | null>(null);
  const [onboardingUrl, setOnboardingUrl] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoStartedRef = useRef(false);

  async function startOnboarding(accessToken: string): Promise<void> {
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/stripe/connect/create"), {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await res.json()) as { error?: string; onboardingUrl?: string };
      if (!res.ok || !data.onboardingUrl) {
        setState("ready");
        setMessage(
          data.error ??
            "Stripe onboarding could not be restarted. Nothing was created — try again, or open the Connect Stripe panel in your back office."
        );
        return;
      }
      // Straight back into Stripe-hosted onboarding, same tab.
      // The link + button stay rendered as the fallback if the
      // browser does not follow the redirect.
      setOnboardingUrl(data.onboardingUrl);
      setState("redirecting");
      setMessage("Sending you back to Stripe to finish onboarding…");
      window.location.assign(data.onboardingUrl);
    } catch {
      setState("ready");
      setMessage("Stripe onboarding could not be started — the route could not be reached. Nothing was created.");
    }
    setBusy(false);
  }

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
      const accessToken = data.session?.access_token;
      if (!accessToken) {
        // Signed out: go sign in, then come straight back here —
        // the login page honours ?returnTo= for safe same-origin
        // paths, and this page's own path + query is one.
        if (!cancelled) {
          setState("redirecting");
          setMessage("Sending you to sign in — you will come straight back here to continue Stripe onboarding.");
          const here = window.location.pathname + window.location.search;
          window.location.assign(appPath(`/login?returnTo=${encodeURIComponent(here)}`));
        }
        return;
      }
      let me: { ok?: boolean; accountId?: string; role?: string; error?: string } | null = null;
      try {
        const res = await fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${accessToken}` } });
        me = (await res.json()) as { ok?: boolean; accountId?: string; role?: string; error?: string };
      } catch {
        if (!cancelled) {
          setState("error");
          setMessage("Your role could not be checked — the request failed. Open the Connect Stripe panel in your back office to continue onboarding.");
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
      setToken(accessToken);
      if (autoStartedRef.current) return;
      autoStartedRef.current = true;
      // Already fully connected? Say so from the LIVE Stripe read
      // instead of minting another onboarding link.
      try {
        const res = await fetch(apiUrl("/api/stripe/connect/status"), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const body = (await res.json()) as StatusBody;
        if (!cancelled && body?.ok && body.status === "connected") {
          setStatus(body);
          setState("connected");
          setMessage(
            "Your Stripe account is already connected — Stripe reports charges and payouts enabled, so there is nothing left to finish. Your clients pay you directly through your own Stripe account; NIPTEI never holds your money."
          );
          return;
        }
      } catch {
        // Status unreadable — fall through and try the fresh link;
        // the create route re-checks live and answers honestly.
      }
      if (cancelled) return;
      setMessage(
        "Your Stripe onboarding was not finished — the link expired or the tab was closed. Nothing was lost: your Stripe account is still there. Sending you back to Stripe to finish…"
      );
      await startOnboarding(accessToken);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-900">
      <h1 className="text-xl font-bold">Stripe onboarding — not finished yet</h1>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      {state === "connected" && status && (
        <ul className="mt-4 space-y-1 rounded border border-slate-200 bg-white p-4 text-sm">
          <li>
            Status: <strong>● CONNECTED</strong>
            {status.stripeAccountIdMasked && (
              <span className="ml-2 font-mono text-xs">{status.stripeAccountIdMasked}</span>
            )}
          </li>
          <li>Charges enabled: {status.chargesEnabled ? "yes" : "no"}</li>
          <li>Payouts enabled: {status.payoutsEnabled ? "yes" : "no"}</li>
          <li>Details submitted: {status.detailsSubmitted ? "yes" : "no"}</li>
        </ul>
      )}
      {state === "ready" && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => token && void startOnboarding(token)}
          className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Starting…" : "Continue Stripe onboarding"}
        </button>
      )}
      {onboardingUrl && (
        <p className="mt-4 text-sm">
          <a href={onboardingUrl} className="font-semibold text-blue-700 underline">
            Continue to Stripe →
          </a>{" "}
          <span className="text-slate-600">(if Stripe did not open automatically)</span>
        </p>
      )}
      <p className="mt-6 text-sm">
        <Link href={backOfficeForRole(role)} className="font-semibold text-blue-700 underline">
          Back to your back office
        </Link>{" "}
        <span className="text-slate-600">— payment setup lives in the Connect Stripe panel there.</span>
      </p>
    </main>
  );
}
