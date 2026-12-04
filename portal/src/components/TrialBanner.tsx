// TrialBanner — the professional dashboard's trial notice (Dec 4, 2026).
//
// Mounted at the top of the preparer dashboard (PreparerDashboard)
// and inside DashboardTop (attorney / DOJ / law-student dashboards).
// It fetches GET /api/professional/trial-status with the signed-in
// session's Bearer token and renders NOTHING unless there is
// something the professional must act on:
//
//   - trialing: days remaining + trial end date + card last-4 (when
//     Stripe supplied it) + the amount and date of the first charge
//     + a two-step Cancel button. On day 21 / day 28 (9 / 2 days
//     left) the banner shows the exact reminder sentence.
//   - past_due: the trial ended but the first payment failed —
//     update the card, with a paid subscribe button (the trial is
//     already used; the server refuses a repeat trial with 409).
//   - free listing (trial used and no active subscription): the
//     free-listing notice + a paid subscribe button.
//   - never subscribed: a "Start your 30-day free trial" button
//     with the exact card notice (the server refuses a repeat trial
//     with 409 if one was ever used).
//   - active subscription or founder: renders nothing.
//
// The banner never blocks the dashboard: a failed fetch renders
// nothing. Cancel posts to /api/professional/cancel-trial and
// refetches — the banner then shows the free-listing state. Card
// last-4 is display-only; no card data is stored or logged.
"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import CheckoutButton from "@/components/CheckoutButton";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";
import {
  FREE_LISTING_NOTICE,
  TRIAL_CARD_NOTICE,
  trialReminderText,
} from "@/lib/trial";

// Subscription Price for each professional role (locked Stripe
// Prices). Nonprofits start on Standard here — the Full tier is
// chosen in the register form / with the admin after approval.
const ROLE_PRICE_KEY: Record<string, string> = {
  preparer: "subscription_preparer",
  attorney: "subscription_attorney",
  nonprofit: "subscription_doj_standard",
  law_student: "subscription_law_student",
  employer: "subscription_employer",
};

interface TrialStatusResponse {
  ok?: boolean;
  role?: string | null;
  accountId?: string | null;
  email?: string | null;
  founderExempt?: boolean;
  subscriptionStatus?: string;
  listingTier?: string;
  trialUsed?: boolean;
  trialEndsAt?: string | null;
  daysRemaining?: number | null;
  cardLast4?: string | null;
  nextChargeAmountCents?: number | null;
  nextChargeAt?: string | null;
  error?: string;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function TrialBanner() {
  const [status, setStatus] = useState<TrialStatusResponse | null>(null);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelNote, setCancelNote] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const supabase = getSupabase();
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!token) return;
      const res = await fetch(apiUrl("/api/professional/trial-status"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const body = (await res.json()) as TrialStatusResponse;
      if (body.ok) setStatus(body);
    } catch {
      // The banner never blocks the dashboard.
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const cancelTrial = useCallback(async () => {
    setCancelBusy(true);
    setCancelNote(null);
    try {
      const supabase = getSupabase();
      if (!supabase) {
        setCancelNote("Could not reach your session — sign in again and try once more.");
        return;
      }
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!token) {
        setCancelNote("Sign in again, then cancel your trial.");
        return;
      }
      const res = await fetch(apiUrl("/api/professional/cancel-trial"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        note?: string;
      };
      if (!res.ok || !body.ok) {
        setCancelNote(
          body.error ?? "The trial could not be cancelled — try again, or email nipteiapp@gmail.com."
        );
        return;
      }
      setCancelArmed(false);
      setCancelNote(body.note ?? "Trial cancelled — you will not be charged.");
      await fetchStatus();
    } catch {
      setCancelNote("The trial could not be cancelled — try again, or email nipteiapp@gmail.com.");
    } finally {
      setCancelBusy(false);
    }
  }, [fetchStatus]);

  if (!status) return null;
  if (status.founderExempt) return null;
  if (status.role === "client" || status.role === "teacher" || status.role === "admin") {
    return null;
  }
  const subscriptionStatus = status.subscriptionStatus ?? "none";
  if (subscriptionStatus === "active") return null;

  const priceKey = ROLE_PRICE_KEY[status.role ?? ""] ?? "";
  const price = LOCKED_PRICE_BY_KEY[priceKey];
  const accountId = status.accountId ?? undefined;
  const email = status.email ?? undefined;

  // --- Trialing -------------------------------------------------------
  if (subscriptionStatus === "trialing") {
    const days = status.daysRemaining ?? null;
    const ends = formatDate(status.trialEndsAt);
    return (
      <section
        aria-label="Free trial"
        className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold text-amber-900">
          Your free trial{days !== null ? ` — ${days} ${days === 1 ? "day" : "days"} left` : ""}
        </h2>
        <p className="mt-2 text-sm text-amber-900">
          {days !== null && (days === 9 || days === 2)
            ? trialReminderText(days)
            : days !== null
              ? `Your free trial ends in ${days} ${days === 1 ? "day" : "days"}${ends ? ` (${ends})` : ""}. Cancel anytime before then and you will not be charged.`
              : `Your free trial is running${ends ? ` and ends ${ends}` : ""}. Cancel anytime before then and you will not be charged.`}
        </p>
        {status.cardLast4 && (
          <p className="mt-1 text-sm text-amber-900">
            Card on file: •••• {status.cardLast4}
          </p>
        )}
        {status.nextChargeAmountCents !== null &&
          status.nextChargeAmountCents !== undefined &&
          status.nextChargeAt && (
            <p className="mt-1 text-sm text-amber-900">
              If you do not cancel, your card is charged $
              {(status.nextChargeAmountCents / 100).toFixed(2)} on{" "}
              {formatDate(status.nextChargeAt)}.
            </p>
          )}
        <p className="mt-1 text-xs font-medium text-amber-900">{TRIAL_CARD_NOTICE}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {cancelArmed ? (
            <>
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => void cancelTrial()}
                className="rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {cancelBusy ? "Cancelling…" : "Yes, cancel my trial — I will not be charged"}
              </button>
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => setCancelArmed(false)}
                className="rounded border border-slate-400 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Keep my trial
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setCancelArmed(true)}
              className="rounded border border-red-700 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              Cancel trial
            </button>
          )}
        </div>
        {cancelNote && (
          <p className="mt-2 rounded border border-amber-300 bg-white px-3 py-2 text-xs text-amber-900">
            {cancelNote}
          </p>
        )}
      </section>
    );
  }

  // --- Payment failed at trial end ------------------------------------
  if (subscriptionStatus === "past_due") {
    return (
      <section
        aria-label="Payment failed"
        className="rounded-lg border-2 border-red-400 bg-red-50 p-4 shadow-sm"
      >
        <h2 className="text-base font-semibold text-red-900">
          Your trial ended but the payment failed
        </h2>
        <p className="mt-2 text-sm text-red-900">
          Your card was not charged. Update your card below to subscribe
          again — until then you are on the free listing: your name, role,
          languages and service area stay visible, nothing else.
        </p>
        {price && (
          <div className="mt-3">
            <CheckoutButton
              priceId={price.priceId}
              plan="full"
              email={email}
              accountId={accountId}
              label={`Subscribe — ${price.label}`}
            />
          </div>
        )}
      </section>
    );
  }

  // --- Free listing / never subscribed --------------------------------
  const trialUsed = status.trialUsed === true;
  return (
    <section
      aria-label="Free listing"
      className="rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold text-amber-900">
        {trialUsed ? "Free listing" : "Start your 30-day free trial"}
      </h2>
      {trialUsed ? (
        <p className="mt-2 text-sm text-amber-900">{FREE_LISTING_NOTICE}</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-amber-900">
            Registration is free. Start a 30-day free trial to unlock the
            Back Office and your public listing — $0 today.
          </p>
          <p className="mt-1 text-xs font-medium text-amber-900">{TRIAL_CARD_NOTICE}</p>
        </>
      )}
      {price && (
        <div className="mt-3">
          {trialUsed ? (
            <CheckoutButton
              priceId={price.priceId}
              plan="full"
              email={email}
              accountId={accountId}
              label={`Subscribe — ${price.label}`}
            />
          ) : (
            <CheckoutButton
              priceId={price.priceId}
              plan="full"
              email={email}
              accountId={accountId}
              trial
              label={`Start 30-day free trial — then ${price.label}`}
            />
          )}
        </div>
      )}
      {cancelNote && (
        <p className="mt-2 rounded border border-amber-300 bg-white px-3 py-2 text-xs text-amber-900">
          {cancelNote}
        </p>
      )}
    </section>
  );
}
