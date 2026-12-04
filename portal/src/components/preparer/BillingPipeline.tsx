// Billing & Payment Arrangement Pipeline — preparer view.
// Locked plans only: Pay in Full / Pay in 3 / Monthly 6 / 12.
// Example order is the locked $1,799 Standard Family Adjustment Bundle
// (Pay in 3) from lib/order.ts. The clerical prep fee is ALWAYS shown
// separately from USCIS / NVC government fees.
"use client";

import { useState } from "react";
import {
  EXAMPLE_ORDER,
  MISSED_PAYMENT_RULE,
  formatCents,
} from "@/lib/order";
import { splitInvoices } from "@/lib/stripe";
import { FAMILY_ADJUSTMENT_BUNDLE } from "@/lib/bundles";
import { NUDGE_INTERVAL_HOURS, shouldNudge } from "@/lib/nudges";
import { getSupabase } from "@/lib/supabase";

import { apiUrl } from "@/lib/apiPath";
const PIPELINE_BUCKETS = [
  "Paid in Full",
  "Active Payment Arrangement",
  "Past Due",
  "Action Needed",
] as const;

type PipelineBucket = (typeof PIPELINE_BUCKETS)[number];

export default function BillingPipeline() {
  const order = EXAMPLE_ORDER;
  const paid = order.invoices
    .filter((i) => i.status === "paid")
    .reduce((s, i) => s + i.amountCents, 0);
  const remaining = order.totalServiceFeeCents - paid;
  const unpaid = order.invoices.filter((i) => i.status !== "paid");

  // Auto-draft schedule from the locked split-invoice helper, anchored
  // on the first paid installment date (example).
  const schedule = splitInvoices(
    order.totalServiceFeeCents,
    order.paymentPlanType,
    new Date("2026-11-10")
  );
  const nextDraft = schedule.find(
    (s) => new Date(s.dueDate) > new Date("2026-11-17")
  );

  const activeBucket: PipelineBucket =
    remaining <= 0
      ? "Paid in Full"
      : unpaid.some((i) => i.status === "overdue")
        ? "Past Due"
        : "Active Payment Arrangement";

  const [queue, setQueue] = useState<string[]>([]);

  // Real payment link (Dec 3, 2026, founder-routing Step 7 rail
  // (a)): POST /api/invoices/[id]/checkout creates a one-time
  // Stripe Checkout Session (platform account) for the invoice's
  // own total. The invoice id comes from the preparer's real
  // invoice list (GET /api/invoices?providerId=...) — the rows
  // above are examples and have no real ids. The caller is
  // identified by their signed-in session, never by a pasted id.
  const [invoiceId, setInvoiceId] = useState("");
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const createPaymentLink = async () => {
    const id = invoiceId.trim();
    if (!id) {
      setPaymentError("Enter the invoice id from your invoice list first.");
      return;
    }
    setPaymentBusy(true);
    setPaymentError(null);
    setPaymentLink(null);
    setCopied(false);
    try {
      const sb = getSupabase();
      const { data } = (await sb?.auth.getSession()) ?? { data: { session: null } };
      const token = data.session?.access_token;
      if (!token) {
        setPaymentError("Sign in first — the payment link is created for your signed-in account.");
        return;
      }
      const res = await fetch(apiUrl(`/api/invoices/${encodeURIComponent(id)}/checkout`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        setPaymentError(body.error ?? "The payment link could not be created. Nothing was charged.");
        return;
      }
      setPaymentLink(body.url);
    } catch {
      setPaymentError("The payment link could not be created — the route could not be reached. Nothing was charged.");
    } finally {
      setPaymentBusy(false);
    }
  };

  const nudgeCheck = shouldNudge({
    actionItemCleared: false,
    notificationPreference: "sms",
    optedOutSms: false,
    now: new Date("2026-11-19T12:00:00Z"),
    nextDueAt: new Date(Date.now() + NUDGE_INTERVAL_HOURS * 3600_000).toISOString(),
  });

  const queueReminder = () =>
    setQueue((q) => [
      ...q,
      "Payment reminder queued (logic only) — not sent. Next nudge check: every 48h while a Priority Action Item is open.",
    ]);

  return (
    <section
      aria-labelledby="billing-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="billing-heading" className="text-lg font-semibold">
        Billing &amp; Payment Arrangement Pipeline
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {order.packageTitle} — {FAMILY_ADJUSTMENT_BUNDLE.name} (Standard,{" "}
        {formatCents(FAMILY_ADJUSTMENT_BUNDLE.price.standard * 100)} locked).
        Locked plans only: Pay in Full / Pay in 3 / Monthly 6 / 12. No
        other split plan exists for immigration bundles.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-4" role="list">
        {PIPELINE_BUCKETS.map((bucket) => (
          <div
            key={bucket}
            role="listitem"
            className={`rounded border p-3 text-center text-sm font-medium ${
              bucket === activeBucket
                ? "border-blue-600 bg-blue-50 text-blue-900"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            {bucket}
            <span className="block text-xs font-normal">
              {bucket === activeBucket ? "1 example order" : "0 example orders"}
            </span>
          </div>
        ))}
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Clerical prep fee (service fee)
          </dt>
          <dd className="text-sm font-medium">
            {formatCents(order.totalServiceFeeCents)} total —{" "}
            {formatCents(paid)} paid, {formatCents(remaining)} remaining
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            USCIS / NVC government fees (separate)
          </dt>
          <dd className="text-sm font-medium">
            {formatCents(order.estimatedUscisGovFeeCents)} estimated — shown
            separately, never added to the service total
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Next auto-draft
          </dt>
          <dd className="text-sm font-medium">
            {nextDraft
              ? `${nextDraft.label} — ${formatCents(nextDraft.amountCents)} on ${nextDraft.dueDate}`
              : "No future draft scheduled"}
          </dd>
        </div>
      </dl>

      <h3 className="mt-5 text-sm font-semibold">Invoices (example)</h3>
      <ul className="mt-2 space-y-2">
        {order.invoices.map((inv) => (
          <li
            key={inv.invoiceNumber}
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-3 text-sm"
          >
            <span>
              <span className="font-medium">{inv.invoiceNumber}</span> —{" "}
              {inv.milestoneLabel} — {formatCents(inv.amountCents)}
            </span>
            <span
              className={`rounded px-2 py-0.5 text-xs font-semibold ${
                inv.status === "paid"
                  ? "bg-green-100 text-green-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {inv.status === "paid"
                ? `Paid ${inv.paidAt ?? ""}`
                : "Unpaid — final balance"}
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs text-slate-500">{MISSED_PAYMENT_RULE}</p>
      <p className="mt-1 text-xs text-slate-500">
        Nudge check ({NUDGE_INTERVAL_HOURS}h interval): {nudgeCheck.reason}
      </p>

      <h3 className="mt-5 text-sm font-semibold">
        Send a payment link (real — Stripe Checkout)
      </h3>
      <p className="mt-1 text-xs text-slate-600">
        Enter a real invoice id from your invoice list. This creates a
        one-time Stripe Checkout payment link for that invoice&apos;s
        total (platform account) — the client pays through Stripe,
        and the webhook marks the invoice paid. The invoice rows
        above are examples and have no real ids.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="billing-invoice-id">
          Invoice id
        </label>
        <input
          id="billing-invoice-id"
          type="text"
          value={invoiceId}
          onChange={(e) => setInvoiceId(e.target.value)}
          placeholder="Invoice id (e.g. 3f2a…)"
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-2 text-sm"
        />
        <button
          type="button"
          disabled={paymentBusy}
          onClick={() => void createPaymentLink()}
          className="rounded bg-slate-700 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {paymentBusy ? "Creating…" : "Send payment link"}
        </button>
      </div>
      {paymentLink && (
        <div className="mt-2 rounded border border-green-300 bg-green-50 p-3 text-sm">
          <p className="font-semibold text-green-900">
            Payment link created — send this URL to the client:
          </p>
          <p className="mt-1 break-all font-mono text-xs text-green-900">{paymentLink}</p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(paymentLink).then(() => setCopied(true)).catch(() => setCopied(false));
            }}
            className="mt-2 rounded border border-green-600 px-2 py-1 text-xs font-semibold text-green-900"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
      {paymentError && (
        <p role="status" className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
          {paymentError}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={queueReminder}
          className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Send SMS / Email Reminder
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        Reminder logic ready — sending needs Twilio (not connected).
        Payment links are wired (above): a link is a real Stripe
        Checkout session for a real invoice. Nothing above sends a
        message — the reminder button only queues locally.
      </p>

      {queue.length > 0 && (
        <ul className="mt-3 space-y-1 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          {queue.map((item, i) => (
            <li key={i}>Queued: {item}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
