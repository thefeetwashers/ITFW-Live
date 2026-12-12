// Shop Quality Scorecard (Dec 12, 2026 — Expert Additions Round 2).
//
// The enforcement companion to the Owner view's shop frames: how
// each shop is DOING, from signals the records honestly support.
// This component renders exactly what GET
// /api/admin/shop-scorecard tallied — it computes no rate and no
// score of its own. Where the route says "collecting" (no reviewed
// documents yet, Desk/sign-off tables not live, no complaint record
// in existence), the page prints the collecting words, never a
// number. A tenant who navigates here sees the route's refusal.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import type { ShopScorecard } from "@/lib/shopScorecard";
import OwnerViewSwitch from "@/components/owner/OwnerViewSwitch";

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; scorecard: ShopScorecard };

const PILL =
  "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400";
const PILL_ACTIVE =
  "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white";

function words(stored: string): string {
  return stored.replace(/_/g, " ");
}

function Collecting({ children }: { children: string }) {
  return <span className="text-slate-500 italic">{children}</span>;
}

export default function ShopScorecardPanel() {
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setLoad({
            kind: "error",
            message:
              "Supabase is not connected in this build, so the scorecard cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setLoad({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/admin/shop-scorecard"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          scorecard?: ShopScorecard;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.scorecard) {
          setLoad({
            kind: "error",
            message: body.error ?? "The scorecard could not be read.",
          });
          return;
        }
        setLoad({ kind: "ready", scorecard: body.scorecard });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The scorecard could not be read — the request failed.",
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Shop quality scorecard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          How each shop is doing — read live from the records, frames
          only: no shop&apos;s case contents are opened here. Where a
          signal has no data yet, this page says &ldquo;collecting&rdquo;
          instead of printing a number the records cannot defend.
          There is no combined score.
        </p>
      </header>

      <div className="mb-6">
        <OwnerViewSwitch active="owner" />
      </div>

      <nav aria-label="Owner tools" className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/admin" className={PILL}>
          Owner
        </Link>
        <Link href="/admin/verifications" className={PILL}>
          Verifications
        </Link>
        <Link href="/admin/clients" className={PILL}>
          Clients
        </Link>
        <Link href="/admin/payments" className={PILL}>
          Payments
        </Link>
        <Link href="/admin/money-ladder" className={PILL}>
          Money ladder
        </Link>
        <Link href="/admin/launch-readiness" className={PILL}>
          Launch readiness
        </Link>
        <span className={PILL_ACTIVE} aria-current="page">
          Shop scorecard
        </span>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Reading the scorecard…</p>
      )}

      {load.kind === "signed_out" && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Sign in first — this page only answers the founder&apos;s own
          login or the admin account.{" "}
          <a className="font-semibold text-blue-700 underline" href={appPath("/login")}>
            Go to sign in
          </a>
        </p>
      )}

      {load.kind === "error" && (
        <p className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">
          {load.message}
        </p>
      )}

      {load.kind === "ready" && (
        <>
          <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
            {load.scorecard.collectingNote}
          </p>
          <ul className="space-y-3">
            {load.scorecard.shops.map((shop) => (
              <li
                key={shop.accountId}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-slate-900">
                    {shop.companyName || shop.ownerName || shop.slug}
                  </span>
                  {shop.isFounder ? (
                    <span className="rounded-full border border-blue-300 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">
                      Main House — you
                    </span>
                  ) : null}
                  <span className="text-xs text-slate-500">
                    {words(shop.role)}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-medium text-slate-500">Verification</dt>
                    <dd className="text-slate-800">
                      {shop.isVerified
                        ? "Verified"
                        : words(shop.verificationStatus) || "Not recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">Rent</dt>
                    <dd className="text-slate-800">
                      {words(shop.rentStatus) || "No plan"}
                      {shop.rentPlan ? ` · ${words(shop.rentPlan)}` : ""}
                      {shop.rentPeriodEnd
                        ? ` · through ${shop.rentPeriodEnd.slice(0, 10)}`
                        : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">Cases</dt>
                    <dd className="text-slate-800">{shop.caseCount}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">Paid orders</dt>
                    <dd className="text-slate-800">{shop.paidOrderCount}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">
                      Document retake rate
                    </dt>
                    <dd className="text-slate-800">
                      {shop.documents.retakeRatePct === null ? (
                        <Collecting>
                          Collecting — no reviewed documents yet
                        </Collecting>
                      ) : (
                        <>
                          {shop.documents.retakeRatePct}% (
                          {shop.documents.retakes} of{" "}
                          {shop.documents.reviewed} reviewed documents sent
                          back)
                        </>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">Filing Desk</dt>
                    <dd className="text-slate-800">
                      {load.scorecard.deskTable === "not_live" ? (
                        <Collecting>
                          Collecting — the Desk tables are not live yet
                          (migration 0062)
                        </Collecting>
                      ) : load.scorecard.deskTable === "unreadable" ? (
                        <Collecting>
                          Could not be read — no number is shown
                        </Collecting>
                      ) : shop.desk ? (
                        <>
                          {shop.desk.cases} case(s) sent ·{" "}
                          {shop.desk.completed} returned · fees paid{" "}
                          {shop.desk.feesPaid}, unpaid {shop.desk.feesUnpaid}
                        </>
                      ) : (
                        <Collecting>Attorneys only</Collecting>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">
                      Supervisor sign-offs
                    </dt>
                    <dd className="text-slate-800">
                      {load.scorecard.signoffTable === "not_live" ? (
                        <Collecting>
                          Collecting — the sign-off table is not live yet
                          (migration 0053)
                        </Collecting>
                      ) : load.scorecard.signoffTable === "unreadable" ? (
                        <Collecting>
                          Could not be read — no number is shown
                        </Collecting>
                      ) : shop.signoff ? (
                        <>
                          {shop.signoff.approved} approved ·{" "}
                          {shop.signoff.returned} returned ·{" "}
                          {shop.signoff.submitted} waiting
                        </>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-slate-500">Complaints</dt>
                    <dd className="text-slate-800">
                      <Collecting>
                        Collecting — no complaint record exists yet
                      </Collecting>
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-600">
            {load.scorecard.complaintsNote}
          </p>
        </>
      )}
    </main>
  );
}
