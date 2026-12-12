// Shared Stripe Checkout button — client component.
//
// POSTs to /api/checkout with a LOCKED Price ID (or a list of locked
// Price IDs for Pay in Full). On success it redirects the browser to
// the Stripe Checkout URL. On 501 it shows the honest message:
// "Stripe checkout not connected yet — STRIPE_SECRET_KEY is not set."
// Nothing is charged by this button itself — Stripe Checkout collects
// the payment. Price IDs here are public identifiers, not secrets.
"use client";

import { useState } from "react";

import { apiUrl } from "@/lib/apiPath";
import ClientStateField, {
  stateBlocksPreparer,
} from "@/components/ClientStateField";
import {
  MISSING_STATE_MESSAGE,
  blockMessageForState,
  normalizeStateCode,
} from "@/lib/stateGate";
export default function CheckoutButton({
  priceId,
  priceKey,
  items,
  plan,
  email,
  accountId,
  caseId,
  formCode,
  trial,
  bundleSelection,
  expectedTotalCents,
  label,
  disabled,
  needsClientState,
}: {
  priceId?: string;
  /** Locked Price KEY (Dec 12, 2026): sent instead of a raw Price
   *  ID when the surface names the service, not the Stripe id —
   *  /api/checkout resolves it through the locked map. */
  priceKey?: string;
  items?: { priceId: string; quantity?: number }[];
  plan?: "full" | "installments_3";
  /** Bundle form selection (Dec 11, 2026): the bundle slug + the
   *  billable form codes the client ticked. Sent INSTEAD of a
   *  priceId — the server recomputes the total from the codes and
   *  rejects the checkout if expectedTotalCents disagrees. */
  bundleSelection?: { slug: string; forms: string[] };
  expectedTotalCents?: number;
  email?: string;
  accountId?: string;
  caseId?: string;
  /** DIY form code, when this checkout is a DIY unlock. Sent so
   *  /api/checkout can refuse a second charge when the unlock is
   *  already paid ("Already paid" — 409, nothing charged). */
  formCode?: string;
  /** 30-day free trial (Dec 4, 2026): start the professional
   *  subscription with trial_period_days = 30 and the card saved at
   *  checkout. One trial per account ever — enforced server-side. */
  trial?: boolean;
  label: string;
  disabled?: boolean;
  /** State geo-gate (Dec 12, 2026): true when this button sells
   *  a paid PREPARER service (bundle preparation) — renders the
   *  one state question, sends clientState with the checkout,
   *  and mirrors the server gate (Tier 3 routes to the
   *  attorney/DOJ door instead of checkout). Surfaces that sell
   *  open services (subscriptions, DIY) never set it. */
  needsClientState?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [clientState, setClientState] = useState("");

  const startCheckout = async () => {
    if (busy || disabled) return;
    if (needsClientState) {
      if (!normalizeStateCode(clientState)) {
        setMessage(MISSING_STATE_MESSAGE);
        return;
      }
      if (stateBlocksPreparer(clientState)) {
        setMessage(
          blockMessageForState(normalizeStateCode(clientState) ?? "")
        );
        return;
      }
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(apiUrl("/api/checkout"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceId, priceKey, items, plan, email, accountId, caseId, formCode, trial: trial === true, bundleSelection, expectedTotalCents, ...(clientState ? { clientState } : {}) }),
      });
      const data = (await res.json()) as { url?: string; error?: string; note?: string };
      if (!res.ok || !data.url) {
        setMessage(
          res.status === 501
            ? "Stripe checkout not connected yet — STRIPE_SECRET_KEY is not set in Vercel. Nothing was charged."
            : (data.error ?? `Checkout could not start (${res.status}). Nothing was charged.`)
        );
        setBusy(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setMessage("Could not reach the checkout route (network error). Nothing was charged.");
      setBusy(false);
    }
  };

  return (
    <div>
      {needsClientState && (
        <ClientStateField
          id="checkout-button"
          value={clientState}
          onChange={setClientState}
        />
      )}
      <button
        type="button"
        disabled={
          disabled ||
          busy ||
          (needsClientState === true && stateBlocksPreparer(clientState))
        }
        onClick={() => void startCheckout()}
        className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? "Starting secure checkout…" : label}
      </button>
      {message && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {message}
        </p>
      )}
    </div>
  );
}
