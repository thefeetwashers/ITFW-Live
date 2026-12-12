// /join — the Register door-picker (Header/Nav redesign,
// Dec 11, 2026; founder request with expert authority).
//
// The header's Register button lands here: three doors, one per
// kind of person who joins this platform, each with one honest
// line about what is behind it. Picking a door carries the
// visitor's OWN choice into /register (?role=…), where that role
// opens selected — registration itself, its forms, and its
// checkout summary all stay on /register, unchanged. There are
// no separate per-role registration routes in this codebase:
// /register is the one registration route for every role, and
// this page is the chooser in front of it.
//
// Prices named here are the locked ones (Dec 10–11, 2026):
// client registration free; preparer rent $49/mo and attorney
// rent $99/mo after a 30-day free trial, flat, never a
// percentage; DOJ nonprofits at 50% off; the attorney Filing
// Desk at $250 a form, flat.
import type { Metadata } from "next";
import Link from "next/link";
import { publicMetadata, PUBLIC_PAGE_META } from "@/lib/seo";
import {
  STAFF_SEAT_LINE_ATTORNEY,
  STAFF_SEAT_LINE_PREPARER,
} from "@/lib/staffSeat";

export const metadata: Metadata = publicMetadata("/join") ?? {
  title: PUBLIC_PAGE_META["/join"].title,
  description: PUBLIC_PAGE_META["/join"].description,
};

const doorClass =
  "block rounded-lg border border-slate-300 bg-white p-5 shadow-sm hover:border-niptei-blue";
const doorCtaClass =
  "mt-4 inline-block rounded bg-niptei-navy px-4 py-2 text-sm font-semibold text-white";

export default function JoinPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <h1 className="text-2xl font-bold text-slate-900">
        Register — choose your door
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        Three kinds of people join Immigration with NIPTEI. Pick the door
        that fits you — the registration form for that role opens next.
        Already have an account?{" "}
        <Link href="/login" className="text-blue-600 underline">
          Log in →
        </Link>
      </p>

      <p className="mt-4 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Immigration with NIPTEI is not a law firm and is not affiliated with
        USCIS. We provide clerical and educational help only — no approval is
        guaranteed. Only a licensed attorney or a DOJ-Accredited Representative
        can give legal advice or represent you (8 CFR 292.1).
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {/* Door 1 — Client */}
        <section aria-labelledby="door-client" className={doorClass}>
          <h2 id="door-client" className="text-lg font-semibold text-slate-900">
            Client
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            File your own form, learn with the video course, or have it
            prepared with you or for you.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Free to register — $0.
          </p>
          <Link href="/register?role=client" className={doorCtaClass}>
            Register as a client →
          </Link>
        </section>

        {/* Door 2 — Document Preparer */}
        <section aria-labelledby="door-preparer" className={doorClass}>
          <h2 id="door-preparer" className="text-lg font-semibold text-slate-900">
            Document Preparer
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Your own storefront and back office — $49/mo after a 30-day free
            trial; you keep 100% of what you earn.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            We rent the shop and the system — never a percentage of your fees.
          </p>
          <p className="mt-2 text-sm text-slate-600">{STAFF_SEAT_LINE_PREPARER}</p>
          <Link href="/register?role=preparer" className={doorCtaClass}>
            Register as a preparer →
          </Link>
          <p className="mt-3 text-sm">
            <Link href="/for-professionals" className="text-blue-600 underline">
              See how it works for professionals →
            </Link>
          </p>
        </section>

        {/* Door 3 — Attorney / DOJ */}
        <section aria-labelledby="door-attorney" className={doorClass}>
          <h2 id="door-attorney" className="text-lg font-semibold text-slate-900">
            Attorney / DOJ
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Your dashboard, verified badge, and the Filing Desk — send us a
            case and we prepare and file it, $250 a form, flat.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Attorneys: free to register · 30-day free trial, then $99/mo.
          </p>
          <p className="mt-2 text-sm text-slate-600">{STAFF_SEAT_LINE_ATTORNEY}</p>
          <Link href="/register?role=attorney" className={doorCtaClass}>
            Register as an attorney →
          </Link>
          <p className="mt-3 text-sm">
            <Link href="/for-attorneys" className="text-blue-600 underline">
              See the Filing Desk for attorneys →
            </Link>
          </p>
          <p className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">
            DOJ-accredited nonprofit? Same desk, half-price rent — $24.50 to
            $49.50/mo after your free trial.{" "}
            <Link href="/register?role=nonprofit" className="font-semibold text-blue-600 underline">
              Register as a DOJ nonprofit →
            </Link>
          </p>
        </section>
      </div>

      <p className="mt-6 text-sm text-slate-600">
        Law students register on the{" "}
        <Link href="/register" className="text-blue-600 underline">
          registration page
        </Link>{" "}
        (supervised only). Questions? Email{" "}
        <a className="text-blue-600 underline" href="mailto:nipteiapp@gmail.com">
          nipteiapp@gmail.com
        </a>{" "}
        or call{" "}
        <a className="text-blue-600 underline" href="tel:+17729716129">
          (772) 971-6129
        </a>
        .
      </p>
      <p className="mt-4 text-sm">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
    </main>
  );
}
