// MembershipCreditCard — membership state + service-credit rule
// (Dec 10, 2026 locks):
//   - Membership is $10/mo or $100/yr.
//   - Each paid month earns $10 of service credit toward services,
//     capped at $60.
//   - Member amenities: Notice Explainer and RFE Decoder included,
//     and one free 30-minute human call per quarter.
//
// DATA HONESTY:
//   - Membership / paid-access state is checked SERVER-SIDE via the
//     existing /api/access route (the same route
//     components/paywall/AccessStatus uses), with the signed-in
//     user's Supabase token. Only the API's `allowed` / `configured`
//     booleans are read here. The API's reason / unlockLabel text is
//     deliberately NOT rendered: it still carries a superseded price
//     label, and this card shows only the Dec 10 locked prices.
//   - /api/access does not return a plan name (monthly vs yearly)
//     or a service-credit balance, and no other API does either. So
//     no plan and NO balance number is ever shown: the credit rule
//     is explained and the balance slot honestly says it will
//     appear here once service credits are connected.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";

type State =
  | { kind: "checking" }
  | { kind: "no-session" }
  | { kind: "not-configured" }
  | { kind: "paid" }
  | { kind: "not-paid" };

export default function MembershipCreditCard() {
  const [state, setState] = useState<State>({ kind: "checking" });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setState({ kind: "not-configured" });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setState({ kind: "no-session" });
        return;
      }
      try {
        const res = await fetch("/api/access?surface=document_vault", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json().catch(() => ({}))) as {
          allowed?: boolean;
          configured?: boolean;
        };
        if (cancelled) return;
        if (res.status === 501 || body.configured === false) {
          setState({ kind: "not-configured" });
          return;
        }
        setState({ kind: body.allowed ? "paid" : "not-paid" });
      } catch {
        if (!cancelled) setState({ kind: "not-configured" });
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section
      aria-labelledby="membership-credit-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="membership-credit-heading" className="text-base font-semibold">
        Membership &amp; service credit
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Membership is <strong>$10/mo</strong> or <strong>$100/yr</strong>.
        Every paid month earns <strong>$10 of service credit</strong>{" "}
        toward services, up to a <strong>$60</strong> cap — your
        membership pays you back as you go.
      </p>

      <div className="mt-3">
        {state.kind === "checking" && (
          <p className="text-sm text-slate-600">
            Checking your membership status…
          </p>
        )}
        {state.kind === "no-session" && (
          <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Sign in to see your membership status.{" "}
            <Link href="/login" className="font-semibold text-blue-700 underline">
              Sign in →
            </Link>
          </p>
        )}
        {state.kind === "not-configured" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Membership records are not connected yet, so your
            membership status cannot be verified here. Nothing is
            claimed until they are connected.
          </p>
        )}
        {state.kind === "paid" && (
          <p className="rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
            ✓ Paid access is confirmed on your account (checked
            server-side). Your exact plan — monthly or yearly — is not
            returned by our records yet, so it is not guessed here.
          </p>
        )}
        {state.kind === "not-paid" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            No active membership or paid access was found on your
            account. You can still use every pay-per-service door —
            membership is never required to get help.
          </p>
        )}
      </div>

      <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <p className="font-medium">Service-credit balance</p>
        <p className="mt-1 text-slate-700">
          Your credit balance will appear here once service credits
          are connected to your account. The rule it will follow:
          $10 credit for each paid month, up to $60, usable toward
          services. No balance is shown until it comes from your real
          record — it is never estimated.
        </p>
      </div>

      <h3 className="mt-3 text-sm font-semibold">Members also get</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
        <li>Notice Explainer included ($39 per notice for non-members)</li>
        <li>RFE Decoder included ($39 for non-members)</li>
        <li>One free 30-minute human call per quarter</li>
      </ul>
    </section>
  );
}
