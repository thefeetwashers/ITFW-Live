"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { STRIPE_ENV_VARS } from "@/lib/stripe";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";
import {
  FOUNDER_EXEMPTION_LABEL,
  isFounderExempt,
} from "@/lib/founderExemption";
import CheckoutButton from "@/components/CheckoutButton";
import type { RoleId } from "./RoleForms";
import { TRIAL_CARD_NOTICE } from "@/lib/trial";

import { apiUrl } from "@/lib/apiPath";
// Subscription Price for each paid role (locked Stripe Prices, Nov 24,
// 2026). Nonprofits pick Standard or Full in the form above — the
// register route returns the exact Price ID; this summary uses Standard
// as the starting point and the form's choice wins at checkout.
const ROLE_PRICE_KEY: Record<string, string> = {
  preparer: "subscription_preparer",
  attorney: "subscription_attorney",
  nonprofit: "subscription_doj_standard",
  student: "subscription_law_student",
};

interface PlanLine {
  label: string;
  amount: string;
}

// LOCKED tiers, shown verbatim. No per-lead or percentage fees anywhere.
const PLANS: Record<RoleId, { lines: PlanLine[]; dueToday: string; note: string }> = {
  client: {
    lines: [{ label: "Client plan", amount: "$0" }],
    dueToday: "$0",
    note: "Free — $0. No payment, no checkout. After email verification, go to the Client Portal.",
  },
  preparer: {
    lines: [
      { label: "Free profile claim", amount: "$0" },
      { label: "Back Office & directory listing", amount: "$49/mo" },
    ],
    dueToday: "$0 today — 30-day free trial",
    note: `30-day free trial, then $49/mo. ${TRIAL_CARD_NOTICE} One trial per professional account, ever. No per-lead or percentage fees.`,
  },
  attorney: {
    lines: [{ label: "Licensed Attorney plan", amount: "$99/mo" }],
    dueToday: "$0 today — 30-day free trial",
    note: `30-day free trial, then $99/mo. ${TRIAL_CARD_NOTICE} One trial per professional account, ever. $99/mo is triggered AFTER verification — your directory listing flips on only once an admin approves you. No per-lead or percentage fees.`,
  },
  nonprofit: {
    lines: [
      { label: "Standard (50% off)", amount: "$24.50/mo" },
      { label: "Full (50% off)", amount: "$49.50/mo" },
    ],
    dueToday: "$0 today — 30-day free trial",
    note: `30-day free trial, then DOJ tiers 50% off — Standard $24.50/mo or Full $49.50/mo. ${TRIAL_CARD_NOTICE} One trial per professional account, ever. Pick Standard or Full in the form above. Multi-staff seats are set with the admin after approval. No per-lead or percentage fees.`,
  },
  student: {
    lines: [{ label: "Law Student plan (supervised-only)", amount: "$35/mo" }],
    dueToday: "$0 today — 30-day free trial",
    note: `30-day free trial, then $35/mo. ${TRIAL_CARD_NOTICE} One trial per professional account, ever. Supervised-only workspace: no solo cases, no legal advice, no G-28 signature, no representation. No per-lead or percentage fees.`,
  },
  teacher: {
    lines: [{ label: "Teacher / Clinic Director", amount: "No fee listed" }],
    dueToday: "—",
    note: "No subscription for this role in this build. Teachers confirm their law students.",
  },
  admin: {
    lines: [{ label: "Founder / Admin", amount: "Login only" }],
    dueToday: "—",
    note: "No self-registration and no checkout. Founder password is set by the founder, never in code.",
  },
};

// Live status copy (Dec 3, 2026 — Item 5 fix). The old text here
// hardcoded "STRIPE_SECRET_KEY is not set … so checkout returns 501"
// even though the portal Stripe keys were set Nov 28 — the page never
// checked. Both messages below are chosen from the LIVE status read
// (GET /api/checkout → { stripeConfigured }), never assumed.
const CHECKOUT_CONNECTED_MESSAGE =
  "Stripe checkout is connected — /api/checkout creates a Checkout Session with the locked Price IDs. " +
  "Your directory listing flips on only via the Stripe webhook, once the subscription is active or trialing AND verification is approved.";
const CHECKOUT_NOT_CONFIGURED_MESSAGE =
  "Stripe checkout is not connected right now — /api/checkout returns 501 because STRIPE_SECRET_KEY is not set in Vercel / .env.local, so nothing is charged. " +
  "Set STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, and STRIPE_WEBHOOK_SECRET in Vercel first — no keys are in this build. Your directory listing flips on only via the Stripe webhook, once the subscription is active or trialing AND verification is approved.";

export default function CheckoutSummary({
  role,
  formSubmitted,
  email,
  accountId,
}: {
  role: RoleId;
  formSubmitted: boolean;
  /** The registrant's email, when the form holds it. When it is the
   *  founder's email and the role is preparer, no $49/mo checkout
   *  is ever shown — the founder is exempt (server-side too:
   *  /api/register-role and /api/checkout refuse the charge). */
  email?: string;
  /** The new accounts.id returned by the register route (Dec 4,
   *  2026, 30-day trial). Passed to the trial CheckoutButton so
   *  /api/checkout can attribute the trial subscription to this
   *  account; the server verifies id + email before granting a
   *  trial. Never used for messaging, never logged. */
  accountId?: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  // Live Stripe status (GET /api/checkout → { stripeConfigured }).
  // null = still checking — the page claims neither state until the
  // read answers. The checkout button itself still reports the live
  // POST result if Stripe is not connected.
  const [stripeConfigured, setStripeConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(apiUrl("/api/checkout"));
        if (!res.ok) return;
        const data = (await res.json()) as { stripeConfigured?: unknown };
        if (!cancelled && typeof data.stripeConfigured === "boolean") {
          setStripeConfigured(data.stripeConfigured);
        }
      } catch {
        // Status check failed — leave as unknown; nothing is claimed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const plan = PLANS[role];
  const isPaid = role === "preparer" || role === "attorney" || role === "nonprofit" || role === "student";
  // FOUNDER EXEMPTION (Dec 3, 2026): the founder's own preparer
  // account never pays the $49/mo — no checkout button, ever.
  const founderExempt =
    role === "preparer" && Boolean(email) && isFounderExempt(undefined, email ?? null);

  return (
    <aside
      aria-label="Checkout summary"
      className="rounded-lg border border-slate-300 bg-slate-50 p-4"
    >
      <h3 className="text-base font-semibold text-slate-900">
        Checkout summary
      </h3>
      <dl className="mt-3 space-y-1 text-sm text-slate-700">
        {plan.lines.map((line) => (
          <div key={line.label} className="flex justify-between gap-2">
            <dt>{line.label}</dt>
            <dd className="font-semibold">{line.amount}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-2 border-t border-slate-300 pt-2 font-semibold text-slate-900">
          <dt>Due today</dt>
          <dd>{plan.dueToday}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-slate-600">{plan.note}</p>

      {role === "client" && formSubmitted && (
        <Link
          href="/portal"
          className="mt-4 inline-block rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Go to Client Portal →
        </Link>
      )}

      {isPaid && (
        <div className="mt-4 space-y-2">
          {founderExempt ? (
            <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
              {FOUNDER_EXEMPTION_LABEL}. No checkout is required — your
              listing activates once verification is approved.
            </p>
          ) : (
            (() => {
              const price = LOCKED_PRICE_BY_KEY[ROLE_PRICE_KEY[role] ?? ""];
              return price ? (
                <>
                  <CheckoutButton
                    priceId={price.priceId}
                    label={`Start 30-day free trial — then ${price.label} — secure Stripe checkout`}
                    disabled={!formSubmitted}
                    trial
                    accountId={accountId}
                    email={email}
                  />
                  <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    {TRIAL_CARD_NOTICE}
                  </p>
                </>
              ) : null;
            })()
          )}
          <button
            type="button"
            onClick={() =>
              setMessage(
                stripeConfigured === true
                  ? CHECKOUT_CONNECTED_MESSAGE
                  : stripeConfigured === false
                    ? CHECKOUT_NOT_CONFIGURED_MESSAGE
                    : "Stripe status is still being checked — the checkout button above reports the live result if Stripe is not connected."
              )
            }
            className="w-full rounded border border-slate-400 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            How checkout works
          </button>
          {!formSubmitted && (
            <p className="text-xs text-slate-500">
              Complete the registration form above first — checkout unlocks
              after you submit it (example only; nothing is charged).
            </p>
          )}
          {message && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {message}
            </p>
          )}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500">
        {stripeConfigured === true ? (
          <>
            Stripe checkout is connected — <code>/api/checkout</code>{" "}
            creates a Checkout Session with the locked Price IDs. No keys,
            no live charges in this build. Professionals also connect
            their own Stripe (BYO) — the platform never holds money or
            splits legal fees.
          </>
        ) : stripeConfigured === false ? (
          <>
            Stripe checkout is wired to <code>/api/checkout</code> with the
            locked Price IDs — it returns 501 until STRIPE_SECRET_KEY is set
            in Vercel / .env.local (env vars: {STRIPE_ENV_VARS.join(", ")}).
            No keys, no live charges in this build. Professionals also
            connect their own Stripe (BYO) — the platform never holds money
            or splits legal fees.
          </>
        ) : (
          <>
            Checking whether Stripe checkout is connected… (
            <code>/api/checkout</code>, locked Price IDs, env vars:{" "}
            {STRIPE_ENV_VARS.join(", ")}). No keys, no live charges in this
            build.
          </>
        )}
      </p>
    </aside>
  );
}
