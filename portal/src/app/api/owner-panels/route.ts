// GET /api/owner-panels — the owner's money + marketing frame
// (Dec 11, 2026): the Path to $20,000/mo panel and the lead/marketing
// counts behind the Command Center owner view.
//
// Gate (the owner-cheatsheet precedent, /api/admin/cheatsheet): the
// caller is resolved with resolveDiyCaller from @/lib/diy, and ONLY
// role "admin" OR the founder's own account (isFounderAccountId —
// both founder logins) may read this. Everyone else gets 403 with the
// owner-frame error. A role in the request is never trusted.
//
// Real data only:
//   - subscriptions (migration 0037): active rows only; the monthly
//     equivalent of each row comes from LOCKED_STRIPE_PRICES
//     (@/lib/stripePrices) by price_key — a yearly price counts as
//     amount/12. A price_key not in the locked map contributes $0
//     (never a guessed amount).
//   - invoices (migration 0001): PAID rows only, service_fee_cents
//     only. Government fees (uscis_fee_cents) are NEVER revenue and
//     are not read into any total here.
//   - preparer_leads aggregates are COUNTS ONLY — no names, emails or
//     phones anywhere in this response.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { isFounderAccountId } from "@/lib/founder";
import { LOCKED_PRICE_BY_KEY } from "@/lib/stripePrices";
import { computePathTo20k, type PathTo20kActuals } from "@/lib/pathTo20k";
import { sitemapEntries, UNSUBSCRIBE_URL } from "@/lib/seo";
import { probeEmailOptOutStorage } from "@/lib/emailOptOut";
import { isEmailConfigured } from "@/lib/email";
import {
  evaluateNurtureSendingGate,
  NURTURE_GATE_REASON_SES,
} from "@/lib/leadNurtureSending";
import { readReconcileWarnings } from "@/lib/stripeReconcile";

export const runtime = "nodejs";

const MEMBER_KEYS = ["member_monthly", "member_yearly"];
const RENT_KEYS = [
  "subscription_preparer",
  "subscription_attorney",
  "subscription_doj_standard",
  "subscription_doj_full",
  "subscription_law_student",
  "subscription_employer",
];

// Same service-client pattern as /api/preparer-dashboard: env vars
// unset → null, and the route fails closed with 501 instead of reading.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Monthly-equivalent cents for one active subscription row, from the
 *  locked price map. Unknown keys contribute 0 — never guessed. */
function monthlyEquivalentCents(priceKey: string): number {
  const price = LOCKED_PRICE_BY_KEY[priceKey];
  if (!price) return 0;
  if (price.kind === "recurring_yearly") return Math.round(price.amountCents / 12);
  return price.amountCents;
}

interface CountBucket {
  key: string;
  count: number;
}

function topBuckets(counts: Map<string, number>, limit: number): CountBucket[] {
  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export async function GET(request: Request) {
  const caller = await resolveDiyCaller(request);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status },
    );
  }
  const accountId = caller.accountId;
  const service = serviceClient();
  if (!service) {
    return fail(
      "Supabase is not configured, so the owner panels cannot be read. Nothing is shown.",
      501,
    );
  }

  const { data: account, error: accountError } = await service
    .from("accounts")
    .select("id, role")
    .eq("id", accountId)
    .maybeSingle();
  if (accountError || !account) {
    return fail("No Immigration account exists for this login.", 403);
  }
  const role = typeof account.role === "string" ? account.role : "";
  if (role !== "admin" && !isFounderAccountId(accountId)) {
    return fail(
      "Owner view — the platform's money and marketing numbers are the owner's frame only.",
      403,
    );
  }

  // --- Recurring: active subscriptions --------------------------------
  const { data: subRows, error: subError } = await service
    .from("subscriptions")
    .select("price_key, status")
    .eq("status", "active");
  if (subError) return fail("Subscriptions could not be read.", 500);

  let membersCount = 0;
  let membersMonthlyCents = 0;
  let rentPayerCount = 0;
  let rentMonthlyCents = 0;
  const rentByKey: Record<string, { count: number; monthlyCents: number }> = {};
  for (const row of subRows ?? []) {
    const key = row.price_key as string;
    const monthly = monthlyEquivalentCents(key);
    if (MEMBER_KEYS.includes(key)) {
      membersCount += 1;
      membersMonthlyCents += monthly;
    } else if (RENT_KEYS.includes(key)) {
      rentPayerCount += 1;
      rentMonthlyCents += monthly;
      const bucket = rentByKey[key] ?? { count: 0, monthlyCents: 0 };
      bucket.count += 1;
      bucket.monthlyCents += monthly;
      rentByKey[key] = bucket;
    }
  }

  // --- Services: paid invoices, service fee only -----------------------
  // uscis_fee_cents is a government fee the platform passes through —
  // it is NEVER revenue and is deliberately not selected here.
  const { data: invoiceRows, error: invoiceError } = await service
    .from("invoices")
    .select("service_fee_cents, paid_at")
    .eq("status", "paid")
    .not("paid_at", "is", null);
  if (invoiceError) return fail("Paid invoices could not be read.", 500);

  const now = new Date();
  const monthStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
  let ordersThisMonthCount = 0;
  let ordersThisMonthServiceCents = 0;
  let paidOrdersAllTimeCount = 0;
  let paidOrdersAllTimeServiceCents = 0;
  for (const row of invoiceRows ?? []) {
    const cents = typeof row.service_fee_cents === "number" ? row.service_fee_cents : 0;
    const paidAt = row.paid_at as string;
    paidOrdersAllTimeCount += 1;
    paidOrdersAllTimeServiceCents += cents;
    if (paidAt >= monthStartIso) {
      ordersThisMonthCount += 1;
      ordersThisMonthServiceCents += cents;
    }
  }

  const actuals: PathTo20kActuals = {
    membersCount,
    membersMonthlyCents,
    rentPayerCount,
    rentMonthlyCents,
    ordersThisMonthCount,
    ordersThisMonthServiceCents,
    paidOrdersAllTimeCount,
    paidOrdersAllTimeServiceCents,
  };
  const path = computePathTo20k(actuals);

  // --- Marketing: lead counts only (no PII) ----------------------------
  const { data: leadRows, error: leadError } = await service
    .from("preparer_leads")
    .select("preferred_language, lead_source, service_interested, notes, created_at")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (leadError) return fail("Leads could not be read.", 500);

  const leads = leadRows ?? [];
  const languageCounts = new Map<string, number>();
  const leadSourceCounts = new Map<string, number>();
  const sourcePageCounts = new Map<string, number>();
  const serviceCounts = new Map<string, number>();
  let leadsThisMonth = 0;
  let noSourcePageCount = 0;
  let nurtureOptIns = 0;
  for (const row of leads) {
    const createdAt = row.created_at as string;
    if (createdAt >= monthStartIso) leadsThisMonth += 1;

    const language =
      typeof row.preferred_language === "string" && row.preferred_language
        ? row.preferred_language
        : "Not stated";
    languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);

    const leadSource =
      typeof row.lead_source === "string" && row.lead_source.trim()
        ? row.lead_source.trim()
        : "Not stated";
    leadSourceCounts.set(leadSource, (leadSourceCounts.get(leadSource) ?? 0) + 1);

    const notes = typeof row.notes === "string" ? row.notes : "";
    const sourceMatch = /Source page:\s*([^.]+)\./.exec(notes);
    if (sourceMatch && sourceMatch[1].trim()) {
      const page = sourceMatch[1].trim();
      sourcePageCounts.set(page, (sourcePageCounts.get(page) ?? 0) + 1);
    } else {
      noSourcePageCount += 1;
    }
    if (notes.includes("Nurture emails: OPTED IN")) nurtureOptIns += 1;

    const serviceInterested =
      typeof row.service_interested === "string" && row.service_interested.trim()
        ? row.service_interested.trim()
        : "Not stated";
    serviceCounts.set(serviceInterested, (serviceCounts.get(serviceInterested) ?? 0) + 1);
  }

  const bySourcePage = topBuckets(sourcePageCounts, 10);
  if (noSourcePageCount > 0) {
    bySourcePage.push({ key: "(no source page recorded)", count: noSourcePageCount });
  }

  // --- Nurture sending blocker: a REAL probe, not a hard-coded
  // string (Dec 12, 2026). The blocker stands until the opt-out
  // storage (email_opt_outs, migration 0063) actually answers:
  // "missing" = the migration has not run yet; "error" = the check
  // itself failed, so suppression cannot be proven. Only "ready"
  // lifts it. The /unsubscribe page + route are in the deployed
  // code (src/app/unsubscribe, src/app/api/unsubscribe); what this
  // probe verifies is the live storage behind them.
  const optOutProbe = await probeEmailOptOutStorage(service);
  let optOutsRecorded: number | null = null;
  if (optOutProbe === "ready") {
    const { count } = await service
      .from("email_opt_outs")
      .select("id", { count: "exact", head: true });
    optOutsRecorded = count ?? 0;
  }
  const nurtureBlocker =
    optOutProbe === "ready"
      ? null
      : optOutProbe === "missing"
        ? "Sending is blocked: the /unsubscribe page is built and live, but its opt-out storage is not — migration 0063 (email_opt_outs) has not been run yet, so an opt-out cannot be recorded or checked. No nurture email may send until the storage probe passes."
        : "Sending is blocked: the email opt-out storage could not be checked, so suppression cannot be proven. No nurture email may send until the check passes.";

  // --- Magnet scoreboard (Dec 12, 2026): registrations, first
  // response, and the nurture switch — real records only. -------
  // Registrations: professional_profiles rows (the three
  // professional roles). Registrations carry no marketing-source
  // tag in the schema, so they are grouped BY ROLE — the panel
  // says so rather than inventing a source.
  const { data: profileRows } = await service
    .from("professional_profiles")
    .select("role, created_at")
    .order("created_at", { ascending: false })
    .limit(5000);
  const roleCounts = new Map<string, number>();
  let registrationsThisMonth = 0;
  for (const row of profileRows ?? []) {
    const r = row as Record<string, unknown>;
    const roleKey = typeof r.role === "string" && r.role ? r.role : "Not stated";
    roleCounts.set(roleKey, (roleCounts.get(roleKey) ?? 0) + 1);
    if (typeof r.created_at === "string" && r.created_at >= monthStartIso) {
      registrationsThisMonth += 1;
    }
  }

  // First response + nurture sends: the audit_log rows the
  // Magnet Engine writes (actions lead_first_response /
  // nurture_step_sent; detail carries status / step only — never
  // an address). "Sent" counts a lead once, by its LATEST record.
  const { data: responseRows } = await service
    .from("audit_log")
    .select("entity_id, detail, created_at")
    .eq("action", "lead_first_response")
    .order("created_at", { ascending: false })
    .limit(5000);
  const latestResponseByLead = new Map<string, string>();
  let firstResponseLastStatus: string | null = null;
  let firstResponseLastAt: string | null = null;
  for (const row of responseRows ?? []) {
    const r = row as Record<string, unknown>;
    const detail = (r.detail ?? {}) as Record<string, unknown>;
    const status = typeof detail.status === "string" ? detail.status : "unknown";
    const entityId = String(r.entity_id);
    if (!latestResponseByLead.has(entityId)) {
      latestResponseByLead.set(entityId, status);
    }
    if (firstResponseLastAt === null && typeof r.created_at === "string") {
      firstResponseLastAt = r.created_at;
      firstResponseLastStatus = status;
    }
  }
  let firstResponsesSent = 0;
  for (const status of Array.from(latestResponseByLead.values())) {
    if (status === "sent") firstResponsesSent += 1;
  }
  const { count: nurtureStepsSent } = await service
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("action", "nurture_step_sent");

  // The single nurture sending switch, evaluated live: armed
  // only when the SES sender is connected AND the opt-out
  // storage probe passes. The blocker keeps its probe wording
  // (the panel's standing text); when storage is ready but the
  // sender is not, the SES reason is the blocker.
  const nurtureGate = await evaluateNurtureSendingGate({
    isEmailConfigured,
    probeOptOutStorage: async () => optOutProbe,
  });
  const magnetBlocker = nurtureGate.armed
    ? null
    : (nurtureBlocker ?? NURTURE_GATE_REASON_SES);

  // --- State coverage (Dec 12, 2026 — the state geo-gate) ---------------
  // Real checkout state decisions only (public.checkout_state_log,
  // migration 0064): every paid preparer-service checkout records
  // the client's OWN stated state + its research tier + the gate's
  // outcome. The report's job is the map completing itself: which
  // states real clients arrive from, and above all which
  // UNRESEARCHED states need research next. Counts only — no
  // names, no emails, no order detail. Until migration 0064 runs,
  // the probe answers honestly that logging has not started (the
  // gate itself already decides and refuses; only the log waits).
  const { data: stateRows, error: stateError } = await service
    .from("checkout_state_log")
    .select("client_state, geo_tier, outcome")
    .order("created_at", { ascending: false })
    .limit(5000);
  let stateCoverage: {
    loggingActive: boolean;
    note: string;
    byState: { state: string; tier: string; proceeded: number; blocked: number }[];
    unresearchedStates: string[];
    totalDecisions: number;
  };
  if (stateError || !stateRows) {
    stateCoverage = {
      loggingActive: false,
      note: "State logging has not started: migration 0064 (checkout_state_log) has not been run yet (Sitting A). The state gate itself is live — Tier 3 preparer checkouts are refused and every order's session metadata carries the client's state — but the per-state counts begin only when the log table exists.",
      byState: [],
      unresearchedStates: [],
      totalDecisions: 0,
    };
  } else {
    const byStateMap = new Map<
      string,
      { state: string; tier: string; proceeded: number; blocked: number }
    >();
    for (const row of stateRows) {
      const st = typeof row.client_state === "string" ? row.client_state : "";
      if (!st) continue;
      const tier = typeof row.geo_tier === "string" ? row.geo_tier : "";
      const entry =
        byStateMap.get(st) ?? { state: st, tier, proceeded: 0, blocked: 0 };
      if (row.outcome === "blocked_tier3") entry.blocked += 1;
      else entry.proceeded += 1;
      byStateMap.set(st, entry);
    }
    const byState = Array.from(byStateMap.values()).sort(
      (a, b) =>
        b.proceeded + b.blocked - (a.proceeded + a.blocked) ||
        a.state.localeCompare(b.state)
    );
    stateCoverage = {
      loggingActive: true,
      note: "Counts are gate decisions at checkout (a preparer-service checkout that passed the gate, or a Tier 3 refusal) — the client's own stated state each time, never an IP guess.",
      byState,
      unresearchedStates: byState
        .filter((s) => s.tier === "unresearched")
        .map((s) => s.state),
      totalDecisions: stateRows.length,
    };
  }

  // --- USCIS drift watch: the latest run's summary line, read from
  // the audit_log entry the weekly cron writes (action
  // uscis_drift_watch_run — counts + drifted codes only, never
  // amounts). No entry yet → null, and the panel says the watch has
  // not run; a failed read also stays null rather than inventing a
  // run. The watch REPORTS drift only — nothing here changes a fee
  // or an edition.
  let driftWatch: {
    lastRunAt: string;
    matchCount: number;
    driftCount: number;
    unverifiedCount: number;
    driftedCodes: string | null;
  } | null = null;
  try {
    const { data: driftRows } = await service
      .from("audit_log")
      .select("created_at, detail")
      .eq("action", "uscis_drift_watch_run")
      .order("created_at", { ascending: false })
      .limit(1);
    const row = driftRows?.[0] as
      | { created_at: string; detail: Record<string, unknown> | null }
      | undefined;
    if (row) {
      const detail = row.detail ?? {};
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
      driftWatch = {
        lastRunAt: row.created_at,
        matchCount: num(detail.match_count),
        driftCount: num(detail.drift_count),
        unverifiedCount: num(detail.unverified_count),
        driftedCodes:
          typeof detail.drifted_codes === "string" ? detail.drifted_codes : null,
      };
    }
  } catch {
    driftWatch = null;
  }

  // --- Stripe reconciliation warnings (Dec 12, 2026) ----------------
  // The daily sweep (GET /api/cron/reconcile-stripe, lib/
  // stripeReconcile) records every Stripe/platform mismatch as a
  // stripe_reconcile_warning in audit_log. The owner sees the
  // count + the most recent entries here — ids and kinds only,
  // never client data. A failed read answers count null (unknown),
  // never a fake zero.
  const reconcile = await readReconcileWarnings(service);

  return NextResponse.json({
    ok: true,
    revenue: {
      ...path,
      membersCount,
      rentByKey,
      ordersThisMonthCount,
      ordersThisMonthServiceCents,
      paidOrdersAllTimeCount,
    },
    marketing: {
      indexablePages: sitemapEntries().length,
      leads: {
        total: leads.length,
        thisMonth: leadsThisMonth,
        byLanguage: topBuckets(languageCounts, languageCounts.size),
        bySourcePage,
        byLeadSource: topBuckets(leadSourceCounts, leadSourceCounts.size),
        byService: topBuckets(serviceCounts, 10),
      },
      nurtureOptIns,
      registrations: {
        total: (profileRows ?? []).length,
        thisMonth: registrationsThisMonth,
        byRole: topBuckets(roleCounts, roleCounts.size),
      },
      firstResponse: {
        responded: latestResponseByLead.size,
        sent: firstResponsesSent,
        lastStatus: firstResponseLastStatus,
        lastAt: firstResponseLastAt,
      },
      nurture: {
        sequenceSteps: [
          "Their form's checklist",
          "News that affects their form — sent only when a news item actually matches it",
          "The free 15-minute call",
        ],
        draftsReady: true,
        sendingBlocked: !nurtureGate.armed,
        blocker: magnetBlocker,
        armed: nurtureGate.armed,
        gateReasons: nurtureGate.reasons,
        stepsSent: nurtureStepsSent ?? 0,
        unsubscribeUrl: UNSUBSCRIBE_URL,
        optOutsRecorded,
        honestyLine:
          "Search engines compound — this grows with every checklist and news post published.",
      },
      driftWatch,
    },
    stateCoverage,
    reconcile: {
      warningCount: reconcile.count,
      recent: reconcile.recent,
    },
  });
}
