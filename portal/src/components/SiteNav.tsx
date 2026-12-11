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

  // Close on outside click or Escape — the same behaviour the
  // static homepage's dropdown menus have.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 sm:gap-3">
        <Link
          href="/"
          className="whitespace-nowrap text-base font-bold text-niptei-navy sm:text-lg"
        >
          Immigration with NIPTEI
        </Link>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="true"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="whitespace-nowrap rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:border-niptei-blue"
          >
            Menu ▾
          </button>
          {open && (
            <nav
              aria-label="Main"
              className="absolute left-0 top-full z-50 mt-2 min-w-52 rounded-lg border border-slate-300 bg-white p-2 shadow-lg"
            >
              {MENU_ITEMS.map((item) => (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-slate-50"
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
            className="whitespace-nowrap rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:border-niptei-blue"
          >
            Log In
          </Link>
          <Link
            href="/join"
            className="whitespace-nowrap rounded bg-niptei-navy px-3 py-2 text-sm font-semibold text-white hover:bg-niptei-blue"
          >
            Register
          </Link>
        </div>
      </div>
    </header>
  );
}
