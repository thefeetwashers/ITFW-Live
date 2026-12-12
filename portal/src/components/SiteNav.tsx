"use client";

// SiteNav — the portal's slim top bar (Header/Nav redesign,
// Dec 11, 2026; founder request with expert authority: "do it
// your ways"). Replaces the 11-link wrap nav that used to sit in
// app/layout.tsx. The founder's five doors live in ONE dropdown
// so the bar always has room for the two account actions:
//
//   Brand (left) · Menu ▾ · Log In (quiet) · Register (primary)
//
// The dropdown holds EXACTLY the founder's five items, in her
// order, linking only to routes that exist:
//   Find your form -> /#find-your-form (the Phase 1 situation
//                     picker on the homepage)
//   Prices         -> /pricing
//   Ways to work   -> /pricing#levels (the pricing page's method
//                     ladder section — Prepared With You /
//                     Prepared For You, locked Dec 11, 2026)
//   Your case      -> /portal (the client portal)
//   Our promise    -> /promise (the Founder's Promise page)
//
// Register opens the door-picker at /join (Client / Document
// Preparer / Attorney-DOJ) — registration itself stays at
// /register. Log In goes to the existing sign-in at /login.
// The doors that left the header (Free Checks, Track My Case,
// Interview & After, Help & Crisis, Find a Professional, Learn,
// For Professionals) still live on the homepage and in the
// footer hub — nothing was deleted from the site, only from
// this bar. Signed-in dashboards keep their own role navigation.
//
// Flagship pass (Dec 12, 2026): the bar now wears the command
// design system (cmd tokens — near-black navy, slate card, sky
// hover, gold Register). Structure, doors and copy are exactly as
// the Dec 11 redesign left them; only the dress changed.
//
// Sidebar pass (Dec 12, 2026): the row now WRAPS on phone widths.
// The flagship report flagged a pre-existing overflow here — the
// nowrap brand + Menu + Log In + Register cluster measures
// ~465px, wider than a 390px phone, in the before AND after
// builds. With flex-wrap the account cluster drops to a second
// line instead of pushing the page sideways; at sm and up the
// bar is one line, byte-for-byte the flagship layout.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const MENU_ITEMS: { href: string; label: string }[] = [
  { href: "/#find-your-form", label: "Find your form" },
  { href: "/pricing", label: "Prices" },
  { href: "/pricing#levels", label: "Ways to work" },
  { href: "/portal", label: "Your case" },
  { href: "/promise", label: "Our promise" },
];

export default function SiteNav() {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close on outside click or Escape — the same behaviour the
  // static homepage's dropdown menus have. On Escape the focus
  // returns to the Menu button (Dec 12, 2026, Sweep B item 4):
  // a keyboard user who closes the menu lands back where they
  // opened it, not at the top of the page.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  return (
    <header className="border-b border-cmd-line2 bg-cmd-bg2">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2.5 sm:gap-3">
        <Link
          href="/"
          className="whitespace-nowrap text-base font-bold text-white sm:text-lg"
        >
          Immigration with NIPTEI
        </Link>

        <div className="relative" ref={menuRef}>
          <button
            ref={buttonRef}
            type="button"
            aria-haspopup="true"
            aria-expanded={open}
            aria-controls="site-nav-menu"
            onClick={() => setOpen((v) => !v)}
            className="whitespace-nowrap rounded border border-cmd-line2 bg-cmd-card px-3 py-2 text-sm font-semibold text-slate-100 hover:border-cmd-sky"
          >
            Menu ▾
          </button>
          {open && (
            <nav
              id="site-nav-menu"
              aria-label="Main"
              className="absolute left-0 top-full z-50 mt-2 min-w-52 rounded-lg border border-cmd-line2 bg-cmd-card p-2 shadow-cmd"
            >
              {MENU_ITEMS.map((item) => (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-cmd-card3 hover:text-cmd-sky"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <Link
            href="/login"
            className="whitespace-nowrap rounded border border-cmd-line2 bg-cmd-card px-3 py-2 text-sm font-semibold text-slate-100 hover:border-cmd-sky"
          >
            Log In
          </Link>
          <Link
            href="/join"
            className="whitespace-nowrap rounded bg-cmd-gold px-3 py-2 text-sm font-bold text-amber-950 hover:bg-amber-300"
          >
            Register
          </Link>
        </div>
      </div>
    </header>
  );
}
