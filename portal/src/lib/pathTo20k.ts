// Path to $20,000/month — pure math for the owner panel (Dec 11, 2026).
//
// The plan side is the founder's Dec 10, 2026 plan: $13,500/mo of
// services across 30 cases, plus recurring memberships and professional
// rent. The actual side is fed ONLY from real rows by
// /api/owner-panels — this lib never invents a number. Until a line has
// real data it is reported in "plan" mode, and the panel prints the
// mathLines below verbatim so the owner always sees which numbers are
// actual and which are still the plan.

export const PATH_TO_20K_TARGET_CENTS = 2_000_000;

/** The real average replaces the plan average only once this many paid
 *  orders exist — below that, one order would swing the "average". */
export const MIN_PAID_ORDERS_TO_AVERAGE = 5;

export const PLAN_20K = {
  servicesCents: 1_350_000,
  servicesCases: 30,
  // $13,500 ÷ 30 cases = $450 per case — the plan's implied average,
  // a target, not an actual average.
  planAverageCaseCents: 45_000,
  members: { count: 350, eachCents: 1000 },
  preparers: { count: 50, eachCents: 4900 },
  attorneys: { count: 6, eachCents: 9900 },
} as const;

/** Plan recurring revenue: 350 members × $10 + 50 preparers × $49 +
 *  6 attorneys × $99 = $6,544/mo. */
export function planRecurringCents(): number {
  return (
    PLAN_20K.members.count * PLAN_20K.members.eachCents +
    PLAN_20K.preparers.count * PLAN_20K.preparers.eachCents +
    PLAN_20K.attorneys.count * PLAN_20K.attorneys.eachCents
  );
}

export interface PathTo20kActuals {
  membersCount: number;
  membersMonthlyCents: number;
  rentPayerCount: number;
  rentMonthlyCents: number;
  ordersThisMonthCount: number;
  ordersThisMonthServiceCents: number;
  paidOrdersAllTimeCount: number;
  paidOrdersAllTimeServiceCents: number;
}

export interface PathTo20kLine {
  mode: "actual" | "plan";
  actualCents: number;
  planCount: number;
  planEachCents: number;
}

export interface PathTo20kResult {
  targetCents: number;
  recurringActualCents: number;
  servicesActualCents: number;
  runRateCents: number;
  gapCents: number;
  averageOrderCents: number;
  averageBasis: "actual" | "plan";
  averageOrderCount: number;
  clientsNeeded: number;
  lines: {
    members: PathTo20kLine;
    rent: PathTo20kLine;
    services: {
      mode: "actual" | "plan";
      actualCents: number;
      planCents: number;
      planCases: number;
    };
  };
  mathLines: string[];
}

/** "$1,234" / "$1,234.56" formatting for the plain-English math lines. */
export function fmt$(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return remainder === 0
    ? `${sign}$${grouped}`
    : `${sign}$${grouped}.${remainder.toString().padStart(2, "0")}`;
}

export function computePathTo20k(actuals: PathTo20kActuals): PathTo20kResult {
  const targetCents = PATH_TO_20K_TARGET_CENTS;
  const recurringActualCents =
    actuals.membersMonthlyCents + actuals.rentMonthlyCents;
  const servicesActualCents = actuals.ordersThisMonthServiceCents;
  const runRateCents = recurringActualCents + servicesActualCents;
  const gapCents = Math.max(0, targetCents - runRateCents);

  const averageBasis: "actual" | "plan" =
    actuals.paidOrdersAllTimeCount >= MIN_PAID_ORDERS_TO_AVERAGE
      ? "actual"
      : "plan";
  const averageOrderCents =
    averageBasis === "actual" && actuals.paidOrdersAllTimeCount > 0
      ? Math.floor(
          actuals.paidOrdersAllTimeServiceCents /
            actuals.paidOrdersAllTimeCount,
        )
      : PLAN_20K.planAverageCaseCents;
  const averageOrderCount =
    averageBasis === "actual" ? actuals.paidOrdersAllTimeCount : 0;
  const clientsNeeded =
    gapCents > 0 && averageOrderCents > 0
      ? Math.ceil(gapCents / averageOrderCents)
      : 0;

  const membersMode: "actual" | "plan" = actuals.membersCount > 0 ? "actual" : "plan";
  const rentMode: "actual" | "plan" = actuals.rentPayerCount > 0 ? "actual" : "plan";
  const servicesMode: "actual" | "plan" =
    actuals.ordersThisMonthCount > 0 ? "actual" : "plan";

  const mathLines: string[] = [
    `Run-rate now: ${fmt$(recurringActualCents)}/mo recurring + ${fmt$(servicesActualCents)} collected this month = ${fmt$(runRateCents)}/mo.`,
    `Gap to $20,000/mo: ${fmt$(gapCents)}.`,
  ];
  if (averageBasis === "actual") {
    mathLines.push(
      `Average service revenue per paid order: ${fmt$(averageOrderCents)} (from ${actuals.paidOrdersAllTimeCount} paid orders).`,
    );
  } else {
    mathLines.push(
      `Average service revenue per paid order: ${fmt$(PLAN_20K.planAverageCaseCents)} (the Dec 10 plan's implied average: $13,500 ÷ 30 cases — a target, not your actual average; it switches to your real average at ${MIN_PAID_ORDERS_TO_AVERAGE} paid orders).`,
    );
  }
  mathLines.push(
    `Clients still needed: ceil(${fmt$(gapCents)} ÷ ${fmt$(averageOrderCents)}) = ${clientsNeeded}.`,
  );
  mathLines.push(
    `Plan, for comparison: ${fmt$(PLAN_20K.servicesCents)}/mo of services (${PLAN_20K.servicesCases} cases) + ${fmt$(planRecurringCents())}/mo recurring (350 members × $10, 50 preparers × $49, 6 attorneys × $99).`,
  );

  return {
    targetCents,
    recurringActualCents,
    servicesActualCents,
    runRateCents,
    gapCents,
    averageOrderCents,
    averageBasis,
    averageOrderCount,
    clientsNeeded,
    lines: {
      members: {
        mode: membersMode,
        actualCents: actuals.membersMonthlyCents,
        planCount: PLAN_20K.members.count,
        planEachCents: PLAN_20K.members.eachCents,
      },
      rent: {
        mode: rentMode,
        actualCents: actuals.rentMonthlyCents,
        planCount: PLAN_20K.preparers.count + PLAN_20K.attorneys.count,
        planEachCents: PLAN_20K.preparers.eachCents,
      },
      services: {
        mode: servicesMode,
        actualCents: servicesActualCents,
        planCents: PLAN_20K.servicesCents,
        planCases: PLAN_20K.servicesCases,
      },
    },
    mathLines,
  };
}
