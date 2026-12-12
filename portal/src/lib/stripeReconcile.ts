// Stripe reconciliation sweep — the safety net behind the webhook
// (Expert Additions Bundle, Item 1; founder approved Dec 12, 2026).
//
// The webhook (src/app/api/stripe/webhook/route.ts +
// src/lib/webhookRecords.ts) is the platform's money record: when
// it drops an event — a delivery Stripe never retried, a deploy
// gap, a write that failed after the retry budget — Stripe and
// the platform silently disagree, and the client who paid cannot
// prove it. This sweep is the second pair of eyes:
//
//   1. It lists Checkout Sessions Stripe created in the last
//      RECONCILE_SESSION_WINDOW_DAYS days, plus every platform
//      invoice row still 'open' past the async settlement window
//      (ASYNC_SETTLEMENT_BUSINESS_DAYS business days — an ACH
//      debit that has not settled by then is not "on its way",
//      it is a fact the owner should see).
//   2. It joins each session to the platform's rows with the SAME
//      keys the webhook itself uses (see findInvoiceByGuardKeys):
//        * invoices — public.invoices carries NO checkout
//          session id (the gap this sweep documents): the join
//          is the webhook's own guard keys — case_id (session
//          metadata case_id) + client_id (metadata account_id)
//          + description ("<price_keys> — <plan>", rebuilt from
//          the session metadata exactly as webhookRecords builds
//          it) — plus stripe_invoice_id when the session carries
//          a Stripe invoice id, and the row id itself when the
//          session names an invoice (metadata invoice_id,
//          rail (a)).
//        * diy_unlocks — the one direct join: the row's
//          stripe_checkout_session_id IS the session id
//          (migration 0024), exactly as webhookRecords writes it.
//        * payment_plans (Instalment 1) — case_id +
//          pay_choice 'installments_3' + status 'active', the
//          same keys webhookRecords marks paid_cents on.
//   3. It compares three states — Stripe's payment_status, the
//      platform invoice status, and the deferred paid effects
//      (DIY unlock row, Instalment-1 marking) — and reports EVERY
//      mismatch as a warning. Nothing here is silent.
//   4. Repair is re-delivery by hand: for a mismatch where Stripe
//      says PAID and the platform is incomplete, the sweep re-runs
//      recordCheckoutCompleted — the webhook's own record
//      function — with the retrieved session object. There is NO
//      parallel repair path in this file. "repaired" on a warning
//      is only ever written after a RE-CHECK shows the mismatch
//      actually resolved; a repair attempt that changed nothing
//      reports repaired: false.
//   5. Warnings land in the EXISTING audit_log (migration 0001)
//      via lib/auditLog (action "stripe_reconcile_warning";
//      detail carries session id, invoice id, mismatch kind and
//      repaired true/false only — no emails, no amounts, no PII;
//      auditLog's scrubber drops money keys regardless). The
//      owner sees them through GET /api/owner-panels (count +
//      most recent entries, rendered on the Command Center
//      Marketing surface next to the other probe-driven states).
//
// Idempotency: recordCheckoutCompleted is guard-keyed, so a
// repair replay writes nothing twice; and a warning whose
// (session, kind) is already in audit_log is never written
// twice — a second sweep over the same data repairs nothing
// and records no new warnings for items already reported.
//
// This module is written like webhookRecords: the comparison and
// the sweep take INJECTED dependencies (Stripe list/retrieve,
// database reads, the record function, the warning writer), so
// scripts/smoke-stripe-reconcile.ts drives the whole sweep with
// in-memory fakes — no Stripe call, no Supabase call.

import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  recordCheckoutCompleted,
  type AdminClient,
  type WebhookSession,
} from "./webhookRecords";
import { writeAuditLog } from "./auditLog";

/** How far back the sweep reads Checkout Sessions from Stripe. */
export const RECONCILE_SESSION_WINDOW_DAYS = 14;

/** Async (ACH) settlement window, in business days. An invoice
 *  row still 'open' once this many business days have passed
 *  since its checkout was created is reported, not waited on. */
export const ASYNC_SETTLEMENT_BUSINESS_DAYS = 5;

export const RECONCILE_WARNING_ACTION = "stripe_reconcile_warning";

/** A Checkout Session as the sweep reads it: the webhook's
 *  WebhookSession shape plus the two list fields the sweep needs
 *  (created — unix seconds; status — open/complete/expired). */
export interface ReconcileSession extends WebhookSession {
  created?: number;
  status?: string;
}

/** One public.invoices row, the columns the sweep compares. */
export interface ReconcileInvoiceRow {
  id: string;
  case_id?: string | null;
  client_id?: string | null;
  description?: string | null;
  service_fee_cents?: number | null;
  status?: string | null;
  stripe_invoice_id?: string | null;
  stripe_checkout_url?: string | null;
  created_at?: string | null;
}

export type ReconcileMismatchKind =
  /** Stripe paid; the guard-key invoice row is not 'paid'. */
  | "paid_invoice_open"
  /** Stripe paid with a case + account; no invoice row at all. */
  | "paid_invoice_missing"
  /** Stripe paid; the invoice the session NAMES (rail (a)) is
   *  not 'paid' — or has no row (repair cannot invent one; the
   *  warning says so via repaired: false). */
  | "paid_named_invoice_unmarked"
  /** Stripe paid a DIY price; no diy_unlocks row for the session. */
  | "paid_diy_unlock_missing"
  /** Stripe paid Instalment 1 of 3; payment_plans.paid_cents
   *  does not show it. */
  | "paid_instalment_unmarked"
  /** The invoice is still 'open' past the settlement window and
   *  Stripe says the session is NOT paid. Warning only — there
   *  is nothing to repair; the money never arrived. */
  | "open_past_settlement_unpaid"
  /** The invoice is still 'open' past the settlement window and
   *  NO Stripe session could be linked to it (invoices carry no
   *  session id — see the header). Warning only. */
  | "open_past_settlement_unverified";

export interface ReconcileWarning {
  sessionId: string | null;
  invoiceId: string | null;
  caseId: string | null;
  kind: ReconcileMismatchKind;
  repaired: boolean;
  stripeStatus: string | null;
  platformStatus: string | null;
}

/** The dedup key a warning is recorded under: one warning per
 *  (session-or-invoice, kind), ever. */
export function reconcileWarningKey(
  w: Pick<ReconcileWarning, "sessionId" | "invoiceId" | "kind">
): string {
  return `${w.sessionId ?? w.invoiceId ?? "unknown"}:${w.kind}`;
}

export type Instalment1State = "marked" | "unmarked" | "not_applicable";

export interface ReconcileDeps {
  /** Checkout Sessions created inside the window (list (a)). */
  listRecentSessions: () => Promise<ReconcileSession[]>;
  /** Platform invoice rows still 'open' past the window (list (b)). */
  listOpenInvoicesPastWindow: () => Promise<ReconcileInvoiceRow[]>;
  /** Retrieve one session by id (for a session id recovered from
   *  an open invoice's stored checkout URL), or null. */
  retrieveSession: (id: string) => Promise<ReconcileSession | null>;
  /** The webhook's guard-key join: case + client + description,
   *  with the stripe_invoice_id match the webhook also tries. */
  findInvoiceByGuardKeys: (
    session: ReconcileSession
  ) => Promise<ReconcileInvoiceRow | null>;
  findInvoiceById: (id: string) => Promise<ReconcileInvoiceRow | null>;
  hasDiyUnlock: (sessionId: string) => Promise<boolean>;
  instalment1State: (
    session: ReconcileSession
  ) => Promise<Instalment1State>;
  /** THE repair: the webhook's own record function. Never a
   *  parallel writer. */
  recordCompleted: (
    session: ReconcileSession
  ) => Promise<{ writeFailed: boolean }>;
  /** Dedup keys of warnings already in audit_log. */
  listRecordedWarningKeys: () => Promise<Set<string>>;
  /** Write one warning to audit_log. Returns false when the
   *  write did not land (the sweep reports it as unrecorded). */
  recordWarning: (warning: ReconcileWarning) => Promise<boolean>;
  now: () => Date;
}

export interface ReconcileResult {
  sessionsChecked: number;
  openInvoicesChecked: number;
  repairsAttempted: number;
  repairsResolved: number;
  warnings: ReconcileWarning[];
  /** Warnings whose audit_log write did not land. */
  warningsUnrecorded: number;
  /** Mismatches already on record from an earlier sweep —
   *  seen again, neither repaired again nor warned again. */
  alreadyRecorded: number;
}

/** Whole business days (Mon–Fri) elapsed from `from` to `to`. */
export function businessDaysBetween(from: Date, to: Date): number {
  if (to.getTime() <= from.getTime()) return 0;
  let count = 0;
  const cursor = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())
  );
  const end = new Date(
    Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate())
  );
  while (cursor.getTime() < end.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

export function isPastSettlementWindow(
  createdAt: Date,
  now: Date
): boolean {
  return businessDaysBetween(createdAt, now) >= ASYNC_SETTLEMENT_BUSINESS_DAYS;
}

/** The description webhookRecords writes for a session:
 *  `${priceKeys.join(",") || "service"} — ${plan}`. Rebuilt here
 *  from the same metadata so the guard-key join matches. */
export function expectedInvoiceDescription(
  session: ReconcileSession
): string {
  const meta = session.metadata ?? {};
  const priceKeys = (meta.price_key ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  return `${priceKeys.join(",") || "service"} — ${meta.plan ?? ""}`;
}

export function sessionIsDiy(session: ReconcileSession): boolean {
  const keys = (session.metadata?.price_key ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  return keys.includes("diy_form") || keys.includes("diy_bundle");
}

/** Recover a Checkout Session id from a stored checkout URL
 *  (invoice-checkout rail writes invoices.stripe_checkout_url =
 *  session.url, whose path ends with the cs_ id). Returns null
 *  when the URL carries none — webhook-written rows store null
 *  here, which is exactly the unverified-join gap. */
export function sessionIdFromCheckoutUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const match = /(cs_[A-Za-z0-9_]+)/.exec(url);
  return match ? match[1] : null;
}

interface SessionMismatch {
  kind: ReconcileMismatchKind;
  invoiceId: string | null;
  platformStatus: string | null;
}

/** Compare ONE session against the platform rows. Pure reads via
 *  deps; no writes. Returns every mismatch found. */
async function findSessionMismatches(
  deps: ReconcileDeps,
  session: ReconcileSession,
  now: Date
): Promise<SessionMismatch[]> {
  const meta = session.metadata ?? {};
  const caseId = (meta.case_id ?? "").trim();
  const accountId = (meta.account_id ?? "").trim();
  const namedInvoiceId = (meta.invoice_id ?? "").trim();
  const paid = session.payment_status === "paid";
  const mismatches: SessionMismatch[] = [];

  if (paid) {
    if (namedInvoiceId) {
      const row = await deps.findInvoiceById(namedInvoiceId);
      if (!row || row.status !== "paid") {
        mismatches.push({
          kind: "paid_named_invoice_unmarked",
          invoiceId: namedInvoiceId,
          platformStatus: row ? (row.status ?? null) : null,
        });
      }
    } else if (caseId && accountId) {
      const row = await deps.findInvoiceByGuardKeys(session);
      if (!row) {
        mismatches.push({
          kind: "paid_invoice_missing",
          invoiceId: null,
          platformStatus: null,
        });
      } else if (row.status !== "paid") {
        mismatches.push({
          kind: "paid_invoice_open",
          invoiceId: row.id,
          platformStatus: row.status ?? null,
        });
      }
    }
    if (sessionIsDiy(session) && caseId && accountId) {
      if (!(await deps.hasDiyUnlock(session.id))) {
        mismatches.push({
          kind: "paid_diy_unlock_missing",
          invoiceId: null,
          platformStatus: null,
        });
      }
    }
    if ((await deps.instalment1State(session)) === "unmarked") {
      mismatches.push({
        kind: "paid_instalment_unmarked",
        invoiceId: null,
        platformStatus: null,
      });
    }
    return mismatches;
  }

  // Not paid: the only reportable state is a platform invoice
  // still 'open' past the settlement window — the money was
  // expected, the window closed, and Stripe says it never came.
  const created =
    typeof session.created === "number" && session.created > 0
      ? new Date(session.created * 1000)
      : null;
  if (created && isPastSettlementWindow(created, now)) {
    let row: ReconcileInvoiceRow | null = null;
    if (namedInvoiceId) {
      row = await deps.findInvoiceById(namedInvoiceId);
    } else if (caseId && accountId) {
      row = await deps.findInvoiceByGuardKeys(session);
    }
    if (row && row.status === "open") {
      mismatches.push({
        kind: "open_past_settlement_unpaid",
        invoiceId: row.id,
        platformStatus: row.status ?? null,
      });
    }
  }
  return mismatches;
}

/**
 * Run one reconciliation sweep. Repairs (paid mismatches only)
 * go through deps.recordCompleted — the webhook's record
 * function — once per session, then every mismatch is RE-CHECKED
 * so `repaired` is a verified outcome, never a hope. Every
 * mismatch not already on record becomes one audit_log warning.
 */
export async function runStripeReconcile(
  deps: ReconcileDeps
): Promise<ReconcileResult> {
  const now = deps.now();
  const result: ReconcileResult = {
    sessionsChecked: 0,
    openInvoicesChecked: 0,
    repairsAttempted: 0,
    repairsResolved: 0,
    warnings: [],
    warningsUnrecorded: 0,
    alreadyRecorded: 0,
  };
  const recorded = await deps.listRecordedWarningKeys();
  const coveredInvoiceIds = new Set<string>();

  const emit = async (warning: ReconcileWarning): Promise<void> => {
    const key = reconcileWarningKey(warning);
    if (recorded.has(key)) {
      result.alreadyRecorded += 1;
      return;
    }
    recorded.add(key);
    const landed = await deps.recordWarning(warning);
    if (!landed) result.warningsUnrecorded += 1;
    result.warnings.push(warning);
  };

  const sweepSession = async (session: ReconcileSession): Promise<void> => {
    const mismatches = await findSessionMismatches(deps, session, now);
    for (const m of mismatches) {
      if (m.invoiceId) coveredInvoiceIds.add(m.invoiceId);
    }
    if (mismatches.length === 0) return;
    const meta = session.metadata ?? {};
    const caseId = (meta.case_id ?? "").trim() || null;
    const repairable = mismatches.filter(
      (m) => session.payment_status === "paid" && m.kind.startsWith("paid_")
    );
    let stillOpen = new Map<string, SessionMismatch>();
    if (repairable.length > 0) {
      result.repairsAttempted += 1;
      await deps.recordCompleted(session);
      const after = await findSessionMismatches(deps, session, now);
      stillOpen = new Map(after.map((m) => [m.kind, m]));
    }
    for (const m of mismatches) {
      const repaired = repairable.includes(m) && !stillOpen.has(m.kind);
      if (repaired) result.repairsResolved += 1;
      await emit({
        sessionId: session.id,
        invoiceId: m.invoiceId,
        caseId,
        kind: m.kind,
        repaired,
        stripeStatus: session.payment_status ?? null,
        platformStatus: m.platformStatus,
      });
    }
  };

  const sessions = await deps.listRecentSessions();
  result.sessionsChecked = sessions.length;
  for (const session of sessions) {
    await sweepSession(session);
  }

  // List (b): platform invoice rows still 'open' past the window,
  // including rows no recent session covered (older checkouts and
  // rows whose session cannot be linked at all).
  const openRows = await deps.listOpenInvoicesPastWindow();
  result.openInvoicesChecked = openRows.length;
  for (const row of openRows) {
    if (coveredInvoiceIds.has(row.id)) continue;
    if (row.status !== "open") continue;
    const linkedId = sessionIdFromCheckoutUrl(row.stripe_checkout_url);
    if (linkedId) {
      const session = await deps.retrieveSession(linkedId);
      if (session) {
        await sweepSession(session);
        continue;
      }
    }
    await emit({
      sessionId: linkedId,
      invoiceId: row.id,
      caseId: row.case_id ?? null,
      kind: "open_past_settlement_unverified",
      repaired: false,
      stripeStatus: null,
      platformStatus: row.status ?? null,
    });
  }

  return result;
}

// ---------------------------------------------------------------------------
// Production adapters — the only Stripe / Supabase code in this
// module. The cron route wires these; the smoke replaces them all.
// ---------------------------------------------------------------------------

interface SupabaseReadClient {
  from(table: string): {
    select(columns: string): SupabaseReadQuery;
    insert(rows: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
  };
}

interface SupabaseReadQuery {
  eq(column: string, value: unknown): SupabaseReadQuery;
  gte(column: string, value: unknown): SupabaseReadQuery;
  order(column: string, opts: { ascending: boolean }): SupabaseReadQuery;
  limit(n: number): SupabaseReadQuery;
  then<TResult1 = { data: unknown; error: { message: string } | null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2>;
}

function asInvoiceRow(data: unknown): ReconcileInvoiceRow | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (typeof row.id !== "string") return null;
  return row as unknown as ReconcileInvoiceRow;
}

function asInvoiceRows(data: unknown): ReconcileInvoiceRow[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((r) => asInvoiceRow(r))
    .filter((r): r is ReconcileInvoiceRow => r !== null);
}

const INVOICE_COLUMNS =
  "id, case_id, client_id, description, service_fee_cents, status, stripe_invoice_id, stripe_checkout_url, created_at";

/** Build the production deps from the service-role client + the
 *  platform Stripe client. `admin` is the same client object the
 *  webhook route casts to webhookRecords' AdminClient. */
export function createReconcileDeps(args: {
  admin: SupabaseClient;
  stripe: Stripe;
  now?: () => Date;
}): ReconcileDeps {
  const { admin, stripe } = args;
  const now = args.now ?? (() => new Date());
  const read = admin as unknown as SupabaseReadClient;

  return {
    now,
    async listRecentSessions() {
      const since = Math.floor(
        (now().getTime() - RECONCILE_SESSION_WINDOW_DAYS * 24 * 60 * 60 * 1000) / 1000
      );
      const sessions: ReconcileSession[] = [];
      let startingAfter: string | undefined;
      // Bounded pagination: at most 5 pages of 100.
      for (let page = 0; page < 5; page += 1) {
        const list = await stripe.checkout.sessions.list({
          created: { gte: since },
          limit: 100,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        });
        for (const s of list.data) {
          sessions.push(s as unknown as ReconcileSession);
        }
        if (!list.has_more || list.data.length === 0) break;
        startingAfter = list.data[list.data.length - 1]?.id;
        if (!startingAfter) break;
      }
      return sessions;
    },
    async retrieveSession(id: string) {
      try {
        const s = await stripe.checkout.sessions.retrieve(id);
        return s as unknown as ReconcileSession;
      } catch {
        return null;
      }
    },
    async listOpenInvoicesPastWindow() {
      // Fetch the open rows (bounded) and keep only those whose
      // created_at is past the business-day settlement window.
      const { data } = await read
        .from("invoices")
        .select(INVOICE_COLUMNS)
        .eq("status", "open")
        .limit(500);
      return asInvoiceRows(data).filter((row) => {
        if (!row.created_at) return false;
        return isPastSettlementWindow(new Date(row.created_at), now());
      });
    },
    async findInvoiceByGuardKeys(session: ReconcileSession) {
      const meta = session.metadata ?? {};
      const caseId = (meta.case_id ?? "").trim();
      const accountId = (meta.account_id ?? "").trim();
      if (!caseId || !accountId) return null;
      const description = expectedInvoiceDescription(session);
      const { data } = await read
        .from("invoices")
        .select(INVOICE_COLUMNS)
        .eq("case_id", caseId)
        .eq("client_id", accountId)
        .eq("description", description)
        .limit(10);
      const rows = asInvoiceRows(data);
      // Prefer the row that proves payment, then any open row —
      // the same precedence the webhook's flip logic applies.
      const picked =
        rows.find((r) => r.status === "paid") ??
        rows.find((r) => r.status === "open") ??
        rows[0] ??
        null;
      if (picked) return picked;
      if (session.invoice) {
        const { data: byStripe } = await read
          .from("invoices")
          .select(INVOICE_COLUMNS)
          .eq("stripe_invoice_id", session.invoice)
          .limit(1);
        return asInvoiceRows(byStripe)[0] ?? null;
      }
      return null;
    },
    async findInvoiceById(id: string) {
      const { data } = await read
        .from("invoices")
        .select(INVOICE_COLUMNS)
        .eq("id", id)
        .limit(1);
      return asInvoiceRows(data)[0] ?? null;
    },
    async hasDiyUnlock(sessionId: string) {
      const { data } = await read
        .from("diy_unlocks")
        .select("id")
        .eq("stripe_checkout_session_id", sessionId)
        .limit(1);
      return Array.isArray(data) && data.length > 0;
    },
    async instalment1State(session: ReconcileSession) {
      const meta = session.metadata ?? {};
      if (meta.installment !== "1_of_3") return "not_applicable";
      const caseId = (meta.case_id ?? "").trim();
      if (!caseId) return "not_applicable";
      const firstCents = Number(meta.installment_amount_cents ?? "0") || 0;
      const { data } = await read
        .from("payment_plans")
        .select("paid_cents")
        .eq("case_id", caseId)
        .eq("pay_choice", "installments_3")
        .eq("status", "active")
        .limit(1);
      if (!Array.isArray(data) || data.length === 0) return "not_applicable";
      const row = data[0] as { paid_cents?: unknown };
      return row.paid_cents === firstCents ? "marked" : "unmarked";
    },
    async recordCompleted(session: ReconcileSession) {
      const recorded = await recordCheckoutCompleted(
        admin as unknown as AdminClient,
        session as WebhookSession
      );
      return { writeFailed: recorded.writeFailed };
    },
    async listRecordedWarningKeys() {
      const keys = new Set<string>();
      const { data } = await read
        .from("audit_log")
        .select("detail")
        .eq("action", RECONCILE_WARNING_ACTION)
        .limit(1000);
      if (Array.isArray(data)) {
        for (const row of data) {
          const detail = (row as { detail?: Record<string, unknown> }).detail;
          if (!detail) continue;
          const sessionId =
            typeof detail.session_id === "string" ? detail.session_id : null;
          const invoiceId =
            typeof detail.invoice_id === "string" ? detail.invoice_id : null;
          const kind =
            typeof detail.kind === "string"
              ? (detail.kind as ReconcileMismatchKind)
              : null;
          if (kind) keys.add(reconcileWarningKey({ sessionId, invoiceId, kind }));
        }
      }
      return keys;
    },
    async recordWarning(warning: ReconcileWarning) {
      // audit_log.entity_id is a NOT NULL uuid: the invoice row
      // when there is one, else the case the session belongs to.
      // A warning with neither cannot be stored — it is reported
      // by the sweep as unrecorded instead of being faked in.
      const entityId = warning.invoiceId ?? warning.caseId;
      if (!entityId) return false;
      return writeAuditLog(admin, {
        action: RECONCILE_WARNING_ACTION,
        entityType: "stripe_checkout_session",
        entityId,
        caseId: warning.caseId,
        detail: {
          session_id: warning.sessionId,
          invoice_id: warning.invoiceId,
          kind: warning.kind,
          repaired: warning.repaired,
          stripe_status: warning.stripeStatus,
          platform_status: warning.platformStatus,
        },
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Owner surface read — used by GET /api/owner-panels.
// ---------------------------------------------------------------------------

export interface ReconcileWarningSummary {
  kind: string;
  sessionId: string | null;
  invoiceId: string | null;
  repaired: boolean;
  at: string | null;
}

export interface ReconcileWarningsRead {
  /** Total warnings on record; null when the read failed —
   *  shown honestly as unknown, never as zero. */
  count: number | null;
  recent: ReconcileWarningSummary[];
}

export async function readReconcileWarnings(
  admin: SupabaseClient,
  limit = 5
): Promise<ReconcileWarningsRead> {
  try {
    const countRes = await admin
      .from("audit_log")
      .select("id", { count: "exact", head: true })
      .eq("action", RECONCILE_WARNING_ACTION);
    const recentRes = await admin
      .from("audit_log")
      .select("detail, created_at")
      .eq("action", RECONCILE_WARNING_ACTION)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (countRes.error || recentRes.error) {
      return { count: null, recent: [] };
    }
    const recent: ReconcileWarningSummary[] = [];
    for (const row of (recentRes.data ?? []) as {
      detail?: Record<string, unknown> | null;
      created_at?: string | null;
    }[]) {
      const detail = row.detail ?? {};
      recent.push({
        kind: typeof detail.kind === "string" ? detail.kind : "unknown",
        sessionId:
          typeof detail.session_id === "string" ? detail.session_id : null,
        invoiceId:
          typeof detail.invoice_id === "string" ? detail.invoice_id : null,
        repaired: detail.repaired === true,
        at: typeof row.created_at === "string" ? row.created_at : null,
      });
    }
    return { count: countRes.count ?? recent.length, recent };
  } catch {
    return { count: null, recent: [] };
  }
}
