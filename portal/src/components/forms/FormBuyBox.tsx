// Form buy box — the method ladder + calculation + checkout for
// /forms/<code> (Dec 11, 2026, Part 1). Client component.
//
// The client picks a method (DIY $25 · Guided DIY $75 — offered
// PER FORM through the gate in stripePrices.ts: it renders
// disabled and can never be selected until this form's teaching
// video exists (no form's does yet) · Review $150 · Prepared With
// You $250 · Prepared For You $450), sees the calculation with our fee and the
// USCIS fee on SEPARATE lines, picks Pay in Full or Pay in 3
// (single forms only), and checks out through /api/checkout with
// the LOCKED price key — display = charge, because the amounts here
// come from the same locked map the server charges from
// (src/lib/formPages.ts resolves them from LOCKED_PRICE_BY_KEY).
//
// A "Total" with a government subtotal is shown ONLY when every
// USCIS figure is one confirmed summable amount; otherwise the
// USCIS lines show the verbatim fee text (or the honest fallback)
// and the total line says the government fee is confirmed before
// you pay. Nothing here invents a fee.
"use client";

import { useState } from "react";

import { apiUrl } from "@/lib/apiPath";
import type {
  FormBuyKind,
  FormGovFeeLine,
  FormMethodKey,
  FormMethodOption,
} from "@/lib/formPages";
import ClientStateField, {
  stateBlocksPreparer,
} from "@/components/ClientStateField";
import {
  MISSING_STATE_MESSAGE,
  PREPARER_METHODS,
  blockMessageForState,
  normalizeStateCode,
} from "@/lib/stateGate";

function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(cents / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface FormBuyBoxProps {
  formCode: string;
  buyKind: FormBuyKind;
  methods: FormMethodOption[];
  govFeeLines: FormGovFeeLine[];
  uscisKnownCents: number;
  uscisComplete: boolean;
  /** For buyKind "ar11" / "flat": the locked price key + cents. */
  buyPriceKey: string | null;
  buyPriceCents: number | null;
  /** Part 6 (Dec 11, 2026): each method carries its OWN add-to-cart
   *  button ("Add to cart — [Form] · [Method] · $[price]") instead of
   *  a radio choice + one generic button. The I-589 page passes
   *  false — it keeps its existing setup, with the $850 all-in asylum
   *  bundle as its primary offer (founder's exception). */
  perMethodButtons?: boolean;
}

export default function FormBuyBox({
  formCode,
  buyKind,
  methods,
  govFeeLines,
  uscisKnownCents,
  uscisComplete,
  buyPriceKey,
  buyPriceCents,
  perMethodButtons = false,
}: FormBuyBoxProps) {
  const isLadder = buyKind === "ladder";
  const firstOffered =
    methods.find((m) => m.offered)?.key ?? ("diy" as FormMethodKey);
  const [selectedKey, setSelectedKey] = useState<FormMethodKey>(firstOffered);
  const [plan, setPlan] = useState<"full" | "installments_3">("full");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // State geo-gate (Dec 12, 2026): the client's own stated state,
  // asked once here for preparer methods (the flat price is
  // preparation too). DIY / Guided DIY never need it — the
  // unlock rule — and the server enforces the same tiers.
  const [clientState, setClientState] = useState("");
  const isPreparerChoice = (m?: FormMethodOption): boolean =>
    buyKind === "flat" ||
    (isLadder && !!m?.method && PREPARER_METHODS.includes(m.method));

  if (!isLadder && buyKind !== "ar11" && buyKind !== "flat") return null;

  const busy = busyKey !== null;
  const selected = methods.find((m) => m.key === selectedKey);
  const ourCents = isLadder ? (selected?.cents ?? 0) : (buyPriceCents ?? 0);
  const ourLabel = isLadder
    ? `Form ${formCode} — ${selected?.label ?? ""}`
    : buyKind === "ar11"
      ? `Form ${formCode} — Change of Address`
      : `Form ${formCode} — preparation (flat price)`;

  const startCheckout = async (methodOption?: FormMethodOption) => {
    const chosen = methodOption ?? selected;
    if (busy) return;
    // State geo-gate, mirrored client-side (the server enforces
    // it regardless): a preparer method needs the client's
    // state; a Tier 3 state routes to the attorney/DOJ door
    // instead of checkout. DIY / Guided DIY skip both checks.
    if (isPreparerChoice(chosen)) {
      if (!normalizeStateCode(clientState)) {
        setError(MISSING_STATE_MESSAGE);
        return;
      }
      if (stateBlocksPreparer(clientState)) {
        setError(blockMessageForState(normalizeStateCode(clientState) ?? ""));
        return;
      }
    }
    setBusyKey(methodOption ? methodOption.key : "single");
    setError(null);
    const body: Record<string, unknown> = {
      priceKey: isLadder ? chosen?.priceKey : buyPriceKey,
      formCode,
      plan,
    };
    if (clientState) body.clientState = clientState;
    // AR-11 and the I-140G flat price send NO method field.
    if (isLadder && chosen?.method) body.method = chosen.method;
    try {
      const res = await fetch(apiUrl("/api/checkout"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(
          data.error ??
            `Checkout could not start (${res.status}). Nothing was charged.`
        );
        setBusyKey(null);
        return;
      }
      window.location.assign(data.url);
    } catch {
      setError("Could not reach the checkout route (network error). Nothing was charged.");
      setBusyKey(null);
    }
  };

  return (
    <div>
      {isLadder && !perMethodButtons && (
        <fieldset>
          <legend className="text-sm font-semibold">
            Choose how Form {formCode} is prepared
          </legend>
          <div className="mt-2 space-y-2">
            {methods.map((m) => (
              <label
                key={m.key}
                className={`flex items-baseline justify-between gap-4 rounded border px-3 py-2 text-sm ${
                  m.offered
                    ? "border-slate-200 bg-white"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                <span>
                  <input
                    type="radio"
                    name={`method-${formCode}`}
                    className="mr-2"
                    checked={selectedKey === m.key}
                    disabled={!m.offered}
                    onChange={() => setSelectedKey(m.key)}
                  />
                  <span className="font-semibold">{m.label}</span>
                  {m.note && (
                    <span className="block pl-6 text-xs text-slate-500">
                      {m.note}
                    </span>
                  )}
                </span>
                <span className="font-semibold">{formatCents(m.cents)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {isLadder && perMethodButtons && (
        <div>
          <p className="text-sm font-semibold">
            Choose how Form {formCode} is prepared — each method has
            its own button
          </p>
          <div className="mt-2 space-y-2">
            {methods.map((m) => (
              <div
                key={m.key}
                className={`rounded border px-3 py-2 text-sm ${
                  m.offered
                    ? "border-slate-200 bg-white"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-semibold">{m.label}</span>
                  <span className="font-semibold">{formatCents(m.cents)}</span>
                </div>
                {m.note && (
                  <p className="mt-0.5 text-xs text-slate-500">{m.note}</p>
                )}
                <button
                  type="button"
                  disabled={
                    !m.offered ||
                    busy ||
                    (isPreparerChoice(m) && stateBlocksPreparer(clientState))
                  }
                  onClick={() => void startCheckout(m)}
                  className="mt-2 w-full rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyKey === m.key
                    ? "Starting secure checkout…"
                    : `Add to cart — ${formCode} · ${m.label} · ${formatCents(m.cents)}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        aria-label="Calculation"
        className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm"
      >
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-semibold">
            {perMethodButtons && isLadder
              ? `Form ${formCode} — our preparation fee`
              : ourLabel}
          </span>
          <span className="font-semibold">
            {perMethodButtons && isLadder
              ? "Shown on each button above"
              : formatCents(ourCents)}
          </span>
        </div>

        {govFeeLines.map((line) => (
          <div
            key={line.label}
            className="flex items-baseline justify-between gap-4"
          >
            <span>
              {line.label}
              <span className="block text-xs text-slate-500">
                Paid to USCIS, never to us
                {line.note ? ` · ${line.note}` : ""}
              </span>
            </span>
            <span className="text-right">{line.feeText}</span>
          </div>
        ))}

        <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2">
          <span className="font-semibold">Our preparation fees</span>
          <span className="font-semibold">
            {perMethodButtons && isLadder
              ? "The price on the button you tap"
              : formatCents(ourCents)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-semibold">USCIS fees</span>
          <span className="text-right font-semibold">
            {uscisComplete
              ? formatCents(uscisKnownCents)
              : uscisKnownCents > 0
                ? `${formatCents(uscisKnownCents)} for the priced lines, plus the confirmed amounts for the rest`
                : "Confirmed before you pay"}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-slate-200 pt-2">
          <span className="font-bold">Total</span>
          <span className="text-right font-bold">
            {perMethodButtons && isLadder
              ? uscisComplete
                ? `The method price on the button you tap + ${formatCents(uscisKnownCents)} USCIS fee — paid to USCIS, never to us`
                : "The method price on the button you tap (our fee) + USCIS fees — government fee confirmed before you pay"
              : uscisComplete
                ? formatCents(ourCents + uscisKnownCents)
                : `${formatCents(ourCents)} (our fee) + USCIS fees — government fee confirmed before you pay`}
          </span>
        </div>
      </div>

      {(isLadder || buyKind === "flat") && (
        <ClientStateField
          id={`buybox-${formCode}`}
          value={clientState}
          onChange={setClientState}
        />
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">How you pay our fee</legend>
        <div className="mt-2 flex flex-wrap gap-4 text-sm">
          <label>
            <input
              type="radio"
              name={`plan-${formCode}`}
              className="mr-2"
              checked={plan === "full"}
              onChange={() => setPlan("full")}
            />
            Pay in Full
          </label>
          <label>
            <input
              type="radio"
              name={`plan-${formCode}`}
              className="mr-2"
              checked={plan === "installments_3"}
              onChange={() => setPlan("installments_3")}
            />
            Pay in 3 — no extra fee (single forms only)
          </label>
        </div>
      </fieldset>

      {!(isLadder && perMethodButtons) && (
        <button
          type="button"
          disabled={
            busy ||
            (isPreparerChoice(selected) && stateBlocksPreparer(clientState))
          }
          onClick={() => void startCheckout()}
          className="mt-4 w-full rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Starting secure checkout…"
            : buyKind === "ar11"
              ? `Add to cart — ${formCode} · Change of Address · ${formatCents(buyPriceCents ?? 0)}`
              : buyKind === "flat"
                ? `Add to cart — ${formCode} · Preparation (flat price) · ${formatCents(buyPriceCents ?? 0)}`
                : "Add to cart — check out securely"}
        </button>
      )}
      {error && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Our preparation fee and the USCIS fee are always separate —
        the USCIS fee is paid to USCIS, never to us.
      </p>
    </div>
  );
}
