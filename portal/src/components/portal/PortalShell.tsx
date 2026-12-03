"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReactNode } from "react";
import LanguagePicker from "@/components/LanguagePicker";
import { getSupabase } from "@/lib/supabase";

export type PortalViewAs = "preparer" | "attorney";

const NAV: { id: string; label: string; href: string; badge?: string }[] = [
  { id: "nav-home", label: "Dashboard Home", href: "/portal" },
  { id: "nav-ordered", label: "Ordered Forms (2)", href: "/portal#ordered-package" },
  { id: "nav-invoices", label: "Invoices & Pay", href: "/portal#invoices-pay" },
  { id: "nav-forms", label: "Smart Forms (3)", href: "/portal/questionnaire" },
  { id: "nav-vault", label: "Document Vault", href: "/portal" },
  { id: "nav-translations", label: "Translations", href: "/portal" },
  { id: "nav-audit", label: "Packet Audit [!]", href: "/portal/packet-audit" },
  { id: "nav-esign", label: "E-Sign & Review", href: "/portal" },
  { id: "nav-interview", label: "Interview Prep", href: "/portal" },
  { id: "nav-messages", label: "Messages (2)", href: "/portal" },
  { id: "nav-invoices", label: "Invoices & Fees", href: "/portal" },
];

export default function PortalShell({
  active,
  viewAs,
  onViewAsChange,
  isLive,
  caseLabel,
  orderLabel,
  children,
}: {
  active: string;
  viewAs: PortalViewAs;
  onViewAsChange: (v: PortalViewAs) => void;
  isLive: boolean;
  // Real case / order label for the top bar (Nov 30, 2026): the
  // caller passes the first real case's forms (e.g. "Case: I-130,
  // I-485") when the signed-in user has real cases. Nothing is
  // passed — and nothing is shown — when there is no real case:
  // the old hardcoded case / order labels are gone. Never pass an
  // example case or order number here.
  caseLabel?: string | null;
  orderLabel?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Sign out (Nov 30, 2026 fix): the user menu used to be a dead
  // button with no sign-out option. It now opens a menu with Sign
  // out, which clears the Supabase session and returns to /login.
  //
  // SIGN-OUT HANG FIX (Dec 3, 2026, case-status SAVE fix): the old
  // code did `await sb.auth.signOut()` with no timeout — the global
  // sign-out POST to the Auth server can stall (live: ~20s on
  // "Signing out…" before completing), and nothing ever navigated
  // until it resolved. Now the global sign-out races a 5s timer;
  // on timeout it falls back to a local-scope sign-out (clears the
  // browser session without the server round-trip) and ALWAYS
  // navigates to /login — the user is never stuck on the button.
  const signOut = async () => {
    setSigningOut(true);
    const sb = getSupabase();
    if (sb) {
      try {
        await Promise.race([
          sb.auth.signOut(),
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]);
      } catch {
        // Global sign-out failed — fall through to local below.
      }
      // If the session is still there (global sign-out timed out or
      // failed), clear it locally so the user is signed out for
      // real on this device.
      try {
        const { data } = await sb.auth.getSession();
        if (data.session) await sb.auth.signOut({ scope: "local" });
      } catch {
        // Local sign-out is best-effort; navigation still happens.
      }
    }
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top bar — wraps cleanly at phone width (320px): the brand block
        and the actions cluster each take their own line rather than
        clipping. The Start button is a real link styled as a button: it
        is shrink-0 with normal wrapping text — there is deliberately NO
        white-space:nowrap, overflow:hidden, or text-overflow:ellipsis
        anywhere in this header, so the button can never clip on a
        narrow phone. (The live static site's Start-button clipping is
        a separate live-site issue and is NOT claimed fixed here.) */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-label="NIPTEI logo"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-900 text-sm font-bold text-white"
          >
            N
          </span>
          <span className="shrink-0 text-sm font-bold tracking-wide">NIPTEI</span>
          {caseLabel ? (
            <span className="hidden truncate text-sm text-slate-600 sm:inline">
              {caseLabel}
            </span>
          ) : null}
          {orderLabel ? (
            <span className="hidden rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 md:inline">
              {orderLabel}
            </span>
          ) : null}
        </div>
        {caseLabel ? (
          <span className="w-full text-sm text-slate-600 sm:hidden">
            {caseLabel}
          </span>
        ) : null}
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
          <LanguagePicker />
          <Link
            href="/portal/questionnaire"
            className="shrink-0 rounded bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Start
          </Link>
          <button
            type="button"
            aria-label="Notifications, 3 unread"
            className="relative shrink-0 rounded-full border border-slate-300 px-2 py-1 text-sm"
          >
            🔔 <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1 text-[10px] text-white">3</span>
          </button>
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="User menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="rounded-full border border-slate-300 bg-slate-100 px-2 py-1 text-sm sm:px-3"
            >
              👤 <span className="hidden min-[400px]:inline">Client ▾</span>
              <span className="min-[400px]:hidden">▾</span>
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-10 mt-1 w-44 rounded border border-slate-300 bg-white py-1 text-sm shadow">
                <Link
                  href="/portal"
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 hover:bg-slate-100"
                >
                  My portal
                </Link>
                <Link
                  href="/today"
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 hover:bg-slate-100"
                >
                  Today — daily home
                </Link>
                <Link
                  href="/account/settings"
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 hover:bg-slate-100"
                >
                  Account settings
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void signOut()}
                  className="block w-full px-3 py-2 text-left hover:bg-slate-100 disabled:opacity-50"
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Example / live banner + View-as switch */}
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <p>
          <strong>{isLive ? "Live data" : "Example data — not live."}</strong>{" "}
          {!isLive &&
            "No Supabase login is connected in this build, so this portal shows example data only. No real login, upload, chat, or payment is live here."}{" "}
          Immigration with NIPTEI — nipteiapp@gmail.com · (772) 971-6129. Not a
          law firm, not affiliated with USCIS. No approval guarantee.
          Clerical / educational help only; only a licensed attorney or
          DOJ-Accredited Representative gives legal advice or represents you
          (8 CFR 292.1).
        </p>
        <p className="mt-1">
          <span className="font-semibold">View as (example only): </span>
          <button
            type="button"
            onClick={() => onViewAsChange("preparer")}
            aria-pressed={viewAs === "preparer"}
            className={`mr-1 rounded border px-2 py-0.5 ${viewAs === "preparer" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-400 bg-white"}`}
          >
            Preparer
          </button>
          <button
            type="button"
            onClick={() => onViewAsChange("attorney")}
            aria-pressed={viewAs === "attorney"}
            className={`rounded border px-2 py-0.5 ${viewAs === "attorney" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-400 bg-white"}`}
          >
            Licensed Attorney
          </button>
          <span className="ml-2">
            {viewAs === "preparer"
              ? "Preparer view: G-28 / legal-advice tools are hidden."
              : "Attorney view (example only): G-28 workspace is shown."}
          </span>
        </p>
      </div>

      <div className="flex flex-col lg:flex-row">
        {/* Left sidebar */}
        <nav
          aria-label="Portal"
          className="w-full shrink-0 border-b border-slate-200 bg-white lg:w-56 lg:border-b-0 lg:border-r"
        >
          <ul className="flex flex-row flex-wrap gap-1 p-3 lg:flex-col">
            {NAV.map((item) => (
              <li key={item.id}>
                <Link
                  id={item.id}
                  href={item.href}
                  aria-current={active === item.id ? "page" : undefined}
                  className={`block rounded px-3 py-2 text-sm ${
                    active === item.id
                      ? "bg-slate-900 font-semibold text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="hidden px-4 pb-4 text-[11px] leading-relaxed text-slate-500 lg:block">
            Immigration with NIPTEI. Clerical / educational help only. Not a
            law firm. Not affiliated with USCIS.
          </p>
        </nav>

        {/* Content */}
        <main className="min-w-0 flex-1 p-4">{children}</main>
      </div>

      <footer className="border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500">
        Immigration with NIPTEI · nipteiapp@gmail.com · (772) 971-6129 · Not a
        law firm. No approval guarantee. Clerical / educational help only.
      </footer>
    </div>
  );
}
