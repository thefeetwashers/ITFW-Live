// Smoke test for WhatsApp case updates (src/lib/whatsappCaseUpdates.ts
// + migration 0048 + consent/dispatch routes + client opt-in).
//
// Code-level only, FAKE data only — no real message is ever sent, no
// real key is ever used, no database is touched. The dispatcher is
// NOT called here (it needs Supabase + a provider connection); what
// is checked is everything that decides whether a send is honest:
// templates, masking, guards, consent shapes, and the wiring.
// Run with:
//   npx -y tsx scripts/smoke-whatsapp-case-updates.ts
//
// Asserts:
//   1. All 6 events x 7 languages render: non-empty, no leftover
//      {{…}} placeholders, no A-Number / SSN pattern in the output.
//   2. Receipt masking: EAC9999103402 -> EAC••••••3402; garbage,
//      short, or lowercase-bad input -> null; an already-masked
//      value is NOT re-masked (the dispatcher rejects a full
//      receipt in receiptLast4, the dispatch route accepts the
//      masked shape).
//   3. Meta template-language map covers all 7 platform codes.
//   4. Stage keys are unique and non-empty; event list is exactly
//      the six founder events.
//   5. CASE_STATUS_LABELS covers every cases.status value.
//   6. Email fallback subjects render for all 7 languages (no
//      leftover placeholders with a service given).
//   7. Migration 0048 text: table exists, phone_e164 + language +
//      status check + revoked_at consistency check + one-row-per-case
//      unique constraint, owner-only RLS policies + founder/admin
//      read, no message-body / receipt / SSN column.
//   8. Wiring: consent route + dispatch route exist and
//      Bearer-verify (resolveDiyCaller); the case-status route calls
//      the dispatcher only on a real status move (nextStatus !==
//      old status) and only when the core writes persisted
//      (gate.send); SyncChannel includes whatsapp + sms; the
//      opt-in component exists and is mounted in RealCasesSection
//      for clients only.
//   9. Locked prices: stripePrices.ts holds 58 live Price ids (flat model)
//      (unchanged by this build).
//  10. Automatic triggers (Stream 1 wiring, Dec 3, 2026): the daily
//      deadline cron fires deadline_soon / deadline_overdue /
//      appointment_reminder; the Stripe webhook fires
//      payment_received on a paid checkout / paid invoice; the
//      case-status route fires document_missing on a move into
//      documents_pending with real missing_document inbox items;
//      'delivered' is a valid dispatch status and maps to 'sent'
//      in the case-status DeliveryStatus bucket; the dispatch route
//      returns the dispatcher result without a duplicate ok key.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import {
  CASE_STATUS_LABELS,
  META_TEMPLATE_LANGUAGES,
  WHATSAPP_UPDATE_EMAIL_SUBJECTS,
  WHATSAPP_UPDATE_EVENTS,
  WHATSAPP_UPDATE_STAGE_KEYS,
  WHATSAPP_UPDATE_TEMPLATES,
  maskReceiptNumber,
  renderWhatsAppUpdateText,
} from "../src/lib/whatsappCaseUpdates";
import { CASE_STATUSES } from "../src/lib/caseStatusSync";
import { LANGUAGES, type LanguageCode } from "../src/lib/i18n";

const LANGS = LANGUAGES.map((l) => l.code) as LanguageCode[];
const SENSITIVE_RE = /\b\d{3}-\d{2}-\d{4}\b|\bA\d{8,9}\b/i;

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const fullVars = {
    name: "Maria",
    service: "I-130",
    stageLabel: "Filed with USCIS",
    dueDate: "2026-12-20",
    deadlineDetail: "RFE response",
    missingCount: 2,
    appointmentDate: "2026-12-15",
    appointmentDetail: "Biometrics, 9:00 AM",
    amount: "$25.00",
    receiptLast4: "EAC••••••3402",
  };

  // 1. Every event x language renders cleanly.
  for (const event of WHATSAPP_UPDATE_EVENTS) {
    for (const lang of LANGS) {
      const text = renderWhatsAppUpdateText(event, lang, fullVars);
      check(
        `${event}/${lang} renders (no placeholders, no sensitive pattern)`,
        text.length > 20 && !text.includes("{{") && !SENSITIVE_RE.test(text)
      );
    }
  }
  // 1b. A missing variable never renders braces — the template
  // leaves {{…}} in place and the dispatcher rejects it (checked
  // here by rendering with an empty service + stageLabel: the
  // defaults fill them, so instead assert the receipt line drops
  // cleanly when no receipt is given).
  const noReceipt = renderWhatsAppUpdateText("stage_moved", "en", {
    name: "Maria",
    service: "I-130",
    stageLabel: "Filed with USCIS",
  });
  check(
    "stage_moved without receipt has no receipt line and no braces",
    !noReceipt.includes("Receipt:") && !noReceipt.includes("{{")
  );

  // 2. Receipt masking.
  check(
    "maskReceiptNumber(EAC9999103402) -> EAC••••••3402",
    maskReceiptNumber("EAC9999103402") === "EAC••••••3402"
  );
  check(
    "maskReceiptNumber lower-case input is upper-cased then masked",
    maskReceiptNumber("eac9999103402") === "EAC••••••3402"
  );
  check("maskReceiptNumber garbage -> null", maskReceiptNumber("BAD") === null);
  check("maskReceiptNumber short -> null", maskReceiptNumber("EAC123") === null);
  check("maskReceiptNumber empty -> null", maskReceiptNumber("") === null);
  check(
    "maskReceiptNumber already-masked -> null (dispatcher rejects a full receipt; the route accepts the masked shape separately)",
    maskReceiptNumber("EAC••••••3402") === null
  );
  check(
    "masked shape accepted by the dispatch-route regex",
    /^[A-Z]{3}•{6}\d{4}$/.test("EAC••••••3402")
  );

  // 3. Meta language map covers all 7 codes.
  for (const lang of LANGS) {
    check(
      `Meta template language for ${lang} is set (${META_TEMPLATE_LANGUAGES[lang]})`,
      typeof META_TEMPLATE_LANGUAGES[lang] === "string" &&
        META_TEMPLATE_LANGUAGES[lang].length > 0
    );
  }

  // 4. Stage keys unique + non-empty; exactly the six founder events.
  check(
    "exactly six update events",
    WHATSAPP_UPDATE_EVENTS.length === 6 &&
      WHATSAPP_UPDATE_EVENTS.includes("stage_moved") &&
      WHATSAPP_UPDATE_EVENTS.includes("deadline_soon") &&
      WHATSAPP_UPDATE_EVENTS.includes("deadline_overdue") &&
      WHATSAPP_UPDATE_EVENTS.includes("document_missing") &&
      WHATSAPP_UPDATE_EVENTS.includes("appointment_reminder") &&
      WHATSAPP_UPDATE_EVENTS.includes("payment_received")
  );
  const keys = Object.values(WHATSAPP_UPDATE_STAGE_KEYS);
  check(
    "stage keys unique and non-empty",
    new Set(keys).size === keys.length && keys.every((k) => k.startsWith("whatsapp_"))
  );

  // 5. Case-status labels cover every cases.status value.
  for (const status of CASE_STATUSES) {
    check(
      `CASE_STATUS_LABELS covers ${status}`,
      typeof CASE_STATUS_LABELS[status] === "string" &&
        CASE_STATUS_LABELS[status].length > 0
    );
  }

  // 6. Email fallback subjects render for all languages.
  for (const lang of LANGS) {
    const subject = WHATSAPP_UPDATE_EMAIL_SUBJECTS[lang].replace("{{service}}", "I-130");
    check(
      `email subject/${lang} renders without placeholders`,
      subject.length > 5 && !subject.includes("{{")
    );
  }

  // 7. Migration 0048 text.
  const migration = readFileSync(
    "../supabase/migrations/0048_itfw_whatsapp_case_updates.sql",
    "utf8"
  );
  check("0048 creates whatsapp_update_consents", migration.includes("create table if not exists public.whatsapp_update_consents"));
  check("0048 has phone_e164", migration.includes("phone_e164 text not null"));
  check("0048 status check active/revoked", migration.includes("check (status in ('active', 'revoked'))"));
  check("0048 revoked_at consistency check", migration.includes("whatsapp_update_consents_revoked_at_consistency"));
  check("0048 one row per (account, case)", migration.includes("unique (account_id, case_id)"));
  check("0048 owner-only RLS policies", migration.includes("whatsapp_update_consents_select_own") && migration.includes("current_account_id()"));
  check("0048 founder/admin read policy", migration.includes("select_founder_admin_whatsapp_update_consents"));
  check(
    "0048 stores no message body / receipt / SSN",
    !/message_body|receipt_number|a_number|\bssn\b/.test(migration)
  );

  // 8. Wiring.
  const consentRoute = readFileSync(
    "src/app/api/whatsapp-case-updates/consent/route.ts",
    "utf8"
  );
  check("consent route Bearer-verifies", consentRoute.includes("resolveDiyCaller"));
  check("consent route checks case ownership", consentRoute.includes("client_id") && consentRoute.includes("Case not found"));
  const dispatchRoute = readFileSync(
    "src/app/api/whatsapp-case-updates/dispatch/route.ts",
    "utf8"
  );
  check("dispatch route Bearer-verifies", dispatchRoute.includes("resolveDiyCaller"));
  check("dispatch route checks participation", dispatchRoute.includes("myCasesScope") && dispatchRoute.includes("Case not found"));
  check("dispatch route rejects a full receipt", dispatchRoute.includes("never send a full receipt number"));
  const caseStatusRoute = readFileSync("src/app/api/case-status/route.ts", "utf8");
  check("case-status route calls the dispatcher", caseStatusRoute.includes("dispatchWhatsAppCaseUpdate"));
  check(
    "case-status hook fires only on a real move + persisted save",
    caseStatusRoute.includes("gate.send && nextStatus !== (caseRow.status as CaseStatusEnum)")
  );
  check(
    "case-status hook never fails the save (try/catch, warning only)",
    caseStatusRoute.includes("WhatsApp update could not be attempted")
  );
  const syncLib = readFileSync("src/lib/caseStatusSync.ts", "utf8");
  check(
    "SyncChannel includes whatsapp + sms",
    syncLib.includes('"whatsapp"') && syncLib.includes('"sms"')
  );
  const component = readFileSync(
    "src/components/client/WhatsAppUpdatesOptIn.tsx",
    "utf8"
  );
  check("opt-in component states the privacy guardrail", component.includes("never send your Social"));
  check("opt-in component is a client component", component.includes('"use client"'));
  const realCases = readFileSync(
    "src/components/portal/RealCasesSection.tsx",
    "utf8"
  );
  check(
    "opt-in mounted in RealCasesSection for clients only",
    realCases.includes("WhatsAppUpdatesOptIn") && realCases.includes("!isProfessional")
  );

  // 9. Locked prices: 58 live Price ids (flat model, Dec 10 fill-in).
  const stripePrices = readFileSync("src/lib/stripePrices.ts", "utf8");
  const priceIds = stripePrices.match(/price_1[A-Za-z0-9]+/g) ?? [];
  check(
    `stripePrices.ts holds 59 live Price ids (flat model + method ladder) (found ${new Set(priceIds).size} unique)`,
    new Set(priceIds).size === 59
  );

  // 1c. Templates themselves hold no sensitive-identifier placeholder.
  const libText = readFileSync("src/lib/whatsappCaseUpdates.ts", "utf8");
  check(
    "templates carry no SSN / A-Number / passport placeholder",
    !/\{\{(ssn|aNumber|a_number|passportNumber|passport_number|dateOfBirth|dob)\}\}/.test(libText)
  );

  // 10. Automatic triggers (Stream 1 wiring, Dec 3, 2026).
  const cronRoute = readFileSync(
    "src/app/api/cron/deadline-reminders/route.ts",
    "utf8"
  );
  check(
    "deadline cron calls the WhatsApp dispatcher",
    cronRoute.includes("dispatchWhatsAppCaseUpdate")
  );
  check(
    "deadline cron fires deadline_soon / deadline_overdue",
    cronRoute.includes('"deadline_soon"') && cronRoute.includes('"deadline_overdue"')
  );
  check(
    "deadline cron fires appointment_reminder for biometrics",
    cronRoute.includes('"appointment_reminder"') && cronRoute.includes("biometrics")
  );
  check(
    "deadline cron gates renewal rungs to within 7 days",
    cronRoute.includes("due.daysUntilDue <= 7")
  );
  check(
    "deadline cron reports WhatsApp counts",
    cronRoute.includes("whatsappSent") && cronRoute.includes("whatsappFallback")
  );
  const webhookRoute = readFileSync(
    "src/app/api/stripe/webhook/route.ts",
    "utf8"
  );
  check(
    "Stripe webhook calls the WhatsApp dispatcher",
    webhookRoute.includes("dispatchWhatsAppCaseUpdate")
  );
  check(
    "Stripe webhook fires payment_received on paid checkout + paid invoice",
    webhookRoute.includes('"payment_received"') && webhookRoute.includes("invoice.paid")
  );
  check(
    "Stripe webhook never invents a receipt amount (metadata total_cents / invoices row only)",
    webhookRoute.includes("meta.total_cents") && webhookRoute.includes("service_fee_cents")
  );
  check(
    "case-status route fires document_missing on a move into documents_pending",
    caseStatusRoute.includes('"document_missing"') &&
      caseStatusRoute.includes("documents_pending")
  );
  check(
    "case-status route counts real missing_document inbox items",
    caseStatusRoute.includes("inbox_items") && caseStatusRoute.includes("missingCount > 0")
  );
  check(
    "case-status route maps delivered to sent (DeliveryStatus has no delivered)",
    caseStatusRoute.includes('wa.status === "delivered"')
  );
  check(
    "dispatch status union includes delivered (BYO SMSGate can report it)",
    libText.includes('"delivered"')
  );
  check(
    "dispatch route returns the dispatcher result without a duplicate ok key",
    dispatchRoute.includes("{ caseId, event, ...result }")
  );

  console.log(`\n${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
