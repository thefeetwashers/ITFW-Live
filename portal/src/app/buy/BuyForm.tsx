// /buy — client purchase form (Dec 3, 2026).
//
// "use client": it reads the portal session (Supabase browser
// client) and POSTs the purchase to /api/fee-calculator-purchase
// with the session Bearer token. Prices and buyability come from
// the server page — this form never computes a price, never
// invents one, and never trusts a total from the URL.
//
// Flow: sign in first (or follow the sign-in link back here),
// pick speed / payment plan / filing method (nothing
// pre-selected except a speed/plan the client already chose in
// the cart — those are their own choices, shown as chosen and
// changeable), check the User Direction box, tap Buy on ONE
// service — or, when the cart has several buyable services, tap
// "Check out the whole cart at once" to pay for them all in one
// Stripe checkout (POST /api/storefront-checkout, one case per
// service). The API creates the case + invoices under the
// caller's own account and returns the Stripe Checkout URL;
// this page redirects the browser there. No payment is taken
// on this page and no fake confirmation is ever shown.
//
// Payment plans (founder, Dec 4, 2026 ~4:55 AM): Pay in Full or
// Pay in 3 ONLY. Monthly is NOT offered.
//
// Display totals (Dec 4, 2026): this form computes the DISPLAY
// total only — from the same locked tables the server charges
// from (intakeCalculator / bundles / serviceTiers — all pure and
// client-safe) — so the Buy button shows exactly what Stripe
// charges: prep price + speed fee, and the Pay-in-3 split from
// the same splitInvoices the server uses. The server re-derives
// everything and is the authority; the display must always agree
// with it (the smoke asserts the parity).
//
// Pay in 3 (founder decision, Dec 4, 2026 ~5:43 AM): Payment 1
// is charged now; Payments 2 and 3 are charged automatically, on
// the days the client picks on this page, to the same card (a
// Stripe Subscription Schedule created by the webhook —
// lib/payIn3Schedule.ts). If the card cannot be charged
// automatically, the client gets a payment link before the day.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { BuyPageItem } from "./page";
import BuyQuoteRequestForm from "./QuoteRequestForm";
import type { PaymentPlanType, SpeedId, TierId } from "@/lib/intakeCalculator";
import {
  CRIMINAL_DISPOSITION_PRICES,
  FAMILY_BUNDLE_ALL_FORMS,
  FAMILY_BUNDLE_PICKER_FORMS,
  priceBundleSelection,
  speedOption,
  validateInstallmentDates,
} from "@/lib/intakeCalculator";
import { FAMILY_ADJUSTMENT_BUNDLE } from "@/lib/bundles";
import { PAPER_TIER_MEANING, TIER_PICKER_HERO_LABEL, TIER_PICKER_LINE } from "@/lib/tierDescriptions";
import { splitInvoices } from "@/lib/stripe";
import { apiUrl, appPath } from "@/lib/apiPath";

interface BuyFormProps {
  items: BuyPageItem[];
  brand: string;
  providerSlug: string;
  initialSpeed: "" | SpeedId;
  initialPlan: "" | PaymentPlanType;
  officePhone: string;
}

const SPEED_OPTIONS: { id: SpeedId; label: string; note: string }[] = [
  { id: "standard", label: "Standard — 15 to 30 days", note: "$0 extra, included. Packet preparation time — NOT USCIS processing time." },
  { id: "rush", label: "Rush — 7 days", note: "+$199. Packet preparation time — NOT USCIS processing time." },
  { id: "express", label: "24-Hour Express — 24 hours", note: "+$399. Packet preparation time — NOT USCIS processing time." },
];

const PLAN_OPTIONS: { id: PaymentPlanType; label: string; note: string }[] = [
  { id: "full_upfront", label: "Pay in Full", note: "One payment now, no extra fee." },
  { id: "installments_3", label: "Pay in 3", note: "No extra fee. Work starts on your first payment." },
];

function formatDollars(dollars: number): string {
  return `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function BuyForm({
  items,
  brand,
  providerSlug,
  initialSpeed,
  initialPlan,
  officePhone,
}: BuyFormProps) {
  const [sessionChecked, setSessionChecked] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  // Fix 4 (Dec 4, 2026): the account role, so a signed-in
  // professional sees the honest note BEFORE the tap instead of a
  // 403 after it. Null until /api/me answers.
  const [accountRole, setAccountRole] = useState<string | null>(null);
  const [speed, setSpeed] = useState<"" | SpeedId>(initialSpeed);
  const [plan, setPlan] = useState<"" | PaymentPlanType>(initialPlan);
  const [filingMethod, setFilingMethod] = useState<"" | "online" | "paper">("");
  const [spouseMedical, setSpouseMedical] = useState(false);
  const [userDirection, setUserDirection] = useState(false);
  const [companionTier, setCompanionTier] = useState<"" | TierId>("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Fix 3 (Dec 4, 2026): the bundle tier the client picked on THIS
  // page (per bundle item key) — the URL tier is their earlier
  // choice, shown as chosen and changeable. The tier choice after
  // the bundle (founder, Dec 4 ~6:00 AM): all three tiers side by
  // side, nothing pre-selected by us, Premium visually the
  // recommended one ("Best — we handle everything").
  const [bundleTier, setBundleTier] = useState<Record<string, TierId>>({});
  // Fix 3: the family-bundle forms the client checked off (per
  // bundle item key). Absent = the COMPLETE bundle — all 7 forms
  // (Dec 10, 2026 buy-total fix): a bundle item arrives as the
  // whole bundle the client picked on the homepage / Fee
  // Calculator, so the starting selection is all 7 and the button
  // total is the locked bundle price. (Dec 4, 2026 had defaulted
  // to the 5 primary forms, which silently priced a complete
  // bundle as a 5-of-7 subset — $1,874 Standard instead of the
  // $1,799 the cart showed.) The client takes a form OUT by
  // unticking it or answering No to its question below; only
  // then is the selection a true subset, priced form-by-form.
  const [bundleForms, setBundleForms] = useState<Record<string, string[]>>({});
  // Fix 3 refinement (Dec 4, 2026 ~6:20 AM — founder, refined
  // ~7:00 AM): optional services are decided ONLY through
  // questions. Travel: "Do you want a travel document (I-131)?"
  // Work permit: "Do you want a work permit (I-765)?" Dec 10,
  // 2026 buy-total fix: the forms start IN the bundle (it is the
  // complete bundle), so Yes keeps/returns the form and No takes
  // it out; unanswered keeps it in. Criminal record: "Do you have a criminal record
  // or criminal history?" — Yes shows the additional Criminal
  // Disposition fees plainly. All start unanswered (nothing is
  // pre-selected). I-693 needs no question — it is already
  // included in the family bundle, no extra fee.
  const [travelAnswer, setTravelAnswer] = useState<Record<string, "" | "yes" | "no">>({});
  // I-765 work permit (Dec 4, 2026 ~7:00 AM): the same pattern
  // as travel — a Yes/No question, never a pre-ticked box.
  const [workPermitAnswer, setWorkPermitAnswer] = useState<Record<string, "" | "yes" | "no">>({});
  const [criminalAnswer, setCriminalAnswer] = useState<Record<string, "" | "yes" | "no">>({});
  // Fix 2 (Dec 4, 2026): the days the client picked for Pay-in-3
  // instalments 2 and 3. Defaults: 30 and 60 days after today.
  const [installmentDate2, setInstallmentDate2] = useState<string>(() =>
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [installmentDate3, setInstallmentDate3] = useState<string>(() =>
    new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      if (!supabase) {
        setSessionChecked(true);
        return;
      }
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!cancelled) {
        setAccessToken(token);
        setAccountEmail(data.session?.user?.email ?? null);
      }
      // Account id for the quote request (links the quote to the
      // signed-in account). Best-effort only — the quote form
      // works without it, and the purchase never uses it (the
      // purchase route resolves the caller from the token itself).
      if (token) {
        try {
          const res = await fetch(apiUrl("/api/me"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          const body = (await res.json()) as { accountId?: string; role?: string };
          if (!cancelled && res.ok && body.accountId) setAccountId(body.accountId);
          // Fix 4: the role decides the button — a professional
          // sees the honest note before the tap, never a 403 after.
          if (!cancelled && res.ok && body.role) setAccountRole(body.role);
        } catch {
          // No account id — the quote is still saved, just unlinked.
        }
      }
      if (!cancelled) setSessionChecked(true);
    })();
  return () => {
      cancelled = true;
    };
  }, []);

  const buyableItems = items.filter((i) => i.buyable);
  const otherItems = items.filter((i) => !i.buyable);
  const hasAsylum = buyableItems.some((i) => i.form === "I-589");
  const returnTo =
    typeof window === "undefined"
      ? "/buy"
      : `${window.location.pathname}${window.location.search}`;
  const directionName = brand === "Your practice" ? "my preparer" : brand;

  // --- Fix 4 state -------------------------------------------------
  const signedOut = sessionChecked && !accessToken;
  // A signed-in account whose role is not "client" cannot buy a
  // client service here (the routes 403 it). The note is shown
  // before the tap; the buttons are disabled.
  const isProfessional =
    !!accessToken && !!accountRole && accountRole !== "client";

  // --- Fix 3 helpers: bundle tier + form picker -------------------
  const effectiveTier = (item: BuyPageItem): TierId | null => {
    // BuyPageItem.tier is a string from the URL — validate it
    // (the server page already did, this is the client-side
    // guard; an unknown tier means "no tier", never a guess).
    const raw = item.kind === "bundle" ? bundleTier[item.key] ?? item.tier : item.tier;
    return raw === "basic" || raw === "standard" || raw === "premium" ? raw : null;
  };

  const selectedFormsFor = (item: BuyPageItem): string[] => {
    if (item.kind !== "bundle") return [];
    // The starting selection is the COMPLETE bundle — all 7
    // forms (Dec 10, 2026 buy-total fix; see the bundleForms
    // state note). The work-permit / travel questions now work
    // in both directions: Yes keeps (or puts back) I-765 /
    // I-131; No takes the form OUT, which makes the selection a
    // true subset priced form-by-form. Unanswered = the form
    // stays in, because the bundle the client bought includes it.
    const base = bundleForms[item.key] ?? FAMILY_BUNDLE_ALL_FORMS;
    let selected = [...base];
    if (workPermitAnswer[item.key] === "yes" && !selected.includes("I-765"))
      selected = [...selected, "I-765"];
    if (workPermitAnswer[item.key] === "no")
      selected = selected.filter((c) => c !== "I-765");
    if (travelAnswer[item.key] === "yes" && !selected.includes("I-131"))
      selected = [...selected, "I-131"];
    if (travelAnswer[item.key] === "no")
      selected = selected.filter((c) => c !== "I-131");
    // Keep the bundle's own order (I-130 … I-693) so the case
    // forms and the completion check read in filing order.
    return FAMILY_BUNDLE_PICKER_FORMS.map((f) => f.code).filter((code) =>
      selected.includes(code)
    );
  };

  const toggleBundleForm = (key: string, code: string) => {
    setBundleForms((prev) => {
      const current = prev[key] ?? FAMILY_BUNDLE_ALL_FORMS;
      const next = current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code];
      // Never allow an empty selection — the buy needs at least
      // one form. (The server also rejects an empty subset.)
      if (next.length === 0) return prev;
      return { ...prev, [key]: next };
    });
  };

  // --- Fix 1: display totals -------------------------------------
  // The total the client will actually pay for ONE item: the
  // locked prep price (bundle price, or the per-form sum when the
  // client picked a subset) + the locked speed fee. DISPLAY ONLY —
  // the server re-derives the charge from the same tables; the
  // two must always agree (the smoke asserts the parity).
  const speedFeeCents = speed ? speedOption(speed).feeCents : 0;
  const itemTotalCents = (item: BuyPageItem): number | null => {
    if (item.kind === "bundle") {
      const tier = effectiveTier(item);
      if (!tier) return null;
      return (
        priceBundleSelection(selectedFormsFor(item), tier).tierTotalCents +
        speedFeeCents
      );
    }
    if (item.prepPriceDollars === null) return null;
    return Math.round(item.prepPriceDollars * 100) + speedFeeCents;
  };

  // The bundle title follows the tier the client picked on this
  // page — the server-rendered title is the URL tier, which goes
  // stale the moment they switch.
  const displayTitle = (item: BuyPageItem): string => {
    if (item.kind !== "bundle") return item.title;
    const tier = effectiveTier(item);
    const label = tier
      ? tier.charAt(0).toUpperCase() + tier.slice(1)
      : "";
    return `Family Adjustment Bundle — ${label}`;
  };

  const cartTotalCents = buyableItems.reduce(
    (sum, i) => sum + (itemTotalCents(i) ?? 0),
    0
  );

  // --- Fix 2: the days the client picked for instalments 2–3 -----
  const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const installmentDatesValidation =
    plan === "installments_3"
      ? validateInstallmentDates([installmentDate2, installmentDate3])
      : { ok: true as const, dates: null as [string, string] | null };
  const chosenInstallmentDates: [string, string] | null =
    installmentDatesValidation.ok ? installmentDatesValidation.dates : null;

  const goToLogin = () => {
    window.location.assign(
      appPath(`/login?returnTo=${encodeURIComponent(returnTo)}`)
    );
  };

  async function buy(item: BuyPageItem) {
    setError(null);
    if (!sessionChecked) {
      setError("Checking your sign-in — try again in a moment.");
      return;
    }
    if (!accessToken) {
      setError("Sign in first — your case and invoices are added to your account, so we need to know whose account it is.");
      return;
    }
    // Fix 4: defense-in-depth — the button already shows the note
    // and cannot be tapped for a professional, but a tap that gets
    // here anyway must not reach the route.
    if (isProfessional) {
      setError("This checkout is for a client buying a service for their own account. Professionals buy nothing here — your own services are listed from your dashboard.");
      return;
    }
    if (!speed) {
      setError("Pick a speed first — Standard, Rush, or 24-Hour Express. Nothing is pre-selected.");
      return;
    }
    if (!plan) {
      setError("Pick how you want to pay first — Pay in Full or Pay in 3. Nothing is pre-selected.");
      return;
    }
    if (!filingMethod) {
      setError("Pick how you want to file first — online or on paper.");
      return;
    }
    if (item.form === "I-821" && !companionTier) {
      setError("TPS includes a work permit (Form I-765) — choose its tier too before paying.");
      return;
    }
    if (!userDirection) {
      setError("To continue, check the box that says you direct us to prepare your forms.");
      return;
    }
    // Fix 2: the chosen days must be valid before anything is
    // created — the route re-validates, this is the early message.
    if (plan === "installments_3" && !installmentDatesValidation.ok) {
      setError(installmentDatesValidation.error);
      return;
    }
    const tier = effectiveTier(item);
    if (!item.form || !tier) {
      setError("That service is missing its form or tier — pick it again on the Fee Calculator.");
      return;
    }
    setBusyKey(item.key);
    try {
      const res = await fetch(apiUrl("/api/fee-calculator-purchase"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          items: [{ kind: item.kind, form: item.form, tier }],
          companionTier: item.form === "I-821" ? companionTier : null,
          speed,
          paymentPlan: plan,
          filingMethod,
          providerSlug,
          spouseMedicalFlag: spouseMedical,
          userDirection: "yes",
          // Fix 3: the forms the client checked off (bundle only —
          // the route re-validates the subset and prices it
          // form-by-form; absent = the whole bundle).
          bundleSelectedForms:
            item.kind === "bundle" ? selectedFormsFor(item) : undefined,
          // Fix 2: the days the client picked for instalments 2
          // and 3 (Pay in 3 only — the route re-validates them).
          installmentDueDates:
            plan === "installments_3" ? chosenInstallmentDates : undefined,
        }),
      });
      const body = (await res.json()) as { error?: string; checkoutUrl?: string; caseId?: string };
      if (!res.ok || !body.checkoutUrl) {
        setError(
          body.error ??
            "The purchase could not be started. Nothing was charged — try again, or call/text us and we will help you pay."
        );
        return;
      }
      window.location.assign(body.checkoutUrl);
    } catch {
      setError("The purchase could not be started — check your connection and try again. Nothing was charged.");
    } finally {
      setBusyKey(null);
    }
  }

  /** Check out the whole cart at once (Dec 4, 2026): one Stripe
   *  checkout for every buyable service, one case per service.
   *  Pay in 3 applies to one service at a time, so a multi-service
   *  cart can only be Pay in Full — the storefront route enforces
   *  the same and fails closed. The client is signed in here, so
   *  the account step is satisfied by the Bearer token (the route
   *  fills the name from the account). */
  async function buyCart() {
    setError(null);
    if (!sessionChecked) {
      setError("Checking your sign-in — try again in a moment.");
      return;
    }
    if (!accessToken || !accountEmail) {
      setError("Sign in first — your cases and invoices are added to your account, so we need to know whose account it is.");
      return;
    }
    // Fix 4: defense-in-depth (see buy()).
    if (isProfessional) {
      setError("This checkout is for a client buying a service for their own account. Professionals buy nothing here — your own services are listed from your dashboard.");
      return;
    }
    if (!speed) {
      setError("Pick a speed first — Standard, Rush, or 24-Hour Express. Nothing is pre-selected.");
      return;
    }
    if (!plan) {
      setError("Pick how you want to pay first — Pay in Full or Pay in 3. Nothing is pre-selected.");
      return;
    }
    if (!filingMethod) {
      setError("Pick how you want to file first — online or on paper.");
      return;
    }
    if (plan === "installments_3") {
      setError("Pay in 3 applies to one service at a time — choose Pay in Full to check out the whole cart at once, or buy one service at a time.");
      return;
    }
    if (buyableItems.some((i) => i.form === "I-821") && !companionTier) {
      setError("TPS includes a work permit (Form I-765) — choose its tier too before paying.");
      return;
    }
    if (!userDirection) {
      setError("To continue, check the box that says you direct us to prepare your forms.");
      return;
    }
    if (buyableItems.some((i) => !i.form || !effectiveTier(i))) {
      setError("A service in your cart is missing its form or tier — pick it again on the Fee Calculator.");
      return;
    }
    setBusyKey("cart");
    try {
      const res = await fetch(apiUrl("/api/storefront-checkout"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
  Authorization: ["Bearer", accessToken].join(" "),
        },
        body: JSON.stringify({
          providerSlug,
          items: buyableItems.map((i) => ({
            kind: i.kind,
            form: i.form,
            tier: effectiveTier(i),
            companionTier: i.form === "I-821" ? companionTier : null,
            // Fix 3: the forms the client checked off (bundle
            // items only — the route re-validates the subset).
            bundleSelectedForms:
              i.kind === "bundle" ? selectedFormsFor(i) : undefined,
          })),
          speed,
          paymentPlan: plan,
          filingMethod,
          clientEmail: accountEmail,
          spouseMedicalFlag: spouseMedical,
          userDirection: "yes",
        }),
      });
      const body = (await res.json()) as { error?: string; checkoutUrl?: string | null; leadId?: string };
      if (!res.ok || !body.checkoutUrl) {
        setError(
          body.error ??
            "The cart checkout could not be started. Nothing was charged — try again, or call/text us and we will help you pay."
        );
        return;
      }
      window.location.assign(body.checkoutUrl);
    } catch {
      setError("The cart checkout could not be started — check your connection and try again. Nothing was charged.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="mt-6 space-y-6">
      {/* Sign-in state — the purchase lands in the caller's own account. */}
      {!sessionChecked ? (
        <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Checking your sign-in…
        </p>
      ) : accessToken ? (
        // Fix 4: a professional sees the honest note BEFORE the tap
        // — the buy buttons below are disabled for them, so the
        // tap never fails with a 403.
        isProfessional ? (
          <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p>
              Signed in as <strong>{accountEmail ?? "your account"}</strong> — a{" "}
              {accountRole} account.
            </p>
            <p className="mt-1 font-semibold">
              This checkout is for a client buying a service for their own account. Professionals
              buy nothing here — your own services are listed from your dashboard, and you cannot
              buy a client service with this account.
            </p>
          </div>
        ) : (
          <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            Signed in as <strong>{accountEmail ?? "your account"}</strong> — this case and its
            invoices will be added to your account.
          </p>
        )
      ) : (
        <div className="rounded border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900">
          <p className="font-semibold">Sign in to buy</p>
          <p className="mt-1">
            Your case and invoices are added to your account, so sign in first — or create an
            account, then come back to this page (your selection is in this page’s address).
          </p>
          <p className="mt-3 flex flex-wrap gap-2">
            <a
              className="rounded bg-slate-900 px-4 py-2 font-semibold text-white"
              href={appPath(`/login?returnTo=${encodeURIComponent(returnTo)}`)}
            >
              Sign in
            </a>
            <a
              className="rounded border border-slate-400 bg-white px-4 py-2 font-semibold text-slate-800"
              href={appPath("/register")}
            >
              Create an account
            </a>
          </p>
        </div>
      )}

      {/* Your choices — shared by every service on this page. */}
      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="text-base font-bold text-slate-900">Your choices — for the service you buy</h2>
        <p className="mt-1 text-xs text-slate-500">
          Nothing is pre-selected except a speed or payment plan you already chose in the cart —
          those are your own choices, shown as chosen and changeable here.
        </p>

        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-slate-900">How fast do you need the packet prepared?</legend>
          <div className="mt-2 space-y-2">
            {SPEED_OPTIONS.map((o) => (
              <label key={o.id} className="flex cursor-pointer items-start gap-2 text-sm text-slate-800">
                <input
                  type="radio"
                  name="buySpeed"
                  value={o.id}
                  checked={speed === o.id}
                  onChange={() => setSpeed(o.id)}
                  className="mt-0.5"
                />
                <span>
                  <strong>{o.label}</strong> — {o.note}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-slate-900">How do you want to pay the service fee?</legend>
          <p className="mt-1 text-xs text-slate-500">
            Every choice covers <strong>our service fee only</strong>. USCIS government fees are
            separate, are paid to USCIS at filing, and are never part of any payment plan.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            You pay our service fee <strong>by credit card on Stripe&apos;s secure checkout</strong>.
            USCIS government fees are paid to USCIS with Form G-1450 (card) or G-1650 (bank) —
            those forms are for USCIS fees only, never for our service fee.
          </p>
          <div className="mt-2 space-y-2">
            {PLAN_OPTIONS.map((o) => (
              <label
                key={o.id}
                className="flex cursor-pointer items-start gap-2 text-sm text-slate-800"
              >
                <input
                  type="radio"
                  name="buyPlan"
                  value={o.id}
                  checked={plan === o.id}
                  onChange={() => setPlan(o.id)}
                  className="mt-0.5"
                />
                <span>
                  <strong>{o.label}</strong> — {o.note}
                </span>
              </label>
            ))}
          </div>
          {plan === "installments_3" && (
            <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
              Missed-payment rule — read this before you pay: If you miss a payment, 50% is added
              to the total amount. For example, a $999 service becomes $1,498.50.
            </p>
          )}
          {/* Fix 2 (Dec 4, 2026): the days the client picks for
              instalments 2 and 3. Payment 1 is charged now, on
              Stripe's secure checkout; payments 2 and 3 are
              charged automatically to the same card, on the days
              below. If the card cannot be charged automatically,
              we email a payment link before the day. The schedule
              is shown again on the success page, the case page,
              and the paid email. */}
          {plan === "installments_3" && (
            <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
              <p className="text-sm font-semibold text-slate-900">
                Pick the days for payments 2 and 3
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Payment 1 is charged now. Payments 2 and 3 are charged automatically to the same
                card, on the days you pick — each must be a real date after today, the second
                after the first, and both within a year (and before your case is filed).
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Drafting begins after Payment 1 clears. Your final packet is released for mailing
                once the balance is paid — you can pay the rest early from your case page any
                time, and we will remind you by email 3 days before each charge.
              </p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-sm text-slate-800">
                  Payment 2 — date
                  <input
                    type="date"
                    value={installmentDate2}
                    min={tomorrowStr}
                    onChange={(e) => setInstallmentDate2(e.target.value)}
                    className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1"
                  />
                </label>
                <label className="text-sm text-slate-800">
                  Payment 3 — date
                  <input
                    type="date"
                    value={installmentDate3}
                    min={tomorrowStr}
                    onChange={(e) => setInstallmentDate3(e.target.value)}
                    className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1"
                  />
                </label>
              </div>
              {!installmentDatesValidation.ok && (
                <p className="mt-2 text-sm font-semibold text-red-900">
                  {installmentDatesValidation.error}
                </p>
              )}
            </div>
          )}
        </fieldset>

        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-slate-900">How do you want to file?</legend>
          <div className="mt-2 space-y-2">
            <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-800">
              <input
                type="radio"
                name="buyMethod"
                value="online"
                checked={filingMethod === "online"}
                onChange={() => setFilingMethod("online")}
                className="mt-0.5"
              />
              <span>
                <strong>Online</strong> — filed on USCIS online, where the form allows it.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-800">
              <input
                type="radio"
                name="buyMethod"
                value="paper"
                checked={filingMethod === "paper"}
                onChange={() => setFilingMethod("paper")}
                className="mt-0.5"
              />
              <span>
                <strong>On paper</strong> — mailed to USCIS. Some forms (for example I-751) are paper only.
              </span>
            </label>
          </div>
        </fieldset>

        {/* Paper filing — what each tier means (Dec 4, 2026 ~7:00
            AM): the same words as the storefront paper box, from
            the shared PAPER_TIER_MEANING. "We file" is the ONLINE
            path — on paper, Standard mails nothing: the client
            mails it with the preparer's instructions; Premium
            mails it for them. */}
        {filingMethod === "paper" && (
          <div className="mt-3 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
            <p className="font-semibold">
              If your form must be mailed (paper filing), here&apos;s what each tier means:
            </p>
            <p className="mt-1">You sign the form online once your preparer completes it.</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>{PAPER_TIER_MEANING.basic}</li>
              <li>{PAPER_TIER_MEANING.standard}</li>
              <li>{PAPER_TIER_MEANING.premium}</li>
            </ul>
          </div>
        )}

        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={spouseMedical}
            onChange={(e) => setSpouseMedical(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            My spouse — or the person I am filing for — is in medical care or living with a
            disability. (We add the medical records and doctor’s letter to your document checklist.)
          </span>
        </label>

        <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
          Our service fee is non-refundable. You will see this again before you pay on Stripe.
        </p>

        <label className="mt-4 flex cursor-pointer items-start gap-2 rounded border-2 border-slate-900 p-3 text-sm text-slate-900">
          <input
            type="checkbox"
            checked={userDirection}
            onChange={(e) => setUserDirection(e.target.checked)}
            className="mt-0.5 h-6 w-6 flex-none"
          />
          <span>
            I am asking {directionName} to prepare these forms for me. I understand {directionName}{" "}
            is not a law firm, does not give legal advice, and cannot guarantee approval.
          </span>
        </label>
      </section>

      {/* Services to buy — one case per service. */}
      <section>
        <h2 className="text-base font-bold text-slate-900">Services to buy — one case each</h2>
        {buyableItems.length > 1 && (
          <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm text-slate-700">
              You have {buyableItems.length} services in your cart. Pay for them all at once —
              one Stripe checkout, one case per service, no combined discount. Pay in 3 applies
              to one service at a time, so the whole cart is Pay in Full.
            </p>
            {/* Fix 1: the cart button shows the full cart total —
                prep + speed (the speed fee applies once per
                service) — exactly what Stripe charges. */}
            <p className="mt-2 text-sm text-slate-800">
              Cart total: <strong>{formatCents(cartTotalCents)}</strong>
              {speed && speed !== "standard" && (
                <>
                  {" "}— services {formatCents(cartTotalCents - speedFeeCents * buyableItems.length)} +{" "}
                  {speed === "rush" ? "Rush" : "24-Hour Express"}{" "}
                  {formatCents(speedFeeCents * buyableItems.length)} ({formatCents(speedFeeCents)} per
                  service)
                </>
              )}
              . This is exactly what Stripe charges.
            </p>
            {signedOut ? (
              <button
                type="button"
                onClick={goToLogin}
                className="mt-3 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900"
              >
                {`Sign in to buy — ${formatCents(cartTotalCents)}`}
              </button>
            ) : (
              <button
                type="button"
                disabled={busyKey !== null || isProfessional}
                onClick={buyCart}
                className="mt-3 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900 disabled:opacity-50"
              >
                {busyKey === "cart"
                  ? "Starting your checkout…"
                  : `Check out the whole cart at once — ${formatCents(cartTotalCents)}`}
              </button>
            )}
            <p className="mt-2 text-center text-xs text-slate-500">
              Or buy one service at a time with the buttons below.
            </p>
          </div>
        )}
        {buyableItems.length === 0 && (
          <p className="mt-2 text-sm text-slate-700">
            None of the items in your selection can be bought online yet — see “Also in your cart”
            below for what to do instead. Nothing was bought and nothing was charged.
          </p>
        )}
        <div className="mt-3 space-y-4">
          {buyableItems.map((item) => {
            const tier = effectiveTier(item);
            const totalCents = itemTotalCents(item);
            const selectedForms = selectedFormsFor(item);
            const isSubset =
              item.kind === "bundle" &&
              selectedForms.length < FAMILY_BUNDLE_PICKER_FORMS.length;
            const bundlePricing =
              item.kind === "bundle" && tier
                ? priceBundleSelection(selectedForms, tier)
                : null;
            const fullBundleCents =
              item.kind === "bundle" && tier
                ? FAMILY_ADJUSTMENT_BUNDLE.price[tier] * 100
                : null;
            // Fix 1: the Pay-in-3 split from the same splitInvoices
            // the server uses — the amounts must match the charge.
            const splits =
              plan === "installments_3" && totalCents !== null
                ? splitInvoices(totalCents, "installments_3")
                : null;
            // Fix 3: USCIS fees for the forms actually selected —
            // the page's gov-fee lines are the full-bundle lines;
            // each label starts with its form code.
            const govFeesShown =
              item.kind === "bundle"
                ? item.govFees.filter((g) =>
                    selectedForms.some((code) => g.label.startsWith(code))
                  )
                : item.govFees;
            const missingRequired = FAMILY_BUNDLE_PICKER_FORMS.filter(
              (f) => f.required && !selectedForms.includes(f.code)
            );
            // Dec 4, 2026: the bundle sells itself — the nudge
            // names HOW to get the bundle price. I-765 and I-131
            // have no checkbox (each comes only from its
            // question), so when a missing form is a question
            // form the nudge points at the question, not at a
            // tick box.
            const missingCodes = FAMILY_BUNDLE_PICKER_FORMS.map((f) => f.code).filter(
              (code) => !selectedForms.includes(code)
            );
            const missingQuestionCodes = missingCodes.filter(
              (code) => code === "I-131" || code === "I-765"
            );
            const missingBoxCodes = missingCodes.filter(
              (code) => code !== "I-131" && code !== "I-765"
            );
            const questionName = (code: string) =>
              code === "I-765" ? "the work-permit question" : "the travel question";
            const bundleNudge =
              missingBoxCodes.length === 0 && missingQuestionCodes.length === 1
                ? `Say Yes to ${questionName(missingQuestionCodes[0])} below and pay the bundle price instead.`
                : missingBoxCodes.length === 0 && missingQuestionCodes.length === 2
                  ? "Say Yes to the work-permit question and the travel question below and pay the bundle price instead."
                  : missingQuestionCodes.length > 0
                    ? `Tick the missing forms above — and say Yes to ${missingQuestionCodes.map(questionName).join(" and ")} for ${missingQuestionCodes.join(" and ")} — and pay the bundle price instead.`
                    : "Tick the missing forms above and pay the bundle price instead.";
            return (
            <article key={item.key} className="rounded border border-slate-200 bg-white p-4">
              <h3 className="text-base font-bold text-slate-900">{displayTitle(item)}</h3>
              {/* Fix 1: the button total is this total — prep +
                  speed, exactly what Stripe charges. The breakdown
                  is right here, and the Pay-in-3 split below it. */}
              <p className="mt-1 text-sm text-slate-800">
                Our fee:{" "}
                <strong>
                  {totalCents !== null ? formatCents(totalCents) : "To be confirmed"}
                </strong>
                {speed && speed !== "standard" && totalCents !== null && (
                  <>
                    {" "}— service {formatCents(totalCents - speedFeeCents)} +{" "}
                    {speed === "rush" ? "Rush" : "24-Hour Express"} {formatCents(speedFeeCents)}
                  </>
                )}
                {" · "}Pay in 3 available — no extra fee.
              </p>
              {bundlePricing && fullBundleCents !== null && (
                <p className="mt-1 text-sm text-slate-800">
                  {bundlePricing.isFullBundle ? (
                    <>
                      All 7 forms — the bundle price{" "}
                      <strong>{formatCents(fullBundleCents)}</strong> (form by form{" "}
                      {formatCents(bundlePricing.formByFormCents)} — you save{" "}
                      <strong>
                        {formatCents(bundlePricing.formByFormCents - fullBundleCents)}
                      </strong>
                      ).
                    </>
                  ) : (
                    <>
                      {selectedForms.length} of 7 forms —{" "}
                      <strong>{formatCents(bundlePricing.tierTotalCents)}</strong> form by form.
                      The full bundle (all 7 forms) is{" "}
                      <strong>{formatCents(fullBundleCents)}</strong>
                      {bundlePricing.tierTotalCents > fullBundleCents
                        ? ` — ${formatCents(bundlePricing.tierTotalCents - fullBundleCents)} less than these ${selectedForms.length} alone. ${bundleNudge}`
                        : "."}
                    </>
                  )}
                </p>
              )}
              {splits && (
                <p className="mt-1 text-sm text-slate-800">
                  Pay in 3: <strong>{formatCents(splits[0].amountCents)} now</strong>, then{" "}
                  {formatCents(splits[1].amountCents)} on {installmentDate2} and{" "}
                  {formatCents(splits[2].amountCents)} on {installmentDate3} — charged
                  automatically to the same card. No extra fee.
                </p>
              )}
              {/* Fix 3 — tier choice after the bundle (founder,
                  Dec 4 ~6:00 AM): keep all three tiers, side by
                  side, with who does what. Nothing is pre-selected
                  by us — the tier shown is the one the client
                  already picked; tap another to change it, and the
                  price updates everywhere on this page. Premium is
                  the hero: "Best — we handle everything". */}
              {item.kind === "bundle" && (
                <fieldset className="mt-3">
                  <legend className="text-sm font-semibold text-slate-900">
                    Choose how much help you want — all three tiers, one bundle
                  </legend>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(["basic", "standard", "premium"] as TierId[]).map((t) => {
                      const price = FAMILY_ADJUSTMENT_BUNDLE.price[t];
                      const isCurrent = tier === t;
                      const isHero = t === "premium";
                      return (
                        <label
                          key={t}
                          className={`cursor-pointer rounded border-2 p-3 text-sm ${
                            isCurrent
                              ? "border-slate-900 bg-slate-50"
                              : "border-slate-300 bg-white"
                          } ${isHero ? "ring-2 ring-amber-500" : ""}`}
                        >
                          <input
                            type="radio"
                            name={`bundleTier-${item.key}`}
                            value={t}
                            checked={isCurrent}
                            onChange={() => setBundleTier((prev) => ({ ...prev, [item.key]: t }))}
                            className="sr-only"
                          />
                          <span className="block font-bold text-slate-900">
                            {t === "basic" ? "Basic" : t === "standard" ? "Standard" : "Premium"} —{" "}
                            {formatDollars(price)}
                          </span>
                          {t === "standard" && (
                            <span className="mt-1 inline-block rounded bg-amber-500 px-2 py-0.5 text-xs font-bold text-slate-900">
                              Most Popular
                            </span>
                          )}
                          {isHero && (
                            <span className="mt-1 inline-block rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                              {TIER_PICKER_HERO_LABEL}
                            </span>
                          )}
                          <span className="mt-1 block text-slate-700">{TIER_PICKER_LINE[t]}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    The tier shown is the one you already picked — tap another to change it. The
                    price, the button total, and the Pay-in-3 split update right away.
                  </p>
                </fieldset>
              )}
              {/* Fix 3 — the bundle picker, from the cheatsheet.
                  Dec 10, 2026 buy-total fix: the picker starts
                  from the COMPLETE bundle (all 7 ticked/included)
                  because the item is the bundle itself; the client
                  takes forms out to build a subset. Unchecking a
                  required form does NOT drop it silently: the
                  warning shows, the bundle is marked incomplete,
                  and the price switches to the single-form prices. */}
              {item.kind === "bundle" && (
                <fieldset className="mt-3">
                  <legend className="text-sm font-semibold text-slate-900">
                    Choose the forms — everything for your case, one price, one case
                  </legend>
                  <p className="mt-1 text-xs text-slate-500">
                    All 7 forms start selected — that is the bundle you picked, and the price
                    stays the bundle price while all 7 are selected. Required forms are ticked —
                    the bundle cannot be filed without them. The work permit (I-765) and the
                    travel document (I-131) are included too; if you do not need one of them,
                    answer No to its question below and it comes out — some people do not need a
                    work permit, and some people do not want to travel. The medical exam (I-693)
                    is already included in the bundle, no extra question, no extra fee. Untick a
                    form or answer No, and the price switches to the single-form prices.
                  </p>
                  <div className="mt-2 space-y-2">
                    {/* I-765 and I-131 are NOT checkboxes (Dec 4,
                        2026): each appears only through its
                        question below. */}
                    {FAMILY_BUNDLE_PICKER_FORMS.filter(
                      (f) => f.code !== "I-131" && f.code !== "I-765"
                    ).map((f) => {
                      const checked = selectedForms.includes(f.code);
                      return (
                        <label
                          key={f.code}
                          className="flex cursor-pointer items-start gap-2 text-sm text-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBundleForm(item.key, f.code)}
                            className="mt-0.5"
                          />
                          <span>
                            <strong>
                              {f.code} — {f.label}
                            </strong>{" "}
                            {f.required ? "(Required)" : "(Optional)"} — {f.note}
                            {f.required && !checked && (
                              <span className="mt-1 block rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-900">
                                {f.code} is required for this bundle — without it the bundle is
                                incomplete and cannot be filed as a family adjustment case. The
                                price above is now the single-form prices, and your case will show
                                as incomplete until it is added.
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {missingRequired.length > 0 && (
                    <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                      This bundle is incomplete without{" "}
                      {missingRequired.map((f) => f.code).join(", ")} — it cannot be filed as a
                      family adjustment case until every required form is included.
                    </p>
                  )}
                  {/* Work-permit + travel + criminal questions
                      (Dec 4, 2026 — founder; Dec 10, 2026
                      buy-total fix): I-765 / I-131 are decided
                      ONLY through these questions — never as a
                      pre-ticked box. All start unanswered, which
                      keeps the form IN the bundle (the bundle
                      includes it); No takes it out, Yes keeps it
                      or puts it back. */}
                  <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-900">
                      Do you want a work permit (I-765)?
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Some people do not need a work permit while their green card is pending.
                      I-765 is part of your bundle — say Yes to keep it. If you do not need one,
                      say No — I-765 comes out, you do not pay for it on its own, and your price
                      switches to the single-form prices.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-4">
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`workPermit-${item.key}`}
                          value="yes"
                          checked={workPermitAnswer[item.key] === "yes"}
                          onChange={() =>
                            setWorkPermitAnswer((prev) => ({ ...prev, [item.key]: "yes" }))
                          }
                        />
                        Yes — keep I-765
                      </label>
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`workPermit-${item.key}`}
                          value="no"
                          checked={workPermitAnswer[item.key] === "no"}
                          onChange={() =>
                            setWorkPermitAnswer((prev) => ({ ...prev, [item.key]: "no" }))
                          }
                        />
                        No — I do not need a work permit
                      </label>
                    </div>
                    {workPermitAnswer[item.key] === "yes" && (
                      <p className="mt-2 text-sm font-semibold text-emerald-900">
                        I-765 — Work permit, category (c)(9) — included. All 7 forms selected
                        means the bundle price.
                      </p>
                    )}
                    {workPermitAnswer[item.key] === "no" && (
                      <p className="mt-2 text-sm text-slate-600">
                        I-765 is not selected — you do not pay for a work permit.
                      </p>
                    )}
                  </div>
                  <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-900">
                      Do you want a travel document (I-131)?
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Some people do not want to travel. I-131 is part of your bundle — say Yes
                      to keep it. If you do not need a travel document, say No — I-131 comes
                      out, you do not pay for it on its own, and your price switches to the
                      single-form prices.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-4">
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`travel-${item.key}`}
                          value="yes"
                          checked={travelAnswer[item.key] === "yes"}
                          onChange={() =>
                            setTravelAnswer((prev) => ({ ...prev, [item.key]: "yes" }))
                          }
                        />
                        Yes — keep I-131
                      </label>
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`travel-${item.key}`}
                          value="no"
                          checked={travelAnswer[item.key] === "no"}
                          onChange={() =>
                            setTravelAnswer((prev) => ({ ...prev, [item.key]: "no" }))
                          }
                        />
                        No — I do not want to travel
                      </label>
                    </div>
                    {travelAnswer[item.key] === "yes" && (
                      <p className="mt-2 text-sm font-semibold text-emerald-900">
                        I-131 — Travel document / Advance Parole — included. All 7 forms selected
                        means the bundle price.
                      </p>
                    )}
                    {travelAnswer[item.key] === "no" && (
                      <p className="mt-2 text-sm text-slate-600">
                        I-131 is not selected — you do not pay for a travel document.
                      </p>
                    )}
                  </div>
                  <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-900">
                      Do you have a criminal record or criminal history?
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      If you have a criminal record, additional fees apply for the disposition
                      documents your case needs. Answer honestly — the fee below is shown plainly
                      before you pay.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-4">
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`criminal-${item.key}`}
                          value="yes"
                          checked={criminalAnswer[item.key] === "yes"}
                          onChange={() =>
                            setCriminalAnswer((prev) => ({ ...prev, [item.key]: "yes" }))
                          }
                        />
                        Yes
                      </label>
                      <label className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`criminal-${item.key}`}
                          value="no"
                          checked={criminalAnswer[item.key] === "no"}
                          onChange={() =>
                            setCriminalAnswer((prev) => ({ ...prev, [item.key]: "no" }))
                          }
                        />
                        No
                      </label>
                    </div>
                    {criminalAnswer[item.key] === "yes" && (
                      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                        Additional fees apply — Criminal Disposition (Disposition Retrieval):{" "}
                        {CRIMINAL_DISPOSITION_PRICES.map(
                          (p) => `${p.label} ${formatCents(p.cents)}`
                        ).join(" · ")}
                        . The level depends on how complex the retrieval is. This is an
                        additional fee — it is NOT included in the total above, and it is charged
                        separately from this checkout. If you have a criminal record, tell your
                        preparer so the disposition documents are part of your case.
                      </p>
                    )}
                  </div>
                </fieldset>
              )}
              <div className="mt-2 text-sm text-slate-700">
                <p className="font-semibold">USCIS government fee — separate, paid to USCIS at filing:</p>
                {govFeesShown.length === 0 ? (
                  <p className="mt-1 text-xs">
                    To be confirmed — confirm the current fee at{" "}
                    <a className="text-blue-700 underline" href="https://www.uscis.gov/fees" target="_blank" rel="noopener">
                      uscis.gov/fees
                    </a>{" "}
                    before you pay.
                  </p>
                ) : (
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
                    {govFeesShown.map((g) => (
                      <li key={g.label}>
                        {g.label}:{" "}
                        {g.locked && g.amountCents !== null ? (
                          <strong>{formatCents(g.amountCents)}</strong>
                        ) : (
                          "to be confirmed — confirm at uscis.gov/fees"
                        )}
                      </li>
                    ))}
                    <li>
                      Paper-filing figures shown — online filing fees can differ. Confirm the current
                      fee at uscis.gov/fees before you pay.
                    </li>
                  </ul>
                )}
              </div>
              {item.form === "I-821" && (
                <fieldset className="mt-3">
                  <legend className="text-sm font-semibold text-slate-900">
                    TPS also includes a work permit (Form I-765) — choose its tier too:
                  </legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(["basic", "standard", "premium"] as TierId[]).map((t) => (
                      <label
                        key={t}
                        className={`cursor-pointer rounded border px-3 py-2 text-sm font-semibold ${
                          companionTier === t
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white text-slate-800"
                        }`}
                      >
                        <input
                          type="radio"
                          name="companionTier"
                          value={t}
                          checked={companionTier === t}
                          onChange={() => setCompanionTier(t)}
                          className="sr-only"
                        />
                        {t === "basic" ? "Basic" : t === "standard" ? "Standard" : "Premium"}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {/* Fix 1 + Fix 4: the button shows the full total
                  (prep + speed) — the exact amount Stripe charges.
                  Signed out it reads "Sign in to buy" and returns
                  here after sign-in (the selection is in the URL);
                  a professional never gets a tap-to-403 — the
                  button is disabled and the note above says why. */}
              {signedOut ? (
                <button
                  type="button"
                  onClick={goToLogin}
                  className="mt-4 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900"
                >
                  {`Sign in to buy — ${
                    totalCents !== null ? formatCents(totalCents) : "to be confirmed"
                  }`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyKey !== null || isProfessional}
                  onClick={() => buy(item)}
                  className="mt-4 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900 disabled:opacity-50"
                >
                  {busyKey === item.key
                    ? "Creating your case…"
                    : `Buy ${displayTitle(item)}${isSubset ? ` (${selectedForms.length} of 7 forms)` : ""} — ${
                        totalCents !== null ? formatCents(totalCents) : "to be confirmed"
                      }`}
                </button>
              )}
              <p className="mt-2 text-center text-xs text-slate-500">
                You pay by credit card on Stripe&apos;s secure checkout. We never see your card
                number. USCIS fees are separate — paid to USCIS with Form G-1450 or G-1650,
                never here.
              </p>
            </article>
            );
          })}
        </div>
      </section>

      {/* Also in the cart — not part of this checkout. Quoted forms
          get the email quote form here; buying a priced service and
          asking for a quote are separate — neither waits on the
          other, and a quoted form is never charged. */}
      {otherItems.length > 0 && (
        <section>
          <h2 className="text-base font-bold text-slate-900">Also in your cart — not part of this checkout</h2>
          {buyableItems.length > 0 &&
            otherItems.some((i) => i.kind === "quoted" && i.quotable) && (
              <p className="mt-2 text-sm text-slate-700">
                Your cart also has a form with no price. Buying the priced service above and
                asking for the quote below are separate — neither waits on the other, and you
                are never charged for a quoted form.
              </p>
            )}
          <div className="mt-3 space-y-3">
            {otherItems.map((item) => (
              <article key={item.key} className="rounded border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-sm text-slate-700">{item.note}</p>
              </article>
            ))}
          </div>
          {otherItems.some((i) => i.kind === "quoted" && i.quotable) && (
            <BuyQuoteRequestForm
              forms={otherItems
                .filter((i) => i.kind === "quoted" && i.quotable && i.form)
                .map((i) => i.form as string)}
              brand={brand}
              providerSlug={providerSlug}
              defaultEmail={accountEmail}
              accountId={accountId}
            />
          )}
        </section>
      )}

      {/* Always shown: attorney option, unlock rule, asylum warning. */}
      <section className="rounded border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="text-base font-bold text-slate-900">Prefer a lawyer — or want a second check?</h2>
        <p className="mt-2">
          A licensed attorney or DOJ-accredited nonprofit can take your case instead —{" "}
          <a className="font-semibold text-blue-700 underline" href={appPath("/professionals")}>
            find a verified professional
          </a>{" "}
          or see the official{" "}
          <a
            className="font-semibold text-blue-700 underline"
            href="https://www.justice.gov/eoir/recognition-accreditation-roster-reports"
            target="_blank"
            rel="noopener"
          >
            EOIR roster of DOJ-recognized organizations
          </a>
          . Review ($75 per form) and Review + Human Review ($199) are available on every form —
          add them from your case page after your case is created.
        </p>
        <p className="mt-2">
          You can always file your own forms — you can file it yourself: DIY is $25 per form
          ($99 for a DIY bundle), and we give you the checklist and the filing guide. One honest
          limit: if USCIS sends you an RFE, answering it is NOT included in self-service — RFE
          help is a separate service. A preparer gives clerical help only and never chooses your
          form or writes the legal argument. Form G-28 is for an
          attorney or DOJ-accredited representative only.
        </p>
        {hasAsylum && (
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 font-semibold text-amber-900">
            Asylum has a 1-year filing deadline — file within 1 year of your last arrival. An
            attorney or DOJ-accredited representative is recommended.
          </p>
        )}
        <p className="mt-2">
          After payment is confirmed, your case, invoices and checklist appear in your account. The
          bundle selection email is sent only after payment is confirmed. If you need help, text or
          call {officePhone}.
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
          {error}
        </p>
      )}
    </div>
  );
}
