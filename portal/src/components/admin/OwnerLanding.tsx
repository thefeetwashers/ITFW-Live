// Owner view landing (Dec 12, 2026 — one login, two views).
//
// The founder signs in ONCE with her own account
// (thefeetwashers@gmail.com) and lands here for everything about
// the WHOLE platform: the verification queue, the shop frames, and
// the owner tools. The admin account (nipteiapp@gmail.com) is the
// spare key — unchanged, still able to sign in and reach all of
// this. Every record on this page is fetched from owner-gated API
// routes (role 'admin' OR the founder's own account id); a tenant
// who navigates here is refused by those routes and sees the
// refusal, never data.
//
// What this page GATHERS (links, never copies — one home per
// surface): the cheatsheet, the verification queue, the clients
// list, payments & subscriptions, the Money Ladder example, and —
// by naming their Command Center tabs instead of duplicating them —
// the Filing Desk, the Path to $20K panel and the Marketing panel.
// What it SHOWS directly is the one new surface: the shop-frame
// list (GET /api/admin/shops) — existence, public page, case
// counts, rent status, verification status. FRAME ONLY, under the
// Two-House Law: no shop's case contents are read or shown here.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import type { ShopFrameRow } from "@/lib/adminVerifications";
import OwnerViewSwitch from "@/components/owner/OwnerViewSwitch";
import StateCoveragePanel from "@/components/preparer/StateCoveragePanel";

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      token: string;
      pendingVerifications: number;
      shops: ShopFrameRow[];
      complaintFlagsNote: string;
    };

const PILL =
  "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400";
const PILL_ACTIVE =
  "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white";

function words(stored: string): string {
  return stored.replace(/_/g, " ");
}

const EXPORT_CSV_SECTIONS: { section: string; label: string }[] = [
  { section: "accounts", label: "Accounts (safe columns)" },
  { section: "cases", label: "Cases — Main House" },
  { section: "invoices", label: "Invoices — Main House" },
  { section: "subscriptions", label: "Subscriptions (shop rent)" },
  { section: "leads", label: "Leads — Main House" },
  { section: "professionals", label: "Professionals & rent state" },
  { section: "tenant_shop_frames", label: "Tenant shop frames (counts only)" },
  { section: "desk_cases", label: "Filing Desk cases" },
];

export default function OwnerLanding() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [exportNote, setExportNote] = useState<string | null>(null);

  async function downloadExport(path: string, filename: string) {
    if (load.kind !== "ready") return;
    try {
      const res = await fetch(apiUrl(path), {
        headers: { Authorization: `Bearer ${load.token}` },
      });
      if (!res.ok) {
        setExportNote("The export could not be downloaded — the Owner gate refused it or the records could not be read.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setExportNote(null);
    } catch {
      setExportNote("The export could not be downloaded — the request failed.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so the Owner view cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      const headers = { Authorization: `Bearer ${token}` };
      try {
        const [verRes, shopRes] = await Promise.all([
          fetch(apiUrl("/api/admin/verifications"), { headers }),
          fetch(apiUrl("/api/admin/shops"), { headers }),
        ]);
        const verBody = (await verRes.json()) as {
          ok?: boolean;
          rows?: unknown[];
          error?: string;
        };
        const shopBody = (await shopRes.json()) as {
          ok?: boolean;
          shops?: ShopFrameRow[];
          complaintFlagsNote?: string;
          error?: string;
        };
        if (cancelled) return;
        if (!verRes.ok || !verBody.ok) {
          setLoad({
            kind: "error",
            message:
              verBody.error ?? "The verification queue could not be read.",
          });
          return;
        }
        if (!shopRes.ok || !shopBody.ok) {
          setLoad({
            kind: "error",
            message: shopBody.error ?? "The shop list could not be read.",
          });
          return;
        }
        setLoad({
          kind: "ready",
          token,
          pendingVerifications: (verBody.rows ?? []).length,
          shops: shopBody.shops ?? [],
          complaintFlagsNote: shopBody.complaintFlagsNote ?? "",
        });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The Owner view could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Owner view</h1>
        <p className="mt-1 text-sm text-slate-600">
          Everything about the whole platform, from your one login. Your
          own clients and cases stay in Preparer view — this view is the
          platform itself: who is waiting, which shops exist, and whether
          the rent is paid.
        </p>
      </header>

      <div className="mb-6">
        <OwnerViewSwitch active="owner" />
      </div>

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Admin views">
        <Link href="/admin" className={PILL_ACTIVE}>
          Owner
        </Link>
        <Link href="/admin/verifications" className={PILL}>
          Verification Queue
        </Link>
        <Link href="/admin/clients" className={PILL}>
          Clients
        </Link>
        <Link href="/admin/payments" className={PILL}>
          Payments &amp; Subscriptions
        </Link>
        <Link href="/admin/cases" className={PILL}>
          All Cases
        </Link>
        <Link href="/admin/money-ladder" className={PILL}>
          Money Ladder (Example)
        </Link>
        <Link href="/admin/cheatsheet" className={PILL}>
          Filing Bundles Cheatsheet — Owner
        </Link>
      </nav>

      <p className="mb-6 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Immigration with NIPTEI is not a law firm and is not affiliated with
        USCIS. We provide clerical and educational help only — no approval is
        guaranteed. Only a licensed attorney or a DOJ-Accredited Representative
        can give legal advice or represent a client (8 CFR 292.1).
      </p>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Loading the Owner view…</p>
      )}
      {load.kind === "signed_out" && (
        <p className="rounded border border-slate-300 bg-white px-4 py-6 text-sm text-slate-600">
          Sign in with your founder account — or the admin spare key — to
          see the Owner view.{" "}
          <a className="font-semibold text-blue-700 underline" href={appPath("/login")}>
            Sign in →
          </a>
        </p>
      )}
      {load.kind === "error" && (
        <p className="rounded border border-red-300 bg-red-50 px-4 py-6 text-sm text-red-800">
          {load.message}
        </p>
      )}

      {load.kind === "ready" && (
        <div className="space-y-8">
          <section aria-label="Verification queue">
            <h2 className="text-lg font-semibold text-slate-900">
              Verification queue
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {load.pendingVerifications === 0
                ? "Nobody is waiting — every preparer, attorney and nonprofit verification has been decided."
                : `${load.pendingVerifications} account${load.pendingVerifications === 1 ? " is" : "s are"} waiting for a verification decision.`}
            </p>
            <p className="mt-2">
              <Link
                href="/admin/verifications"
                className="text-sm font-semibold text-blue-700 underline"
              >
                Open the verification queue →
              </Link>
            </p>
          </section>

          <section aria-label="Shops on the platform">
            <h2 className="text-lg font-semibold text-slate-900">
              Shops — the frame only
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Every storefront on the platform: that it exists, its public
              page, how many cases it carries, its rent status and its
              verification status. A shop&apos;s case contents stay sealed
              inside that shop — contents open only on a client complaint
              or a support request, with the access logged first
              (Two-House Law).
            </p>
            {load.shops.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">
                No shops exist yet — no professional profile has been
                created on the platform.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-300 text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-semibold">Shop</th>
                      <th className="py-2 pr-3 font-semibold">Public page</th>
                      <th className="py-2 pr-3 font-semibold">Verification</th>
                      <th className="py-2 pr-3 font-semibold">Rent</th>
                      <th className="py-2 pr-3 font-semibold">Cases</th>
                      <th className="py-2 font-semibold">Complaint flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.shops.map((shop) => (
                      <tr
                        key={shop.accountId}
                        className="border-b border-slate-200 align-top"
                      >
                        <td className="py-2 pr-3">
                          <span className="font-medium text-slate-900">
                            {shop.companyName || shop.ownerName || shop.email}
                          </span>
                          {shop.isFounder ? (
                            <span className="mt-0.5 block text-xs text-slate-500">
                              Main House — you. Not a tenant shop.
                            </span>
                          ) : (
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {words(shop.role)}
                              {shop.ownerName ? ` · ${shop.ownerName}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          {shop.isFounder ? (
                            <span className="text-slate-500">
                              No storefront — the platform itself is your
                              shop
                            </span>
                          ) : shop.publicPath ? (
                            <a
                              className="text-blue-600 underline"
                              href={appPath(shop.publicPath)}
                            >
                              {shop.publicPath}
                              {shop.isPublished ? "" : " (not published)"}
                            </a>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          {words(shop.verificationStatus)}
                          {shop.isVerified ? " · verified" : ""}
                        </td>
                        <td className="py-2 pr-3">
                          {words(shop.rentPlan)} · {words(shop.rentStatus)}
                          {shop.rentPeriodEnd
                            ? ` · through ${shop.rentPeriodEnd.slice(0, 10)}`
                            : ""}
                        </td>
                        <td className="py-2 pr-3">{shop.caseCount}</td>
                        <td className="py-2">
                          {shop.complaintFlags === null
                            ? "Not readable yet"
                            : shop.complaintFlags.total === 0
                              ? "None recorded"
                              : `${shop.complaintFlags.open} open / ${shop.complaintFlags.total} filed`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {load.complaintFlagsNote && (
              <p className="mt-2 text-xs text-slate-500">
                {load.complaintFlagsNote}
              </p>
            )}
          </section>

          <StateCoveragePanel />

          <section aria-label="Owner tools">
            <h2 className="text-lg font-semibold text-slate-900">
              Owner tools
            </h2>
            <ul className="mt-2 space-y-2 text-sm">
              <li>
                <Link href="/admin/cheatsheet" className="font-semibold text-blue-700 underline">
                  Filing Bundles Cheatsheet
                </Link>{" "}
                — your desk reference: every bundle, every form, the locked
                prices.
              </li>
              <li>
                <Link href="/admin/clients" className="font-semibold text-blue-700 underline">
                  Clients
                </Link>{" "}
                — every account on the platform, read-only.
              </li>
              <li>
                <Link href="/admin/payments" className="font-semibold text-blue-700 underline">
                  Payments &amp; Subscriptions
                </Link>{" "}
                — subscriptions and paid invoices, read from the records —
                never typed in by hand.
              </li>
              <li>
                <Link href="/admin/money-ladder" className="font-semibold text-blue-700 underline">
                  Money Ladder (Example)
                </Link>{" "}
                — the worked example of what 100 DIY clients can become.
                Example only — not real records, not a promise.
              </li>
              <li>
                <Link href="/admin/launch-readiness" className="font-semibold text-blue-700 underline">
                  Launch Readiness
                </Link>{" "}
                — the pre-flight board: can the platform take and fulfil
                money today? Every link probed live, and the links only
                the Stripe Dashboard can prove are labelled as such.
              </li>
              <li>
                <Link href="/admin/shop-scorecard" className="font-semibold text-blue-700 underline">
                  Shop Quality Scorecard
                </Link>{" "}
                — how each shop is doing: verification, rent, cases,
                paid orders, document retake rate — real tallies only,
                and &ldquo;collecting&rdquo; wherever the records cannot
                defend a number yet.
              </li>
              <li>
                <Link href="/admin/privacy-requests" className="font-semibold text-blue-700 underline">
                  Privacy Requests
                </Link>{" "}
                — clients asking for a copy of their file, or for their
                account and file to be deleted. You decide each one by
                hand; the answer you record is the answer they read.
              </li>
              <li>
                <Link href="/preparer-dashboard" className="font-semibold text-blue-700 underline">
                  Office Assistant
                </Link>{" "}
                — the virtual assistant&rsquo;s panel lives in the
                preparer dashboard, on the Assistant tab: the morning
                brief, every automation with its pause switch, the
                drafts waiting for a human, and everything it has
                sent or queued.
              </li>
              <li>
                <Link href="/admin/books" className="font-semibold text-blue-700 underline">
                  Books &amp; Taxes
                </Link>{" "}
                — the year by month and house, expenses and refunds
                included; our fee and the USCIS fee always separate.
              </li>
              <li>
                <Link href="/admin/complaints" className="font-semibold text-blue-700 underline">
                  Complaints
                </Link>{" "}
                — what clients filed, in the open. Opening a
                storefront case&apos;s contents from a complaint
                writes the logged grant first (Two-House Law).
              </li>
              <li>
                <Link href="/admin/audit" className="font-semibold text-blue-700 underline">
                  Audit Log
                </Link>{" "}
                — every recorded action, filterable by house, case
                and actor. Read-only.
              </li>
            </ul>
          </section>

          <section aria-label="Already in your Command Center">
            <h2 className="text-lg font-semibold text-slate-900">
              Already in your Command Center
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              These owner surfaces live in Preparer view — they are linked
              here, not copied, so each one keeps a single home:
            </p>
            <ul className="mt-2 space-y-2 text-sm">
              <li>
                <Link href="/preparer-dashboard" className="font-semibold text-blue-700 underline">
                  Filing Desk (Cases tab)
                </Link>{" "}
                — attorney Desk cases: assign them and mark Desk fees paid.
              </li>
              <li>
                <Link href="/preparer-dashboard" className="font-semibold text-blue-700 underline">
                  Path to $20K (Revenue tab)
                </Link>{" "}
                — the plan against the real orders, targets labelled as
                targets until real orders exist.
              </li>
              <li>
                <Link href="/preparer-dashboard" className="font-semibold text-blue-700 underline">
                  Marketing (Marketing tab)
                </Link>{" "}
                — real leads by source and language, and the email sending
                state.
              </li>
            </ul>
          </section>

          <section aria-label="Download your business">
            <h2 className="text-lg font-semibold text-slate-900">
              Download your business
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Your file is yours. One JSON document carries everything at
              once; each CSV carries one section. Main House records export
              in full; tenant shops export as frames only — per-shop case
              counts by status, never a tenant&apos;s case contents
              (Two-House Law). Accounts use safe columns only — no hashes,
              tokens, keys, dates of birth or addresses. Every download is
              written to the audit log. If the Filing Desk table is not
              live yet (migration 0062), that section says so honestly
              instead of pretending to be complete.
            </p>
            <p className="mt-3">
              <button
                type="button"
                className={PILL}
                onClick={() =>
                  downloadExport("/api/admin/export?format=json", "niptei-owner-export.json")
                }
              >
                Download everything (JSON)
              </button>
            </p>
            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              {EXPORT_CSV_SECTIONS.map((s) => (
                <li key={s.section}>
                  <button
                    type="button"
                    className={PILL}
                    onClick={() =>
                      downloadExport(
                        `/api/admin/export?format=csv&section=${s.section}`,
                        `niptei-owner-export-${s.section}.csv`
                      )
                    }
                  >
                    {s.label} (CSV)
                  </button>
                </li>
              ))}
            </ul>
            {exportNote && (
              <p className="mt-2 text-sm text-red-700">{exportNote}</p>
            )}
          </section>

          <section aria-label="The spare key">
            <h2 className="text-lg font-semibold text-slate-900">
              The spare key
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              The admin account (nipteiapp@gmail.com) is now your spare
              key. It is not merged and not removed: it still signs in the
              same way and reaches everything here, unchanged — keep it
              for recovery. Day to day, this Owner view is reached from
              your own founder login. One honest limit: the platform-wide
              All Cases read stays on the admin login, because it returns
              case contents — and under the Two-House Law contents stay
              sealed. This view shows frames only.
            </p>
          </section>
        </div>
      )}

      <footer className="mt-8 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </footer>
    </main>
  );
}
