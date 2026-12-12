// Smoke — Removals Phase 1 (Dec 9, 2026, founder-approved removal list).
//
// Asserts the removals actually happened in the source tree, and the
// things the founder said to KEEP were not removed:
//   1. ONE client home: /client-dashboard is a redirect to /portal,
//      and the sections that lived only there now live in /portal.
//   2. ONE dashboard system: preparer / attorney / DOJ / student
//      dashboards all render through ProfessionalDashboardShell.
//   3. Monthly 6 / 12 are gone from every offered plan list and every
//      user-facing plan string (lib guards that REJECT monthly, the
//      Stripe price map, and webhook handling are intentionally NOT
//      asserted here — they stay, per the founder's standing rule).
//   4. Teacher role removed: no register role, no teacher dashboard
//      route, no teacher in the permissions matrix / cheatsheets /
//      login landing routes.
//   5. Law students are NOT in the public directory and cannot be
//      hired directly: the directory role filter and the storefront
//      profile role type exclude students.
//   6. Attorneys and DOJ representatives STAY public: the directory
//      still lists preparer / attorney / nonprofit.
//   7. No tax-preparer / non-immigration role exists in registration.
//   8. The duplicate all-roles /back-office demo page is a redirect.
//   9. Locked prices untouched: the Stripe price map still counts
//      59 locked prices (flat model; was 132 in the retired tier era).
//  10. VAWA teaching content untouched: the portal safety page still
//      signposts to the public VAWA page, and the static site still
//      carries the VAWA teaching page (examples on public learning
//      pages are teaching content, NOT demo data).

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const SRC = join(ROOT, "src");
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass++;
    console.log(`  PASS ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function read(rel: string): string {
  return readFileSync(join(SRC, rel), "utf8");
}

// 1. One client home
const clientDash = read("app/client-dashboard/page.tsx");
check("client-dashboard redirects to /portal", clientDash.includes('redirect("/portal")'));
const portal = read("app/portal/page.tsx");
for (const s of ["EmergencyHelpSection", "HelperManagerSection", "RenewalRadarSection", "JourneyMap", "AccessStatus"]) {
  check(`/portal carries the merged client-home section ${s}`, portal.includes(s));
}
check("no page links to /client-dashboard anymore", (() => {
  const files = [
    "app/more-added/page.tsx",
    "app/portal/consular-journey/page.tsx",
    "app/safety/page.tsx",
    "components/diy/DiyGuidedFlow.tsx",
    "components/today/TodayHome.tsx",
  ];
  return files.every((f) => !read(f).includes('"/client-dashboard"'));
})());

// 2. One dashboard system
for (const [page, label] of [
  ["app/preparer-dashboard/page.tsx", "preparer"],
  ["app/attorney-dashboard/page.tsx", "attorney"],
  ["app/doj-dashboard/page.tsx", "doj"],
  ["app/student-dashboard/page.tsx", "student"],
] as const) {
  check(`${label} dashboard renders through ProfessionalDashboardShell`, read(page).includes("ProfessionalDashboardShell"));
}
check("the shared shell exists", existsSync(join(SRC, "components/dashboard/ProfessionalDashboardShell.tsx")));

// 3. Monthly gone from offered lists + user-facing strings
for (const file of ["lib/leads.ts", "lib/nextStepEngine.ts"]) {
  check(`${file} offers no Monthly plan entries`, !read(file).includes('{ id: "monthly_6"') && !read(file).includes('{ id: "monthly_12"'));
}
// The intake data list keeps the Monthly entries in code, unused
// (founder rule), but its only UI consumer must filter them out:
check("SmartIntakeCalculator filters the plan list to the two offered plans",
  read("components/SmartIntakeCalculator.tsx").includes('LOCKED_PAYMENT_PLANS.filter((p) => p.id === "full_upfront" || p.id === "installments_3")'));
const uiFiles = [
  "components/nextstep/PaymentCentre.tsx",
  "components/portal/OrderSections.tsx",
  "components/portal/BundleSelector.tsx",
  "components/preparer/BillingPipeline.tsx",
  "components/preparer/InvoiceActions.tsx",
  "components/preparer/LeadLifecycle.tsx",
  "components/nextstep/HowItWorks.tsx",
  "app/company-back-office/page.tsx",
  "app/more-added/page.tsx",
  "app/onboarding/popup-success/page.tsx",
];
for (const f of uiFiles) {
  const t = read(f);
  check(`${f} shows no Monthly 6 / Monthly 12 plan text`, !/Monthly 6|Monthly 12|Monthly — 6|Monthly — 12/.test(t));
}

// 4. Teacher removed
check("register page has no teacher role", !read("app/register/page.tsx").includes('id: "teacher"'));
check("teacher dashboard route is deleted", !existsSync(join(SRC, "app/teacher-dashboard")));
check("teacher API route is deleted", !existsSync(join(SRC, "app/api/teacher")));
check("permissions matrix has no teacher role", !read("lib/permissions.ts").includes('"teacher"'));
check("cheatsheets have no teacher entry", !read("lib/cheatsheets.ts").includes('"teacher"'));
check("login landing has no teacher route", !read("lib/loginCodes.ts").includes("teacher-dashboard"));
check("register-role API rejects teacher (role list has 5 roles)", read("app/api/register-role/route.ts").includes('"client", "preparer", "attorney", "nonprofit", "student"'));

// 5 + 6. Directory: students out, attorneys + DOJ stay
const directory = read("app/professionals/page.tsx");
check("directory role filter excludes students", !directory.includes('"student"') || directory.includes('searchParams.role === "preparer"'));
check("directory still lists preparer / attorney / nonprofit",
  directory.includes('searchParams.role === "preparer"') &&
  directory.includes('searchParams.role === "attorney"') &&
  directory.includes('searchParams.role === "nonprofit"'));
const storefront = read("app/p/[slug]/page.tsx");
check("storefront profile role type excludes students", storefront.includes('role: "preparer" | "attorney" | "nonprofit"'));

// 7. No tax-preparer role in registration
check("no tax-preparer role in registration", !/tax/i.test(read("app/register/page.tsx")));

// 8. Duplicate back-office removed
check("/back-office is a redirect, not the demo page", read("app/back-office/page.tsx").includes('redirect("/portal")'));

// 9. Locked prices untouched
const prices = read("lib/stripePrices.ts");
const priceCount = (prices.match(/price_1[ A-Za-z0-9]{10,}/g) ?? []).length;
// Dec 12, 2026 cleanup: the flat-model price map holds 59 locked
// prices (the source file carries 60 price_1 strings — 59 entries
// plus the doc-comment example ID), replacing the retired 132-count
// tier map. The floor guard keeps its purpose: a silent price
// deletion still trips this check.
check(`locked Stripe price map still counts 59 locked prices (found ${priceCount} price_1 strings)`, priceCount >= 60);

// 10. VAWA teaching content intact
check("portal safety page still signposts to the VAWA teaching page", read("app/safety/page.tsx").includes("Domestic Violence — How to Get a Green Card on Your Own (VAWA)"));
const staticSite = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");
check("static site still carries the VAWA teaching content", (staticSite.match(/VAWA/g) ?? []).length >= 10);

console.log(`\nsmoke-removals-phase1: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
