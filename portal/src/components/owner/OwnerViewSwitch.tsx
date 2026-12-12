// Owner view switch — "Preparer view | Owner view" (Dec 12, 2026,
// founder decision: one login, two views).
//
// The founder signs in ONCE as thefeetwashers@gmail.com and works in
// two views: Preparer view (her Main House Command Center) and Owner
// view (the /admin family — verification queue, shop frames, owner
// tools). This switch renders ONLY for the founder's own session or
// an admin session. The decision comes from GET /api/me, which
// computes isFounder server-side from the account row — a client
// never supplies an id or a role, and every other account (every
// tenant preparer, attorney, nonprofit, client) gets NOTHING here:
// the component renders null while loading, on any error, and for
// every non-owner session. The admin account (nipteiapp@gmail.com)
// still signs in as before — it is the spare key — and sees the
// switch too; its Preparer view link lands on the preparer
// dashboard's own role gate, which answers honestly for that role.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";

export interface OwnerViewSwitchProps {
  /** Which view the person is standing in now. */
  active: "preparer" | "owner";
}

// Flagship pass (Dec 12, 2026): the switch wears the command
// design system as a segmented control — the standing view is
// the sky pill, exactly as the founder-approved Command Center
// design draws it. Words, links and the fail-closed gating are
// unchanged.
const BASE = "rounded-full px-4 py-1.5 text-sm font-semibold ";
const ACTIVE = "bg-cmd-sky text-slate-950";
const IDLE = "text-slate-300 hover:text-white";

export default function OwnerViewSwitch({ active }: OwnerViewSwitchProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          role?: string;
          isFounder?: boolean;
        };
        if (cancelled) return;
        if (body.ok && (body.isFounder === true || body.role === "admin")) {
          setVisible(true);
        }
      } catch {
        // Fail closed: no switch is shown.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  return (
    <nav
      aria-label="Your views"
      className="flex flex-wrap items-center gap-1 rounded-full border border-cmd-line2 bg-cmd-bg p-1"
    >
      <span className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        Your views
      </span>
      <a
        href={appPath("/preparer-dashboard")}
        aria-current={active === "preparer" ? "page" : undefined}
        className={BASE + (active === "preparer" ? ACTIVE : IDLE)}
      >
        Preparer view
      </a>
      <a
        href={appPath("/admin")}
        aria-current={active === "owner" ? "page" : undefined}
        className={BASE + (active === "owner" ? ACTIVE : IDLE)}
      >
        Owner view
      </a>
    </nav>
  );
}
