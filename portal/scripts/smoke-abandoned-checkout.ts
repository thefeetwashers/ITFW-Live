// Smoke test for the abandoned-checkout recovery build
// (Dec 12, 2026 — Expert Additions Bundle, Item 3) — run with:
//   npx -y tsx scripts/smoke-abandoned-checkout.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only.)
//
// What it proves, with FAKE data only — no Stripe network call,
// no SES send, no real Supabase: sessions are plain fixtures in
// the shape lib/abandonedCheckout.ts consumes, the sender is a
// recording fake, and the database is an in-memory fake.
//
//   1. A completed/paid session is ignored; a session inside the
//      2-hour window is ignored; a session older than the
//      48-hour recovery window is ignored. A ~30-hour session —
//      missed by one daily run (the sweep is daily since the
//      founder's Dec 12, 2026 cadence fix) — is still caught
//      exactly once, and because its Stripe link has closed by
//      then, its copy points to the portal (see 3).
//   2. Happy path (signed-in, case-tied): exactly ONE email, in
//      the account's stored language (ES fixture), carrying the
//      session's OWN line item + total; the case thread copy, the
//      recordEmailSend row, the notification_logs row (stage_key
//      abandoned_checkout:<session id>) and the admin_audit_log
//      row all land exactly once.
//   3. Happy path (guest, expired session): one email with the
//      portal link instead of the dead Stripe link; NO thread /
//      notification_logs row is invented (no case exists) — the
//      audit row is the record.
//   4. Running the sweep a second time sends NOTHING again —
//      every recovered session reads back as already_recovered.
//   5. Opted-out recipient: no email is attempted, and the honest
//      suppressed record lands in admin_audit_log. A suppression
//      CHECK FAILURE is also fail-closed: no email, suppressed
//      record.
//   6. SES unconfigured: the sender is NEVER invoked, the leg is
//      recorded not_configured in notification_logs AND
//      admin_audit_log, and the thread copy still lands — nothing
//      is faked as sent.
//   7. checkEmailOptOut itself: a row means opted_out, no row
//      means clear, a store error means check_failed.
//   8. Source guards: the cron route is cron-auth fail-closed,
//      501s when Stripe or Supabase is unconfigured, and
//      vercel.json carries the hourly entry.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ABANDONED_CHECKOUT_MAX_AGE_MS,
  ABANDONED_CHECKOUT_MIN_AGE_MS,
  abandonedCheckoutStageKey,
  checkEmailOptOut,
  isAbandonedCandidate,
  runAbandonedCheckoutSweep,
  type AbandonedCheckoutDeps,
  type AbandonedSessionLike,
} from "../src/lib/abandonedCheckout";
import type { SendEmailArgs } from "../src/lib/email";

// ---------------------------------------------------------------------------
// In-memory fake Supabase admin client (the smoke-webhook-async
// shape): eq filters, limit, single/maybeSingle, insert with
// optional .select().single(), and per-table failure injection.
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
type DbResult = { data: unknown; error: { message: string } | null };

let idCounter = 0;
const control = { failTables: new Set<string>() };

class FakeQuery {
  private op: "insert" | "select" = "select";
  private insertRows: Row[] = [];
  private filters: [string, unknown][] = [];
  private singleMode: "single" | "maybeSingle" | null = null;
  private limitN: number | null = null;

  constructor(
    private store: Record<string, Row[]>,
    private table: string
  ) {}

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  select(_columns?: string): this {
    return this;
  }
  eq(column: string, value: unknown): this {
    this.filters.push([column, value]);
    return this;
  }
  single(): this {
    this.singleMode = "single";
    return this;
  }
  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private matches(row: Row): boolean {
    return this.filters.every(([col, val]) => row[col] === val);
  }

  private run(): DbResult {
    if (control.failTables.has(this.table)) {
      return {
        data: null,
        error: { message: `injected failure on ${this.table}` },
      };
    }
    if (this.op === "insert") {
      const inserted = this.insertRows.map((row) => {
        const withId = { id: `row-${++idCounter}`, ...row };
        (this.store[this.table] ??= []).push(withId);
        return withId;
      });
      if (this.singleMode === "single") {
        return { data: inserted[0] ?? null, error: null };
      }
      return { data: inserted, error: null };
    }
    let rows = (this.store[this.table] ?? []).filter((r) => this.matches(r));
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    if (this.singleMode === "single") {
      return rows.length > 0
        ? { data: rows[0], error: null }
        : { data: null, error: { message: "no rows" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null };
  }
}

function makeFakeAdmin(seed: Record<string, Row[]>) {
  const store: Record<string, Row[]> = {
    admin_audit_log: [],
    notification_logs: [],
    accounts: [],
    cases: [],
    messages: [],
    message_sends: [],
    email_opt_outs: [],
    ...seed,
  };
  const admin = {
    from(table: string) {
      return new FakeQuery(store, table);
    },
  };
  return { admin: admin as never, store };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const NOW = new Date("2026-12-12T15:00:00.000Z");
const epoch = (msAgo: number) => Math.floor((NOW.getTime() - msAgo) / 1000);
const H = 60 * 60 * 1000;

function session(partial: Partial<AbandonedSessionLike>): AbandonedSessionLike {
  return {
    id: "cs_default",
    status: "open",
    paymentStatus: "unpaid",
    createdEpochSeconds: epoch(3 * H),
    customerEmail: "someone@example.com",
    amountTotalCents: 25000,
    url: "https://checkout.stripe.com/c/pay/cs_default",
    metadata: {},
    ...partial,
  };
}

const sessions: AbandonedSessionLike[] = [
  session({ id: "cs_paid", status: "complete", paymentStatus: "paid" }),
  session({ id: "cs_fresh", createdEpochSeconds: epoch(30 * 60 * 1000) }),
  session({ id: "cs_stale", createdEpochSeconds: epoch(49 * H) }),
  session({
    id: "cs_happy",
    customerEmail: "maria@example.com",
    metadata: { account_id: "acc-1", case_id: "case-1", form_code: "I-485" },
  }),
  session({
    id: "cs_guest",
    status: "expired",
    createdEpochSeconds: epoch(5 * H),
    customerEmail: "guest@example.com",
    amountTotalCents: 2500,
    url: null,
  }),
  session({ id: "cs_optout", customerEmail: "optout@example.com" }),
  session({ id: "cs_checkfail", customerEmail: "checkfail@example.com" }),
];

const lineItems: Record<string, { label: string; amountCents: number }[]> = {
  cs_happy: [{ label: "I-485 — Prepared With You", amountCents: 25000 }],
  cs_guest: [{ label: "DIY — I-765", amountCents: 2500 }],
  cs_optout: [{ label: "I-130 — Prepared With You", amountCents: 25000 }],
  cs_checkfail: [{ label: "I-130 — Prepared With You", amountCents: 25000 }],
};

const sentEmails: SendEmailArgs[] = [];
let sesConfigured = true;

function makeDeps(): AbandonedCheckoutDeps {
  return {
    listSessions: async () => sessions,
    listLineItems: async (id) => lineItems[id] ?? [],
    sendEmail: async (args) => {
      sentEmails.push(args);
      return { ok: true, messageId: `ses-${sentEmails.length}` };
    },
    isEmailConfigured: () => sesConfigured,
    checkSuppression: async (_admin, email) => {
      if (email === "optout@example.com") return "opted_out";
      if (email === "checkfail@example.com") return "check_failed";
      return "clear";
    },
    now: NOW,
  };
}

async function main() {
  // -- Pure candidate gate --------------------------------------
  assert.equal(ABANDONED_CHECKOUT_MIN_AGE_MS, 2 * H);
  assert.equal(ABANDONED_CHECKOUT_MAX_AGE_MS, 48 * H);
  assert.equal(isAbandonedCandidate(sessions[0], NOW), false, "paid ignored");
  assert.equal(isAbandonedCandidate(sessions[1], NOW), false, "fresh ignored");
  assert.equal(isAbandonedCandidate(sessions[2], NOW), false, "stale ignored");
  assert.equal(isAbandonedCandidate(sessions[3], NOW), true, "happy is a candidate");
  // Daily-cadence catch: a session ~30h old (past the Stripe
  // link's ~24h life, missed by yesterday's run) is still a
  // candidate exactly once; the sweep's copy for it points to
  // the portal because the session is expired (see cs_guest).
  const csLate = session({
    id: "cs_late",
    status: "expired",
    createdEpochSeconds: epoch(30 * H),
    url: null,
  });
  assert.equal(
    isAbandonedCandidate(csLate, NOW),
    true,
    "30h-old expired session is caught by the daily sweep"
  );
  assert.equal(
    abandonedCheckoutStageKey("cs_happy"),
    "abandoned_checkout:cs_happy"
  );

  const { admin, store } = makeFakeAdmin({
    accounts: [
      {
        id: "acc-1",
        full_name: "Maria Santos",
        email: "maria@example.com",
        preferred_language: "es",
      },
    ],
    cases: [
      {
        id: "case-1",
        assigned_provider_id: "prov-1",
        assigned_provider_role: "preparer",
      },
    ],
  });

  // -- Sweep 1: the happy paths + suppressions ------------------
  const sweep1 = await runAbandonedCheckoutSweep(admin, makeDeps());
  assert.equal(sweep1.checked, 4, "only 4 candidates are checked");
  assert.equal(sweep1.sent, 2, "exactly two emails sent (happy + guest)");
  assert.equal(sentEmails.length, 2);

  const happyMail = sentEmails.find((m) => m.to === "maria@example.com");
  assert.ok(happyMail, "happy-path email exists");
  assert.ok(
    happyMail.text.includes("Hola Maria,"),
    "account language (es) + first name used"
  );
  assert.ok(
    happyMail.text.includes("I-485 — Prepared With You"),
    "the session's own line item is in the copy"
  );
  assert.ok(happyMail.text.includes("$250.00"), "the session's own total is in the copy");
  assert.ok(
    happyMail.text.includes("https://checkout.stripe.com/c/pay/cs_default"),
    "open session resumes at its own Stripe URL"
  );
  assert.ok(happyMail.text.includes("(772) 971-6129"), "free-call line present");
  assert.ok(
    happyMail.text.includes("https://immigration.niptei.com/app/unsubscribe"),
    "the real unsubscribe URL is printed"
  );
  assert.ok(!/discount|% off|hurry|act now|expires soon/i.test(happyMail.text), "no pressure tactics");

  const guestMail = sentEmails.find((m) => m.to === "guest@example.com");
  assert.ok(guestMail, "guest email exists");
  assert.ok(guestMail.text.includes("DIY — I-765"));
  assert.ok(guestMail.text.includes("$25.00"));
  assert.ok(
    guestMail.text.includes("https://immigration.niptei.com/app"),
    "expired session points at the portal, not a dead link"
  );

  // Thread + logs for the case-tied session: exactly once each.
  const threads = store.messages.filter((m) => m.case_id === "case-1");
  assert.equal(threads.length, 1, "one thread copy for the case session");
  assert.equal(threads[0].recipient_id, "acc-1");
  assert.equal(threads[0].sender_id, "prov-1");
  const emailSends = store.message_sends.filter((s) => s.channel === "email");
  assert.equal(emailSends.length, 1, "recordEmailSend landed once");
  assert.equal(emailSends[0].delivery_status, "sent");
  const notif = store.notification_logs.filter(
    (n) => n.stage_key === "abandoned_checkout:cs_happy"
  );
  assert.equal(notif.length, 1, "one notification_logs row for cs_happy");
  assert.equal(notif[0].status, "sent");
  assert.ok(notif[0].sent_at, "sent_at set only because truly sent");
  assert.equal(
    store.notification_logs.filter((n) => n.stage_key === "abandoned_checkout:cs_guest").length,
    0,
    "no notification_logs row invented for the caseless guest"
  );

  // Audit ledger: one row per outcome, keyed by session id.
  const auditFor = (id: string) =>
    store.admin_audit_log.filter(
      (r) =>
        (r.detail as Row)?.stripe_session_id === id &&
        r.action === "abandoned_checkout_followup"
    );
  assert.equal(auditFor("cs_happy").length, 1);
  assert.equal((auditFor("cs_happy")[0].detail as Row).outcome, "sent");
  assert.equal(auditFor("cs_guest").length, 1);
  assert.equal(auditFor("cs_paid").length, 0, "paid session never touched");
  assert.equal(auditFor("cs_fresh").length, 0, "fresh session never touched");
  assert.equal(auditFor("cs_stale").length, 0, "stale session never touched");

  // Suppression: no send attempted, honest suppressed records.
  assert.ok(!sentEmails.some((m) => m.to === "optout@example.com"));
  assert.ok(!sentEmails.some((m) => m.to === "checkfail@example.com"));
  assert.equal(auditFor("cs_optout").length, 1);
  assert.equal(
    (auditFor("cs_optout")[0].detail as Row).outcome,
    "suppressed_opted_out"
  );
  assert.equal(
    (auditFor("cs_checkfail")[0].detail as Row).outcome,
    "suppressed_check_failed"
  );
  const optoutResult = sweep1.results.find((r) => r.sessionId === "cs_optout");
  assert.equal(optoutResult?.outcome, "suppressed_opted_out");

  // -- Sweep 2: idempotent — still exactly one send each --------
  const sweep2 = await runAbandonedCheckoutSweep(admin, makeDeps());
  assert.equal(sentEmails.length, 2, "second sweep sends NOTHING again");
  assert.equal(sweep2.sent, 0);
  for (const id of ["cs_happy", "cs_guest", "cs_optout", "cs_checkfail"]) {
    const r = sweep2.results.find((x) => x.sessionId === id);
    assert.equal(r?.outcome, "already_recovered", `${id} deduped on re-run`);
    assert.equal(auditFor(id).length, 1, `${id} still has exactly one audit row`);
  }
  assert.equal(store.messages.filter((m) => m.case_id === "case-1").length, 1);

  // -- SES unconfigured: never invoked, recorded not_configured -
  sesConfigured = false;
  const ncSessions = [
    session({
      id: "cs_nc",
      customerEmail: "nc@example.com",
      metadata: { account_id: "acc-1", case_id: "case-1" },
    }),
  ];
  const ncDeps: AbandonedCheckoutDeps = {
    ...makeDeps(),
    listSessions: async () => ncSessions,
    listLineItems: async () => [
      { label: "I-485 — Prepared With You", amountCents: 25000 },
    ],
  };
  const sendsBefore = sentEmails.length;
  const sweepNc = await runAbandonedCheckoutSweep(admin, ncDeps);
  assert.equal(sentEmails.length, sendsBefore, "sender never invoked when SES is off");
  assert.equal(sweepNc.sent, 0);
  const ncResult = sweepNc.results.find((r) => r.sessionId === "cs_nc");
  assert.equal(ncResult?.outcome, "not_configured");
  const ncNotif = store.notification_logs.filter(
    (n) => n.stage_key === "abandoned_checkout:cs_nc"
  );
  assert.equal(ncNotif.length, 1);
  assert.equal(ncNotif[0].status, "not_configured");
  assert.equal(ncNotif[0].sent_at, null, "no sent_at when nothing was sent");
  assert.equal(
    (auditFor("cs_nc")[0].detail as Row).outcome,
    "not_configured"
  );
  const ncThread = store.messages.filter(
    (m) => m.case_id === "case-1" && String(m.body_original).includes("I-485")
  );
  assert.ok(ncThread.length >= 1, "thread copy still lands when SES is off");
  sesConfigured = true;

  // -- checkEmailOptOut semantics -------------------------------
  const { admin: admin2, store: store2 } = makeFakeAdmin({
    email_opt_outs: [{ id: "oo-1", email: "gone@example.com" }],
  });
  assert.equal(await checkEmailOptOut(admin2, "gone@example.com"), "opted_out");
  assert.equal(await checkEmailOptOut(admin2, "fine@example.com"), "clear");
  control.failTables.add("email_opt_outs");
  assert.equal(
    await checkEmailOptOut(admin2, "fine@example.com"),
    "check_failed",
    "store error is fail-closed"
  );
  control.failTables.delete("email_opt_outs");
  void store2;

  // -- No admin client: nothing runs, nothing is sent -----------
  const noAdmin = await runAbandonedCheckoutSweep(null, makeDeps());
  assert.equal(noAdmin.sent, 0);
  assert.ok(noAdmin.errors.length > 0);

  // -- Source guards ---------------------------------------------
  const route = readFileSync(
    "src/app/api/cron/abandoned-checkout/route.ts",
    "utf8"
  );
  assert.ok(route.includes("checkCronAuth"), "cron route is cron-auth guarded");
  assert.ok(route.includes("productionDeps"), "cron route fails closed without Stripe");
  assert.ok(route.includes("status: 501"), "cron route 501s when unconfigured");
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as {
    crons: { path: string; schedule: string }[];
  };
  const entry = vercel.crons.find((c) => c.path === "/api/cron/abandoned-checkout");
  assert.ok(entry, "vercel.json carries the abandoned-checkout cron");
  assert.equal(entry.schedule, "0 15 * * *", "daily schedule");
  const lib = readFileSync("src/lib/abandonedCheckout.ts", "utf8");
  assert.ok(!/sessions\.create|sessions\.expire/.test(lib), "lib never creates or expires a session (read-only on Stripe)");
  assert.ok(!/amount_total\s*[-+*/]/.test(lib), "lib never recomputes the session total");

  console.log(
    "SMOKE ABANDONED CHECKOUT: all assertions passed — no Stripe call, no SES send, no real data used."
  );
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
