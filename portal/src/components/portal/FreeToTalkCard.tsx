// FreeToTalkCard — the "free to talk" human options card
// (Dec 10, 2026 locked human rule):
//   - Free 15-minute choosing call — it is NEVER a gate: a client
//     can always order a service without taking the call.
//   - 30-minute human consultation: $99, credited in full toward a
//     service ordered within 7 days.
//   - Members get one free 30-minute human call per quarter.
//   - The two "a human does it with you" doors: Review $150 (a human
//     checks your finished forms) and Prepared With You $250 (a human
//     prepares and files for you).
// Booking requests go to the existing /book surface (verified: it
// collects a booking request — free 15-min or 30-min $99 — and the
// professional confirms the time directly; no calendar is
// connected, and this card does not claim one is).
import Link from "next/link";

export default function FreeToTalkCard() {
  return (
    <section
      aria-labelledby="free-to-talk-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="free-to-talk-heading" className="text-base font-semibold">
        Talk to a human — free to start
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        You never have to talk to us before you can order a service.
        These are doors, not gates — use them only if they help.
      </p>

      <ul className="mt-3 space-y-2 text-sm">
        <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          <strong>Free 15-minute choosing call — $0.</strong> Not sure
          which service fits? Talk it through first. It is never
          required, and skipping it never blocks an order.
        </li>
        <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          <strong>30-minute human consultation — $99.</strong> A full
          half hour on your situation. The $99 is credited in full
          toward any service you order within 7 days.
        </li>
        <li className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
          <strong>Members:</strong> one free 30-minute human call is
          included every quarter.
        </li>
      </ul>
      <Link
        href="/book"
        className="mt-3 inline-block rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
      >
        Request a call →
      </Link>
      <p className="mt-1 text-xs text-slate-500">
        The booking page collects your request and your preferred
        time — a person confirms the exact time with you directly. No
        calendar is connected, so no time is promised by the page.
      </p>

      <h3 className="mt-4 text-sm font-semibold">
        Prefer a human on the work itself?
      </h3>
      <ul className="mt-2 space-y-2 text-sm">
        <li className="rounded border border-slate-200 px-3 py-2">
          <strong>Review — $150 per form.</strong> You prepare your
          forms; a human checks them before you file.
        </li>
        <li className="rounded border border-slate-200 px-3 py-2">
          <strong>Prepared With You — $250 per form.</strong> A human
          prepares and files the form for you.
        </li>
      </ul>
      <p className="mt-2 text-xs text-slate-500">
        Clerical preparation help only — not a law firm, and no
        approval is guaranteed.
      </p>
    </section>
  );
}
