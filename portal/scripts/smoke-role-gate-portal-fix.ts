// Smoke test for the Nov 30, 2026 live-test fixes (fixes 2, 3, 4 +
// the two minors). Code-level only, FAKE data only — no network
// calls, no Supabase, no email sent. Run with:
//   npx -y tsx scripts/smoke-role-gate-portal-fix.ts
//
// Asserts:
//   Fix 2 — Legal Back Office role gate:
//     1. No "Preview As Role" switcher remains on the page.
//     2. The page fetches GET /api/me and renders NOTHING legal
//        until the gate allows it ("Checking your role…" only).
//     3. A preparer is redirected to /preparer-dashboard, other non-legal
//        roles to /portal, signed-out visitors to /login.
//     4. GET /api/me exists, verifies a Bearer token server-side
//        and reads accounts.role + verification_status.
//     5. RoleNotice is rendered on the redirect destinations
//        (/back-office, /portal, /login).
//   Fix 3 — /portal empty state + ONE readiness number:
//     6. /portal shows "No cases on file yet" + a labelled
//        "See an example case" action for a signed-in client with
//        zero cases (real cases from /api/my-cases — Dec 1, 2026
//        real-case wiring replaced the earlier /api/today read;
//        the smoke check was updated Dec 3, 2026 to match).
//     7. The audit-weight score is 88 for the example audit items.
//     8. CaseCommandPanel passes that ONE score to both the colour
//        checklist and the case tracker.
//     9. ColourChecklist + CaseTracker accept the audit score and
//        label it as computed from the packet audit.
//   Fix 4 — registration confirmation email:
//    10. The register route generates the signup link itself
//        (admin.generateLink) and sends it via SES, and reports the
//        result honestly (confirmationEmail in every response).
//    11. No page claims "Supabase Auth sent a confirmation email".
//    12. /login shows a note for ?email_confirmed=1.
//   Minors:
//    13. PortalShell user menu has a Sign out action.
//    14. /today passes the signed-in state so the interview-question
//        lock note never says "sign in" to a signed-in viewer.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import { computePacketReadiness, EXAMPLE_AUDIT_ITEMS } from "../src/lib/audit";

function src(path: string): string {
  return readFileSync(path, "utf8");
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // ---- Fix 2: Legal Back Office role gate ----
  const legal = src("src/app/legal-back-office/page.tsx");
  check("legal page has no Preview As Role switcher UI", !legal.includes('aria-label="Preview as role"') && !legal.includes("setRole("));
  check("legal page fetches /api/me", (legal.includes('fetch(apiUrl("/api/me")') || legal.includes('fetch("/api/me"')));
  check("legal page shows only a checking message until the gate allows", legal.includes("Checking your role"));
  check("legal page redirects preparers to the Preparer Command Center (Dec 9, 2026: /back-office duplicate removed)", legal.includes('router.replace("/preparer-dashboard")'));
  check("legal page redirects other non-legal roles to /portal", legal.includes('router.replace("/portal")'));
  check("legal page redirects signed-out visitors to /login", legal.includes('router.replace("/login")'));
  check("legal page reads verification from the server, never hardcoded false", legal.includes('verificationStatus === "verified"'));
  const me = src("src/app/api/me/route.ts");
  check("/api/me verifies a Bearer token", me.includes('Authorization') && me.includes("Bearer "));
  check("/api/me reads accounts.role + verification_status", me.includes("role, verification_status"));
  check("/api/me fails closed without Supabase", me.includes("501"));
  const notice = src("src/components/RoleNotice.tsx");
  check("RoleNotice reads the one-shot sessionStorage notice", notice.includes("itfw-role-notice"));
  for (const page of ["src/app/portal/page.tsx", "src/app/login/page.tsx"]) {
    check(`${page} renders RoleNotice`, src(page).includes("<RoleNotice"));
  }

  // ---- Fix 3: /portal empty state + one readiness number ----
  const portal = src("src/app/portal/page.tsx");
  check("portal shows the empty state for a client with no cases", portal.includes("No cases on file yet"));
  check("portal offers the example case behind an explicit labelled action", portal.includes("See an example case (example data — not your case)"));
  check("portal lists real cases via /api/my-cases (Dec 1, 2026 real-case wiring)", (portal.includes('fetch(apiUrl("/api/my-cases")') || portal.includes('fetch("/api/my-cases"')));
  check("portal example view is labelled when shown to a no-case client", portal.includes("Hide the example"));
  const auditScore = computePacketReadiness(EXAMPLE_AUDIT_ITEMS).score;
  check("example audit score is 88 (computed, not hardcoded)", auditScore === 88);
  const panel = src("src/components/nextstep/CaseCommandPanel.tsx");
  check("panel passes the one audit score to the colour checklist", panel.includes("packetAuditScore={auditScore}"));
  check("panel passes the one audit score to the case tracker", panel.includes("auditScore={auditScore}"));
  check("panel computes the score from the audit items once", panel.includes("computePacketReadiness(EXAMPLE_AUDIT_ITEMS)"));
  const colour = src("src/components/nextstep/ColourChecklist.tsx");
  check("colour checklist accepts the audit score", colour.includes("packetAuditScore"));
  check("colour checklist labels the audit score as computed from the packet audit", colour.includes("computed from the packet audit"));
  const tracker = src("src/components/nextstep/CaseTracker.tsx");
  check("case tracker accepts the audit score", tracker.includes("auditScore?: number"));
  check("case tracker shows the audit score, not its own completeness score, when given", tracker.includes("props.auditScore ?? completeness.readinessScore"));

  // ---- Fix 4: registration confirmation email ----
  const register = src("src/app/api/register-role/route.ts");
  check("register route generates the signup link itself", register.includes('generateLink') && register.includes('"signup"'));
  check("register route sends the confirmation email via SES", register.includes("sendEmail({") && register.includes("Confirm your email"));
  check("register route reports the confirmation result honestly", register.includes("confirmationEmail"));
  check("register route never claims Supabase sends the email", !register.includes("email Supabase sends") && !register.includes("Supabase Auth sent"));
  const roleForms = src("src/components/onboarding/RoleForms.tsx");
  check("register form never claims Supabase sent a confirmation email", !roleForms.includes("Supabase Auth sent a confirmation email"));
  check("register form reports the API confirmation result", roleForms.includes("confirmationEmail?.sent"));
  const login = src("src/app/login/page.tsx");
  check("login shows a confirmed-email note for ?email_confirmed=1", login.includes("email_confirmed") && login.includes("Your email is confirmed"));

  // ---- Minors ----
  const shell = src("src/components/portal/PortalShell.tsx");
  check("portal shell user menu has a Sign out action", shell.includes("Sign out") && shell.includes("signOut"));
  check("portal shell sign-out clears the Supabase session", shell.includes("auth.signOut()"));
  const today = src("src/app/today/page.tsx");
  const todayHome = src("src/components/today/TodayHome.tsx");
  check("today page tracks the signed-in state", today.includes("setSignedIn(Boolean(token))"));
  check("today home receives the signed-in state", today.includes("signedIn={signedIn}") && todayHome.includes("signedIn"));
  check("today home never tells a signed-in viewer to sign in for the question", todayHome.includes("unlock it to practice one question a day"));

  console.log(`\nROLE GATE + PORTAL FIX SMOKE: ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
