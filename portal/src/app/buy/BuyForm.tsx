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
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { BuyPageItem } from "./page";
import BuyQuoteRequestForm from "./QuoteRequestForm";
import type { PaymentPlanType, SpeedId, TierId } from "@/lib/intakeCalculator";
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
  const [speed, setSpeed] = useState<"" | SpeedId>(initialSpeed);
  const [plan, setPlan] = useState<"" | PaymentPlanType>(initialPlan);
  const [filingMethod, setFilingMethod] = useState<"" | "online" | "paper">("");
  const [spouseMedical, setSpouseMedical] = useState(false);
  const [userDirection, setUserDirection] = useState(false);
  const [companionTier, setCompanionTier] = useState<"" | TierId>("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
          const body = (await res.json()) as { accountId?: string };
          if (!cancelled && res.ok && body.accountId) setAccountId(body.accountId);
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
    if (!item.form || !item.tier) {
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
          items: [{ kind: item.kind, form: item.form, tier: item.tier }],
          companionTier: item.form === "I-821" ? companionTier : null,
          speed,
          paymentPlan: plan,
          filingMethod,
          providerSlug,
          spouseMedicalFlag: spouseMedical,
          userDirection: "yes",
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
    if (buyableItems.some((i) => !i.form || !i.tier)) {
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
            tier: i.tier,
            companionTier: i.form === "I-821" ? companionTier : null,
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
        <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Signed in as <strong>{accountEmail ?? "your account"}</strong> — this case and its
          invoices will be added to your account.
        </p>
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
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={buyCart}
              className="mt-3 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900 disabled:opacity-50"
            >
              {busyKey === "cart" ? "Starting your checkout…" : "Check out the whole cart at once"}
            </button>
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
          {buyableItems.map((item) => (
            <article key={item.key} className="rounded border border-slate-200 bg-white p-4">
              <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
              <p className="mt-1 text-sm text-slate-800">
                Our fee:{" "}
                <strong>
                  {item.prepPriceDollars !== null ? formatDollars(item.prepPriceDollars) : "To be confirmed"}
                </strong>
                {" · "}Pay in 3 available — no extra fee. The exact split is shown at checkout.
              </p>
              <div className="mt-2 text-sm text-slate-700">
                <p className="font-semibold">USCIS government fee — separate, paid to USCIS at filing:</p>
                {item.govFees.length === 0 ? (
                  <p className="mt-1 text-xs">
                    To be confirmed — confirm the current fee at{" "}
                    <a className="text-blue-700 underline" href="https://www.uscis.gov/fees" target="_blank" rel="noopener">
                      uscis.gov/fees
                    </a>{" "}
                    before you pay.
                  </p>
                ) : (
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
                    {item.govFees.map((g) => (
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
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => buy(item)}
                className="mt-4 w-full rounded bg-amber-500 px-4 py-3 font-bold text-slate-900 disabled:opacity-50"
              >
                {busyKey === item.key
                  ? "Creating your case…"
                  : `Buy ${item.title} — ${
                      item.prepPriceDollars !== null ? formatDollars(item.prepPriceDollars) : "to be confirmed"
                    }`}
              </button>
              <p className="mt-2 text-center text-xs text-slate-500">
                You pay by credit card on Stripe&apos;s secure checkout. We never see your card
                number. USCIS fees are separate — paid to USCIS with Form G-1450 or G-1650,
                never here.
              </p>
            </article>
          ))}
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
          . Review ($99 per form) and Review + Human Review ($199) are available on every form —
          add them from your case page after your case is created.
        </p>
        <p className="mt-2">
          You can always file your own forms — DIY is $25 per form. A preparer gives clerical help
          only and never chooses your form or writes the legal argument. Form G-28 is for an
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
