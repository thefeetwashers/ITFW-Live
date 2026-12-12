// Smoke test for the Pay-in-3 / cheatsheet-cart new parts
// (Dec 4, 2026).
// Run with:  npx -y tsx scripts/smoke-pay-in-3-new-parts.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only, as in scripts/smoke-popup-onboarding.ts.)
//
// What it proves, with FAKE data only — no Stripe network call
// ever succeeds, no Supabase call is made, nothing is charged,
// no real key is used, nothing is written to a real database:
//   1. Static cheatsheet homepage Add to Cart: 16 rows each have
//      a service pick (nothing pre-selected) + an Add button;
//      bundle 1 adds the whole bundle at the one locked price
//      ($999, Pay in Full only); other bundles add ONLY the forms
//      the portal Buy flow can sell alone, each at the flat $250
//      Prepared With You price (the BUYABLE map is a subset of the
//      portal's FEE_CALCULATOR_GOAL_FOR_FORM keys); bundle-only
//      forms (I-130 / I-485 / I-864 / I-730) are never added
//      alone — the refusal uses the Buy flow's own words,
//      verbatim. The table handler is run for real in node:vm
//      with stubbed DOM/globals.
//      (Dec 12, 2026 cleanup: the tier picks — Basic / Standard /
//      Premium at $999 / $1,799 / $2,799 — were abolished Dec 10,
//      2026; this section was rewritten to guard the current flat
//      service-pick model instead of the retired tier model.)
//   2. Pay Remaining Balance Early: the pure helpers pick the
//      unpaid instalment invoices and build a Checkout Session
//      whose metadata carries early_payoff=true (and never a
//      plan that would re-schedule); the webhook hook marks the
//      unpaid instalment invoices + arrangements paid, grows
//      payment_plans.paid_cents only by what it transitioned,
//      cancels ONLY the matching Pay-in-3 schedule, and writes a
//      case thread note. A replayed webhook writes nothing twice.
//   3. 3-day advance reminder: the date rule fires exactly 3
//      days out (date-only, no timezone shift); the copy names
//      amount, date, instalment and case, in EN / ES / HT, with
//      no money in the subject; the sweep sends once per
//      instalment (notification_logs dedup), skips paid and
//      not-due instalments and in-app-only clients, and records
//      the in-app note.
//   4. Route + mount guards (source checks): the pay-early route
//      never reads a client-supplied amount, the webhook early
//      branch runs BEFORE the generic invoice record, the button
//      is mounted on the case page, the milestone wording is in
//      the Buy flow and on the case page, and the cron route is
//      cron-authenticated.
//   5. Guards: no pasted prices ($1,199), no Twilio platform
//      send, no daily charge-installments cron, no invented
//      filing_unlocked / case_payments, no writes to profiles /
//      cases; locked Stripe prices still 59 (flat model).
import { strict as assert } from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildPayEarlyCheckoutParams,
  cancelPayIn3ScheduleForCase,
  recordPayIn3EarlyPayoff,
  remainingPayIn3Instalments,
} from "../src/lib/payIn3EarlyPayoff";
import {
  buildPayIn3AdvanceReminder,
  isPayIn3AdvanceDue,
  PAY_IN_3_ADVANCE_DAYS,
  payIn3ReminderStageKey,
  sendPayIn3AdvanceReminders,
} from "../src/lib/payIn3Reminders";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  FEE_CALCULATOR_GOAL_FOR_FORM,
  FEE_CALCULATOR_UNBUYABLE,
} from "../src/lib/feeCalculatorPurchase";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const STATIC = join(ROOT, "..", "static-site", "index.html");

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

let passed = 0;
function ok(name: string) {
  passed += 1;
  console.log(`  PASS ${name}`);
}

// --- Fake Supabase admin (mutating, so idempotency is real) --------
type Row = Record<string, unknown>;
class FakeQuery {
  private kind: "select" | "update" | "insert" = "select";
  private patch: Row = {};
  private insertedRow: Row = {};
  private filters: Array<(r: Row) => boolean> = [];
  private orderBy: [string, boolean] | null = null;
  private limitN: number | null = null;
  private singleRow = false;
  constructor(
    private table: string,
    private db: Record<string, Row[]>,
    private log: string[]
  ) {}
  select(_cols: string) {
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = [col, opts?.ascending ?? true];
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  maybeSingle() {
    this.singleRow = true;
    return this;
  }
  single() {
    this.singleRow = true;
    return this;
  }
  insert(row: Row) {
    this.kind = "insert";
    this.insertedRow = row;
    return this;
  }
  update(patch: Row) {
    this.kind = "update";
    this.patch = patch;
    return this;
  }
  then(
    onF: (v: { data: unknown; error: null }) => unknown,
    onR?: (e: unknown) => unknown
  ) {
    return Promise.resolve(this.exec()).then(onF as never, onR as never);
  }
  private exec(): { data: unknown; error: null } {
    if (this.kind === "insert") {
      const row = {
        ...this.insertedRow,
        id:
          this.insertedRow.id ??
          `fake-${this.table}-${(this.db[this.table] ?? []).length + 1}`,
      };
      (this.db[this.table] ??= []).push(row);
      this.log.push(`insert ${this.table}: ${JSON.stringify(row)}`);
      return { data: { id: row.id }, error: null };
    }
    if (this.kind === "update") {
      const rows = (this.db[this.table] ?? []).filter((r) =>
        this.filters.every((f) => f(r))
      );
      for (const r of rows) Object.assign(r, this.patch);
      this.log.push(
        `update ${this.table} (${rows.length} rows): ${JSON.stringify(this.patch)}`
      );
      return { data: null, error: null };
    }
    let rows = (this.db[this.table] ?? []).filter((r) =>
      this.filters.every((f) => f(r))
    );
    if (this.orderBy) {
      const [col, asc] = this.orderBy;
      rows = [...rows].sort((a, b) => {
        const av = String(a[col] ?? "");
        const bv = String(b[col] ?? "");
        return asc ? (av < bv ? -1 : av > bv ? 1 : 0) : av > bv ? -1 : av < bv ? 1 : 0;
      });
    }
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    if (this.singleRow) return { data: rows[0] ?? null, error: null };
    return { data: rows, error: null };
  }
}
function makeFakeAdmin(db: Record<string, Row[]>, log: string[]): SupabaseClient {
  return {
    from: (table: string) => new FakeQuery(table, db, log),
  } as unknown as SupabaseClient;
}

async function main() {
  // --- 1. Static cheatsheet homepage Add to Cart -------------------
  const html = readFileSync(STATIC, "utf8");
  assert.ok(html.includes("<th>Order</th>"), "table header has an Order column");
  const rowCount = (html.match(/<tr><td><b>\d+ ·/g) ?? []).length;
  assert.equal(rowCount, 16, "exactly 16 bundle rows");
  assert.equal((html.match(/class="mh-tier"/g) ?? []).length, 16, "16 service selects");
  assert.equal((html.match(/class="btn btn-gold mh-add"/g) ?? []).length, 16, "16 Add buttons");
  ok("cheatsheet table: 16 rows, each with a service select + Add button");

  // Bundle 1's select carries the one locked bundle price — and no
  // select anywhere may offer the retired tiers again.
  const bundle1Select = html.match(
    /<select class="mh-tier" data-bundle="1"[^>]*>([\s\S]*?)<\/select>/
  );
  assert.ok(bundle1Select, "bundle 1 select exists");
  assert.ok(bundle1Select[1].includes("Pick the bundle"), "bundle 1 select starts unpicked");
  assert.ok(bundle1Select[1].includes("Family Bundle — $999 · Pay in Full only"), "bundle 1 flat $999 option");
  for (const m of html.matchAll(/<select class="mh-tier"[^>]*>([\s\S]*?)<\/select>/g)) {
    for (const retired of ["Basic", "Standard", "Premium", "$1,799", "$2,799"]) {
      assert.ok(!m[1].includes(retired), `retired tier copy returned to a bundle select: ${retired}`);
    }
  }
  ok("bundle 1 option is the flat $999 (Pay in Full only); no tier options anywhere");

  // The BUYABLE map in the table handler: only forms the portal
  // Buy flow can sell alone, and never a bundle-only form.
  const iifeStart = html.indexOf("/* PAY-IN-3 NEW PARTS (Dec 4, 2026)");
  assert.ok(iifeStart >= 0, "table handler block exists");
  const iifeEnd = html.indexOf("})();", iifeStart);
  assert.ok(iifeEnd > iifeStart, "table handler block ends");
  const iife = html.slice(iifeStart, iifeEnd + 5);
  assert.ok(!iife.includes("1199"), "no $1,199 in the new table handler");
  const buyableMatch = iife.match(/var BUYABLE=\{([\s\S]*?)\};/);
  assert.ok(buyableMatch, "BUYABLE map exists");
  const buyableCodes = new Set<string>();
  for (const m of buyableMatch[1].matchAll(/"([A-Z0-9-]+)"/g)) {
    buyableCodes.add(m[1]);
  }
  for (const code of buyableCodes) {
    assert.ok(
      code in FEE_CALCULATOR_GOAL_FOR_FORM,
      `BUYABLE code ${code} is buyable alone in the portal Buy flow`
    );
  }
  for (const forbidden of ["I-130", "I-485", "I-864", "I-730"]) {
    assert.ok(!buyableCodes.has(forbidden), `${forbidden} is never in BUYABLE`);
  }
  assert.ok(
    iife.includes(FEE_CALCULATOR_UNBUYABLE["I-130"]),
    "bundle-only refusal uses the Buy flow's own words, verbatim"
  );
  ok("BUYABLE map ⊆ portal goal map; bundle-only forms never added alone");

  // Run the table handler for real in node:vm with stubs.
  {
    const toasts: string[] = [];
    const added: string[] = [];
    const cart: Array<{ form: string }> = [];
    const selTier: Record<string, number> = {};
    const selects: Record<string, { value: string }> = {};
    for (let n = 1; n <= 16; n += 1) {
      selects[`select.mh-tier[data-bundle="${n}"]`] = { value: "" };
    }
    const handlers: Array<() => void> = [];
    const fakeButtons = Array.from({ length: 16 }, (_, i) => ({
      getAttribute: (name: string) =>
        name === "data-bundle" ? String(i + 1) : null,
      addEventListener: (_event: string, fn: () => void) => {
        handlers.push(fn);
      },
    }));
    const sandbox: Record<string, unknown> = {
      document: {
        querySelector: (sel: string) => selects[sel] ?? null,
        querySelectorAll: (sel: string) =>
          sel === "button.mh-add" ? fakeButtons : [],
      },
      // Dec 12, 2026 cleanup: the language-residuals build routes the
      // handler's toasts through mhDyn(key, english, {vars}), defined
      // in the language script block. This stub reproduces mhDyn's
      // English path exactly (MH_LANG "en" returns the English source
      // with {vars} substituted); the ES/HT dictionary entries are
      // guarded by smoke-master-homepage-static, not here.
      mhDyn: (_key: string, en: string, vars?: Record<string, string>) => {
        let s = en;
        if (vars) {
          for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(vars[k]);
        }
        return s;
      },
      toast: (m: string) => {
        toasts.push(m);
      },
      addToCart: (code: string) => {
        added.push(code);
        cart.push({ form: code });
      },
      selTier,
      cart,
    };
    runInNewContext(iife, sandbox);
    assert.equal(handlers.length, 16, "16 click handlers bound");
    const click = (bundle: number, pick: string) => {
      selects[`select.mh-tier[data-bundle="${bundle}"]`].value = pick;
      toasts.length = 0;
      added.length = 0;
      handlers[bundle - 1]();
    };
    click(1, "");
    assert.deepEqual(added, [], "bundle 1 with no pick adds nothing");
    assert.ok(
      /Please pick an option for this bundle first/.test(toasts[0] ?? ""),
      "no-pick toast asks for the service pick"
    );
    click(1, "0");
    assert.deepEqual(added, ["BUNDLE"], "bundle 1 adds the whole bundle at its one price");
    assert.equal(selTier.BUNDLE, 0, "bundle 1 records the pick");
    click(3, "0");
    assert.deepEqual(added, ["I-129F", "I-765", "I-131"], "bundle 3 adds only its buyable forms");
    assert.equal(selTier["I-129F"], 0, "bundle 3 records the pick on each form");
    assert.ok(
      (toasts[0] ?? "").includes("Prepared With You, flat $250 per form"),
      "bundle 3 toast names the flat $250 Prepared With You price"
    );
    click(2, "0");
    assert.deepEqual(added, [], "bundle 2 adds nothing (no buyable-alone forms)");
    assert.ok(
      toasts[0]?.includes("part of the Family Adjustment Bundle"),
      "bundle 2 toast is the Buy flow's bundle-only message"
    );
    click(15, "0");
    assert.deepEqual(added, [], "bundle 15 adds nothing (waivers not sold alone)");
    assert.ok(/Waivers are not sold alone online/.test(toasts[0] ?? ""), "bundle 15 toast is honest");
    click(5, "0");
    assert.deepEqual(added, ["N-400"], "bundle 5 adds only N-400");
    assert.ok(
      /I-912, N-648 and N-600 are not sold alone online/.test(toasts[0] ?? ""),
      "bundle 5 toast names the forms it did NOT add"
    );
    ok("table handler runs in vm: pick gate, bundle add at $999, buyable-only adds at flat $250, honest refusals");
  }

  // --- 2. Pay Remaining Balance Early ------------------------------
  {
    const unpaid = remainingPayIn3Instalments([
      { id: "a", description: "Pay in 3 — Instalment 1 of 3", service_fee_cents: 10000, uscis_fee_cents: 0, status: "paid", due_at: "2026-12-01" },
      { id: "b", description: "Pay in 3 — Instalment 2 of 3", service_fee_cents: 10000, uscis_fee_cents: 500, status: "draft", due_at: "2027-01-15" },
      { id: "c", description: "Pay in 3 — Instalment 3 of 3", service_fee_cents: 10000, uscis_fee_cents: 0, status: "draft", due_at: "2027-02-14" },
      { id: "d", description: "Review — I-485", service_fee_cents: 9900, uscis_fee_cents: 0, status: "draft", due_at: "2027-01-01" },
    ]);
    assert.deepEqual(
      unpaid.map((i) => i.number),
      [2, 3],
      "only unpaid instalment invoices remain"
    );
    assert.equal(unpaid[0].amountCents, 10500, "instalment amount = service + USCIS fee");
    const params = buildPayEarlyCheckoutParams({
      caseId: "case-1",
      accountId: "client-1",
      customerEmail: "client@example.com",
      instalments: unpaid,
      totalCents: 20500,
      appUrl: "https://immigration.niptei.com/app",
    });
    assert.equal(params.mode, "payment", "early payoff is a one-time payment");
    assert.equal(params.metadata?.early_payoff, "true", "metadata marks the early payoff");
    assert.equal(params.metadata?.installments, "2,3", "metadata lists the instalments");
    assert.ok(!params.metadata?.installment, "no instalment=1_of_3 metadata (must not re-schedule)");
    assert.ok(String(params.success_url).includes("paid_early=1"), "success URL names the early payoff");
    ok("early-payoff helpers: unpaid instalments only, Checkout params marked early_payoff");
  }
  {
    const log: string[] = [];
    const db: Record<string, Row[]> = {
      invoices: [
        { id: "inv1", case_id: "case-1", description: "Pay in 3 — Instalment 1 of 3", service_fee_cents: 59967, uscis_fee_cents: 0, status: "paid", due_at: "2026-12-01" },
        { id: "inv2", case_id: "case-1", description: "Pay in 3 — Instalment 2 of 3", service_fee_cents: 59967, uscis_fee_cents: 0, status: "draft", due_at: "2027-01-15" },
        { id: "inv3", case_id: "case-1", description: "Pay in 3 — Instalment 3 of 3", service_fee_cents: 59966, uscis_fee_cents: 0, status: "draft", due_at: "2027-02-14" },
        { id: "invX", case_id: "case-1", description: "Review — I-485", service_fee_cents: 9900, uscis_fee_cents: 0, status: "draft", due_at: "2027-01-01" },
      ],
      service_orders: [{ id: "ord-1", case_id: "case-1", created_at: "2026-12-01T00:00:00Z" }],
      payment_arrangements: [
        { order_id: "ord-1", installment_number: 1, status: "paid" },
        { order_id: "ord-1", installment_number: 2, status: "scheduled" },
        { order_id: "ord-1", installment_number: 3, status: "scheduled" },
      ],
      payment_plans: [{ id: "plan-1", case_id: "case-1", pay_choice: "installments_3", status: "active", paid_cents: 59967 }],
      cases: [{ id: "case-1", client_id: "client-1", assigned_provider_id: "prov-1", assigned_provider_role: "preparer" }],
      accounts: [{ id: "client-1", full_name: "Test Client", email: "client@example.com" }],
      messages: [],
      message_sends: [],
    };
    const admin = makeFakeAdmin(db, log);
    const schedules = [
      { id: "sub_sched_case1", status: "active", metadata: { case_id: "case-1" } },
      { id: "sub_sched_other", status: "active", metadata: { case_id: "case-other" } },
    ];
    const cancelled: string[] = [];
    const fakeStripe = {
      customers: {
        list: async () => ({ data: [{ id: "cus_fake" }] }),
      },
      subscriptionSchedules: {
        list: async () => ({ data: schedules }),
        cancel: async (id: string) => {
          const s = schedules.find((x) => x.id === id);
          if (s) s.status = "canceled";
          cancelled.push(id);
          return { id, status: "canceled" };
        },
      },
    };
    const session = {
      id: "cs_fake",
      payment_status: "paid",
      metadata: {
        early_payoff: "true",
        case_id: "case-1",
        account_id: "client-1",
        pay_choice: "installments_3",
        installments: "2,3",
        total_cents: "119933",
      },
      amount_total: 119933,
    };
    const first = await recordPayIn3EarlyPayoff(admin, fakeStripe as never, session);
    assert.equal(first.matched, true, "early payoff matches its session");
    assert.equal(first.amountCents, 119933, "early payoff amount is the remaining total");
    assert.deepEqual(first.cancelledSchedules, ["sub_sched_case1"], "only this case's schedule is cancelled");
    assert.deepEqual(cancelled, ["sub_sched_case1"], "the other case's schedule is untouched");
    const inv2 = db.invoices.find((r) => r.id === "inv2");
    const inv3 = db.invoices.find((r) => r.id === "inv3");
    assert.equal(inv2?.status, "paid", "instalment 2 invoice marked paid");
    assert.equal(inv3?.status, "paid", "instalment 3 invoice marked paid");
    assert.equal(db.invoices.find((r) => r.id === "invX")?.status, "draft", "unrelated invoice untouched");
    assert.equal(
      db.payment_arrangements.find((r) => r.installment_number === 2)?.status,
      "paid",
      "instalment 2 arrangement marked paid"
    );
    assert.equal(
      db.payment_arrangements.find((r) => r.installment_number === 3)?.status,
      "paid",
      "instalment 3 arrangement marked paid"
    );
    assert.equal(db.payment_plans[0].paid_cents, 179900, "paid_cents grows by exactly the early payment");
    assert.equal(db.messages.length, 1, "one case thread note written");
    assert.ok(String(db.messages[0].body_original).includes("paid early"), "thread note says the balance was paid early");
    const second = await recordPayIn3EarlyPayoff(admin, fakeStripe as never, session);
    assert.equal(second.matched, true, "replayed webhook still matches");
    assert.equal(db.payment_plans[0].paid_cents, 179900, "replay does not grow paid_cents twice");
    assert.equal(db.messages.length, 1, "replay does not write a second thread note");
    assert.deepEqual(cancelled, ["sub_sched_case1"], "replay does not cancel twice");
    assert.ok(
      second.warnings.some((w) => /already recorded/.test(w)),
      "replay says so honestly"
    );
    const noMatch = await recordPayIn3EarlyPayoff(admin, fakeStripe as never, {
      id: "cs_other",
      payment_status: "paid",
      metadata: { case_id: "case-1" },
      amount_total: 100,
    });
    assert.equal(noMatch.matched, false, "a session without early_payoff metadata is a silent no-op");
    ok("webhook hook: marks instalments paid, cancels only this case's schedule, idempotent");
  }
  {
    // Schedule cancel without an email is a warning, not a throw.
    const res = await cancelPayIn3ScheduleForCase(
      { customers: { list: async () => ({ data: [] }) }, subscriptionSchedules: { list: async () => ({ data: [] }), cancel: async (id: string) => ({ id, status: "canceled" }) } },
      { caseId: "case-1", clientEmail: null }
    );
    assert.deepEqual(res.cancelled, [], "no email → nothing cancelled");
    assert.ok(res.warnings.length > 0, "no email → an honest warning");
    ok("schedule cancel fails soft without an email on file");
  }

  // --- 3. 3-day advance reminder -------------------------------------
  assert.equal(PAY_IN_3_ADVANCE_DAYS, 3, "advance window is 3 days");
  {
    const now = new Date("2026-12-10T12:00:00Z");
    assert.equal(isPayIn3AdvanceDue({ dueDate: "2026-12-13", now }), true, "exactly 3 days out fires");
    assert.equal(isPayIn3AdvanceDue({ dueDate: "2026-12-12", now }), false, "2 days out does not fire");
    assert.equal(isPayIn3AdvanceDue({ dueDate: "2026-12-14", now }), false, "4 days out does not fire");
    assert.equal(isPayIn3AdvanceDue({ dueDate: "2026-12-10", now }), false, "due today does not fire");
    assert.equal(isPayIn3AdvanceDue({ dueDate: "not-a-date", now }), false, "bad date does not fire");
    ok("advance date rule: exactly 3 days out, date-only");
  }
  {
    const en = buildPayIn3AdvanceReminder("en", {
      clientName: "Ana",
      amountCents: 50000,
      installment: 2,
      dueDate: "2026-12-13",
      collection: "auto",
      caseNumber: "case-a",
    });
    assert.ok(!en.subject.includes("$"), "no money in the subject");
    assert.ok(en.body.includes("$500.00"), "body names the amount");
    assert.ok(en.body.includes("2026-12-13"), "body names the date");
    assert.ok(en.body.includes("payment 2 of 3"), "body names the instalment");
    assert.ok(en.body.includes("case-a"), "body names the case");
    assert.ok(en.body.includes("charged automatically"), "body says the saved card will be charged");
    const es = buildPayIn3AdvanceReminder("es", {
      clientName: "Ana",
      amountCents: 50000,
      installment: 2,
      dueDate: "2026-12-13",
      collection: "auto",
      caseNumber: "case-a",
    });
    assert.ok(es.subject.includes("Recordatorio"), "Spanish subject");
    const ht = buildPayIn3AdvanceReminder("ht", {
      clientName: "Ana",
      amountCents: 50000,
      installment: 3,
      dueDate: "2026-12-13",
      collection: "link",
      caseNumber: "case-a",
    });
    assert.ok(ht.subject.includes("Rapèl"), "Kreyòl subject");
    assert.ok(ht.body.includes("lyen peman"), "Kreyòl link wording");
    assert.equal(
      payIn3ReminderStageKey(2, "2026-12-13"),
      "pay_in_3_advance:2:2026-12-13",
      "dedup stage key names instalment + due date"
    );
    ok("reminder copy EN/ES/HT: amount + date + instalment + case, no money in subject");
  }
  {
    const now = new Date("2026-12-10T12:00:00Z");
    const sent: Array<{ to: string; subject: string; text: string }> = [];
    const log: string[] = [];
    const db: Record<string, Row[]> = {
      payment_plans: [
        { id: "plan-a", case_id: "case-a", client_id: "client-a", provider_id: "prov-a", pay_choice: "installments_3", status: "active" },
        { id: "plan-b", case_id: "case-b", client_id: "client-b", provider_id: "prov-b", pay_choice: "installments_3", status: "active" },
        { id: "plan-c", case_id: "case-c", client_id: "client-c", provider_id: "prov-c", pay_choice: "installments_3", status: "active" },
      ],
      invoices: [
        { id: "inv-a2", case_id: "case-a", description: "Pay in 3 — Instalment 2 of 3", service_fee_cents: 50000, uscis_fee_cents: 0, status: "draft", due_at: "2026-12-13" },
        { id: "inv-a3", case_id: "case-a", description: "Pay in 3 — Instalment 3 of 3", service_fee_cents: 50000, uscis_fee_cents: 0, status: "draft", due_at: "2027-01-12" },
        { id: "inv-b2", case_id: "case-b", description: "Pay in 3 — Instalment 2 of 3", service_fee_cents: 50000, uscis_fee_cents: 0, status: "draft", due_at: "2026-12-12" },
        { id: "inv-c2", case_id: "case-c", description: "Pay in 3 — Instalment 2 of 3", service_fee_cents: 50000, uscis_fee_cents: 0, status: "draft", due_at: "2026-12-13" },
      ],
      service_orders: [
        { id: "ord-a", case_id: "case-a", created_at: "2026-12-01T00:00:00Z" },
        { id: "ord-b", case_id: "case-b", created_at: "2026-12-01T00:00:00Z" },
        { id: "ord-c", case_id: "case-c", created_at: "2026-12-01T00:00:00Z" },
      ],
      payment_arrangements: [
        { order_id: "ord-a", installment_number: 2, stripe_payment_link: null },
        { order_id: "ord-c", installment_number: 2, stripe_payment_link: "https://pay.stripe.com/fake" },
      ],
      accounts: [
        { id: "client-a", full_name: "Ana Test", email: "ana@example.com", notification_preference: "all", preferred_language: "es" },
        { id: "client-b", full_name: "Ben Test", email: "ben@example.com", notification_preference: "all", preferred_language: "en" },
        { id: "client-c", full_name: "Cat Test", email: "cat@example.com", notification_preference: "in_app", preferred_language: "en" },
      ],
      cases: [
        { id: "case-a", assigned_provider_role: "preparer" },
        { id: "case-b", assigned_provider_role: "preparer" },
        { id: "case-c", assigned_provider_role: "preparer" },
      ],
      notification_logs: [],
      messages: [],
      message_sends: [],
    };
    const admin = makeFakeAdmin(db, log);
    const fakeSend = async (args: { to: string; subject: string; text: string }) => {
      sent.push(args);
      return { ok: true };
    };
    const first = await sendPayIn3AdvanceReminders(admin, {
      send: fakeSend as never,
      now,
    });
    assert.equal(first.checked, 3, "three active Pay-in-3 cases checked");
    assert.equal(first.sent, 1, "one reminder sent (only the instalment due in 3 days, email allowed)");
    assert.equal(first.skipped, 1, "one skipped (in-app-only client)");
    assert.deepEqual(first.errors, [], "no errors");
    assert.equal(sent.length, 1, "one email recorded");
    assert.equal(sent[0].to, "ana@example.com", "email goes to the client");
    assert.ok(sent[0].subject.includes("Recordatorio"), "client's preferred language (ES) is used");
    assert.ok(!sent[0].subject.includes("$"), "no money in the subject");
    assert.equal(db.notification_logs.length, 1, "one dedup row written");
    assert.equal(
      db.notification_logs[0].stage_key,
      "pay_in_3_advance:2:2026-12-13",
      "dedup row names the instalment + due date"
    );
    assert.equal(db.messages.length, 1, "one in-app case note written");
    const second = await sendPayIn3AdvanceReminders(admin, {
      send: fakeSend as never,
      now,
    });
    assert.equal(second.sent, 0, "second run sends nothing (dedup)");
    assert.equal(sent.length, 1, "no second email");
    ok("advance sweep: sends once per due instalment, skips not-due + in-app-only, dedupes");
  }

  // --- 4. Route + mount guards ---------------------------------------
  {
    const payEarly = read("src/app/api/cases/[id]/pay-early/route.ts");
    assert.ok(payEarly.includes("verifyConnectCaller"), "pay-early route resolves the caller server-side");
    assert.ok(payEarly.includes("remainingPayIn3Instalments"), "pay-early route reads the unpaid instalments from the DB");
    assert.ok(payEarly.includes("buildPayEarlyCheckoutParams"), "pay-early route builds the session from the DB total");
    assert.ok(!payEarly.includes("req.json"), "pay-early route never reads a client-supplied amount");
    assert.ok(payEarly.includes('eq("pay_choice", "installments_3")'), "pay-early route requires an active Pay-in-3 plan");
    ok("pay-early route: server-computed amount, caller verified, Pay-in-3 only");

    const webhook = read("src/app/api/stripe/webhook/route.ts");
    const earlyAt = webhook.indexOf('meta.early_payoff === "true"');
    const genericAt = webhook.indexOf("recordCheckoutCompleted(");
    assert.ok(earlyAt > 0, "webhook has an early-payoff branch");
    assert.ok(genericAt > 0, "webhook still has the generic record");
    assert.ok(earlyAt < genericAt, "early-payoff branch runs BEFORE the generic invoice record");
    assert.ok(webhook.includes("recordPayIn3EarlyPayoff"), "webhook calls the early-payoff hook");
    ok("webhook: early payoff is recorded before the generic path (no second invoice row)");

    const casesSection = read("src/components/portal/RealCasesSection.tsx");
    assert.ok(casesSection.includes("PayRemainingEarlyButton"), "case page mounts the early-payoff button");
    assert.ok(casesSection.includes("Drafting begins after Payment 1 clears"), "case page states the milestone wording");
    const buyForm = read("src/app/buy/BuyForm.tsx");
    assert.ok(
      buyForm.includes("pay the rest early from your case page"),
      "Buy flow states the milestone wording"
    );
    const cronRoute = read("src/app/api/cron/pay-in-3-reminders/route.ts");
    assert.ok(cronRoute.includes("checkCronAuth"), "dedicated reminder route is cron-authenticated");
    assert.ok(cronRoute.includes("sendPayIn3AdvanceReminders"), "dedicated reminder route runs the sweep");
    const cronCodeLines = cronRoute
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"));
    assert.ok(
      !cronCodeLines.join("\n").includes("last_overdue_reminder_at"),
      "dedicated reminder route never queries the 0055 column (it only names it in a comment)"
    );
    const reminders = read("src/app/api/reminders/route.ts");
    assert.ok(reminders.includes("payIn3Advance"), "daily reminders sweep also runs the advance sweep");
    ok("mounts + wiring: button on case page, milestone wording in Buy + case page, both reminder routes");
  }

  // --- 5. Guards -------------------------------------------------------
  {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59, "locked Stripe prices still 59 (flat model + method ladder)");
    const newFiles = [
      "src/lib/payIn3EarlyPayoff.ts",
      "src/lib/payIn3Reminders.ts",
      "src/app/api/cases/[id]/pay-early/route.ts",
      "src/app/api/cron/pay-in-3-reminders/route.ts",
      "src/components/portal/PayRemainingEarlyButton.tsx",
    ];
    for (const f of newFiles) {
      assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
      const src = read(f);
      // Guards scan code, not doc comments — the headers name the
      // forbidden things (pasted prices, Twilio, invented schema)
      // precisely to say they are NOT used here.
      const code = src
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
      assert.ok(!/1199/.test(src), `${f}: no $1,199`);
      assert.ok(!/twilio/i.test(code), `${f}: no Twilio platform send`);
      assert.ok(!/charge-installments/i.test(code), `${f}: no daily charge-installments cron`);
      assert.ok(!/filing_unlocked/i.test(code), `${f}: no invented filing_unlocked column`);
      assert.ok(!/case_payments/i.test(code), `${f}: no invented case_payments table`);
      assert.ok(!/from\("profiles"\)/.test(code), `${f}: no profiles table`);
      assert.ok(
        !/from\("cases"\)[\s\S]{0,300}?\.(update|insert)\(/.test(code),
        `${f}: never writes to cases`
      );
    }
    assert.ok(!html.includes("1,199"), "static homepage still has no $1,199");
    ok("guards: no pasted prices / Twilio / charge cron / invented schema; locked prices 59");
  }

  console.log(`\nPASS ${passed}/${passed} — smoke-pay-in-3-new-parts`);
}

main().catch((err) => {
  console.error("FAIL smoke-pay-in-3-new-parts", err);
  process.exit(1);
});
