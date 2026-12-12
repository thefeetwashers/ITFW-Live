// Admin surface — shared server logic for the founder-routing build
// (Dec 3, 2026, Step 6 + §7a admin read views).
//
// ONE LOGIN, TWO VIEWS (founder decision, Dec 12, 2026): the founder
// signs in ONCE as thefeetwashers@gmail.com (her preparer account)
// and reaches every owner surface from that login — the gate for the
// functions in this lib is now requireOwner(): role 'admin' OR the
// founder's own account id (isFounderAccountId, src/lib/founder.ts),
// the same composition the owner cheatsheet has used since Dec 10,
// 2026. The admin account (nipteiapp@gmail.com) is NOT changed or
// merged: it keeps working exactly as before and is now the spare
// key. requireAdmin() itself is unchanged and is still what
// src/lib/ownerCheatsheet.ts composes with its own founder widening.
//
// What lives here:
//   * resolveAdminCaller() — the /api/me pattern: Bearer token
//     verified with the anon client, account row (id + role) read
//     with the service-role client. A role in the request is never
//     trusted. Admin login itself is email + password + 6-digit code
//     only — Google is refused server-side for founder/admin accounts
//     in /api/auth/login (see the Step 0 verification in the report).
//   * listVerificationQueue() / decideVerification() — the real
//     verification queue: accounts where role IN
//     ('preparer','attorney','nonprofit') AND verification_status =
//     'pending', read with the service role; approve/reject writes
//     verification_status / is_verified / verified_at / verified_by /
//     verification_notes with the service role — the only path the
//     triggers allow (migrations 0001 block_self_verification +
//     0019 block_role_escalation: a JWT caller can never change
//     their own role or verification fields).
//   * listAdminClients() / listAdminPayments() — read-only admin
//     views. No admin write actions exist beyond verification.
//   * getMoneyLadderExample() — the "what 100 DIY clients can
//     become" example ($17,812), served to the owner only. The
//     example was removed from the public static site on Dec 3, 2026;
//     it lives in this server-only lib and is returned only after the
//     owner gate — never in an error body, never in a client bundle.
//
// Self-verification block: an admin cannot approve (or reject, or
// request more info on) their own account. The database trigger does
// NOT enforce this by itself — it only checks that the CALLER's
// role is admin/founder, not whether the target is the caller — so
// this lib enforces it explicitly (target id === caller id → 403)
// and the API surfaces the error honestly.
//
// Every function takes the minimal AdminClient shape (the same
// pattern as src/lib/webhookRecords.ts): the real service-role
// client satisfies it, and the smoke test passes an in-memory fake
// with the same shape. No live Supabase call is made here except
// through the client passed in. No DOB / A-Number / SSN / passport
// number is read, logged, or returned anywhere in this lib.
import { createClient } from "@supabase/supabase-js";
import { FOUNDER_ACCOUNT_ID, isFounderAccountId } from "./founder";

export interface DbResult {
  data: unknown;
  error: { message: string } | null;
}

/** Minimal Supabase client shape this lib needs. The real
 *  service-role client satisfies it (routes cast it); the smoke
 *  test passes an in-memory fake with the same shape. */
export interface AdminQuery {
  insert(
    rows: Record<string, unknown> | Record<string, unknown>[]
  ): Promise<DbResult>;
  update(values: Record<string, unknown>): AdminQuery;
  select(columns?: string): AdminQuery;
  eq(column: string, value: unknown): AdminQuery;
  in(column: string, values: unknown[]): AdminQuery;
  order(
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean }
  ): AdminQuery;
  limit(n: number): AdminQuery;
  single(): Promise<DbResult>;
  maybeSingle(): Promise<DbResult>;
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?:
      | ((value: DbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2>;
}

export interface AdminClient {
  from(table: string): AdminQuery;
}

export type AdminCaller = {
  accountId: string;
  role: string;
};

export type AdminResolve =
  | { ok: true; accountId: string; role: string }
  | { ok: false; status: number; error: string };

/** Resolve the signed-in caller the /api/me way. Fails closed:
 *  501 when Supabase is not configured, 401 with no/invalid token,
 *  403 when no Immigration account exists for the login. */
export async function resolveAdminCaller(req: Request): Promise<AdminResolve> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    return {
      ok: false,
      status: 501,
      error:
        "Supabase is not connected, so your role cannot be verified. Nothing is unlocked.",
    };
  }
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Sign in first — no access token was sent.",
    };
  }
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  if (userError || !userData.user) {
    return {
      ok: false,
      status: 401,
      error: "Your login could not be verified. Sign in again.",
    };
  }
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, role")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return {
      ok: false,
      status: 403,
      error: "No Immigration account exists for this login.",
    };
  }
  const row = account as { id: string; role: string };
  return { ok: true, accountId: row.id, role: row.role };
}

/** The admin gate. Only role 'admin' passes: the admin account is
 *  nipteiapp@gmail.com (role 'admin'). The founder serves clients
 *  as a preparer (role 'preparer', slug 'ernaj') and does not get
 *  admin powers from that account; a stored 'founder' role is not
 *  granted here either. Kept unchanged for the owner-cheatsheet
 *  composition (src/lib/ownerCheatsheet.ts), which pairs it with
 *  its own founder-account widening. The admin read / verification
 *  functions below use requireOwner() instead (Dec 12, 2026). */
export function requireAdmin(caller: AdminCaller | null): string | null {
  if (!caller) return "Sign in first — no access token was sent.";
  if (caller.role !== "admin")
    return "Admin access only — this view is for the platform admin account.";
  return null;
}

/** The owner gate (Dec 12, 2026 — one login, two views). Passes for
 *  role 'admin' (the admin account, now the spare key) OR for the
 *  founder's OWN account, matched by her exact account id via
 *  isFounderAccountId — never by role 'preparer' in general: every
 *  other preparer, attorney, nonprofit and client is refused. This
 *  is the cheatsheet's established composition (requireAdmin + the
 *  founder widening in getOwnerCheatsheet), named once here so every
 *  owner surface applies the identical rule. Fails closed: no
 *  caller -> 401, anyone else -> 403. */
export function requireOwner(caller: AdminCaller | null): string | null {
  if (!caller) return "Sign in first — no access token was sent.";
  if (caller.role === "admin" || isFounderAccountId(caller.accountId))
    return null;
  return "Owner access only — this view is for the founder's own login or the platform admin account.";
}

function ownerGateResult(caller: AdminCaller | null): {
  status: number;
  body: { ok: false; error: string };
} | null {
  const error = requireOwner(caller);
  if (!error) return null;
  return { status: caller ? 403 : 401, body: { ok: false, error } };
}

/** Money Ladder example — founder/admin only, served from the server.
 *
 *  The "what 100 DIY clients can become" example ($17,812) was removed
 *  from the public static site on Dec 3, 2026 — the founder is the
 *  only person who may see it. It lives here, in this server-only lib
 *  (imported at runtime only by API routes), and is served ONLY by
 *  GET /api/admin/money-ladder after the owner gate below. No client
 *  component imports this lib at runtime (all page imports are
 *  `import type`), so the example text never ships in a browser
 *  bundle — a signed-in preparer or client cannot read it from page
 *  source, and the public site no longer contains it at all.
 *
 *  The numbers are the same arithmetic the public site used to show,
 *  using prices already published on the site. This is an EXAMPLE, not
 *  real records and not a promise: real revenue, client counts, and
 *  subscription totals live in Reporting (src/lib/reporting.ts) and
 *  are read from the live database — never typed in by hand. */
export type MoneyLadderExampleRow = {
  step: string;
  math: string;
  total: string;
};

export type MoneyLadderExample = {
  title: string;
  disclaimer: string;
  rows: MoneyLadderExampleRow[];
  totalLabel: string;
  total: string;
  notRealRecordsNote: string;
};

const MONEY_LADDER_EXAMPLE: MoneyLadderExample = {
  title:
    "Example — what 100 DIY clients can become, if they choose the next step",
  disclaimer:
    "This is an example, not a promise and not a guarantee. Nobody is promised to upgrade, join, or buy anything. It is simple arithmetic using prices that are already on this site — it shows why a $25 start can still build a real business when the help is valuable.",
  rows: [
    { step: "100 people start DIY", math: "100 × $25 per form", total: "$2,500" },
    { step: "30 of them buy a Review", math: "30 × $99 per form", total: "+$2,970" },
    {
      step: "20 of them join as members for a year",
      math: "20 × $10/month × 12 months",
      total: "+$2,352",
    },
    {
      step: "10 of them upgrade to full help",
      math: "10 × $999 Green Card Bundle (Basic)",
      total: "+$9,990",
    },
  ],
  totalLabel: "Total from those same 100 people",
  total: "$17,812 — not $2,500",
  notRealRecordsNote:
    "This example is not real revenue and not a promise. Real revenue, client counts, and subscription totals live in Reporting and are read from the live database — never typed in by hand.",
};

/** Serve the Money Ladder example to the owner only (requireOwner:
 *  the admin account or the founder's own account — Dec 12, 2026).
 *  Everyone else gets the same 401/403 as every other owner view,
 *  and the example is never included in an error body. No database
 *  read is needed — the example is fixed arithmetic, not records. */
export function getMoneyLadderExample(caller: AdminCaller | null): {
  status: number;
  body:
    | { ok: true; example: MoneyLadderExample }
    | { ok: false; error: string };
} {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  return { status: 200, body: { ok: true, example: MONEY_LADDER_EXAMPLE } };
}

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null =>
  typeof v === "string" && v ? v : null;
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String).filter(Boolean) : [];

/** Roles that appear in the verification queue. */
export const VERIFIABLE_ROLES = ["preparer", "attorney", "nonprofit"] as const;

export type VerificationQueueRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: "preparer" | "attorney" | "nonprofit";
  verificationStatus: string;
  isVerified: boolean;
  submitted: string;
  notes: string | null;
  barNumber: string | null;
  barStates: string[];
  eoirNumber: string | null;
  accreditationLevel: string | null;
  accreditationExpiry: string | null;
};

function toQueueRow(account: Row, profile: Row | undefined): VerificationQueueRow {
  return {
    id: str(account.id),
    fullName: str(account.full_name),
    email: str(account.email),
    phone: strOrNull(account.phone),
    role: (str(account.role) || "preparer") as VerificationQueueRow["role"],
    verificationStatus: str(account.verification_status),
    isVerified: account.is_verified === true,
    submitted: str(account.created_at),
    notes: strOrNull(account.verification_notes),
    barNumber: strOrNull(profile?.bar_number),
    barStates: strArr(profile?.bar_states),
    eoirNumber: strOrNull(profile?.eoir_number),
    accreditationLevel: strOrNull(profile?.accreditation_level),
    accreditationExpiry: strOrNull(profile?.accreditation_expiry),
  };
}

/** GET /api/admin/verifications — the real pending queue, owner
 *  only (requireOwner). Returns every pending preparer / attorney / nonprofit
 *  account (oldest first) with its professional-profile evidence
 *  (bar number / EOIR number). No example rows: an empty queue is
 *  an empty list. */
export async function listVerificationQueue(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  const { data, error } = await admin
    .from("accounts")
    .select(
      "id, full_name, email, phone, role, verification_status, is_verified, verification_notes, created_at"
    )
    .in("role", [...VERIFIABLE_ROLES])
    .eq("verification_status", "pending")
    .order("created_at", { ascending: true });
  if (error) {
    return {
      status: 502,
      body: { ok: false, error: "The verification queue could not be read." },
    };
  }
  const accounts = asRows(data);
  let profiles: Row[] = [];
  if (accounts.length > 0) {
    const { data: profileData } = await admin
      .from("professional_profiles")
      .select(
        "account_id, bar_number, bar_states, eoir_number, accreditation_level, accreditation_expiry"
      )
      .in(
        "account_id",
        accounts.map((a) => str(a.id)).filter(Boolean)
      );
    profiles = asRows(profileData);
  }
  const byAccount = new Map(profiles.map((p) => [str(p.account_id), p]));
  return {
    status: 200,
    body: {
      ok: true,
      rows: accounts.map((a) => toQueueRow(a, byAccount.get(str(a.id)))),
    },
  };
}

export type VerificationAction = "approve" | "reject" | "request_more_info";

/** The five verification fields a decision writes. Approve and
 *  reject set all five; request_more_info only updates the notes
 *  (the status stays 'pending') — it is not a verification
 *  decision, so it does not touch the other four fields. */
export function buildVerificationUpdate(args: {
  action: VerificationAction;
  adminAccountId: string;
  notes: string | null;
  nowIso: string;
}): Record<string, unknown> | { error: string } {
  if (args.action === "approve") {
    return {
      verification_status: "verified",
      is_verified: true,
      verified_at: args.nowIso,
      verified_by: args.adminAccountId,
      verification_notes: args.notes,
    };
  }
  if (args.action === "reject") {
    if (!args.notes || !args.notes.trim()) {
      return { error: "A reason is required to reject an account." };
    }
    return {
      verification_status: "rejected",
      is_verified: false,
      verified_at: null,
      verified_by: args.adminAccountId,
      verification_notes: args.notes.trim(),
    };
  }
  // request_more_info
  if (!args.notes || !args.notes.trim()) {
    return { error: "A note is required when requesting more information." };
  }
  return { verification_notes: args.notes.trim() };
}

/** POST /api/admin/verifications — decide one pending account.
 *  Owner only (requireOwner — Dec 12, 2026); the caller cannot
 *  decide their own account (403, self-verification is blocked);
 *  the target must be a preparer /
 *  attorney / nonprofit account; approve/reject write all five
 *  verification fields via the service role. */
export async function decideVerification(
  admin: AdminClient,
  caller: AdminCaller | null,
  input: { accountId?: unknown; action?: unknown; notes?: unknown },
  nowIso: string = new Date().toISOString()
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  const adminAccountId = (caller as AdminCaller).accountId;
  const accountId = str(input.accountId);
  const action = str(input.action) as VerificationAction;
  const notes = typeof input.notes === "string" ? input.notes : null;
  if (!accountId) {
    return { status: 400, body: { ok: false, error: "accountId is required." } };
  }
  if (action !== "approve" && action !== "reject" && action !== "request_more_info") {
    return {
      status: 400,
      body: {
        ok: false,
        error: "action must be 'approve', 'reject' or 'request_more_info'.",
      },
    };
  }
  // Self-verification block (enforced here, not by the trigger —
  // see the header note): the admin's own account is never a
  // decision target, whatever its role.
  if (accountId === adminAccountId) {
    return {
      status: 403,
      body: {
        ok: false,
        error:
          "You cannot approve your own account — self-verification is blocked. Another admin must review it.",
      },
    };
  }
  const { data: target, error: targetError } = await admin
    .from("accounts")
    .select("id, full_name, email, role, verification_status, is_verified")
    .eq("id", accountId)
    .maybeSingle();
  if (targetError || !target) {
    return {
      status: 404,
      body: { ok: false, error: "No account was found with that id." },
    };
  }
  const targetRow = target as Row;
  if (!(VERIFIABLE_ROLES as readonly string[]).includes(str(targetRow.role))) {
    return {
      status: 400,
      body: {
        ok: false,
        error: `Only preparer, attorney and nonprofit accounts can be verified here — this account is a ${str(targetRow.role)}.`,
      },
    };
  }
  if (action === "approve" && str(targetRow.verification_status) === "verified") {
    return {
      status: 400,
      body: { ok: false, error: "This account is already verified." },
    };
  }
  if (
    action === "reject" &&
    (str(targetRow.verification_status) === "verified" ||
      str(targetRow.verification_status) === "rejected")
  ) {
    return {
      status: 400,
      body: {
        ok: false,
        error: `This account is already ${str(targetRow.verification_status)} — it cannot be rejected.`,
      },
    };
  }
  if (action === "request_more_info" && str(targetRow.verification_status) !== "pending") {
    return {
      status: 400,
      body: {
        ok: false,
        error: "More information can only be requested on a pending account.",
      },
    };
  }
  const update = buildVerificationUpdate({
    action,
    adminAccountId,
    notes,
    nowIso,
  });
  if ("error" in update) {
    return { status: 400, body: { ok: false, error: update.error } };
  }
  const { data: updated, error: updateError } = await admin
    .from("accounts")
    .update(update)
    .eq("id", accountId)
    .select(
      "id, full_name, email, role, verification_status, is_verified, verified_at, verified_by, verification_notes"
    );
  if (updateError) {
    return {
      status: 502,
      body: {
        ok: false,
        error: `The verification could not be saved: ${updateError.message}`,
      },
    };
  }
  const updatedRow = asRows(updated)[0];
  if (!updatedRow) {
    return {
      status: 502,
      body: { ok: false, error: "The verification could not be saved." },
    };
  }
  return {
    status: 200,
    body: {
      ok: true,
      action,
      account: {
        id: str(updatedRow.id),
        fullName: str(updatedRow.full_name),
        email: str(updatedRow.email),
        role: str(updatedRow.role),
        verificationStatus: str(updatedRow.verification_status),
        isVerified: updatedRow.is_verified === true,
        verifiedAt: strOrNull(updatedRow.verified_at),
        verifiedBy: strOrNull(updatedRow.verified_by),
        verificationNotes: strOrNull(updatedRow.verification_notes),
      },
    },
  };
}

export type AdminClientRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  verificationStatus: string;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
};

/** GET /api/admin/clients — read-only admin list of accounts.
 *  Names + contact + role + verification only: DOB, addresses and
 *  any ID numbers are never selected. Newest first, 100 max. */
export async function listAdminClients(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  const { data, error } = await admin
    .from("accounts")
    .select(
      "id, full_name, email, phone, role, verification_status, is_verified, is_active, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    return {
      status: 502,
      body: { ok: false, error: "The client list could not be read." },
    };
  }
  const rows: AdminClientRow[] = asRows(data).map((a) => ({
    id: str(a.id),
    fullName: str(a.full_name),
    email: str(a.email),
    phone: strOrNull(a.phone),
    role: str(a.role),
    verificationStatus: str(a.verification_status),
    isVerified: a.is_verified === true,
    isActive: a.is_active !== false,
    createdAt: str(a.created_at),
  }));
  return { status: 200, body: { ok: true, rows } };
}

export type AdminSubscriptionRow = {
  id: string;
  accountId: string;
  accountName: string | null;
  accountEmail: string | null;
  priceKey: string;
  plan: string;
  status: string;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  currentPeriodEnd: string | null;
  paidAt: string | null;
};

export type AdminPaidInvoiceRow = {
  id: string;
  caseId: string | null;
  clientId: string | null;
  description: string;
  formCode: string | null;
  serviceFeeCents: number;
  uscisFeeCents: number;
  paidAt: string | null;
};

/** GET /api/admin/payments — read-only admin view of payments.
 *  Subscriptions come from public.subscriptions (migration 0037 —
 *  one row per paid Stripe subscription, written by the webhook
 *  from a verified Stripe event only) with the account's name/email
 *  joined for display; recent paid invoices come from
 *  public.invoices (status 'paid'). No Stripe API call is made
 *  here and no admin write action exists on this view. Amounts
 *  shown are the stored invoice cents — no price is invented. */
export async function listAdminPayments(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  const { data: subData, error: subError } = await admin
    .from("subscriptions")
    .select(
      "id, account_id, price_key, price_id, plan, status, stripe_subscription_id, stripe_customer_id, stripe_checkout_session_id, current_period_end, paid_at, created_at"
    )
    .order("paid_at", { ascending: false })
    .limit(100);
  if (subError) {
    return {
      status: 502,
      body: { ok: false, error: "Subscriptions could not be read." },
    };
  }
  const subs = asRows(subData);
  const accountIds = Array.from(
    new Set(subs.map((s) => str(s.account_id)).filter(Boolean))
  );
  const byAccount = new Map<string, Row>();
  if (accountIds.length > 0) {
    const { data: accountData } = await admin
      .from("accounts")
      .select("id, full_name, email")
      .in("id", accountIds);
    for (const a of asRows(accountData)) byAccount.set(str(a.id), a);
  }
  const counts: Record<string, number> = {};
  for (const s of subs) {
    const status = str(s.status) || "unknown";
    counts[status] = (counts[status] ?? 0) + 1;
  }
  const subscriptions: AdminSubscriptionRow[] = subs.map((s) => {
    const account = byAccount.get(str(s.account_id));
    return {
      id: str(s.id),
      accountId: str(s.account_id),
      accountName: account ? strOrNull(account.full_name) : null,
      accountEmail: account ? strOrNull(account.email) : null,
      priceKey: str(s.price_key),
      plan: str(s.plan),
      status: str(s.status),
      stripeSubscriptionId: strOrNull(s.stripe_subscription_id),
      stripeCustomerId: strOrNull(s.stripe_customer_id),
      currentPeriodEnd: strOrNull(s.current_period_end),
      paidAt: strOrNull(s.paid_at),
    };
  });
  const { data: invoiceData, error: invoiceError } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, description, form_code, service_fee_cents, uscis_fee_cents, status, paid_at"
    )
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(50);
  if (invoiceError) {
    return {
      status: 502,
      body: { ok: false, error: "Paid invoices could not be read." },
    };
  }
  const paidInvoices: AdminPaidInvoiceRow[] = asRows(invoiceData).map((i) => ({
    id: str(i.id),
    caseId: strOrNull(i.case_id),
    clientId: strOrNull(i.client_id),
    description: str(i.description),
    formCode: strOrNull(i.form_code),
    serviceFeeCents: typeof i.service_fee_cents === "number" ? i.service_fee_cents : 0,
    uscisFeeCents: typeof i.uscis_fee_cents === "number" ? i.uscis_fee_cents : 0,
    paidAt: strOrNull(i.paid_at),
  }));
  return {
    status: 200,
    body: { ok: true, subscriptions, subscriptionCounts: counts, paidInvoices },
  };
}

export type ShopFrameRow = {
  accountId: string;
  /** The shop's public storefront path (/p/<slug>) — the frame's
   *  public page. The founder's own row carries her retired slug;
   *  the UI labels that row Main House, never a tenant shop. */
  publicPath: string;
  slug: string;
  companyName: string | null;
  ownerName: string;
  email: string;
  role: string;
  isPublished: boolean;
  verificationStatus: string;
  isVerified: boolean;
  /** Rent frame, from the profile's own subscription fields:
   *  plan + status + current period end. No amounts are computed
   *  here — the stored status is reported as stored. */
  rentPlan: string;
  rentStatus: string;
  rentPeriodEnd: string | null;
  /** Frame count ONLY: how many cases are assigned to this shop.
   *  Case contents are never read or returned (Two-House Law). */
  caseCount: number;
  /** True for the founder's own preparer account (Main House). */
  isFounder: boolean;
  /** Real complaint counts from public.complaints (migration
   *  0070, back-office #13): open = filed and not yet resolved or
   *  dismissed; total = every complaint ever filed against the
   *  shop. Platform complaints (no case, no provider) count on
   *  the founder's Main House row. Null ONLY while the complaints
   *  table cannot be read (0070 not run yet) — never an invented
   *  flag. */
  complaintFlags: { open: number; total: number } | null;
};

/** GET /api/admin/shops — the shop-frame oversight list for the
 *  Owner view (Dec 12, 2026). Owner gate (requireOwner). Under the
 *  Two-House Law (Dec 10, 2026) the founder/admin oversees each
 *  storefront's FRAME only: that the shop exists, its public page,
 *  its case/order counts, its rent status and its verification
 *  status. Case CONTENTS — documents, messages, invoices, case-file
 *  internals — are never selected here; the cases read below pulls
 *  ONLY assigned_provider_id so counts can be tallied, and no other
 *  case column is read. Complaint flags (back-office #13,
 *  Dec 12, 2026): real counts from public.complaints (migration
 *  0070) — provider_id + status columns only, never a complaint's
 *  body. Until 0070 runs, the read fails and every row reports
 *  complaintFlags: null with the pending note — a flag is never
 *  fabricated. The founder's own profile row is included and
 *  flagged isFounder (Main House — she is the owner, not a
 *  tenant); platform complaints (no provider) count on her row. */
export async function listShopFrames(
  admin: AdminClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gated = ownerGateResult(caller);
  if (gated) return gated;
  const { data: profileData, error: profileError } = await admin
    .from("professional_profiles")
    .select(
      "account_id, company_name, slug, role, is_published, subscription_plan, subscription_status, current_period_end, created_at"
    )
    .order("created_at", { ascending: true });
  if (profileError) {
    return {
      status: 502,
      body: { ok: false, error: "The shop list could not be read." },
    };
  }
  const profiles = asRows(profileData);
  const accountIds = Array.from(
    new Set(profiles.map((p) => str(p.account_id)).filter(Boolean))
  );
  const accountById = new Map<string, Row>();
  if (accountIds.length > 0) {
    const { data: accountData } = await admin
      .from("accounts")
      .select("id, full_name, email, verification_status, is_verified")
      .in("id", accountIds);
    for (const a of asRows(accountData)) accountById.set(str(a.id), a);
  }
  // Frame counts only: the assigned-provider column of every case,
  // tallied per shop. No other case column is selected — contents
  // stay sealed under the Two-House Law.
  const caseCountByProvider = new Map<string, number>();
  const { data: caseData, error: caseError } = await admin
    .from("cases")
    .select("assigned_provider_id");
  if (caseError) {
    return {
      status: 502,
      body: { ok: false, error: "The shop case counts could not be read." },
    };
  }
  for (const c of asRows(caseData)) {
    const providerId = str(c.assigned_provider_id);
    if (!providerId) continue;
    caseCountByProvider.set(
      providerId,
      (caseCountByProvider.get(providerId) ?? 0) + 1
    );
  }
  // Complaint flags (migration 0070): tallies by provider from
  // provider_id + status ONLY. Platform complaints (provider_id
  // null) count on the founder's Main House row. Any read failure
  // leaves every flag null — never a fabricated number.
  const complaintByProvider = new Map<string, { open: number; total: number }>();
  let complaintsPending = false;
  {
    const { data: complaintData, error: complaintError } = await admin
      .from("complaints")
      .select("provider_id, status");
    if (complaintError) {
      complaintsPending = true;
    } else {
      for (const row of asRows(complaintData)) {
        const key = str(row.provider_id) || FOUNDER_ACCOUNT_ID;
        const entry = complaintByProvider.get(key) ?? { open: 0, total: 0 };
        entry.total += 1;
        const status = str(row.status);
        if (status === "open" || status === "under_review") entry.open += 1;
        complaintByProvider.set(key, entry);
      }
    }
  }
  const shops: ShopFrameRow[] = profiles.map((p) => {
    const accountId = str(p.account_id);
    const account = accountById.get(accountId);
    const slug = str(p.slug);
    return {
      accountId,
      publicPath: slug ? `/p/${slug}` : "",
      slug,
      companyName: strOrNull(p.company_name),
      ownerName: account ? str(account.full_name) : "",
      email: account ? str(account.email) : "",
      role: str(p.role),
      isPublished: p.is_published === true,
      verificationStatus: account ? str(account.verification_status) : "",
      isVerified: account ? account.is_verified === true : false,
      rentPlan: str(p.subscription_plan),
      rentStatus: str(p.subscription_status),
      rentPeriodEnd: strOrNull(p.current_period_end),
      caseCount: caseCountByProvider.get(accountId) ?? 0,
      isFounder: accountId === FOUNDER_ACCOUNT_ID,
      complaintFlags: complaintsPending
        ? null
        : complaintByProvider.get(accountId) ?? { open: 0, total: 0 },
    };
  });
  shops.sort((a, b) => {
    if (a.isFounder !== b.isFounder) return a.isFounder ? -1 : 1;
    const an = a.companyName || a.ownerName;
    const bn = b.companyName || b.ownerName;
    return an.localeCompare(bn);
  });
  return {
    status: 200,
    body: {
      ok: true,
      shops,
      complaintFlagsNote: complaintsPending
        ? "Complaint flags are not readable yet — migration 0070 (complaints) has not been run (founder, Sitting A), so no flag is shown for any shop. A flag will only ever appear here when a real complaint record exists."
        : "Complaint flags are real counts from complaints clients filed (migration 0070): open complaints / all complaints ever filed. A shop with none shows zero — a flag is never invented.",
    },
  };
}
