// /case-status — FREE PUBLIC case-status checker (Dec 3, 2026).
// Thin server wrapper: metadata + the checker UI
// (src/components/case-status/PublicCaseStatusChecker.tsx). No account,
// no sign-in, no Bearer token, nothing stored — the receipt lives only
// in the visitor's browser. Every result is labelled "Sandbox — mock
// data from the USCIS test system. Not a live lookup." The USCIS status
// text itself is never translated; only the plain-English explanation
// is shown in the visitor's language.
import type { Metadata } from "next";
import Link from "next/link";
import PublicCaseStatusChecker from "@/components/case-status/PublicCaseStatusChecker";
import HonestWaitingCard from "@/components/case-status/HonestWaitingCard";
import CaseStatusCentreDemo from "@/components/case-status/CaseStatusCentreDemo";
import {publicMetadata, PUBLIC_PAGE_META, SEO_DISCLAIMER } from "@/lib/seo";

export const metadata: Metadata =
  publicMetadata("/case-status") ?? {
    title: PUBLIC_PAGE_META["/case-status"].title,
    description: PUBLIC_PAGE_META["/case-status"].description,
  };

export default function CaseStatusPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI — Free tool</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Check your case status
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-2 text-sm text-slate-700">
        Type the 13-character receipt number from your USCIS receipt
        notice and we will show you the status of your case, in your
        language. No account, no sign-in — and we never store your
        receipt number. We show your case status from USCIS public
        status and from your own file with us. We cannot see inside
        the officer&apos;s file.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        This checker reads the USCIS test system (sandbox), so the
        result is mock data for demonstration — not a live lookup.
        Production access to the USCIS status API is not live yet
        (demo slots are booked through April 2027). To check the
        live status on USCIS itself, use{" "}
        <a
          href="https://egov.uscis.gov/casestatus/landing.do"
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline"
        >
          USCIS Case Status Online
        </a>
        .
      </p>
      {/* Honest waiting card FIRST (Task D, Dec 10, 2026): the plain
          explanation — no live USCIS status here yet, sandbox-stage
          access, production no earlier than May 2027, the official
          USCIS route, and the never-ask-for-a-password rule — comes
          before the sandbox demo checker below, whose own sandbox
          labelling stays intact. */}
      <div className="mt-6">
        <HonestWaitingCard />
      </div>
      <div className="mt-6">
        <PublicCaseStatusChecker />
      </div>
      {/* Client Case Status Centre in EXAMPLE demo mode (Task D):
          no client-side persistence endpoint exists for a client
          saving their own receipt / recording a status (POST
          /api/case-status is preparer/admin-only), so the vault +
          record form mount here as a clearly EXAMPLE-labelled demo
          held in page state only — nothing is saved to an account.
          The wired portal mount is a follow-up once that endpoint
          exists. */}
      <div className="mt-10">
        <h2 className="text-2xl font-bold text-niptei-navy">
          Your Case Status Centre — how it will work in your portal
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          Clients save receipt numbers inside their portal, record
          what USCIS showed them, and see both on one timeline.
          Below is that centre in example mode:
        </p>
        <div className="mt-4">
          <CaseStatusCentreDemo />
        </div>
      </div>
      <p className="mt-6 text-sm text-slate-700">
        Not a client yet?{" "}
        <Link href="/free-tools" className="text-blue-700 underline">
          See our free tools
        </Link>{" "}
        or{" "}
        <Link href="/intake" className="text-blue-700 underline">
          start your intake
        </Link>
        . Call or text (772) 971-6129.
      </p>
    </main>
  );
}
