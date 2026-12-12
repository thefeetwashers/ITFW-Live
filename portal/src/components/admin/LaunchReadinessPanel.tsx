// Launch Readiness board (Dec 12, 2026 — Expert Additions Round 2).
//
// The Phase-0 pre-flight: can this platform take and fulfil money
// today? Every line is one link in the chain, fetched live from
// GET /api/admin/launch-readiness — an owner-gated route that
// PROBES (real table reads, configuration presence) and says
// "cannot be probed from here" for the two links that live behind
// the founder's Stripe Dashboard login. This component renders
// exactly what the route measured; it computes nothing and upgrades
// no state. A tenant who navigates here sees the route's refusal,
// never the board.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import type {
  LaunchReadiness,
  ReadinessLine,
  ReadinessState,
} from "@/lib/launchReadiness";
import OwnerViewSwitch from "@/components/owner/OwnerViewSwitch";

type LoadState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; readiness: LaunchReadiness };

const PILL =
  "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:border-blue-400";
const PILL_ACTIVE =
  "rounded-full border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white";

const STATE_CHIP: Record<ReadinessState, { label: string; cls: string }> = {
  ready: {
    label: "Ready",
    cls: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  missing: {
    label: "Missing",
    cls: "border-rose-300 bg-rose-50 text-rose-800",
  },
  gated: {
    label: "Waiting on a founder step",
    cls: "border-amber-300 bg-amber-50 text-amber-800",
  },
  unprobeable: {
    label: "Cannot be probed from here",
    cls: "border-slate-300 bg-slate-100 text-slate-700",
  },
  error: {
    label: "Check failed",
    cls: "border-rose-300 bg-rose-50 text-rose-800",
  },
};

const EVIDENCE_WORDS: Record<ReadinessLine["evidence"], string> = {
  probe: "Probed just now — a real read",
  env: "Server setting — presence only, no value shown",
  code: "A fact about the shipped code",
};

function LineRow({ line }: { line: ReadinessLine }) {
  const chip = STATE_CHIP[line.state];
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-900">{line.label}</span>
        <span
          className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${chip.cls}`}
        >
          {chip.label}
        </span>
        <span className="text-xs text-slate-500">
          {EVIDENCE_WORDS[line.evidence]}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-700">{line.detail}</p>
    </li>
  );
}

export default function LaunchReadinessPanel() {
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
              "Supabase is not connected in this build, so the readiness board cannot be read.",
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
        const res = await fetch(apiUrl("/api/admin/launch-readiness"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          readiness?: LaunchReadiness;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.readiness) {
          setLoad({
            kind: "error",
            message: body.error ?? "The readiness board could not be read.",
          });
          return;
        }
        setLoad({ kind: "ready", readiness: body.readiness });
      } catch {
        if (!cancelled)
          setLoad({
            kind: "error",
            message: "The readiness board could not be read — the request failed.",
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
        <h1 className="text-2xl font-bold text-slate-900">Launch readiness</h1>
        <p className="mt-1 text-sm text-slate-600">
          The pre-flight board: can this platform take and fulfil money
          today? Every line is probed or labelled with how it is known —
          nothing here is asserted without a check behind it, and the
          two links that live in the Stripe Dashboard say so plainly.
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
        <span className={PILL_ACTIVE} aria-current="page">
          Launch readiness
        </span>
        <Link href="/admin/shop-scorecard" className={PILL}>
          Shop scorecard
        </Link>
      </nav>

      {load.kind === "loading" && (
        <p className="text-sm text-slate-600">Probing the chain…</p>
      )}

      {load.kind === "signed_out" && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Sign in first — this board only answers the founder&apos;s own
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
          <section
            aria-label="Verdicts"
            className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              The verdicts — computed from the lines below
            </h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-slate-800">
              {load.readiness.verdicts.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Checked at {load.readiness.checkedAt} — probed live when
              this page loaded, not remembered from an earlier visit.
            </p>
          </section>

          <ul className="space-y-3">
            {load.readiness.lines.map((line) => (
              <LineRow key={line.key} line={line} />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
