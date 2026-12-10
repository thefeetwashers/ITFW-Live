// Client poller for /onboarding/storefront-success (Dec 4, 2026).
//
// Polls GET /api/storefront-checkout/session?session_id=… every
// 3 seconds until the order is fulfilled (max ~20 tries). The
// cases are shown ONLY when the API returns them — never a fake
// case list. If a case could not be created, the page says so
// plainly and tells the client to call the office (never to pay
// again). No client name, email or other PII is shown here:
// anyone holding the link could open it, so the page shows only
// the package, forms and amounts.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const OFFICE_PHONE = "(772) 971-6129";

interface FulfilledCase {
  index: number;
  form: string;
  tier: string;
  packageTitle: string;
  caseId: string;
  clientCreated: boolean;
  paidCents: number;
  totalCents: number;
  plan: string;
  installmentLabel: string | null;
}

interface Outcome {
  status: string;
  sessionId: string;
  leadId: string;
  cases: FulfilledCase[];
  failed: { index: number; form: string; tier: string; error: string }[];
  leadOnly: { index: number; form: string; tier: string; reason: string }[];
  emailSent: boolean;
  warnings: string[];
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function planLabel(c: FulfilledCase): string {
  if (c.installmentLabel) return c.installmentLabel;
  return `Paid in full — ${formatDollars(c.paidCents)}`;
}

export default function StorefrontSuccessPoller({
  sessionId,
}: {
  sessionId: string;
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let count = 0;
    async function poll() {
      count += 1;
      setTries(count);
      try {
        const res = await fetch(
          `/api/storefront-checkout/session?session_id=${encodeURIComponent(sessionId)}`
        );
        const data = (await res.json()) as { ok?: boolean; outcome?: Outcome; error?: string };
        if (cancelled) return;
        if (!res.ok || !data.ok || !data.outcome) {
          setError(data.error ?? "Your payment could not be checked right now.");
          return;
        }
        setOutcome(data.outcome);
        if (data.outcome.status === "fulfilled" || data.outcome.status === "failed") return;
        if (count < 20) timer = setTimeout(poll, 3000);
      } catch {
        if (cancelled) return;
        setError("Your payment could not be checked right now — check your email, or call the office.");
      }
    }
    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId]);

  if (error) {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-semibold">We could not check your payment right now.</p>
        <p>{error}</p>
        <p className="mt-2">
          Your payment may still have gone through — check your email, or call or text{" "}
          {OFFICE_PHONE} and we will find it. Do not pay again until we check.
        </p>
      </div>
    );
  }

  if (!outcome) {
    return (
      <p className="text-sm text-slate-600">
        Checking your payment… (attempt {tries} of 20)
      </p>
    );
  }

  if (outcome.status === "unpaid") {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-semibold">This payment is not marked as paid yet.</p>
        <p>
          If the money left your account, call or text {OFFICE_PHONE} — do not pay again until
          we check.
        </p>
      </div>
    );
  }

  if (outcome.status === "in_progress") {
    return (
      <p className="text-sm text-slate-600">
        Your payment is received and your cases are being created — check again in a few
        seconds. (attempt {tries} of 20)
      </p>
    );
  }

  const anyNewAccount = outcome.cases.some((c) => c.clientCreated);
  return (
    <div className="space-y-4">
      {outcome.cases.length > 0 ? (
        <div>
          <h2 className="text-base font-semibold text-slate-900">Your cases</h2>
          <ul className="mt-2 space-y-3">
            {outcome.cases.map((c) => (
              <li key={c.caseId} className="rounded border border-slate-200 bg-white px-4 py-3">
                <p className="font-semibold text-slate-900">
                  {c.packageTitle} ({c.form} — {c.tier})
                </p>
                <p className="text-sm text-slate-700">{planLabel(c)}</p>
                {c.plan === "installments_3" && c.totalCents !== c.paidCents && (
                  <p className="text-sm text-slate-700">
                    Total service fee: {formatDollars(c.totalCents)}. Instalments 2–3 will be
                    charged automatically on their contract dates to the card you paid with.
                  </p>
                )}
                <p className="mt-2 text-sm">
                  <Link
                    href={`/portal?caseId=${c.caseId}`}
                    className="font-semibold text-niptei-navy underline"
                  >
                    Open your dashboard for this case →
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Your payment was received, but no case was created yet.</p>
          <p>
            Call or text {OFFICE_PHONE} and the office will create your case — do not pay again.
          </p>
        </div>
      )}

      {outcome.failed.length > 0 && (
        <div className="rounded border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p className="font-semibold">We could not create a case for:</p>
          <ul className="mt-1 list-disc pl-5">
            {outcome.failed.map((f) => (
              <li key={`${f.index}-${f.form}`}>
                {f.form} ({f.tier}) — {f.error}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            You were not charged again for these. Call or text {OFFICE_PHONE} and the office
            will create the case or arrange a refund for that item.
          </p>
        </div>
      )}

      {outcome.leadOnly.length > 0 && (
        <p className="text-sm text-slate-600">
          Also recorded for the professional to confirm (not charged at checkout):{" "}
          {outcome.leadOnly.map((l) => `${l.form} (${l.tier})`).join(", ")}.
        </p>
      )}

      <div className="rounded border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800">
        {anyNewAccount ? (
          <p>
            <strong>Your account:</strong> check your email to confirm your account, then sign
            in with the email and the password you created at checkout.{" "}
            <Link href="/login" className="font-semibold text-niptei-navy underline">
              Sign in →
            </Link>
          </p>
        ) : (
          <p>
            <strong>Your dashboard:</strong> sign in with your email and password to see your
            cases.{" "}
            <Link href="/login" className="font-semibold text-niptei-navy underline">
              Sign in →
            </Link>
          </p>
        )}
        <p className="mt-2">
          Our service fee is non-refundable. Government (USCIS) fees are separate — they are
          paid to USCIS, not to us.
        </p>
        <p className="mt-2">
          If you need legal advice, an attorney or a DOJ-accredited representative can help —
          ask the office and we will point you to one. We are document preparers, not
          attorneys, and we do not give legal advice.
        </p>
      </div>

      {outcome.warnings.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Notes from the office:</p>
          <ul className="mt-1 list-disc pl-5">
            {outcome.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {tries >= 20 && outcome.status !== "fulfilled" && (
        <p className="text-sm text-slate-600">
          Still creating your cases — check your email for the confirmation, or call or text{" "}
          {OFFICE_PHONE}.
        </p>
      )}
    </div>
  );
}
