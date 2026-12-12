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
  nurture: {
    sequenceSteps: string[];
    draftsReady: boolean;
    sendingBlocked: boolean;
    /** The blocker text when sendingBlocked is true; null when the
     *  opt-out probe passed and no blocker stands. */
    blocker: string | null;
    /** The one real unsubscribe address (lib/seo UNSUBSCRIBE_URL). */
    unsubscribeUrl: string;
    /** Opt-outs recorded so far (count only, never addresses);
     *  null when the storage probe did not pass. */
    optOutsRecorded: number | null;
    honestyLine: string;
  };
}

export interface OwnerPanelsData {
  revenue: OwnerRevenue;
  marketing: OwnerMarketing;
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
    const body = (await res.json()) as { ok?: boolean; revenue?: OwnerRevenue; marketing?: OwnerMarketing };
    if (!res.ok || !body.ok || !body.revenue || !body.marketing) {
      return { status: "error", message: "The owner panels could not be read. Nothing is shown as if it were real — try again in a moment." };
    }
    return { status: "ready", data: { revenue: body.revenue, marketing: body.marketing } };
  } catch {
    return { status: "error", message: "The owner panels could not be read. Nothing is shown as if it were real — try again in a moment." };
  }
}
