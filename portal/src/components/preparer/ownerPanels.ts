// Shared fetch + types for GET /api/owner-panels — used by
// PathTo20kPanel and MarketingEnginePanel. The route is owner-only
// (403 for everyone else); both panels render that honestly.

import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";

export interface OwnerRevenueLine {
  mode: string;
  actualCents: number;
  planCount?: number;
  planEachCents?: number;
  planCents?: number;
  planCases?: number;
}

export interface OwnerRevenue {
  targetCents: number;
  recurringActualCents: number;
  servicesActualCents: number;
  runRateCents: number;
  gapCents: number;
  averageOrderCents: number;
  averageBasis: string;
  averageOrderCount: number;
  clientsNeeded: number;
  membersCount: number;
  rentByKey: Record<string, number>;
  ordersThisMonthCount: number;
  ordersThisMonthServiceCents: number;
  paidOrdersAllTimeCount: number;
  lines: {
    members: OwnerRevenueLine;
    rent: OwnerRevenueLine;
    services: OwnerRevenueLine;
  };
  mathLines: string[];
}

export interface OwnerLeadGroup {
  key: string;
  count: number;
}

export interface OwnerMarketing {
  indexablePages: number;
  leads: {
    total: number;
    thisMonth: number;
    byLanguage: OwnerLeadGroup[];
    bySourcePage: OwnerLeadGroup[];
    byLeadSource: OwnerLeadGroup[];
    byService: OwnerLeadGroup[];
    nurtureOptIns: number;
  };
  /** Magnet scoreboard: professional registrations (grouped by
   *  role — registrations carry no marketing-source tag). */
  registrations: {
    total: number;
    thisMonth: number;
    byRole: OwnerLeadGroup[];
  };
  /** Magnet scoreboard: the instant first response, from the
   *  audit_log records the response itself writes. */
  firstResponse: {
    responded: number;
    sent: number;
    lastStatus: string | null;
    lastAt: string | null;
  };
  nurture: {
    sequenceSteps: string[];
    draftsReady: boolean;
    sendingBlocked: boolean;
    /** The blocker text when sendingBlocked is true; null when the
     *  opt-out probe passed and no blocker stands. */
    blocker: string | null;
    /** The single sending switch (Magnet Engine): true only when
     *  the SES sender is connected AND the opt-out storage probe
     *  passes. */
    armed: boolean;
    /** Every reason the switch is off, in plain language. */
    gateReasons: string[];
    /** Nurture steps actually sent, from the audit log. */
    stepsSent: number;
    /** The one real unsubscribe address (lib/seo UNSUBSCRIBE_URL). */
    unsubscribeUrl: string;
    /** Opt-outs recorded so far (count only, never addresses);
     *  null when the storage probe did not pass. */
    optOutsRecorded: number | null;
    honestyLine: string;
  };
  /** The latest USCIS Fee & Edition Drift Watch run, from the
   *  audit_log summary line the weekly cron writes (counts only).
   *  Null when the watch has never run. The watch reports drift —
   *  it never changes a fee or an edition. */
  driftWatch: {
    lastRunAt: string;
    matchCount: number;
    driftCount: number;
    unverifiedCount: number;
    driftedCodes: string | null;
  } | null;
}

/** State coverage (Dec 12, 2026 — the state geo-gate): real
 *  checkout state decisions by state vs research tier, from
 *  public.checkout_state_log (migration 0064). loggingActive is
 *  false until that migration runs — the panel says so plainly
 *  instead of showing an empty map as if it were complete. */
export interface OwnerStateCoverage {
  loggingActive: boolean;
  note: string;
  byState: { state: string; tier: string; proceeded: number; blocked: number }[];
  unresearchedStates: string[];
  totalDecisions: number;
}

export interface OwnerReconcileWarning {
  kind: string;
  sessionId: string | null;
  invoiceId: string | null;
  repaired: boolean;
  at: string | null;
}

export interface OwnerReconcile {
  /** Total stripe_reconcile_warning rows in audit_log; null when
   *  the read failed — shown as unknown, never as zero. */
  warningCount: number | null;
  recent: OwnerReconcileWarning[];
}

export interface OwnerPanelsData {
  revenue: OwnerRevenue;
  marketing: OwnerMarketing;
  stateCoverage?: OwnerStateCoverage;
  reconcile: OwnerReconcile;
}

export type OwnerPanelsState =
  | { status: "loading" }
  | { status: "forbidden" }
  | { status: "error"; message: string }
  | { status: "ready"; data: OwnerPanelsData };

/** Fetch /api/owner-panels with the dashboard Bearer pattern. */
export async function fetchOwnerPanels(): Promise<OwnerPanelsState> {
  const sb = getSupabase();
  if (!sb) {
    return { status: "error", message: "Sign-in is not connected in this build, so this panel cannot be read." };
  }
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    return { status: "error", message: "Sign in first — this panel reads owner-only records." };
  }
  try {
    const res = await fetch(apiUrl("/api/owner-panels"), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 403) return { status: "forbidden" };
    const body = (await res.json()) as { ok?: boolean; revenue?: OwnerRevenue; marketing?: OwnerMarketing; stateCoverage?: OwnerStateCoverage; reconcile?: OwnerReconcile };
    if (!res.ok || !body.ok || !body.revenue || !body.marketing) {
      return { status: "error", message: "The owner panels could not be read. Nothing is shown as if it were real — try again in a moment." };
    }
    return {
      status: "ready",
      data: {
        revenue: body.revenue,
        marketing: body.marketing,
        stateCoverage: body.stateCoverage,
        reconcile: body.reconcile ?? { warningCount: null, recent: [] },
      },
    };
  } catch {
    return { status: "error", message: "The owner panels could not be read. Nothing is shown as if it were real — try again in a moment." };
  }
}
