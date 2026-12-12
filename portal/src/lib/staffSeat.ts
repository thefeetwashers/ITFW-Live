// Shop Staff Seat — Immigration with NIPTEI (Dec 12, 2026).
//
// FOUNDER DECISIONS (locked, Dec 12, 2026):
//   * The Preparer rent ($49/mo, plan preparer_pro_49) includes ONE
//     staff seat: "One staff seat included — your helper works in
//     your shop, under your name."
//   * The Attorney rent ($99/mo, plan attorney_pro_99) includes ONE
//     staff seat: "One staff seat included — your assistant works
//     in your office, under your name."
//   * A second seat is NOT sold. No price exists for one and none
//     may be invented — the invite surface states the limit line
//     verbatim (STAFF_SEAT_LIMIT_LINE).
//   * DOJ / nonprofit plans are NOT included: the rulings named
//     the $49 and $99 rows only. The entitlement map below carries
//     the explicit not-included entries (with the reason) so a
//     one-word founder ruling flips them later.
//
// WHAT A STAFF ACCOUNT IS: one named helper / assistant with their
// OWN login (accounts.role 'staff', migration 0064), scoped to
// exactly ONE shop — the inviting professional's
// professional_profiles row (public.shop_staff). Staff do the
// shop's clerical work. The permission matrix (staffCan) is the
// contract every route enforces server-side:
//   CAN (own shop only): view cases / documents / deadlines,
//     review documents (reviewed_by is the staff member's OWN
//     account id — attribution is never the owner's), send and
//     receive case messages as the shop side, read and write the
//     shop's shared case notes & to-dos (written under the
//     OWNER's preparer_id — one shared shop notebook), and, for
//     attorney shops only, view + send Filing Desk cases
//     clerically (the Desk case's attorney_id is the OWNER).
//   NEVER: rent / billing / Stripe, prices or services, the
//     shop's verification identity, inviting or removing staff,
//     student sign-off (the verified supervisor personally —
//     lib/supervisorSignoff.ts rejects 'staff' outright), G-28
//     signing or filing, owner / admin surfaces, any other house.
//
// STORAGE: public.shop_staff (migration 0064 — DRAFTED, Sitting-A
// candidate, NOT applied by this build). The seat limit also
// lives in the database (unique partial index: one live seat per
// shop). Until 0064 runs, the readers below report
// migrationPending and the routes answer an honest "not ready" —
// no seat can be invited, accepted, or used, and nothing pretends
// otherwise.
//
// LOGIN (no second account system is invented): staff sign in
// exactly like anyone else — their own accounts row, the normal
// /login flow, the 6-digit email code. They register free as a
// CLIENT first; accepting the invite flips that account's role
// to 'staff' and links it to the seat. Revoking the seat flips
// the role back to 'client'. The invite link is only how they
// were invited; the 6-digit code (returned to the OWNER once, to
// share verbally — the 0049 helper pattern) is the second factor,
// and it is NEVER in the invite email.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MyCaseSummary } from "./caseReadiness";

// ---------------------------------------------------------------------------
// Locked copy (founder, Dec 12, 2026 — verbatim, do not paraphrase).
// ---------------------------------------------------------------------------

export const STAFF_SEAT_LINE_PREPARER =
  "One staff seat included — your helper works in your shop, under your name.";
export const STAFF_SEAT_LINE_ATTORNEY =
  "One staff seat included — your assistant works in your office, under your name.";
/** The second-seat answer, everywhere a second seat could be asked for. */
export const STAFF_SEAT_LIMIT_LINE =
  "One seat is included in your rent. Additional seats are not offered yet.";
/** The migration that must run before any seat works. */
export const STAFF_SEAT_MIGRATION = "0064";
export const STAFF_SEAT_NOT_READY_MESSAGE =
  "Staff seats open as soon as the founder finishes the one-time database step for them (migration 0064). Nothing was saved.";

/** A staff invite lives 7 days (the 0049 helper pattern). */
export const STAFF_INVITE_TTL_DAYS = 7;

// ---------------------------------------------------------------------------
// Entitlement by plan (professional_profiles.subscription_plan).
// ---------------------------------------------------------------------------

export interface StaffSeatPlanEntitlement {
  included: boolean;
  /** The locked seat line for this plan, or null when not included. */
  line: string | null;
  /** Why — shown to the owner, recorded for the next ruling. */
  reason: string;
}

const DOJ_NOT_INCLUDED_REASON =
  "DOJ / nonprofit plans are not included in the staff-seat rulings — the founder's Dec 12, 2026 decisions named the $49 preparer row and the $99 attorney row only. One word from the founder flips this entry.";

export const STAFF_SEAT_PLAN_ENTITLEMENT: Record<
  string,
  StaffSeatPlanEntitlement
> = {
  preparer_pro_49: {
    included: true,
    line: STAFF_SEAT_LINE_PREPARER,
    reason:
      "Founder ruling, Dec 12, 2026: the $49/mo Preparer rent includes one staff seat.",
  },
  attorney_pro_99: {
    included: true,
    line: STAFF_SEAT_LINE_ATTORNEY,
    reason:
      "Founder ruling, Dec 12, 2026: the $99/mo Attorney rent includes one staff seat.",
  },
  nonprofit_standard_24_50: {
    included: false,
    line: null,
    reason: DOJ_NOT_INCLUDED_REASON,
  },
  nonprofit_full_49_50: {
    included: false,
    line: null,
    reason: DOJ_NOT_INCLUDED_REASON,
  },
  employer_49: {
    included: false,
    line: null,
    reason:
      "Employer plans carry no staff seat — the Dec 12, 2026 rulings named the preparer and attorney rows only.",
  },
  law_student_35: {
    included: false,
    line: null,
    reason:
      "Law students are supervised, never supervisors of a shop — no staff seat.",
  },
  free_draft: {
    included: false,
    line: null,
    reason: "A free / draft listing has no shop yet — no staff seat.",
  },
  none: {
    included: false,
    line: null,
    reason: "No subscription plan on file — no staff seat.",
  },
};

/** Entitlement for a plan value; an unknown plan is NOT entitled
 *  (fail closed — never grant a seat on a plan nobody ruled on). */
export function staffSeatEntitlementForPlan(
  plan: string | null | undefined
): StaffSeatPlanEntitlement {
  if (plan && STAFF_SEAT_PLAN_ENTITLEMENT[plan]) {
    return STAFF_SEAT_PLAN_ENTITLEMENT[plan];
  }
  return {
    included: false,
    line: null,
    reason:
      "That subscription plan carries no staff seat under the Dec 12, 2026 rulings.",
  };
}

// ---------------------------------------------------------------------------
// The invite decision — the pure gate, mirroring
// lib/paywall.ts decidePaidAccess semantics: evidence in (read
// server-side from the database, never from the client), decision
// out. Only an active subscription — or a 30-day trial still
// inside its trial end — carries the seat; 'past_due', 'canceled',
// 'unpaid' and 'none' never do, and a period end in the past
// denies even when the status row still says 'active' /
// 'trialing' (the webhook may lag — the period check is the
// safety net, exactly as in the paywall).
// ---------------------------------------------------------------------------

export interface SeatInviteEvidence {
  /** accounts.role of the would-be shop owner. */
  role: string;
  /** professional_profiles.subscription_plan, or null. */
  plan: string | null;
  /** professional_profiles.subscription_status, or null. */
  subscriptionStatus: string | null;
  /** professional_profiles.current_period_end, or null. */
  currentPeriodEnd: string | null;
  /** Founder exemption (lib/founderExemption.ts), decided
   *  server-side from the account id / email. Her shop is a
   *  preparer shop; the seat rides the same exemption. */
  isFounderExempt: boolean;
  /** A live seat row already exists (status invited or accepted). */
  seatOccupied: boolean;
  /** Migration 0064 has not run — the shop_staff table is absent. */
  migrationPending: boolean;
}

export interface SeatInviteDecision {
  allowed: boolean;
  /** Plain-English reason, shown to the owner. */
  reason: string;
  /** The plan the decision was made under, or null. */
  plan: string | null;
}

export function decideSeatInvite(
  evidence: SeatInviteEvidence
): SeatInviteDecision {
  if (evidence.migrationPending) {
    return {
      allowed: false,
      reason: STAFF_SEAT_NOT_READY_MESSAGE,
      plan: evidence.plan,
    };
  }

  // Founder exemption first (the paywall's guard-first rule): her
  // preparer shop carries the seat by exemption, not by payment.
  // The seat limit still applies — one seat, like every shop.
  if (evidence.isFounderExempt) {
    if (evidence.seatOccupied) {
      return { allowed: false, reason: STAFF_SEAT_LIMIT_LINE, plan: "preparer_pro_49" };
    }
    return {
      allowed: true,
      reason:
        "Founder — exempt from the $49/month preparer fee; the included staff seat rides the same exemption.",
      plan: "preparer_pro_49",
    };
  }

  // Only a preparer or an attorney holds a shop seat. A nonprofit
  // caller gets the ruling's own reason (below, via the plan map);
  // every other role is simply not a shop.
  if (evidence.role !== "preparer" && evidence.role !== "attorney") {
    if (evidence.role === "nonprofit") {
      return {
        allowed: false,
        reason: staffSeatEntitlementForPlan(evidence.plan).reason,
        plan: evidence.plan,
      };
    }
    return {
      allowed: false,
      reason: "Only a document preparer or an attorney with a shop can invite a staff member.",
      plan: evidence.plan,
    };
  }

  const entitlement = staffSeatEntitlementForPlan(evidence.plan);
  if (!entitlement.included) {
    return { allowed: false, reason: entitlement.reason, plan: evidence.plan };
  }

  // Subscription semantics — the paywall mirror (see header).
  const status = evidence.subscriptionStatus;
  if (status !== "active" && status !== "trialing") {
    return {
      allowed: false,
      reason:
        "Your staff seat is part of your rent — start or renew your subscription and the seat opens with it.",
      plan: evidence.plan,
    };
  }
  const end = evidence.currentPeriodEnd
    ? Date.parse(evidence.currentPeriodEnd)
    : NaN;
  if (!Number.isNaN(end) && end < Date.now()) {
    return {
      allowed: false,
      reason:
        status === "trialing"
          ? "Your 30-day free trial ended on " +
            new Date(end).toLocaleDateString("en-US") +
            ". Subscribe at the locked monthly price and the staff seat opens with it."
          : "Your subscription ended on " +
            new Date(end).toLocaleDateString("en-US") +
            ". Renew it and the staff seat opens with it.",
      plan: evidence.plan,
    };
  }

  if (evidence.seatOccupied) {
    return { allowed: false, reason: STAFF_SEAT_LIMIT_LINE, plan: evidence.plan };
  }

  return {
    allowed: true,
    reason:
      status === "trialing"
        ? "30-day free trial on file — the staff seat is included."
        : "Active subscription on file — the staff seat is included.",
    plan: evidence.plan,
  };
}

// ---------------------------------------------------------------------------
// The permission matrix — what a staff account may do. Pure and
// total: anything not listed as allowed is denied. Routes enforce
// it server-side; the staff dashboard states it in plain words.
// ---------------------------------------------------------------------------

export type StaffAction =
  | "view_cases"
  | "view_documents"
  | "view_deadlines"
  | "review_documents"
  | "send_messages"
  | "case_notes"
  | "filing_desk_view"
  | "filing_desk_send"
  | "manage_billing"
  | "manage_prices"
  | "manage_verification"
  | "manage_staff"
  | "signoff_review"
  | "sign_g28"
  | "owner_surfaces";

const STAFF_ALLOWED_ANY_SHOP: readonly StaffAction[] = [
  "view_cases",
  "view_documents",
  "view_deadlines",
  "review_documents",
  "send_messages",
  "case_notes",
];

/** Attorney shops only — a preparer's staff never touch the Desk,
 *  and a nonprofit shop holds no seat at all (see the entitlement
 *  map), so no other shop role qualifies. */
const STAFF_ALLOWED_ATTORNEY_SHOP: readonly StaffAction[] = [
  "filing_desk_view",
  "filing_desk_send",
];

/**
 * May this staff account perform `action`? True ONLY for a
 * role-'staff' account, and only for the clerical actions above.
 * Billing, prices, verification, staff management, sign-off,
 * G-28 and owner surfaces are NEVER staff actions — they belong
 * to the shop owner personally (sign-off and G-28 to the verified
 * professional personally).
 */
export function staffCan(
  args: { role?: string | null; shopRole?: string | null },
  action: StaffAction
): boolean {
  if (args.role !== "staff") return false;
  if (STAFF_ALLOWED_ANY_SHOP.includes(action)) return true;
  if (STAFF_ALLOWED_ATTORNEY_SHOP.includes(action)) {
    return args.shopRole === "attorney";
  }
  return false;
}

// ---------------------------------------------------------------------------
// My-cases redaction — a staff summary never carries the shop's
// money. Invoices, open balances, the payment schedule and the
// qualifier's dollar line are dropped (the helper-redaction
// pattern, src/lib/helperAccess.ts redactSummaryForHelper); the
// client and provider stay — staff work WITH the client, for the
// shop, and need to know both.
// ---------------------------------------------------------------------------

export function redactSummaryForStaff(
  summary: MyCaseSummary
): MyCaseSummary {
  return {
    ...summary,
    viaStaff: true,
    invoices: [],
    openInvoiceCents: 0,
    paymentSchedule: [],
    qualifier: null,
  };
}

// ---------------------------------------------------------------------------
// Invite input validation (mirrors validateHelperInvite).
// ---------------------------------------------------------------------------

export interface StaffInviteInput {
  staffName: string;
  staffEmail: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INVITE_CODE_RE = /^\d{6}$/;

export function validateStaffInvite(
  input: unknown
): { ok: true; value: StaffInviteInput } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) {
    return { ok: false, error: "Invite details are missing." };
  }
  const r = input as Record<string, unknown>;
  const staffName = typeof r.name === "string" ? r.name.trim() : "";
  if (staffName.length < 2 || staffName.length > 120) {
    return { ok: false, error: "Enter your staff member's full name." };
  }
  const staffEmail =
    typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(staffEmail)) {
    return { ok: false, error: "Enter a valid email address for your staff member." };
  }
  return { ok: true, value: { staffName, staffEmail } };
}

/** A 6-digit invite code: exactly six digits, nothing else. */
export function isValidStaffInviteCode(code: unknown): code is string {
  return typeof code === "string" && INVITE_CODE_RE.test(code.trim());
}

// ---------------------------------------------------------------------------
// Server-side reads (routes only — never from a client component).
// The caller is resolved from their Bearer token first; every read
// is scoped by account id, never by a client-supplied id.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** True when a Supabase error means the shop_staff table does not
 *  exist yet (migration 0064 not run) — the filing-desk route's
 *  not-ready detection, same signals. */
export function isStaffSeatTableMissing(error: {
  message?: string;
  code?: string;
} | null): boolean {
  if (!error) return false;
  const msg = `${error.code ?? ""} ${error.message ?? ""}`;
  return (
    msg.includes("shop_staff") ||
    msg.includes("42P01") ||
    msg.includes("PGRST205")
  );
}

export interface ShopStaffSeat {
  id: string;
  profileId: string;
  ownerAccountId: string;
  staffAccountId: string | null;
  invitedName: string;
  invitedEmail: string;
  status: "invited" | "accepted" | "revoked";
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export function shopStaffSeatFromRow(row: Row): ShopStaffSeat {
  const status = str(row.status);
  return {
    id: str(row.id),
    profileId: str(row.profile_id),
    ownerAccountId: str(row.owner_account_id),
    staffAccountId: (row.staff_account_id as string | null) ?? null,
    invitedName: str(row.invited_name),
    invitedEmail: str(row.invited_email),
    status:
      status === "accepted" || status === "revoked" ? status : "invited",
    expiresAt: str(row.expires_at),
    acceptedAt: (row.accepted_at as string | null) ?? null,
    revokedAt: (row.revoked_at as string | null) ?? null,
    createdAt: str(row.created_at),
  };
}

const SEAT_SELECT =
  "id, profile_id, owner_account_id, staff_account_id, invited_name, invited_email, status, expires_at, accepted_at, revoked_at, created_at";

export interface OwnerProfile {
  id: string;
  plan: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
}

export interface ShopSeatState {
  /** The owner's professional_profiles row, or null when the
   *  account has no shop profile at all. */
  profile: OwnerProfile | null;
  /** The shop's LIVE seat (invited or accepted), or — when none is
   *  live — the most recent seat row (a revoked history), or null
   *  when the shop has never had a seat. */
  seat: ShopStaffSeat | null;
  /** True when a live (invited / accepted) seat exists. */
  seatOccupied: boolean;
  /** True when migration 0064 has not run. */
  migrationPending: boolean;
}

export async function loadShopSeat(
  admin: SupabaseClient,
  ownerAccountId: string
): Promise<ShopSeatState> {
  const { data: profileRow } = await admin
    .from("professional_profiles")
    .select("id, subscription_plan, subscription_status, current_period_end")
    .eq("account_id", ownerAccountId)
    .maybeSingle();
  const profile: OwnerProfile | null = profileRow
    ? {
        id: str((profileRow as Row).id),
        plan: ((profileRow as Row).subscription_plan as string | null) ?? null,
        subscriptionStatus:
          ((profileRow as Row).subscription_status as string | null) ?? null,
        currentPeriodEnd:
          ((profileRow as Row).current_period_end as string | null) ?? null,
      }
    : null;
  if (!profile) {
    return { profile: null, seat: null, seatOccupied: false, migrationPending: false };
  }
  const { data: seatRows, error: seatError } = await admin
    .from("shop_staff")
    .select(SEAT_SELECT)
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(5);
  if (seatError) {
    return {
      profile,
      seat: null,
      seatOccupied: false,
      migrationPending: isStaffSeatTableMissing(seatError),
    };
  }
  const seats = (Array.isArray(seatRows) ? (seatRows as Row[]) : []).map(
    shopStaffSeatFromRow
  );
  const live = seats.find((s) => s.status === "invited" || s.status === "accepted");
  return {
    profile,
    seat: live ?? seats[0] ?? null,
    seatOccupied: Boolean(live),
    migrationPending: false,
  };
}

export interface StaffShop {
  seatId: string;
  profileId: string;
  ownerAccountId: string;
  ownerName: string;
  /** accounts.role of the shop owner ('preparer' / 'attorney'). */
  ownerRole: string;
  /** professional_profiles.subscription_plan of the shop. */
  plan: string | null;
}

/**
 * The shop a staff account belongs to — the accepted seat linking
 * them, plus the owner's identity. Fail closed: no accepted seat,
 * no shop. migrationPending says WHY when the table is absent.
 */
export async function resolveStaffShop(
  admin: SupabaseClient,
  staffAccountId: string
): Promise<
  | { ok: true; shop: StaffShop }
  | { ok: false; migrationPending: boolean }
> {
  const { data: seatRow, error: seatError } = await admin
    .from("shop_staff")
    .select(SEAT_SELECT)
    .eq("staff_account_id", staffAccountId)
    .eq("status", "accepted")
    .maybeSingle();
  if (seatError) {
    return { ok: false, migrationPending: isStaffSeatTableMissing(seatError) };
  }
  if (!seatRow) return { ok: false, migrationPending: false };
  const seat = shopStaffSeatFromRow(seatRow as Row);
  const { data: ownerRow } = await admin
    .from("accounts")
    .select("id, role, full_name")
    .eq("id", seat.ownerAccountId)
    .maybeSingle();
  const { data: profileRow } = await admin
    .from("professional_profiles")
    .select("subscription_plan")
    .eq("id", seat.profileId)
    .maybeSingle();
  return {
    ok: true,
    shop: {
      seatId: seat.id,
      profileId: seat.profileId,
      ownerAccountId: seat.ownerAccountId,
      ownerName: str((ownerRow as Row | null)?.full_name) || "your shop",
      ownerRole: str((ownerRow as Row | null)?.role),
      plan:
        ((profileRow as Row | null)?.subscription_plan as string | null) ??
        null,
    },
  };
}

// ---------------------------------------------------------------------------
// Invite email + links — plain text, first names only, no money,
// no sensitive identifiers. The 6-digit code is NEVER in this
// email: the owner shares it verbally (the 0049 helper pattern).
// ---------------------------------------------------------------------------

/** Portal base URL for invite links (the helperAccess pattern). */
export function staffPortalUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL || "https://immigration.niptei.com/app"
  );
}

/** The accept page a staff member lands on from the invite email. */
export function staffAcceptLink(token: string): string {
  return `${staffPortalUrl()}/staff/accept?token=${encodeURIComponent(token)}`;
}

export function staffInviteEmailSubject(): string {
  return "You were invited to join a shop as staff — Immigration with NIPTEI";
}

export function staffInviteEmailText(args: {
  staffFirstName: string;
  ownerFirstName: string;
  shopKind: "preparer" | "attorney";
  acceptLink: string;
  expiresAt: string;
}): string {
  const office = args.shopKind === "attorney" ? "office" : "shop";
  return (
    `Hello ${args.staffFirstName},\n\n` +
    `${args.ownerFirstName} invited you to work as staff in their ${office} on ` +
    `Immigration with NIPTEI. As staff you can see and work the shop's cases, ` +
    `documents and messages — under ${args.ownerFirstName}'s name and ` +
    `responsibility. You cannot touch billing, prices, or the shop's ` +
    `verification, and you cannot sign or file anything.\n\n` +
    `To accept: register free as a client first (or sign in if you already ` +
    `have an account) with this email address, then open this link and enter ` +
    `the 6-digit code ${args.ownerFirstName} shares with you:\n${args.acceptLink}\n\n` +
    `This invite expires on ${args.expiresAt.slice(0, 10)}. ` +
    `If you were not expecting this invite, ignore it — nothing was shared with you.\n\n` +
    `Immigration with NIPTEI — not a law firm, not affiliated with USCIS. ` +
    `Questions? Call (772) 971-6129.`
  );
}
