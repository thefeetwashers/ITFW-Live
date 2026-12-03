// Founder exemption banner — shows ONLY to the signed-in founder.
// Modelled on GOV.NIPTEI components/FounderExemption.tsx, adapted
// to this portal: the founder here is a preparer (thefeetwashers@
// gmail.com, slug 'ernaj'), and the exempt amount is the locked
// $49/mo preparer subscription. Other users see nothing here: they
// see only their own plan status on their own pages, never a claim
// about the founder's account.
//
// This is a label only — the enforcement is server-side
// (lib/founderExemption.ts: paywall, webhook, register-role,
// /api/checkout). A client-side label never grants access.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import {
  FOUNDER_EXEMPTION_LABEL,
  isFounderExempt,
} from "@/lib/founderExemption";

export default function FounderExemptionBanner() {
  const [email, setEmail] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sb = getSupabase();
    if (!sb) {
      setLoaded(true);
      return;
    }
    void sb.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setEmail(data.session?.user?.email ?? null);
      setLoaded(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      if (!cancelled) setEmail(session?.user?.email ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  if (!loaded || !email || !isFounderExempt(undefined, email)) return null;

  return (
    <div
      role="status"
      className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 shadow-sm"
    >
      <p className="text-sm font-bold text-emerald-900">
        Founder account ({email}): {FOUNDER_EXEMPTION_LABEL}
      </p>
      <p className="mt-1 text-sm text-emerald-900">
        This is the founder account. It is Free forever for the
        preparer subscription — $0, no plan required, never billed,
        and never locked out for non-payment. Your listing stays
        published and active by exemption, not by a subscription
        payment.
      </p>
    </div>
  );
}
