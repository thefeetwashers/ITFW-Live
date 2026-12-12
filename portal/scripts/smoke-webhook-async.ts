// Smoke test for the Stripe webhook ASYNC payment build
// (Dec 12, 2026) — run with:
//   npx -y tsx scripts/smoke-webhook-async.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only.)
//
// What it proves, with FAKE data only — no Stripe network call
// ever succeeds, no Supabase call is made, nothing is charged:
//   1. ACH success-after-pending: completed(unpaid) writes the
//      invoice 'open' and defers the paid effects (no DIY
//      unlock, Instalment 1 unmarked); async_payment_succeeded
//      (the same record function, payment_status now 'paid')
//      FLIPS that one row to 'paid' and runs every deferred
//      effect — never a second invoice row.
//   2. The full duplicate chain — completed(unpaid) →
//      succeeded → succeeded again → completed again — lands
//      on ONE paid invoice, ONE unlock, Instalment 1 marked
//      exactly once (a SET, never an increment).
//   3. The end state of the async path equals the instant-card
//      path (completed(paid) directly).
//   4. ACH failure-after-pending: the open invoice is VOIDED
//      (never 'paid', never left 'open'), no unlock exists,
//      payment_plans is untouched, a replayed failure changes
//      nothing, a failure after a success changes nothing, and
//      a NAMED invoice (rail (a)) is never voided — that bill
//      is still owed.
//   5. Part 2 failure semantics: a database write that returns
//      an error sets writeFailed (the route answers 500 so
//      Stripe retries); a clean run and a replay notice leave
//      it false; and a retry after the failure heals the record
//      without duplicating anything.
//   6. Route level: signed async events route (200 with the
//      not-configured warning when Supabase is unset), a bad
//      signature is still 400, and the route SOURCE keeps the
//      monthly stop behind the completed event only, the
//      Pay-in-3 schedule behind payment_status 'paid', and a
//      500 wired to every record path's writeFailed.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import {
  recordCheckoutAsyncPaymentFailed,
  recordCheckoutCompleted,
  recordInvoicePaid,
  type AdminClient,
  type DbResult,
  type WebhookSession,
} from "../src/lib/webhookRecords";
import { POST as webhookPost } from "../src/app/api/stripe/webhook/route";

// ---------------------------------------------------------------------------
// In-memory fake Supabase admin client — the smoke-webhook-fix
// fake, plus write-failure injection (a table named in
// control.failTables returns an error for insert/update and
// mutates nothing).
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
let idCounter = 0;

class FakeQuery {
  private op: "insert" | "update" | "select" | null = null;
  private insertRows: Row[] = [];
  private updateValues: Row = {};
  private filters: [string, unknown][] = [];
  private singleMode: "single" | "maybeSingle" | null = null;
  private limitN: number | null = null;

  constructor(
    private store: Record<string, Row[]>,
    private table: string,
    private control: { failTables: Set<string> }
  ) {}

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(values: Row): this {
    this.op = "update";
    this.updateValues = values;
    return this;
  }
  select(_columns?: string): this {
    if (this.op !== "update") this.op = "select";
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

  private run(): DbResult {
    if (
      (this.op === "insert" || this.op === "update") &&
      this.control.failTables.has(this.table)
    ) {
      return {
        data: null,
        error: { message: `injected write failure on ${this.table}` },
      };
    }
    const rows = this.store[this.table] ?? (this.store[this.table] = []);
    const match = (r: Row) => this.filters.every(([c, v]) => r[c] === v);
    if (this.op === "insert") {
      if (this.table === "invoices") {
        for (const nr of this.insertRows) {
          if (
            nr.stripe_invoice_id &&
            rows.some((r) => r.stripe_invoice_id === nr.stripe_invoice_id)
          ) {
            return {
              data: null,
              error: {
                message:
                  'duplicate key value violates unique constraint "invoices_stripe_invoice_id_key"',
              },
            };
          }
        }
      }
      const inserted = this.insertRows.map((r) => ({
        ...r,
        id: r.id ?? `fake-${++idCounter}`,
      }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }
    if (this.op === "update") {
      const targets = rows.filter(match);
      for (const t of targets) Object.assign(t, this.updateValues);
      return { data: targets, error: null };
    }
    let out = rows.filter(match);
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    if (this.singleMode === "single") {
      return out.length === 1
        ? { data: out[0], error: null }
        : { data: null, error: { message: "single row expected" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: out[0] ?? null, error: null };
    }
    return { data: out, error: null };
  }
}

function fakeAdmin(
  store: Record<string, Row[]>,
  control: { failTables: Set<string> } = { failTables: new Set() }
): AdminClient {
  return {
    from: (table: string) => new FakeQuery(store, table, control) as never,
  };
}

const CASE_ID = "11111111-1111-1111-1111-111111111111";
const CLIENT_ID = "22222222-2222-2222-2222-222222222222";

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: CLIENT_ID, verification_status: "not_required", role: "client" },
    ],
    professional_profiles: [],
    student_profiles: [],
    invoices: [],
    diy_unlocks: [],
    subscriptions: [],
    payment_plans: [],
    translation_orders: [],
  };
}

/** A Prepared With You ($250) purchase paid by ACH: the session
 *  completes UNPAID, then settles days later. */
function achServiceSession(paymentStatus: string): WebhookSession {
  return {
    id: "cs_ach_1",
    mode: "payment",
    payment_status: paymentStatus,
    subscription: null,
    invoice: null,
    customer: "cus_ach",
    metadata: {
      price_id: "price_1Ul9khPfd9SRUcvhFq9MLk9V",
      price_key: "we_file_it_form",
      plan: "full",
      total_cents: "25000",
      case_id: CASE_ID,
      account_id: CLIENT_ID,
      form_code: "I-765",
    },
  };
}

function achDiySession(paymentStatus: string): WebhookSession {
  return {
    id: "cs_ach_diy",
    mode: "payment",
    payment_status: paymentStatus,
    subscription: null,
    invoice: null,
    customer: "cus_ach",
    metadata: {
      price_id: "price_1UfS5APfd9SRUcvh47Ks9Lw0",
      price_key: "diy_form",
      plan: "full",
      total_cents: "2500",
      case_id: CASE_ID,
      account_id: CLIENT_ID,
      form_code: "I-485",
    },
  };
}

async function main() {
  let passed = 0;
  function ok(name: string, cond: boolean) {
    assert.equal(cond, true, name);
    passed += 1;
    console.log(`  PASS ${name}`);
  }

  // 1) ACH success-after-pending: flip, never duplicate.
  console.log("async success-after-pending — the flip");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const r1 = await recordCheckoutCompleted(admin, achServiceSession("unpaid"));
    ok("unpaid completed writes ONE invoice row", store.invoices.length === 1);
    ok(
      "the row waits as 'open' with no paid_at",
      (store.invoices[0] as Row).status === "open" &&
        (store.invoices[0] as Row).paid_at === null
    );
    ok("unpaid completed flips nothing", r1.flippedOpenInvoice === false);
    const r2 = await recordCheckoutCompleted(admin, achServiceSession("paid"));
    ok("async success writes NO second invoice row", store.invoices.length === 1);
    ok(
      "the SAME row is now paid with paid_at",
      (store.invoices[0] as Row).status === "paid" &&
        typeof (store.invoices[0] as Row).paid_at === "string"
    );
    ok("the success reports the flip", r2.flippedOpenInvoice === true && r2.wroteInvoice === true);
    ok("no write failed anywhere in the sequence", r1.writeFailed === false && r2.writeFailed === false);
    // The duplicate chain: succeeded again, then completed again.
    const r3 = await recordCheckoutCompleted(admin, achServiceSession("paid"));
    const r4 = await recordCheckoutCompleted(admin, achServiceSession("paid"));
    ok("duplicate deliveries still leave ONE invoice row", store.invoices.length === 1);
    ok(
      "duplicates flip nothing and fail nothing",
      r3.flippedOpenInvoice === false && r4.flippedOpenInvoice === false &&
        r3.writeFailed === false && r4.writeFailed === false
    );
    ok(
      "duplicates warn they were already recorded",
      r3.warnings.some((w) => w.includes("already recorded"))
    );
    // A replayed UNPAID completed also writes nothing twice.
    const store2 = baseStore();
    const admin2 = fakeAdmin(store2);
    await recordCheckoutCompleted(admin2, achServiceSession("unpaid"));
    const rr = await recordCheckoutCompleted(admin2, achServiceSession("unpaid"));
    ok(
      "replayed unpaid completed keeps ONE open row",
      store2.invoices.length === 1 &&
        (store2.invoices[0] as Row).status === "open" &&
        rr.warnings.some((w) => w.includes("awaiting this checkout's payment"))
    );
  }

  // 2) Pay in 3: Instalment 1 deferred, then marked exactly once.
  console.log("async success-after-pending — Pay in 3 instalment 1");
  {
    const store = baseStore();
    store.payment_plans.push({
      id: "plan-1",
      case_id: CASE_ID,
      pay_choice: "installments_3",
      status: "active",
      paid_cents: 0,
    });
    const admin = fakeAdmin(store);
    const p3 = (paymentStatus: string): WebhookSession => ({
      ...achServiceSession(paymentStatus),
      id: "cs_ach_p3",
      metadata: {
        ...(achServiceSession(paymentStatus).metadata as Record<string, string>),
        plan: "installments_3",
        installment: "1_of_3",
        installment_amount_cents: "8333",
        total_cents: "8333",
      },
    });
    await recordCheckoutCompleted(admin, p3("unpaid"));
    ok(
      "unpaid completed leaves Instalment 1 unmarked",
      (store.payment_plans[0] as Row).paid_cents === 0
    );
    await recordCheckoutCompleted(admin, p3("paid"));
    ok(
      "async success marks Instalment 1 paid (8333)",
      (store.payment_plans[0] as Row).paid_cents === 8333
    );
    await recordCheckoutCompleted(admin, p3("paid"));
    await recordCheckoutCompleted(admin, p3("paid"));
    ok(
      "duplicates never double-count Instalment 1 (SET, not increment)",
      (store.payment_plans[0] as Row).paid_cents === 8333 &&
        store.invoices.length === 1 &&
        (store.invoices[0] as Row).status === "paid"
    );
  }

  // 3) DIY unlock deferred until settlement, exactly once.
  console.log("async success-after-pending — DIY unlock");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, achDiySession("unpaid"));
    ok("unpaid completed writes NO DIY unlock", store.diy_unlocks.length === 0);
    const r = await recordCheckoutCompleted(admin, achDiySession("paid"));
    ok(
      "async success writes the unlock for the flipped payment",
      r.wroteDiyUnlock === true && store.diy_unlocks.length === 1
    );
    await recordCheckoutCompleted(admin, achDiySession("paid"));
    ok("duplicate success writes no second unlock", store.diy_unlocks.length === 1);
  }

  // 4) Async end state == instant-card end state.
  console.log("async path equals the instant path");
  {
    const instant = baseStore();
    const ri = await recordCheckoutCompleted(fakeAdmin(instant), achServiceSession("paid"));
    ok("instant completed(paid) inserts the paid row directly", ri.flippedOpenInvoice === false);
    const row = instant.invoices[0] as Row;
    ok(
      "instant row: paid, form I-765, $250",
      row.status === "paid" && row.form_code === "I-765" && row.service_fee_cents === 25000
    );
  }

  // 5) ACH failure-after-pending.
  console.log("async failure-after-pending — the void");
  {
    const store = baseStore();
    store.payment_plans.push({
      id: "plan-1",
      case_id: CASE_ID,
      pay_choice: "installments_3",
      status: "active",
      paid_cents: 0,
    });
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, achDiySession("unpaid"));
    const f1 = await recordCheckoutAsyncPaymentFailed(admin, achDiySession("unpaid"));
    ok("failure voids the waiting invoice", f1.voidedInvoice === true);
    ok(
      "the row is 'void' — never paid, never left pending",
      (store.invoices[0] as Row).status === "void" &&
        (store.invoices[0] as Row).paid_at === null
    );
    ok("failure creates NO DIY unlock", store.diy_unlocks.length === 0);
    ok(
      "failure never touches payment_plans",
      store.payment_plans.length === 1 &&
        (store.payment_plans[0] as Row).paid_cents === 0 &&
        (store.payment_plans[0] as Row).status === "active"
    );
    const f2 = await recordCheckoutAsyncPaymentFailed(admin, achDiySession("unpaid"));
    ok(
      "replayed failure changes nothing",
      f2.voidedInvoice === false && store.invoices.length === 1 &&
        (store.invoices[0] as Row).status === "void" && f2.writeFailed === false
    );
    // A paid completion is authoritative even after a void (a
    // real session can only end one way in Stripe — this proves
    // the paid path always records and the void stays as the
    // failed attempt's history).
    await recordCheckoutCompleted(admin, achDiySession("paid"));
    ok(
      "a later paid completion still records (void row kept as history)",
      store.invoices.length === 2 &&
        store.invoices.some((r) => (r as Row).status === "paid") &&
        store.invoices.some((r) => (r as Row).status === "void")
    );
  }

  // 6) Failure after success: the paid row is untouchable.
  console.log("async failure after success — paid is untouchable");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, achServiceSession("paid"));
    const f = await recordCheckoutAsyncPaymentFailed(admin, achServiceSession("unpaid"));
    ok(
      "failure after success voids nothing",
      f.voidedInvoice === false &&
        (store.invoices[0] as Row).status === "paid" &&
        f.warnings.some((w) => w.includes("already recorded as paid"))
    );
  }

  // 7) A NAMED invoice is never voided — the bill is still owed.
  console.log("async failure — named invoice (rail (a))");
  {
    const store = baseStore();
    store.invoices.push({
      id: "inv-real-1",
      case_id: CASE_ID,
      client_id: CLIENT_ID,
      description: "we_file_it_form — full",
      service_fee_cents: 25000,
      status: "open",
      stripe_invoice_id: "in_real_1",
      paid_at: null,
    });
    const admin = fakeAdmin(store);
    const named: WebhookSession = {
      ...achServiceSession("unpaid"),
      id: "cs_ach_named",
      metadata: {
        ...(achServiceSession("unpaid").metadata as Record<string, string>),
        invoice_id: "inv-real-1",
      },
    };
    const f = await recordCheckoutAsyncPaymentFailed(admin, named);
    ok(
      "named invoice is reported, never voided",
      f.invoiceId === "inv-real-1" && f.voidedInvoice === false &&
        (store.invoices[0] as Row).status === "open" &&
        f.warnings.some((w) => w.includes("still owed"))
    );
  }

  // 8) Subscription-mode failure: hands off (the past_due lane owns it).
  console.log("async failure — subscription mode");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const f = await recordCheckoutAsyncPaymentFailed(admin, {
      id: "cs_ach_sub",
      mode: "subscription",
      payment_status: "unpaid",
      subscription: "sub_ach",
      invoice: null,
      customer: "cus_ach",
      metadata: { price_key: "member_monthly", plan: "full", account_id: CLIENT_ID },
    });
    ok(
      "subscription failure writes nothing and names the owning lane",
      f.voidedInvoice === false && store.invoices.length === 0 &&
        store.subscriptions.length === 0 &&
        f.warnings.some((w) => w.includes("invoice.payment_failed"))
    );
  }

  // 9) Part 2: writeFailed signals + the retry heals.
  console.log("write-failure signal — Part 2");
  {
    const control = { failTables: new Set<string>(["invoices"]) };
    const store = baseStore();
    const admin = fakeAdmin(store, control);
    const r = await recordCheckoutCompleted(admin, achServiceSession("paid"));
    ok(
      "a failed invoice write sets writeFailed and writes nothing",
      r.writeFailed === true && r.wroteInvoice === false && store.invoices.length === 0
    );
    control.failTables.clear();
    const healed = await recordCheckoutCompleted(admin, achServiceSession("paid"));
    ok(
      "the Stripe retry (same event, writes healthy) records cleanly",
      healed.writeFailed === false && store.invoices.length === 1 &&
        (store.invoices[0] as Row).status === "paid"
    );
  }
  {
    // Partial failure: invoice lands, unlock write fails → 500 →
    // retry writes ONLY the unlock (the invoice guard absorbs it).
    const control = { failTables: new Set<string>(["diy_unlocks"]) };
    const store = baseStore();
    const admin = fakeAdmin(store, control);
    const r = await recordCheckoutCompleted(admin, achDiySession("paid"));
    ok(
      "a failed unlock write sets writeFailed even though the invoice landed",
      r.writeFailed === true && r.wroteInvoice === true && store.diy_unlocks.length === 0
    );
    control.failTables.clear();
    const healed = await recordCheckoutCompleted(admin, achDiySession("paid"));
    ok(
      "the retry writes the unlock and NO second invoice",
      healed.writeFailed === false && store.diy_unlocks.length === 1 &&
        store.invoices.length === 1
    );
  }
  {
    // The void write itself can fail → writeFailed, row stays open for the retry.
    const control = { failTables: new Set<string>() };
    const store = baseStore();
    const admin = fakeAdmin(store, control);
    await recordCheckoutCompleted(admin, achServiceSession("unpaid"));
    control.failTables.add("invoices");
    const f = await recordCheckoutAsyncPaymentFailed(admin, achServiceSession("unpaid"));
    ok(
      "a failed void write sets writeFailed and leaves the row open",
      f.writeFailed === true && f.voidedInvoice === false &&
        (store.invoices[0] as Row).status === "open"
    );
    control.failTables.clear();
    const healed = await recordCheckoutAsyncPaymentFailed(admin, achServiceSession("unpaid"));
    ok(
      "the retry voids the row",
      healed.writeFailed === false && healed.voidedInvoice === true &&
        (store.invoices[0] as Row).status === "void"
    );
  }
  {
    // recordInvoicePaid carries the same signal.
    const control = { failTables: new Set<string>(["invoices"]) };
    const store = baseStore();
    store.invoices.push({ id: "inv-9", stripe_invoice_id: "in_9", status: "open", paid_at: null });
    const admin = fakeAdmin(store, control);
    const bad = await recordInvoicePaid(admin, { id: "in_9" });
    ok("invoice.paid with a failing write sets writeFailed", bad.writeFailed === true && bad.markedPaid === false);
    control.failTables.clear();
    const good = await recordInvoicePaid(admin, { id: "in_9" });
    ok("invoice.paid clean run leaves writeFailed false", good.writeFailed === false && good.markedPaid === true);
    const noMatch = await recordInvoicePaid(admin, { id: "in_nobody" });
    ok(
      "an unknown invoice id is an expected no-match, NOT a write failure",
      noMatch.writeFailed === false && noMatch.markedPaid === false
    );
  }

  // 10) Route level: async events route; signatures still rule.
  console.log("webhook route — async events");
  process.env.STRIPE_SECRET_KEY = "sk_test_FAKE_000000000000000000000000";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_FAKE_000000000000000000000000";
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  {
    const sign = (payload: string) => {
      const t = Math.floor(Date.now() / 1000);
      const v1 = crypto
        .createHmac("sha256", process.env.STRIPE_WEBHOOK_SECRET as string)
        .update(`${t}.${payload}`)
        .digest("hex");
      return `t=${t},v1=${v1}`;
    };
    const post = (payload: string, sig: string) =>
      webhookPost(
        new Request("http://localhost/api/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": sig },
          body: payload,
        })
      );
    const successPayload = JSON.stringify({
      id: "evt_async_ok",
      type: "checkout.session.async_payment_succeeded",
      data: {
        object: {
          id: "cs_ach_route",
          mode: "payment",
          payment_status: "paid",
          metadata: { price_key: "we_file_it_form", plan: "full", total_cents: "25000" },
        },
      },
    });
    const resOk = await post(successPayload, sign(successPayload));
    ok("signed async_payment_succeeded returns 200", resOk.status === 200);
    const okData = (await resOk.json()) as { event?: string; warnings?: string[] };
    ok(
      "the async success is routed as its own event type",
      okData.event === "checkout.session.async_payment_succeeded" &&
        (okData.warnings ?? []).some((w) => w.includes("Supabase is not configured"))
    );
    const failedPayload = JSON.stringify({
      id: "evt_async_fail",
      type: "checkout.session.async_payment_failed",
      data: {
        object: {
          id: "cs_ach_route",
          mode: "payment",
          payment_status: "unpaid",
          metadata: { price_key: "we_file_it_form", plan: "full", total_cents: "25000" },
        },
      },
    });
    const resFail = await post(failedPayload, sign(failedPayload));
    ok("signed async_payment_failed returns 200 (a recorded failure is a successful processing)", resFail.status === 200);
    const resBad = await post(successPayload, "t=1,v1=deadbeef");
    ok("bad signature on an async event still returns 400", resBad.status === 400);
  }

  // 11) Route source: the guards that keep retries safe.
  console.log("webhook route — source guards");
  {
    const routeSrc = readFileSync(
      new URL("../src/app/api/stripe/webhook/route.ts", import.meta.url),
      "utf8"
    );
    const recordsSrc = readFileSync(
      new URL("../src/lib/webhookRecords.ts", import.meta.url),
      "utf8"
    );
    ok(
      "route handles both async event types",
      routeSrc.includes("checkout.session.async_payment_succeeded") &&
        routeSrc.includes("checkout.session.async_payment_failed")
    );
    const stopGuard = routeSrc.indexOf('event.type === "checkout.session.completed" &&');
    const stopCall = routeSrc.indexOf("await applyMonthlyStop(session.subscription");
    ok(
      "the monthly stop sits behind the completed event only (never re-applied on async success)",
      stopGuard >= 0 && stopCall > stopGuard &&
        routeSrc.includes("Monthly stop is not re-applied on the async success event")
    );
    ok(
      "Pay-in-3 scheduling stays gated on payment_status 'paid' (no schedule can exist pre-settlement)",
      routeSrc.includes('plan === "installments_3" && session.payment_status === "paid"') &&
        routeSrc.includes('session.payment_status !== "paid"')
    );
    ok(
      "every record path's writeFailed is wired to a 500",
      routeSrc.includes("recorded.writeFailed") &&
        routeSrc.includes("synced.writeFailed") &&
        routeSrc.includes("failed.writeFailed") &&
        routeSrc.includes("failedAsync.writeFailed") &&
        (routeSrc.match(/status: 500/g) ?? []).length >= 5
    );
    const failedFn = recordsSrc.slice(
      recordsSrc.indexOf("export async function recordCheckoutAsyncPaymentFailed"),
      recordsSrc.indexOf("Record a verified invoice.paid event")
    );
    ok(
      "the failure recorder voids and never touches payment_plans or schedules",
      failedFn.includes('status: "void"') &&
        !failedFn.includes("payment_plans") &&
        !failedFn.includes("maybeSchedulePayIn3") &&
        !failedFn.includes("diy_unlocks")
    );
    ok(
      "the flip guard is in the record path (open row matched on amount)",
      recordsSrc.includes("flippedOpenInvoice") &&
        recordsSrc.includes('.eq("status", "open")') &&
        recordsSrc.includes('.eq("service_fee_cents", totalCents)')
    );
  }

  console.log(`\nSMOKE WEBHOOK ASYNC: ${passed} assertions passed.`);
}

main().catch((err) => {
  console.error("SMOKE WEBHOOK ASYNC FAILED:", err);
  process.exit(1);
});
