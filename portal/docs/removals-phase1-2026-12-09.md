# Removals Phase 1 (Dec 9, 2026) — build record

STATUS: BUILT LOCALLY ONLY — NOT PUSHED, NOT DEPLOYED, NOT VERIFIED LIVE.
Working tree: ~/workspace/.verify-redesign-p1 (assembled from the
GitHub-faithful mirrors at HEAD a8cbf570; key files hash-verified
against GitHub before editing — see "Base" below).

## Base

- GitHub main HEAD re-fetched Dec 9, 2026: a8cbf570e2e99602f074ecebb60581b2a7c88327
  (unchanged since Dec 4 — the platform did not move; the 2026
  Changes Check push never landed).
- Live check (text fetch, signed out): /app/free-tools lists the 6
  tools — consistent with a8cbf570.
- Base tree assembled from .verify-prof-trial (77569b12 + trial
  commit cb57f8ec) with the 5 audit-fix files overlaid from
  .verify-audit-fixes-20261204. Hash-verified MATCH against GitHub
  a8cbf570: freeTools.ts, SmartIntakeCalculator.tsx, book/page.tsx,
  smoke-audit-fixes, audit-fixes doc, trial.ts, seo.ts,
  portal/page.tsx, client-dashboard/page.tsx, plus the 5 files of
  the unpushed 2026 set restored and re-verified before this build
  (that set is NOT part of this build).

## What was removed / merged (founder's Dec 9 list, items 1–10)

1. ONE client home: /client-dashboard is now a redirect to /portal.
   The sections that lived only there (EmergencyHelpSection,
   JourneyMap, RenewalRadarSection, paid-tools AccessStatus,
   HelperManagerSection, and the seven DashboardEmbeds summaries)
   were moved into /portal's client branches (ClientHomeExtras).
   All inbound links now point to /portal.
2. ONE dashboard system: new ProfessionalDashboardShell renders the
   shared frame (header, next-step DashboardTop, bundles cheatsheet,
   footer) for the preparer, attorney, DOJ, and student dashboards.
   Role sections are unchanged children; role permissions inside
   them are unchanged. No features were added.
3. Monthly 6 / 12 removed from every offered plan list and every
   user-facing plan string: lib/leads LEAD_PAYMENT_PLANS,
   lib/nextStepEngine PAYMENT_PLANS (fixes the Payment Centre
   buttons), PaymentCentre text, OrderSections labels, BundleSelector
   copy, BillingPipeline, InvoiceActions, LeadLifecycle (labels +
   picker + copy), HowItWorks, company-back-office example picker +
   copy, more-added page + lib fallbacks, journey/lifecycle/
   serviceTiers copy, popup-success dead Monthly branches,
   CheckoutButton plan type, and the bundle-selection email text.
   KEPT on purpose (founder's Dec 4 rule, not overridden by the
   Dec 9 list): the Monthly entries in the LOCKED_PAYMENT_PLANS data
   list (never offered — its only UI consumer filters to the two
   plans; isLockedPaymentPlan still recognises legacy values), the
   Monthly Stripe prices, the API guards that reject Monthly with
   "Monthly payment plans are not offered", and webhook handling.
   Legacy Monthly label strings in order.ts / moreAdded.ts now read
   "Plan on file (closed plan — no longer offered)".
4. Demo/example data inside real accounts: the duplicate
   /back-office page (the old all-roles demo page built on
   EXAMPLE_ORDER / example data) is removed — it is now a redirect
   to /portal; inbound links were repointed (legal-back-office →
   /preparer-dashboard, Stripe Connect return/refresh →
   /preparer-dashboard, portal G-28 link → /legal-back-office).
   Educational teaching examples on public learning pages were NOT
   touched (founder clarification, Dec 9 6:19 PM).
5. Duplicate pages: /client-dashboard (item 1) and /back-office
   (item 4) were the two duplicate-name pages; both are redirects
   now. No other duplicate pair was found in this pass.
6. Tax preparers / non-immigration roles: none exist in
   registration, the directory, or the role lists — verified, nothing
   to remove (asserted in the new smoke).
7. Teacher role removed from Immigration with NIPTEI: register +
   onboarding role lists, RoleForms teacher form, CheckoutSummary
   teacher entry, /api/register-role teacher branches (validation,
   teacher_profiles insert, response), /api/google-profile teacher
   branches, permissions matrix role, types/isolation/paywall/
   loginCodes/googleAuth/diy role unions + landing routes,
   cheatsheets teacher entry, TrialBanner, seo private prefixes,
   finalSweep copy. Deleted routes: /teacher-dashboard and
   /api/teacher/students. KEPT: the student_profiles teacher_name /
   teacher_email DATA columns (a student's named supervisor info)
   and the student supervisor-confirmation flow — supervisors are
   now the verified attorney / DOJ representative.
8. Law students removed from the public directory: verified already
   true in code and now asserted — /professionals role filter admits
   only preparer / attorney / nonprofit, and the /p/[slug] storefront
   profile role type is preparer | attorney | nonprofit only.
9. Law students behind the scenes only: the student dashboard keeps
   its assigned-cases-only list (GET /api/student/cases), supervisor
   section, and supervisor-gated document review — unchanged, now
   rendered through the shared shell.
10. Attorneys and DOJ representatives STAY public and visible:
    directory still lists them; their dashboards keep G-28,
    supervision, EOIR/accreditation sections — unchanged content,
    now in the shared shell.

## VAWA (founder addition, Dec 9 6:19 PM)

The "Domestic Violence — How to Get a Green Card on Your Own (VAWA)"
teaching page lives on the STATIC site (static-site/index.html);
the portal only signposts to it from /app/safety (PUBLIC_VAWA_URL).
Neither was touched. The new smoke asserts both are intact.

## Verification (this tree)

- npx tsc --noEmit: 0 errors.
- npm run build: exit 0, 314 pages. /teacher-dashboard absent from
  the route list; /client-dashboard and /back-office are 174 B
  redirect stubs; all four role dashboards build.
- New smoke-removals-phase1: 40/40.
- Regressions, all passing: professional-trial 42/42, audit-fixes
  9/9, webhook-fix 44/44, professional-dashboards 104/104,
  pay-in-3-new-parts 14/14, storefront-checkout-v2 49/49,
  fee-calculator-account-purchase 114/114, filing-companion 12/12,
  popup-onboarding 35/35, dashboard-honesty 47/47, leads-pipeline
  59/59, role-gate-portal-fix 37/37, dashboard-embedded 6/6.
- Four existing smokes were updated to assert the NEW approved
  behaviour where they encoded removed behaviour (listed in the
  manifest): smoke-seo-leadgen (teacher cheatsheet loop),
  smoke-dashboard-honesty (rollback count 3 → 2),
  smoke-role-gate-portal-fix (preparer redirect target; back-office
  RoleNotice list), smoke-dashboard-embedded (client-home sections
  now asserted on /portal).
- Locked Stripe prices untouched: price map still counts 132
  (asserted in the new smoke).

## Known gaps / not done in this phase

- smoke-seo-leadgen still fails on a PRE-EXISTING assertion at HEAD
  ("hub lists exactly five tools" — FREE_TOOLS has had 6 entries
  since the filing-guide tool landed; the smoke was already stale
  at a8cbf570). Not a regression from this build; the pending 2026
  Changes Check set already carries the corrected count (7). Left
  for that set / the redesign coordinator to land.
- Existing accounts with the legacy "teacher" account_role in the
  database are a DATA matter: no migration was written or run
  (out of scope — no live SQL in this phase). Their login now lands
  on /portal (default route). A founder decision + migration would
  be needed to convert or retire those rows.
- The accounts.account_role enum still contains 'teacher' in the
  database schema (migration territory, not touched).
- Deeper dashboard unification (a single /dashboard route) was NOT
  done: the approved structural step was one shared shell + role
  permissions, which is what shipped here. The four role routes
  remain as URLs so existing links/bookmarks keep working.
- Signed-in live verification is owed after any future push
  (dashboards are signed-in surfaces; nothing here is live).

## Manifest

See ~/workspace/itfw-removals-phase1-push-manifest.txt (changed /
new / deleted paths, NUL path list beside it). NOT pushed.
