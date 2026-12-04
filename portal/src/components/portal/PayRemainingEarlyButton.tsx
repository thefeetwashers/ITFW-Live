// PayRemainingEarlyButton — pay the rest of Pay in 3 early,
// in one click (Dec 4, 2026).
//
// On the case page, next to the Pay-in-3 schedule, for the
// client. One click creates a Stripe Checkout Session for the
// remaining instalment invoices' total (server-computed, never
// from the browser) and sends the client to pay it. When the
// payment completes, the webhook marks instalments 2 and 3 paid
// and cancels the Pay-in-3 schedule, so nothing more is charged
// for the case — and the final packet is released for mailing
// once the packet audit is 100%.
//
// The button never shows a price the browser invented: the
// amount comes from the case's own paymentSchedule (the
// instalment invoices the server already computed).
"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function PayRemainingEarlyButton(props: {
  caseId: string;
  /** The remaining instalments the server computed for this case. */
  remaining: Array<{ installment: number; amountCents: number }>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalCents = props.remaining.reduce(
    (sum, item) => sum + item.amountCents,
    0
  );
  const label =
    props.remaining.length === 1
      ? `Pay remaining ${money(totalCents)} early — Instalment ${props.remaining[0].installment} of 3`
      : `Pay remaining ${money(totalCents)} early`;

  async function payEarly() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      if (!sb) {
        setError("Sign-in is not available right now — please try again later.");
        setBusy(false);
        return;
      }
      const {
        data: { session },
      } = await sb.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setError("Please sign in again, then try paying early.");
        setBusy(false);
        return;
      }
      const res = await fetch(
        apiUrl(`/api/cases/${encodeURIComponent(props.caseId)}/pay-early`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      const body = (await res.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.url) {
        setError(
          body?.error ??
            `Paying early failed (${res.status}). Please try again or contact the office.`
        );
        setBusy(false);
        return;
      }
      window.location.href = body.url;
    } catch {
      setError(
        "Paying early failed — please try again or contact the office at (772) 971-6129."
      );
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <button
        type="button"
        onClick={payEarly}
        disabled={busy}
        className="btn"
        style={{
          background: "#047857",
          color: "#fff",
          border: "1px solid #047857",
        }}
      >
        {busy ? "Opening secure checkout…" : label}
      </button>
      <p style={{ fontSize: "0.85rem", color: "#666", margin: "6px 0 0" }}>
        Paying early cancels the automatic charges on the days you
        picked — nothing more will be charged for this case. Your
        final packet is released for mailing once the balance is
        paid and the packet audit is 100%.
      </p>
      {error ? (
        <p style={{ color: "#b91c1c", fontSize: "0.9rem" }} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
