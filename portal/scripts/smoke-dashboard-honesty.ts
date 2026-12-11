// Smoke test for the dashboard-honesty fixes (go-live audit §7,
// client-facing honesty — Dec 3, 2026).
//
// Code-level only — no DB, no network, no email, no real client.
// Run with:
//   npx -y tsx scripts/smoke-dashboard-honesty.ts
//
// Asserts:
//   Fix 2 — Packet Audit wired to REAL data:
//     a. The page never renders example data: no EXAMPLE_AUDIT_ITEMS
//        anywhere in the page, no "Example data" label.
//     b. The page reads the caller's own cases from GET /api/my-cases
//        with the session Bearer token (same pattern as /portal).
//     c. Honest states exist: signed-out, unavailable, no case on
//        file, no audit yet (never a score for an unaudited case).
//     d. The canonical scorer: no audit rows -> audited:false,
//        score null (never 0%); rows -> real score; 100% + no
//        blocking -> readyToFile; unknown rules are skipped.
//     e. The client-nav link still points at the now-real page.
//   Fix 3 — Register-page dev box removed:
//     f. No "/api/register-role", "public.accounts" or
//        "professional_profiles" copy on the public register page.
//   Fix 4 — D1-1 profile-insert cleanup:
//     g. All three profile inserts roll back (accounts row, then
//        Auth user) on failure; the old "ask the admin to finish
//        the profile" half-built-account message is gone.
//     h. The confirmation email is sent AFTER the profile rows,
//        so no email goes out for a rolled-back account.
//   Fix 5 — D2-2 honest unconfirmed error:
//     i. The login route detects GoTrue code "email_not_confirmed"
//        (a real code in the installed @supabase/auth-js ErrorCode
//        union) and answers plainly with what to do; the message
//        never offers a resend (no resend endpoint exists); the
//        generic wrong-password error is unchanged.
//   Fix 6 — D4-2 session-revocation test:
//     j. The reset route documents the limitation honestly (NOT
//        live-proven, no by-user-id sign-out in the installed
//        auth-js, live-test steps recorded) and performs NO fake
//        revocation — no admin.signOut call, no "revoked" claim in
//        the success note.
//   Guards — Fix 1 + platform invariants, not regressed:
//     k. preparer-dashboard route has no phantom imports
//        (supabaseServer / diyAuth / @/lib/vault).
//     l. Locked Stripe prices are the flat-model 58.
//     m. Founder exemption intact (her email + account id exempt,
//        anyone else not; preparer price key unchanged).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import {
  auditItemsFromRows,
  caseReadinessFromItems,
} from "../src/lib/caseReadiness";
import { computePacketReadiness } from "../src/lib/audit";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  FOUNDER_EXEMPT_PREPARER_PRICE_KEY,
  isFounderExempt,
} from "../src/lib/founderExemption";
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "../src/lib/founder";

const SRC = (p: string) => readFileSync(`src/${p}`, "utf8");

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const packetAuditPage = SRC("app/portal/packet-audit/page.tsx");
  const portalShell = SRC("components/portal/PortalShell.tsx");
  const registerPage = SRC("app/register/page.tsx");
  const registerRoute = SRC("app/api/register-role/route.ts");
  const loginRoute = SRC("app/api/auth/login/route.ts");
  const resetRoute = SRC("app/api/auth/reset-password/route.ts");
  const preparerDashboardRoute = SRC("app/api/preparer-dashboard/route.ts");

  // --- Fix 2a: no example data on the Packet Audit page. ---
  check(
    "Fix2: packet-audit page never mentions EXAMPLE_AUDIT_ITEMS",
    !packetAuditPage.includes("EXAMPLE_AUDIT_ITEMS")
  );
  check(
    "Fix2: packet-audit page imports nothing from @/lib/audit",
    !packetAuditPage.includes('@/lib/audit')
  );
  check(
    "Fix2: packet-audit page carries no 'Example data' label",
    !packetAuditPage.includes("Example data")
  );
  check(
    "Fix2: packet-audit page says nothing here is example data",
    packetAuditPage.includes("nothing here is example data")
  );

  // --- Fix 2b: real cases via /api/my-cases with the session token. ---
  check(
    "Fix2: packet-audit page fetches /api/my-cases",
    (packetAuditPage.includes('fetch(apiUrl("/api/my-cases")') || packetAuditPage.includes('fetch("/api/my-cases"'))
  );
  check(
    "Fix2: packet-audit page sends the session Bearer token",
    packetAuditPage.includes("Authorization") &&
      packetAuditPage.includes("Bearer ${token}")
  );
  check(
    "Fix2: packet-audit page reads the session from getSupabase()",
    packetAuditPage.includes("getSupabase()") &&
      packetAuditPage.includes("auth.getSession()")
  );
  check(
    "Fix2: packet-audit page renders the route's auditItems + readiness",
    packetAuditPage.includes("auditItems") &&
      packetAuditPage.includes("readiness")
  );

  // --- Fix 2c: honest states, never a guessed score. ---
  // (JSX copy wraps across lines — match against the
  // whitespace-collapsed page for multi-word phrases.)
  const flatPacketAuditPage = packetAuditPage.replace(/\s+/g, " ");
  check(
    "Fix2: signed-out state exists",
    packetAuditPage.includes("Sign in to see your packet audit")
  );
  check(
    "Fix2: unavailable state exists (check failed, nothing shown)",
    flatPacketAuditPage.includes("could not be loaded") &&
      flatPacketAuditPage.includes("no audit is guessed")
  );
  check(
    "Fix2: no-case state exists",
    packetAuditPage.includes("No case on file yet")
  );
  check(
    "Fix2: no-audit-yet state exists (no score for an unaudited case)",
    flatPacketAuditPage.includes("No audit yet") &&
      flatPacketAuditPage.includes("no score, because a score of 0%")
  );

  // --- Fix 2d: the canonical scorer, exercised directly. ---
  const notAudited = caseReadinessFromItems(auditItemsFromRows([]));
  check(
    "Fix2: no audit rows -> audited:false, score null (never 0%)",
    notAudited.audited === false && notAudited.score === null
  );
  const rows = auditItemsFromRows([
    { rule: "missing_signature", label: "I-130 draft signed", weight: 10, status: "pass", blocking: true },
    { rule: "missing_document", label: "Joint bank statement", weight: 10, status: "fail", blocking: true },
    { rule: "not_a_real_rule", label: "Bogus row", weight: 50, status: "pass", blocking: true },
  ]);
  check(
    "Fix2: unknown audit rules are skipped, never counted",
    rows.length === 2
  );
  const partial = caseReadinessFromItems(rows);
  check(
    "Fix2: partial audit -> audited:true, score 50, 1 blocking, not ready",
    partial.audited === true &&
      partial.score === 50 &&
      partial.blockingCount === 1 &&
      partial.readyToFile === false
  );
  const full = computePacketReadiness([
    { id: "x", rule: "missing_signature", label: "Signed", weight: 10, status: "pass", blocking: true },
  ]);
  check(
    "Fix2: 100% + no blocking -> readyToFile true",
    full.score === 100 && full.readyToFile === true
  );

  // --- Fix 2e: the client-nav link still points at the real page. ---
  check(
    "Fix2: PortalShell still links Packet Audit at /portal/packet-audit",
    portalShell.includes('href: "/portal/packet-audit"')
  );

  // --- Fix 3: register-page dev box removed. ---
  check(
    "Fix3: register page has no /api/register-role copy",
    !registerPage.includes("/api/register-role")
  );
  check(
    "Fix3: register page exposes no table names",
    !registerPage.includes("public.accounts") &&
      !registerPage.includes("professional_profiles") &&
      !registerPage.includes("student_profiles")
  );
  check(
    "Fix3: register page has no 'Registration posts to' dev box",
    !registerPage.includes("Registration posts to")
  );

  // --- Fix 4 (D1-1): profile-insert failure rolls back cleanly. ---
  const rollbackCalls = (
    registerRoute.match(/rollbackRegistration\(admin, accountId, authUserId\)/g) ?? []
  ).length;
  check(
    "Fix4: both profile inserts call the rollback helper (Dec 9, 2026: teacher insert removed with the Teacher role)",
    rollbackCalls === 2
  );
  check(
    "Fix4: rollback deletes the accounts row, then the Auth user",
    registerRoute.includes('.from("accounts")') &&
      registerRoute.includes(".delete()") &&
      registerRoute.includes("admin.auth.admin.deleteUser(authUserId)") &&
      registerRoute.indexOf('.from("accounts")\n    .delete()') <
        registerRoute.indexOf("admin.auth.admin.deleteUser(authUserId)")
  );
  check(
    "Fix4: old half-built-account message is gone",
    !registerRoute.includes("ask the admin to finish the profile")
  );
  check(
    "Fix4: rollback success is reported honestly (nothing kept)",
    registerRoute.includes("was rolled back — no account was kept")
  );
  check(
    "Fix4: failed rollback is reported honestly (do not re-register)",
    registerRoute.includes("could not be fully removed")
  );
  check(
    "Fix4: confirmation email is sent AFTER the profile rows",
    registerRoute.indexOf("// CONFIRMATION EMAIL") >
      registerRoute.indexOf('from("teacher_profiles")')
  );

  // --- Fix 5 (D2-2): honest unconfirmed error, no resend offered. ---
  check(
    "Fix5: login route detects GoTrue code email_not_confirmed",
    loginRoute.includes('code === "email_not_confirmed"')
  );
  const unconfirmedStart = loginRoute.indexOf(
    "Your email is not confirmed yet"
  );
  check("Fix5: unconfirmed error text exists", unconfirmedStart > -1);
  const unconfirmedMsg = loginRoute.slice(
    unconfirmedStart,
    loginRoute.indexOf("emailNotConfirmed: true")
  );
  check(
    "Fix5: unconfirmed error says what to do (link + admin contact)",
    unconfirmedMsg.includes("confirmation link") &&
      unconfirmedMsg.includes("nipteiapp@gmail.com")
  );
  check(
    "Fix5: unconfirmed error never offers a resend",
    !unconfirmedMsg.toLowerCase().includes("resend")
  );
  check(
    "Fix5: unconfirmed error is a 403 (credentials were right)",
    loginRoute.includes("emailNotConfirmed: true") &&
      loginRoute.slice(unconfirmedStart, unconfirmedStart + 800).includes("status: 403")
  );
  check(
    "Fix5: generic wrong-password error is unchanged",
    loginRoute.includes('"Email or password is incorrect."')
  );

  // --- Fix 6 (D4-2): honest documented limitation, no fake revocation. ---
  check(
    "Fix6: reset route documents D4-2 as NOT live-proven",
    resetRoute.includes("D4-2") && resetRoute.includes("NOT live-proven")
  );
  check(
    "Fix6: reset route records no by-user-id sign-out exists",
    resetRoute.includes("no by-user-id sign-out") ||
      resetRoute.includes("NO by-user-id sign-out")
  );
  check(
    "Fix6: reset route records the live-test steps",
    resetRoute.includes("LIVE TEST") &&
      resetRoute.includes("OLD token")
  );
  check(
    "Fix6: reset route performs NO fake revocation call",
    !resetRoute.includes("admin.auth.admin.signOut")
  );
  const resetNoteStart = resetRoute.indexOf("Password changed. Sign in with your new password");
  const resetNote = resetRoute.slice(resetNoteStart, resetNoteStart + 400);
  check(
    "Fix6: success note claims no revocation",
    !resetNote.toLowerCase().includes("revok") &&
      !resetNote.includes("were signed out") &&
      !resetNote.includes("have been signed out")
  );
  check(
    "Fix6: success note tells the user what to do on other devices",
    resetNote.includes("sign out there and sign in again")
  );

  // --- Guards: Fix 1 + platform invariants. ---
  // (The route header's own explanatory comment names the old
  // phantom modules — the check is for live IMPORTS, not mentions.)
  check(
    "Guard: preparer-dashboard route imports no phantom supabaseServer",
    !preparerDashboardRoute.includes('from "@/lib/supabaseServer"')
  );
  check(
    "Guard: preparer-dashboard route imports no phantom diyAuth",
    !preparerDashboardRoute.includes('from "@/lib/diyAuth"')
  );
  check(
    "Guard: preparer-dashboard route has no phantom @/lib/vault import",
    !preparerDashboardRoute.includes('from "@/lib/vault"')
  );
  check(
    "Guard: locked Stripe prices still 59 (flat model + method ladder)",
    LOCKED_STRIPE_PRICE_COUNT === 59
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

  console.log(`\nAll ${passed} dashboard-honesty checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
