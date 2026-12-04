// Quote request form on the /buy page (Dec 3, 2026).
//
// For a cart item with NO price (a quoted form — the cart adds
// I-526E as "quoted individually", and a hand-built link can
// carry I-526 / I-829 / I-693 / I-907 the same way). The client
// adds their EMAIL and asks for a pricing quote instead of
// hitting a dead end. This posts to the REAL quote-request flow
// — POST /api/quote-requests — the same route the service
// catalog's RequestQuoteForm uses: the request is saved to
// public.quote_requests (status pending) and the professional
// is notified by one SES email. Nothing is invented here: no
// price is shown, no quote amount is promised, and the
// confirmation below appears ONLY after the route returns 201
// with the saved row — it is a real confirmation, not a fake one.
//
// The notification goes to the professional named by
// providerSlug when one resolves (the /buy page passes it), and
// to the platform intake contact otherwise — the route decides,
// this form never picks an address. The quote request is
// independent of any purchase on this page: asking for a quote
// never charges anything, and buying a priced service never
// waits on a quote. Mixed carts work both ways at once.
"use client";

import { useEffect, useState } from "react";
import { UNPRICED_FORMS } from "@/lib/quotedForms";
import { apiUrl } from "@/lib/apiPath";

export default function BuyQuoteRequestForm(props: {
  forms: string[];
  brand: string;
  providerSlug: string;
  defaultEmail: string | null;
  accountId: string | null;
}) {
  const quotableForms = UNPRICED_FORMS.filter((f) =>
    props.forms.includes(f.formCode)
  );
  const [formCode, setFormCode] = useState(
    quotableForms[0]?.formCode ?? "I-526E"
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState(props.defaultEmail ?? "");
  const [emailTouched, setEmailTouched] = useState(false);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // The signed-in email arrives after first render (the session
  // check is async) — fill it in once, unless the client already
  // started typing their own address.
  useEffect(() => {
    if (!emailTouched && props.defaultEmail && !email) {
      setEmail(props.defaultEmail);
    }
  }, [props.defaultEmail, emailTouched, email]);

  const selected =
    UNPRICED_FORMS.find((f) => f.formCode === formCode) ?? UNPRICED_FORMS[0];

  async function submit() {
    if (busy || sent) return;
    if (!name.trim() || !email.trim()) {
      setResult("Add your name and email — the professional replies to that email with the price.");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(apiUrl("/api/quote-requests"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          formCode,
          description:
            "Asked from the Fee Calculator / cart on the buy page." +
            (message.trim() ? ` ${message.trim()}` : ""),
          accountId: props.accountId ?? undefined,
          providerSlug: props.providerSlug,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        email?: { sent?: boolean; note?: string };
      };
      if (!res.ok || !data.ok) {
        setResult(
          data.error ??
            `Your quote request could not be saved (${res.status}). Nothing was sent — try again, or text or call the office and ask for a pricing quote.`
        );
        setBusy(false);
        return;
      }
      setSent(true);
      setResult(
        (data.message ??
          "Your pricing-quote request was saved. A professional will reply with a quote for your situation — no price has been shown or invented.") +
          ` ${props.brand} will reply to ${email.trim()} with the price. Nothing was charged for asking.` +
          (data.email && !data.email.sent
            ? ` Note: ${data.email.note ?? "The notification email was not sent — your request is still saved as pending."}`
            : "")
      );
    } catch {
      setResult("Could not reach the server. Nothing was saved — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-900">
        No price yet — ask for a pricing quote by email
      </h3>
      <p className="mt-1 text-sm text-slate-700">
        {selected.formCode} has no locked price — no price is shown here and none has been
        invented. Add your email below and {props.brand} will reply with the price for your
        situation. Nothing is charged for asking, and asking never blocks the priced service
        above — you can buy it and ask for the quote, in either order.
      </p>
      {quotableForms.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quoted forms">
          {quotableForms.map((f) => (
            <button
              key={f.formCode}
              type="button"
              onClick={() => setFormCode(f.formCode)}
              aria-pressed={formCode === f.formCode}
              className={`rounded px-3 py-1.5 text-sm font-semibold ${
                formCode === f.formCode
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700"
              }`}
            >
              {f.formCode}
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-slate-700">
        <strong>
          {selected.formCode} — {selected.name}
        </strong>
        <span className="block text-slate-600">{selected.pricingState}</span>
        <span className="block text-slate-600">{selected.nextStep}</span>
      </p>

      {sent ? (
        <p className="mt-3 rounded border border-green-600 bg-green-50 px-3 py-2 text-sm text-green-900">
          {result}
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-sm text-slate-800">
            Your name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              placeholder="Your full name"
            />
          </label>
          <label className="block text-sm text-slate-800">
            Email — the professional replies to this address with the price
            <input
              value={email}
              onChange={(e) => {
                setEmailTouched(true);
                setEmail(e.target.value);
              }}
              type="email"
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              placeholder="you@example.com"
            />
          </label>
          <label className="block text-sm text-slate-800">
            Phone (optional)
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              placeholder="Phone number"
            />
          </label>
          <label className="block text-sm text-slate-800">
            What do you need quoted? (optional)
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={2}
              maxLength={2000}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              placeholder="For example: I am an investor and need Form I-526E prepared."
            />
          </label>
          <button
            type="button"
            disabled={busy || !name.trim() || !email.trim()}
            onClick={() => void submit()}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Saving…" : `Request a pricing quote — Form ${formCode}`}
          </button>
          {result && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {result}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
