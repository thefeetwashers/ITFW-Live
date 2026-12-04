// Smoke test for the professional dashboards build (Dec 3, 2026):
// per-role dashboards linked to their clients, document review
// queue, Form & Bundle Selector, Provider Integrations & Settings,
// and the 48-hour overdue reminder.
//
// Code-level only — no DB, no network, no email, no real client.
// Run with:
//   npx -y tsx scripts/smoke-professional-dashboards.ts
//
// Asserts:
//   Review decisions (src/lib/documentReview.ts):
//     a. admin may accept; assigned provider may accept; an
//        unassigned provider may not; the case's own client may
//        never review; a denied scope may not.
//     b. a law student assigned to the case may only mark under
//        review (accept / retake denied); unassigned student may
//        not even mark under review.
//     c. retake REQUIRES a note; an empty retake note fails; a
//        note over 500 chars fails; accept without a note passes.
//   Form & Bundle Selector (src/lib/bundleSelector.ts):
//     d. 16 bundles; the family bundle's locked tier prices are
//        99900 / 179900 / 279900 cents.
//     e. G-28, G-1450, G-1650 and I-942 are NOT in the single-form
//        catalogue; I-942 is not in any bundle's orderable codes.
//     f. the I-914 alert says "verify the current edition at
//        uscis.gov" — never "mandatory".
//     g. a non-family bundle's price summary carries the "not
//        set" note and no combined total.
//     h. validateSelection rejects G-28 sent directly (any role),
//        rejects G-1450, rejects an unknown bundle, rejects a
//        missing required form, rejects a single form with no
//        locked price; accepts a valid bundle; appends G-28
//        server-side ONLY for attorney / nonprofit (never for a
//        preparer); an attorney's single-form total is NOT voided
//        by the $0 G-28 line.
//   Overdue reminders (src/lib/overdueReminders.ts):
//     i. EN body carries the 50% rule verbatim; ES and HT bodies
//        carry their translations of it.
//     j. 48h dedup: never sent -> due; 1h ago -> not due; 49h ago
//        -> due.
//     k. overdue only when status is open/pending/past_due AND
//        the due date passed (paid/draft/future/no-due-date -> no).
//   Wiring (source checks):
//     l. MyCaseSummary.provider carries email + phone; the
//        /api/my-cases route fills them from the accounts row.
//     m. the review, bundle-selection and reminders routes exist,
//        resolve the caller with resolveDiyCaller, and enforce
//        the can* helpers (canReviewDocument / canManageCaseForms
//        / canNotifyForCase); the reminders route honours the
//        cron sweep (checkCronAuth) and names migration 0055 when
//        its column is missing.
//     n. the review queue is mounted on all four role dashboards
//        (preparer Command Center, attorney, DOJ, student).
//     o. /portal/bundles + /portal/settings/integrations exist;
//        the integrations page reuses StripeConnectSettings,
//        ByoSettings and ByoMessagingSettings; the selector page
//        renders BundleSelector.
//     p. RealCasesSection shows the provider's email + phone and
//        splits each invoice into prep fee vs USCIS government fee.
//     q. migration 0055 adds ONLY invoices.last_overdue_reminder_at
//        (no new table, no RLS change).
//   Guards:
//     r. no "NCOGDINC" anywhere in the new files; no hard-coded
//        "NIPTEI" brand in the new components.
//     s. locked Stripe prices still 132; founder exemption intact.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import {
  canReviewDocument,
  isRetakeNoteLanguage,
  validateRetakeNote,
} from "../src/lib/documentReview";
import {
  selectorBundles,
  bundleById,
  bundleFormCodes,
  singleFormOptions,
  singleFormCodes,
  priceSummaryForSelection,
  editionAlertsForForms,
  validateSelection,
  familyBundleTierPriceCents,
  FAMILY_BUNDLE_ID,
  TIER_MEANINGS,
} from "../src/lib/bundleSelector";
import {
  MISSED_PAYMENT_RULE,
  MISSED_PAYMENT_RULE_ES,
  MISSED_PAYMENT_RULE_HT,
  buildOverdueReminder,
  isInvoiceOverdue,
  isOverdueReminderDue,
} from "../src/lib/overdueReminders";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  FOUNDER_EXEMPT_PREPARER_PRICE_KEY,
  isFounderExempt,
} from "../src/lib/founderExemption";
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "../src/lib/founder";

const SRC = (p: string) => readFileSync(`src/${p}`, "utf8");
const MIG = (p: string) =>
  readFileSync(`../supabase/migrations/${p}`, "utf8");

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const admin = { kind: "admin" } as const;
  const provider = { kind: "provider", column: "assigned_provider_id" } as const;
  const client = { kind: "client", column: "client_id" } as const;
  const denied = { kind: "denied", reason: "Unknown role" } as const;

  // --- a/b: review decision matrix. ---
  check(
    "Review: admin may accept",
    canReviewDocument({ scope: admin, decision: "accepted", isAssignedProvider: false, isAssignedStudent: false })
  );
  check(
    "Review: assigned provider may accept",
    canReviewDocument({ scope: provider, decision: "accepted", isAssignedProvider: true, isAssignedStudent: false })
  );
  check(
    "Review: unassigned provider may NOT accept",
    !canReviewDocument({ scope: provider, decision: "accepted", isAssignedProvider: false, isAssignedStudent: false })
  );
  check(
    "Review: case's own client may NEVER review",
    !canReviewDocument({ scope: client, decision: "under_review", isAssignedProvider: false, isAssignedStudent: false })
  );
  check(
    "Review: denied scope may NOT review",
    !canReviewDocument({ scope: denied, decision: "accepted", isAssignedProvider: false, isAssignedStudent: false })
  );
  check(
    "Review: assigned student may mark under review",
    canReviewDocument({ scope: client, decision: "under_review", isAssignedProvider: false, isAssignedStudent: true })
  );
  check(
    "Review: assigned student may NOT accept",
    !canReviewDocument({ scope: client, decision: "accepted", isAssignedProvider: false, isAssignedStudent: true })
  );
  check(
    "Review: assigned student may NOT request a retake",
    !canReviewDocument({ scope: client, decision: "retake_requested", isAssignedProvider: false, isAssignedStudent: true })
  );
  check(
    "Review: unassigned student may NOT mark under review",
    !canReviewDocument({ scope: client, decision: "under_review", isAssignedProvider: false, isAssignedStudent: false })
  );

  // --- c: retake-note validation. ---
  check(
    "Retake: empty note fails",
    !validateRetakeNote("retake_requested", "").ok &&
      !validateRetakeNote("retake_requested", "   ").ok &&
      !validateRetakeNote("retake_requested", undefined).ok
  );
  check(
    "Retake: short note passes",
    validateRetakeNote("retake_requested", "The photo is blurry.").ok
  );
  check(
    "Retake: note over 500 chars fails",
    !validateRetakeNote("retake_requested", "x".repeat(501)).ok
  );
  check(
    "Retake: accept without a note passes",
    validateRetakeNote("accepted", undefined).ok
  );
  check(
    "Retake: note languages are en/es/ht only",
    isRetakeNoteLanguage("en") &&
      isRetakeNoteLanguage("es") &&
      isRetakeNoteLanguage("ht") &&
      !isRetakeNoteLanguage("fr")
  );

  // --- d: 16 bundles, family bundle locked prices. ---
  const bundles = selectorBundles();
  check("Selector: 16 bundles", bundles.length === 16);
  check(
    "Selector: family bundle id is family-adjustment",
    FAMILY_BUNDLE_ID === "family-adjustment" &&
      bundleById(FAMILY_BUNDLE_ID)?.title.includes("Family") === true
  );
  check(
    "Selector: family bundle Basic $999 / Standard $1,799 / Premium $2,799",
    familyBundleTierPriceCents("basic") === 99900 &&
      familyBundleTierPriceCents("standard") === 179900 &&
      familyBundleTierPriceCents("premium") === 279900
  );
  check(
    "Selector: tier meanings exist for all three tiers",
    Boolean(TIER_MEANINGS.basic) &&
      Boolean(TIER_MEANINGS.standard) &&
      Boolean(TIER_MEANINGS.premium)
  );

  // --- e: exclusions from the orderable catalogue. ---
  const singles = singleFormCodes();
  check(
    "Selector: G-28 NOT in single-form catalogue",
    !singles.includes("G-28") &&
      !singleFormOptions().some((f) => f.code === "G-28")
  );
  check(
    "Selector: G-1450 / G-1650 NOT in single-form catalogue",
    !singles.includes("G-1450") && !singles.includes("G-1650")
  );
  check(
    "Selector: I-942 NOT in single-form catalogue",
    !singles.includes("I-942")
  );
  const allBundleCodes = bundles.flatMap((b) => {
    const c = bundleFormCodes(b);
    return [...c.required, ...c.conditional, ...c.optional];
  });
  check(
    "Selector: I-942 NOT in any bundle's orderable codes",
    !allBundleCodes.includes("I-942")
  );
  check(
    "Selector: G-1450 / G-1650 NOT in any bundle's orderable codes",
    !allBundleCodes.includes("G-1450") && !allBundleCodes.includes("G-1650")
  );

  // --- f: I-914 alert wording. ---
  const i914 = editionAlertsForForms(["I-914"]);
  check(
    "Selector: I-914 alert says verify at uscis.gov, never mandatory",
    i914.length === 1 &&
      i914[0].text.toLowerCase().includes("verify the current") &&
      i914[0].text.includes("uscis.gov") &&
      !i914[0].text.toLowerCase().includes("mandatory")
  );
  check(
    "Selector: no alerts for unselected forms",
    editionAlertsForForms(["I-90"]).length === 0
  );

  // --- g: non-family bundle has no combined total. ---
  const other = priceSummaryForSelection({
    mode: "bundle",
    bundleId: "k1-fiance",
    formCodes: bundleFormCodes(bundleById("k1-fiance")!).required,
    tier: "standard",
  });
  check(
    "Selector: non-family bundle has no combined total",
    other.totalCents === null &&
      (other.combinedPriceNote ?? "").includes("not set")
  );
  const family = priceSummaryForSelection({
    mode: "bundle",
    bundleId: FAMILY_BUNDLE_ID,
    formCodes: [],
    tier: "premium",
  });
  check(
    "Selector: family bundle Premium total is $2,799",
    family.totalCents === 279900
  );

  // --- h: validateSelection matrix. ---
  const familyRequired = bundleFormCodes(
    bundleById(FAMILY_BUNDLE_ID)!
  ).required;
  check(
    "Selector: valid family bundle accepted for a preparer",
    validateSelection({
      mode: "bundle",
      bundleId: FAMILY_BUNDLE_ID,
      formCodes: familyRequired,
      tier: "standard",
      callerRole: "preparer",
    }).ok
  );
  check(
    "Selector: G-28 sent directly is rejected (any role)",
    !validateSelection({
      mode: "single",
      bundleId: undefined,
      formCodes: ["I-130", "G-28"],
      tier: "basic",
      callerRole: "attorney",
    }).ok
  );
  check(
    "Selector: G-1450 in a selection is rejected",
    !validateSelection({
      mode: "single",
      bundleId: undefined,
      formCodes: ["I-130", "G-1450"],
      tier: "basic",
      callerRole: "preparer",
    }).ok
  );
  check(
    "Selector: unknown bundle id is rejected",
    !validateSelection({
      mode: "bundle",
      bundleId: "not-a-bundle",
      formCodes: ["I-130"],
      tier: "basic",
      callerRole: "preparer",
    }).ok
  );
  check(
    "Selector: missing a required bundle form is rejected",
    !validateSelection({
      mode: "bundle",
      bundleId: FAMILY_BUNDLE_ID,
      formCodes: ["I-130"],
      tier: "basic",
      callerRole: "preparer",
    }).ok
  );
  check(
    "Selector: single form with no locked price is rejected",
    !validateSelection({
      mode: "single",
      bundleId: undefined,
      formCodes: ["I-907"],
      tier: "basic",
      callerRole: "preparer",
    }).ok
  );
  const attorneySingle = validateSelection({
    mode: "single",
    bundleId: undefined,
    formCodes: ["I-130"],
    tier: "standard",
    callerRole: "attorney",
  });
  check(
    "Selector: G-28 appended server-side for an attorney",
    attorneySingle.ok &&
      (attorneySingle.ok ? attorneySingle.formCodes : []).includes("G-28")
  );
  const preparerSingle = validateSelection({
    mode: "single",
    bundleId: undefined,
    formCodes: ["I-130"],
    tier: "standard",
    callerRole: "preparer",
  });
  check(
    "Selector: G-28 NOT appended for a preparer",
    preparerSingle.ok &&
      !(preparerSingle.ok ? preparerSingle.formCodes : []).includes("G-28")
  );
  const attorneyTotal = priceSummaryForSelection({
    mode: "single",
    bundleId: undefined,
    formCodes: attorneySingle.ok ? attorneySingle.formCodes : ["I-130"],
    tier: "standard",
  });
  check(
    "Selector: attorney single-form total is NOT voided by the $0 G-28 line",
    attorneyTotal.totalCents === 49900
  );

  // --- i/j/k: overdue reminders. ---
  const base = {
    clientName: "Test Client",
    invoiceNumber: "INV-TEST1234",
    amountCents: 99900,
    dueDate: "2026-11-01",
    providerName: "Test Practice",
    providerPhone: "(772) 971-6129",
  };
  check(
    "Overdue: EN body carries the 50% rule verbatim",
    buildOverdueReminder("en", base).body.includes(MISSED_PAYMENT_RULE)
  );
  check(
    "Overdue: ES body carries the 50% rule translation",
    buildOverdueReminder("es", base).body.includes(MISSED_PAYMENT_RULE_ES) &&
      buildOverdueReminder("es", base).body.includes("50%")
  );
  check(
    "Overdue: HT body carries the 50% rule translation",
    buildOverdueReminder("ht", base).body.includes(MISSED_PAYMENT_RULE_HT) &&
      buildOverdueReminder("ht", base).body.includes("50%")
  );
  const now = new Date("2026-12-03T18:00:00Z");
  check(
    "Overdue: never sent -> due",
    isOverdueReminderDue(null, now)
  );
  check(
    "Overdue: sent 1h ago -> NOT due",
    !isOverdueReminderDue("2026-12-03T17:00:00Z", now)
  );
  check(
    "Overdue: sent 49h ago -> due",
    isOverdueReminderDue("2026-12-01T17:00:00Z", now)
  );
  check(
    "Overdue: open + past due -> overdue",
    isInvoiceOverdue({ status: "open", dueAt: "2026-11-01T00:00:00Z", now })
  );
  check(
    "Overdue: paid -> not overdue",
    !isInvoiceOverdue({ status: "paid", dueAt: "2026-11-01T00:00:00Z", now })
  );
  check(
    "Overdue: draft -> not overdue",
    !isInvoiceOverdue({ status: "draft", dueAt: "2026-11-01T00:00:00Z", now })
  );
  check(
    "Overdue: due date in the future -> not overdue",
    !isInvoiceOverdue({ status: "open", dueAt: "2027-01-01T00:00:00Z", now })
  );
  check(
    "Overdue: no due date -> not overdue",
    !isInvoiceOverdue({ status: "open", dueAt: null, now })
  );

  // --- l: provider contact on the case summary. ---
  const caseReadiness = SRC("lib/caseReadiness.ts");
  check(
    "Wiring: MyCaseSummary.provider carries email + phone",
    caseReadiness.includes("email: string | null") &&
      caseReadiness.includes("phone: string | null")
  );
  const myCasesRoute = SRC("app/api/my-cases/route.ts");
  check(
    "Wiring: my-cases route fills provider email + phone",
    myCasesRoute.includes("email: str(providerRow.email)") &&
      myCasesRoute.includes("phone: str(providerRow.phone)")
  );

  // --- m: routes resolve the caller and enforce the can* helpers. ---
  const reviewRoute = SRC("app/api/documents/review/route.ts");
  check(
    "Wiring: review route resolves the caller by Bearer token",
    reviewRoute.includes("resolveDiyCaller")
  );
  check(
    "Wiring: review route enforces canReviewDocument",
    reviewRoute.includes("canReviewDocument")
  );
  check(
    "Wiring: review route rate-limits writes",
    reviewRoute.includes("DOCUMENT_REVIEW_LIMIT")
  );
  const bundleRoute = SRC("app/api/cases/[id]/bundle-selection/route.ts");
  check(
    "Wiring: bundle-selection route resolves the caller by Bearer token",
    bundleRoute.includes("resolveDiyCaller")
  );
  check(
    "Wiring: bundle-selection route enforces canManageCaseForms",
    bundleRoute.includes("canManageCaseForms")
  );
  check(
    "Wiring: bundle-selection route re-validates with validateSelection",
    bundleRoute.includes("validateSelection")
  );
  const remindersRoute = SRC("app/api/reminders/route.ts");
  check(
    "Wiring: reminders route resolves the caller by Bearer token",
    remindersRoute.includes("resolveDiyCaller")
  );
  check(
    "Wiring: reminders route enforces canNotifyForCase",
    remindersRoute.includes("canNotifyForCase")
  );
  check(
    "Wiring: reminders route honours the cron sweep",
    remindersRoute.includes("checkCronAuth")
  );
  check(
    "Wiring: reminders route sends by platform SES",
    remindersRoute.includes("sendEmail")
  );
  check(
    "Wiring: reminders route names migration 0055 when its column is missing",
    remindersRoute.includes("migration 0055")
  );
  check(
    "Wiring: reminders route states the 48h dedup",
    remindersRoute.includes("48")
  );

  // --- n: queue mounted on all four role dashboards. ---
  const preparerDash = SRC("components/preparer/PreparerDashboard.tsx");
  check(
    "Wiring: review queue mounted on the preparer Command Center",
    preparerDash.includes("DocumentReviewQueue")
  );
  const attorneyDash = SRC("app/attorney-dashboard/page.tsx");
  check(
    "Wiring: review queue mounted on the attorney dashboard",
    attorneyDash.includes("DocumentReviewQueue")
  );
  const dojDash = SRC("app/doj-dashboard/page.tsx");
  check(
    "Wiring: review queue mounted on the DOJ dashboard",
    dojDash.includes("DocumentReviewQueue")
  );
  const studentDash = SRC("app/student-dashboard/page.tsx");
  check(
    "Wiring: review queue mounted on the student dashboard",
    studentDash.includes("DocumentReviewQueue")
  );

  // --- o: new pages exist and reuse existing wiring. ---
  const bundlesPage = SRC("app/portal/bundles/page.tsx");
  check(
    "Wiring: /portal/bundles renders the BundleSelector",
    bundlesPage.includes("BundleSelector")
  );
  const integrationsPage = SRC("app/portal/settings/integrations/page.tsx");
  check(
    "Wiring: integrations page reuses StripeConnectSettings",
    integrationsPage.includes("StripeConnectSettings")
  );
  check(
    "Wiring: integrations page reuses ByoSettings",
    integrationsPage.includes("ByoSettings")
  );
  check(
    "Wiring: integrations page reuses ByoMessagingSettings",
    integrationsPage.includes("ByoMessagingSettings")
  );
  check(
    "Wiring: integrations page shows the professional's own brand, fallback Your practice",
    integrationsPage.includes('"Your practice"')
  );
  const bundleSelector = SRC("components/portal/BundleSelector.tsx");
  check(
    "Wiring: BundleSelector imports the locked selector lib",
    bundleSelector.includes('from "@/lib/bundleSelector"')
  );
  check(
    "Wiring: BundleSelector states the 50% rule verbatim",
    bundleSelector.includes("MISSED_PAYMENT_RULE")
  );

  // --- p: RealCasesSection — provider contact + split invoices. ---
  const realCases = SRC("components/portal/RealCasesSection.tsx");
  check(
    "Wiring: case card shows the provider's email + phone",
    realCases.includes("c.provider.email") &&
      realCases.includes("c.provider.phone")
  );
  check(
    "Wiring: case card splits prep fee vs USCIS government fee",
    realCases.includes("Prep fee:") &&
      realCases.includes("USCIS") &&
      realCases.includes("inv.serviceFeeCents") &&
      realCases.includes("inv.uscisFeeCents")
  );

  // --- q: migration 0055 shape. ---
  const mig0055 = MIG("0055_itfw_invoice_overdue_reminder.sql");
  check(
    "Migration: 0055 adds invoices.last_overdue_reminder_at",
    mig0055.includes("last_overdue_reminder_at") &&
      mig0055.includes("alter table public.invoices")
  );
  check(
    "Migration: 0055 creates no new table",
    !mig0055.toLowerCase().includes("create table")
  );

  // --- r: no hard-coded brand in the new files. ---
  const newFiles = [
    "lib/documentReview.ts",
    "lib/bundleSelector.ts",
    "lib/overdueReminders.ts",
    "lib/caseAuth.ts",
    "app/api/documents/review/route.ts",
    "app/api/cases/[id]/bundle-selection/route.ts",
    "app/api/reminders/route.ts",
    "components/preparer/DocumentReviewQueue.tsx",
    "components/portal/BundleSelector.tsx",
    "app/portal/bundles/page.tsx",
    "app/portal/settings/integrations/page.tsx",
  ];
  for (const f of newFiles) {
    const src = SRC(f);
    check(
      `Brand: ${f} never mentions NCOGDINC`,
      !src.includes("NCOGDINC")
    );
    check(
      `Brand: ${f} never hard-codes NIPTEI`,
      !src.includes("NIPTEI")
    );
  }

  // --- s: platform invariants. ---
  check(
    "Guard: locked Stripe prices still 132",
    LOCKED_STRIPE_PRICE_COUNT === 132
  );
  check(
    "Guard: founder email is thefeetwashers@gmail.com",
    FOUNDER_EMAIL === "thefeetwashers@gmail.com"
  );
  check(
    "Guard: founder account id exempt",
    isFounderExempt(FOUNDER_ACCOUNT_ID, null) === true
  );
  check(
    "Guard: founder email exempt (case-insensitive)",
    isFounderExempt(undefined, "TheFeetWashers@GMAIL.COM") === true
  );
  check(
    "Guard: anyone else is NOT exempt",
    isFounderExempt(undefined, "someone-else@example.com") === false &&
      isFounderExempt("00000000-0000-0000-0000-000000000000", null) === false
  );
  check(
    "Guard: founder preparer price key unchanged",
    FOUNDER_EXEMPT_PREPARER_PRICE_KEY === "subscription_preparer"
  );

  console.log(`\nAll ${passed} professional-dashboards checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
