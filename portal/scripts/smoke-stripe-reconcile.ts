// Smoke test for the Stripe reconciliation sweep (Expert
// Additions Bundle, Item 1; Dec 12, 2026) — run with:
//   npx -y tsx scripts/smoke-stripe-reconcile.ts
//
// What it proves, with FAKE data only — no Stripe call, no
// Supabase call, nothing charged:
//   1. A fully-matched paid session → no warning, no repair call.
//   2. Stripe-paid + platform invoice 'open' → the repair (the
//      webhook's record function, injected here as a fake with
//      the same guard-key effects) is invoked ONCE with the
//      retrieved session, and a warning is recorded with
//      repaired: true.
//   3. An invoice still 'open' past the settlement window whose
//      Stripe session is UNPAID → warning only, NO repair.
//   4. Paid but the DIY unlock row is missing → repair invoked,
//      warning repaired: true.
//   5. Paid Instalment 1 unmarked on payment_plans → repair.
//   6. An open invoice past the window with NO linkable Stripe
//      session (invoices carry no session id — the documented
//      gap) → 'open_past_settlement_unverified', warning only.
//   7. REPLAY: a second sweep over the same fixtures performs
//      ZERO repairs and records ZERO new warnings.
//   8. Source guards: the cron route uses checkCronAuth, fails
//      closed (501) when Stripe / Supabase are unconfigured, and
//      runs the sweep; vercel.json carries the daily entry; the
//      audit action + owner-panels mount exist.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  expectedInvoiceDescription,
  isPastSettlementWindow,
  runStripeReconcile,
  type ReconcileDeps,
  type ReconcileInvoiceRow,
  type ReconcileSession,
  type ReconcileWarning,
} from "../src/lib/stripeReconcile";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed} - ${name}`);
}

const NOW = new Date("2026-12-14T15:00:00.000Z"); // a Monday
const CASE = "11111111-1111-4111-8111-111111111111";
const ACCT = "22222222-2222-4222-8222-222222222222";
const DAY = 24 * 60 * 60 * 1000;
const unix = (d: Date) => Math.floor(d.getTime() / 1000);

function session(partial: Partial<ReconcileSession> & { id: string }): ReconcileSession {
  return {
    mode: "payment",
    payment_status: "paid",
    created: unix(new Date(NOW.getTime() - 2 * DAY)),
    status: "complete",
    metadata: {
      case_id: CASE,
      account_id: ACCT,
      price_key: "service_form",
      price_id: "price_fake",
      plan: "pay_in_full",
      total_cents: "25000",
    },
    ...partial,
  };
}

interface FakeState {
  invoices: ReconcileInvoiceRow[];
  unlocks: Set<string>;
  instalmentMarked: Set<string>; // case ids with Instalment 1 marked
  warnings: ReconcileWarning[];
  recordedKeys: Set<string>;
  recordCalls: string[];
}

function makeDeps(state: FakeState, sessions: ReconcileSession[]): ReconcileDeps {
  const findByGuard = async (s: ReconcileSession) => {
    const desc = expectedInvoiceDescription(s);
    const rows = state.invoices.filter(
      (r) =>
        r.case_id === s.metadata?.case_id &&
        r.client_id === s.metadata?.account_id &&
        r.description === desc
    );
    return rows.find((r) => r.status === "paid") ?? rows.find((r) => r.status === "open") ?? rows[0] ?? null;
  };
  return {
    now: () => NOW,
    listRecentSessions: async () => sessions,
    listOpenInvoicesPastWindow: async () =>
      state.invoices.filter(
        (r) => r.status === "open" && r.created_at && isPastSettlementWindow(new Date(r.created_at), NOW)
      ),
    retrieveSession: async (id) => sessions.find((s) => s.id === id) ?? null,
    findInvoiceByGuardKeys: findByGuard,
    findInvoiceById: async (id) => state.invoices.find((r) => r.id === id) ?? null,
    hasDiyUnlock: async (id) => state.unlocks.has(id),
    instalment1State: async (s) => {
      if (s.metadata?.installment !== "1_of_3") return "not_applicable";
      return state.instalmentMarked.has(s.metadata?.case_id ?? "")
        ? "marked"
        : "unmarked";
    },
    // The fake repair: same guard-key effects recordCheckoutCompleted
    // has (flip/insert the invoice, write the unlock, mark
    // Instalment 1) — the sweep must call THIS, never write itself.
    recordCompleted: async (s) => {
      state.recordCalls.push(s.id);
      const named = (s.metadata?.invoice_id ?? "").trim();
      if (named) {
        const row = state.invoices.find((r) => r.id === named);
        if (row) row.status = "paid";
      } else {
        const row = await findByGuard(s);
        if (row) row.status = "paid";
        else {
          state.invoices.push({
            id: `inv-auto-${s.id}`,
            case_id: s.metadata?.case_id,
            client_id: s.metadata?.account_id,
            description: expectedInvoiceDescription(s),
            service_fee_cents: Number(s.metadata?.total_cents ?? 0),
            status: "paid",
            created_at: NOW.toISOString(),
          });
        }
      }
      const keys = (s.metadata?.price_key ?? "").split(",");
      if (keys.includes("diy_form") || keys.includes("diy_bundle")) {
        state.unlocks.add(s.id);
      }
      if (s.metadata?.installment === "1_of_3") {
        state.instalmentMarked.add(s.metadata?.case_id ?? "");
      }
      return { writeFailed: false };
    },
    listRecordedWarningKeys: async () => state.recordedKeys,
    recordWarning: async (w) => {
      state.warnings.push(w);
      state.recordedKeys.add(
        `${w.sessionId ?? w.invoiceId ?? "unknown"}:${w.kind}`
      );
      return true;
    },
  };
}

async function main() {
  console.log("smoke-stripe-reconcile");

  const matched = session({ id: "cs_matched" });
  const paidOpen = session({
    id: "cs_paid_open",
    metadata: {
      case_id: "55555555-5555-4555-8555-555555555555",
      account_id: ACCT,
      price_key: "service_form",
      price_id: "price_fake",
      plan: "pay_in_full",
      total_cents: "25000",
    },
  });
  const unpaidOld = session({
    id: "cs_unpaid_old",
    payment_status: "unpaid",
    created: unix(new Date(NOW.getTime() - 14 * DAY)),
    metadata: {
      case_id: "66666666-6666-4666-8666-666666666666",
      account_id: ACCT,
      price_key: "service_form",
      price_id: "price_fake",
      plan: "pay_in_full",
      total_cents: "25000",
    },
  });
  const diyMissing = session({
    id: "cs_diy_missing",
    metadata: {
      case_id: CASE,
      account_id: ACCT,
      price_key: "diy_form",
      price_id: "price_fake",
      plan: "diy",
      total_cents: "2500",
      form_code: "I-90",
    },
  });
  const instalment = session({
    id: "cs_instalment",
    metadata: {
      case_id: "33333333-3333-4333-8333-333333333333",
      account_id: ACCT,
      price_key: "service_form",
      price_id: "price_fake",
      plan: "pay_in_3",
      total_cents: "25000",
      installment: "1_of_3",
      installment_amount_cents: "8334",
    },
  });

  const inv = (
    id: string,
    s: ReconcileSession,
    status: string,
    createdDaysAgo: number
  ): ReconcileInvoiceRow => ({
    id,
    case_id: s.metadata?.case_id,
    client_id: s.metadata?.account_id,
    description: expectedInvoiceDescription(s),
    service_fee_cents: Number(s.metadata?.total_cents ?? 0),
    status,
    stripe_checkout_url: null,
    created_at: new Date(NOW.getTime() - createdDaysAgo * DAY).toISOString(),
  });

  const state: FakeState = {
    invoices: [
      inv("inv-matched", matched, "paid", 2),
      inv("inv-paid-open", paidOpen, "open", 2),
      inv("inv-unpaid-old", unpaidOld, "open", 14),
      inv("inv-diy", diyMissing, "paid", 2),
      inv("inv-instalment", instalment, "paid", 2),
      {
        id: "inv-orphan-open",
        case_id: "44444444-4444-4444-8444-444444444444",
        client_id: ACCT,
        description: "service_form — pay_in_full",
        service_fee_cents: 25000,
        status: "open",
        stripe_checkout_url: null,
        created_at: new Date(NOW.getTime() - 14 * DAY).toISOString(),
      },
    ],
    unlocks: new Set(["cs_matched"]),
    instalmentMarked: new Set<string>(),
    warnings: [],
    recordedKeys: new Set<string>(),
    recordCalls: [],
  };

  const sessions = [matched, paidOpen, unpaidOld, diyMissing, instalment];
  const deps = makeDeps(state, sessions);

  const first = await runStripeReconcile(deps);

  check("matched session: no repair call for it", () => {
    assert.ok(!state.recordCalls.includes("cs_matched"));
  });
  check("matched session: no warning for it", () => {
    assert.ok(!state.warnings.some((w) => w.sessionId === "cs_matched"));
  });
  check("paid + invoice open: repair invoked once with the session", () => {
    assert.equal(state.recordCalls.filter((id) => id === "cs_paid_open").length, 1);
  });
  check("paid + invoice open: warning recorded with repaired:true", () => {
    const w = state.warnings.find((x) => x.sessionId === "cs_paid_open");
    assert.ok(w);
    assert.equal(w?.kind, "paid_invoice_open");
    assert.equal(w?.repaired, true);
    assert.equal(w?.invoiceId, "inv-paid-open");
  });
  check("paid + invoice open: the platform row now reads paid", () => {
    assert.equal(state.invoices.find((r) => r.id === "inv-paid-open")?.status, "paid");
  });
  check("open past window + Stripe unpaid: warning only, no repair", () => {
    const w = state.warnings.find((x) => x.sessionId === "cs_unpaid_old");
    assert.ok(w);
    assert.equal(w?.kind, "open_past_settlement_unpaid");
    assert.equal(w?.repaired, false);
    assert.ok(!state.recordCalls.includes("cs_unpaid_old"));
    assert.equal(state.invoices.find((r) => r.id === "inv-unpaid-old")?.status, "open");
  });
  check("paid but DIY unlock missing: repair invoked", () => {
    assert.ok(state.recordCalls.includes("cs_diy_missing"));
    const w = state.warnings.find((x) => x.sessionId === "cs_diy_missing");
    assert.equal(w?.kind, "paid_diy_unlock_missing");
    assert.equal(w?.repaired, true);
    assert.ok(state.unlocks.has("cs_diy_missing"));
  });
  check("paid Instalment 1 unmarked: repair invoked + warning repaired:true", () => {
    assert.ok(state.recordCalls.includes("cs_instalment"));
    const w = state.warnings.find((x) => x.sessionId === "cs_instalment");
    assert.equal(w?.kind, "paid_instalment_unmarked");
    assert.equal(w?.repaired, true);
  });
  check("orphan open invoice past window: unverified warning only", () => {
    const w = state.warnings.find((x) => x.invoiceId === "inv-orphan-open");
    assert.ok(w);
    assert.equal(w?.kind, "open_past_settlement_unverified");
    assert.equal(w?.repaired, false);
  });
  check("first sweep totals: 3 repair sessions, 5 warnings", () => {
    assert.equal(first.repairsAttempted, 3);
    assert.equal(first.repairsResolved, 3);
    assert.equal(first.warnings.length, 5);
    assert.equal(first.warningsUnrecorded, 0);
  });

  // --- Replay: same fixtures, second sweep -------------------------
  const callsBefore = state.recordCalls.length;
  const warningsBefore = state.warnings.length;
  const second = await runStripeReconcile(deps);
  check("replay: zero repairs on the second run", () => {
    assert.equal(second.repairsAttempted, 0);
    assert.equal(state.recordCalls.length, callsBefore);
  });
  check("replay: zero new warnings for already-repaired/reported items", () => {
    assert.equal(second.warnings.length, 0);
    assert.equal(state.warnings.length, warningsBefore);
    assert.ok(second.alreadyRecorded >= 2); // unpaid-old + orphan seen again, deduped
  });

  // --- Source guards -------------------------------------------------
  const route = readFileSync("src/app/api/cron/reconcile-stripe/route.ts", "utf8");
  const vercel = readFileSync("vercel.json", "utf8");
  const audit = readFileSync("src/lib/auditLog.ts", "utf8");
  const ownerRoute = readFileSync("src/app/api/owner-panels/route.ts", "utf8");
  const lib = readFileSync("src/lib/stripeReconcile.ts", "utf8");
  check("route source: cron auth present", () => {
    assert.ok(route.includes("checkCronAuth"));
    assert.ok(route.includes("CRON_SECRET") || route.includes("checkCronAuth({"));
  });
  check("route source: fail-closed config checks present (501)", () => {
    assert.ok(route.includes("getStripe()"));
    assert.ok(route.includes("status: 501") || route.includes("{ status: 501 }") || route.includes("501"));
    assert.ok(route.includes("SUPABASE_SERVICE_ROLE_KEY") || route.includes("serviceClient()"));
  });
  check("route source: runs the sweep, repairs via the shared lib", () => {
    assert.ok(route.includes("runStripeReconcile"));
    assert.ok(route.includes("createReconcileDeps"));
  });
  check("lib source: repair is recordCheckoutCompleted, the webhook's own function", () => {
    assert.ok(lib.includes("recordCheckoutCompleted"));
    assert.ok(lib.includes('RECONCILE_SESSION_WINDOW_DAYS = 14'));
  });
  check("vercel.json: daily cron entry for reconcile-stripe", () => {
    assert.ok(vercel.includes("/api/cron/reconcile-stripe"));
    assert.ok(vercel.includes("0 14 * * *"));
  });
  check("audit action + owner mount exist", () => {
    assert.ok(audit.includes("stripe_reconcile_warning"));
    assert.ok(ownerRoute.includes("readReconcileWarnings"));
  });

  console.log(`\nsmoke-stripe-reconcile: ${passed} checks passed`);
}

main().catch((err) => {
  console.error("smoke-stripe-reconcile FAILED:", err);
  process.exit(1);
});
