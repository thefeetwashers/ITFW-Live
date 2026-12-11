"use client";

// VerificationBadge — the Attorney/DOJ door promises a "verified
// badge" (/join). The badge is HONEST or it does not render: it
// reads the account's real verification_status through /api/me
// (the same field the founder's Verification Queue decides) and
// shows exactly one of three states — Verified (only when the
// status is "verified"), Verification pending, or Not verified
// yet. It never upgrades a pending account to a badge.

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { badgeLabel, badgeStateFor, type BadgeState } from "@/lib/filingDesk";

export default function VerificationBadge() {
  const [state, setState] = useState<BadgeState | null>(null);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => null)) as {
          verificationStatus?: string | null;
          role?: string | null;
        } | null;
        if (cancelled || !json) return;
        setState(badgeStateFor(json.verificationStatus ?? null));
        setRole(json.role ?? null);
      } catch {
        // The badge simply does not render when identity cannot
        // be read — it never guesses a state.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === null) return null;
  const label = badgeLabel(state, role);
  if (state === "verified") {
    return (
      <p className="inline-block rounded-full border border-emerald-600 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
        {label}
      </p>
    );
  }
  if (state === "pending") {
    return (
      <p className="inline-block rounded-full border border-amber-500 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800">
        {label} — your documents are with the founder&apos;s review queue. The
        badge appears only when verification is approved.
      </p>
    );
  }
  return (
    <p className="inline-block rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-sm font-semibold text-slate-600">
      {label} — submit your bar / EOIR details for founder review; the badge
      appears only after approval.
    </p>
  );
}
