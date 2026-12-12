// /staff-dashboard — the staff member's home (Dec 12, 2026,
// shop staff seat, migration 0064, src/lib/staffSeat.ts).
//
// A staff member works in ONE shop, under the owner's name. This
// page states that scope in plain words — what they can do and
// what stays with the owner — then mounts the shop's real work:
// the shop's cases (GET /api/my-cases, staff branch: cases
// assigned to the OWNER, money redacted), the document review
// queue (GET /api/documents/review, staff branch), and — for
// attorney shops only — the Filing Desk section (staff view +
// send clerically; the Desk case's attorney is the owner).
// Everything is scoped server-side; a staff account whose seat
// was revoked gets the honest not-active state, never another
// shop's data.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import AssignedCasesSection from "@/components/comms/AssignedCasesSection";
import DocumentReviewQueue from "@/components/preparer/DocumentReviewQueue";
import FilingDeskSection from "@/components/attorney/FilingDeskSection";

interface StaffShopInfo {
  ownerName: string;
  ownerRole: string;
  plan: string | null;
}

export default function StaffDashboardPage() {
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "signed_out" }
    | { kind: "error"; message: string }
    | { kind: "ready"; shop: StaffShopInfo }
  >({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled)
          setState({
            kind: "error",
            message:
              "Supabase is not connected in this build, so your shop cannot be read.",
          });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setState({ kind: "signed_out" });
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/staff-seat"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          mode?: string;
          error?: string;
          shop?: StaffShopInfo;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || body.mode !== "staff" || !body.shop) {
          setState({
            kind: "error",
            message:
              body.error ??
              "Your staff seat is not active. Ask your shop to invite you again.",
          });
          return;
        }
        setState({ kind: "ready", shop: body.shop });
      } catch {
        if (!cancelled)
          setState({ kind: "error", message: "Your shop could not be read." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isAttorneyShop =
    state.kind === "ready" && state.shop.ownerRole === "attorney";

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Your staff dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">
          Immigration with NIPTEI — clerical help only; not a law firm, not
          affiliated with USCIS, no approval guarantee.
        </p>
      </header>

      {state.kind === "loading" && (
        <p role="status" className="mt-6 text-sm text-slate-600">
          Reading your shop…
        </p>
      )}
      {state.kind === "signed_out" && (
        <p className="mt-6 text-sm text-slate-700">
          Sign in first.{" "}
          <Link href="/login" className="font-semibold text-blue-700 underline">
            Sign in →
          </Link>
        </p>
      )}
      {state.kind === "error" && (
        <section className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 shadow-sm">
          <h2 className="text-lg font-semibold">Your staff seat is not active</h2>
          <p className="mt-2 text-sm text-slate-700">{state.message}</p>
        </section>
      )}

      {state.kind === "ready" && (
        <>
          <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-lg font-semibold">
              You work in {state.shop.ownerName}&apos;s{" "}
              {state.shop.ownerRole === "attorney" ? "office" : "shop"}
            </h2>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">You can</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  <li>See the shop&apos;s cases, documents and deadlines</li>
                  <li>Review documents (your reviews carry your name)</li>
                  <li>Send and read case messages as the shop</li>
                  <li>Read and write the shop&apos;s case notes and to-dos</li>
                  {isAttorneyShop && (
                    <li>View the Filing Desk and send cases to it for the attorney</li>
                  )}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Only the owner can
                </h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  <li>Rent, billing and Stripe</li>
                  <li>Prices and services</li>
                  <li>The shop&apos;s verification</li>
                  <li>Invite or remove staff</li>
                  <li>Sign off student work, sign a G-28, or file anything</li>
                </ul>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              You never see the shop&apos;s money — invoices and balances
              stay with the owner.
            </p>
          </section>

          <div className="mt-6">
            <AssignedCasesSection title="Your shop's cases" />
          </div>

          <section
            aria-label="Document review queue"
            className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <DocumentReviewQueue />
          </section>

          {isAttorneyShop && (
            <div className="mt-6">
              <FilingDeskSection />
            </div>
          )}
        </>
      )}
    </main>
  );
}
