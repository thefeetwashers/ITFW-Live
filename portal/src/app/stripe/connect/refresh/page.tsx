// /stripe/connect/refresh — Stripe sends the professional back
// here when onboarding was not finished (expired link,
// closed tab, missing step).
//
// The ?account= value in the link is validated against the signed-in
// caller (GET /api/me): a link for a different account is refused
// and nothing about that account is shown. The professional can
// start onboarding again from here — POST /api/stripe/connect/create
// reuses their existing connected account and returns a fresh
// onboarding link. Nothing is created twice for the same
// professional.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { validateReturnAccount } from "@/lib/stripeConnectDefs";

import { apiUrl } from "@/lib/apiPath";
function backOfficeForRole(role: string | null): string {
  if (role === "attorney" || role === "nonprofit") return "/legal-back-office";
  if (role === "preparer") return "/preparer-dashboard";
  return "/portal";
}

export default function StripeConnectRefreshPage() {
  const [state, setState] = useState<"checking" | "ready" | "error">("checking");
  const [message, setMessage] = useState<string>("Checking your Stripe connection…");
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
        if (!cancelled) {
          setState("error");
          setMessage("Sign in first — this page needs your login to check whose Stripe onboarding was interrupted.");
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
      setState("ready");
      setMessage(
        "Your Stripe onboarding was not finished — the link expired or the tab was closed. Nothing was lost: your Stripe account is still there, and you can continue onboarding from here. Payouts are not live until Stripe reports them enabled."
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function continueOnboarding() {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/stripe/connect/create"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string; onboardingUrl?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Stripe onboarding could not be started.");
        return;
      }
      if (data.onboardingUrl) {
        window.open(data.onboardingUrl, "_blank", "noopener,noreferrer");
        setMessage("Stripe onboarding opened in a new tab. Finish it on Stripe's pages, then come back and press “Check status” in your back office.");
      }
    } catch {
      setMessage("Stripe onboarding could not be started — the route could not be reached. Nothing was created.");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-900">
      <h1 className="text-xl font-bold">Stripe onboarding — not finished yet</h1>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      {state === "ready" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void continueOnboarding()}
          className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Starting…" : "Continue Stripe onboarding"}
        </button>
      )}
      <p className="mt-6 text-sm">
        <Link href={backOfficeForRole(role)} className="font-semibold text-blue-700 underline">
          Back to your back office
        </Link>
      </p>
    </main>
  );
}
