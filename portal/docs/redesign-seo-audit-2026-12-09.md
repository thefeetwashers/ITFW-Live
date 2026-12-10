# Redesign + SEO + End-to-End Audit — Dec 9, 2026

Status: **BUILT LOCALLY AND VERIFIED. NOT PUSHED.** Per the founder's
Dec 9 pause, the blanket design turnover is not, by itself, approval
to push the menu cleanup / redesign live; an itemised keep / merge /
remove list goes to the founder for per-item approval first. The
Phase 1 removals inside this tree were item-approved on Dec 9 and are
not re-opened by the pause. Working tree:
`~/workspace/.verify-redesign-p1` (base GitHub main a8cbf570).
Combined push set: 87 files (86 + this doc) + 2 deletions that
push-files cannot perform (see Gaps). Pre-redesign static homepage is
preserved at GitHub a8cbf570 `static-site/index.html` (git history).

## What is in the tree

1. **Removals Phase 1** (coordinator 71f8fbc5) — see
   docs/removals-phase1-2026-12-09.md. One client home, one dashboard
   system, Monthly 6/12 out of offers, demo data out of real accounts,
   Teacher role out, tax preparers verified absent, students out of
   the public directory + supervised-only, attorneys/DOJ public.
2. **2026 Changes Check** — the Dec 4 verified set merged in:
   /app/free-tools/2026-changes page + check component + locked data
   lib + hub/SEO/sitemap entries + smokes.
3. **Client frontend redesign (mobile-first)** — portal /app home
   (src/app/page.tsx) and static homepage hero: big readable brand,
   "Tell us your situation. See your price. Start your case.", free
   checks first, bundle + forms plain, our fee vs government fee
   separate, $999/$1,799/$2,799 with you-do/we-do wording, DIY $25 /
   Preparer / Attorney / DOJ + Review $99 / Human Review $199, Pay in
   Full or Pay in 3 only, free 15-min call as an offer (tel/sms/mail),
   7 languages listed. Portal gained a global header/nav in
   layout.tsx (there was none).
4. **Menu cleanup** — static nav is now 12 doors (Home, Start Here,
   Bundles & Prices, Free Checks, Forms & Filing, Track My Case,
   Interview & After, Help & Crisis, Find a Professional, Learn, For
   Professionals, Log In) with the approved merges as sub-entries and
   Trust & Safety + Privacy/Terms in the footer. Removed public pages
   (Ask a Law Student, Law Student Storefront, Clinic Leaderboard,
   I Want to Be a Lawyer, Community, Teacher Dashboard, Clinic Door)
   are unlinked from every nav/footer (HTML sections left in place —
   deleting inside the 1.5 MB single file was the riskier cut).
   VAWA (view-vawa) is byte-identical to before and linked under
   Help & Crisis.
5. **SEO** — static: new title/meta from the SEO pack, canonical,
   Open Graph, JSON-LD ProfessionalService + FAQ (locked facts only).
   The pre-existing static JSON-LD block that contained the street
   address "118 North 9th St, Fort Pierce, FL 34950" was REMOVED —
   the address now appears 0 times in static-site/index.html.
   Portal: layout metadata (title/description/OG/canonical /app),
   seo.ts areaServed = United States, no street address anywhere.
   NEW static-site/robots.txt + sitemap.xml (root URL only — the
   static site is a one-page app with #view anchors; anchors are not
   separate search listings). Portal sitemap includes
   /free-tools/2026-changes (verified in sitemapEntries()).
   SEO pack (meta map EN/ES/HT, JSON-LD, sitemap list, Search
   Console steps) lives at
   ~/workspace/agents/bf4345d0-6702-4fb0-b734-6d592403a6d9/seo-pack/.
6. **Attraction** — every portal free tool (hub, sponsor-income,
   visa-bulletin, scanner, 2026-changes) and the static free-tool
   views (sponsor, packet x-ray, free packet check, news) now end
   with "Pick your bundle, see your price, start today." → buy/bundle.

## Audit gaps FIXED in this tree

- /api/checkout accepted Monthly 6/12 (bundle-monthly Price IDs) —
  now fails closed 400 "Monthly plans are no longer offered. Pay in
  Full or Pay in 3." (lib/checkoutSession.ts; smoke-stripe updated).
  Stripe Monthly Prices untouched; webhook stop for legacy monthly
  subscriptions untouched.
- Real case workspace had NO message thread — UnifiedThread is now
  mounted on the real case (initialMessages [], students read-only),
  same pattern as PreparerDashboard.
- /free-tools/checklists had no non-attorney disclosure — the
  standard SEO_DISCLAIMER is now rendered.
- Portal nav "Forms & Filing" pointed at /forms, which has no index
  route (404) — repointed to /free-tools/filing-guide.
- Static robots.txt/sitemap.xml existed only locally (live 404) —
  created fresh in the tree for the push.
- Six stale smoke suites updated to the approved new truth
  (seo-leadgen → /portal client home + 7 tools; expert-additions →
  /portal; paywall-interview → teacher fails closed; real-cases →
  legal-back-office labels + redirects; tier-bundle → dashboard
  shell; uscis-filing-guides → 7 tools).

## Audit premises CORRECTED (not gaps)

- The 30-day professional trial DOES exist in this codebase
  (lib/trial.ts, trialEmails.ts, trialReminders.ts, vercel.json
  crons, migration 0059 file). An earlier audit mirror was partial.
- Migration 0059 exists as a file (0055/0057/0058/0059 all files
  only, none run live — SQL Editor with founder approval still owed;
  dependent routes fail honestly with 501s / disclosed flags).
- /scanner is the N-400 Eligibility & Savings Scanner, not the
  Packet Health Check; the free Packet Health Check legitimately
  runs on a DIY draft (free, unlocks nothing), so its registry href
  stays /diy. Residual nit: the "Free Packet Health Check" title
  lands on the DIY page — a dedicated free-check landing is a
  future item, not a silent reroute to the wrong tool.

## Gaps still OPEN

- **Pay-in-3 has two collection mechanisms** (founder decision
  needed): the /buy flow auto-charges instalments 2–3 on the
  client-chosen days via a Stripe Subscription Schedule
  (payIn3Schedule.ts); the storefront flow invoices them and its
  copy says "not auto-charged" (storefrontCheckout.ts). Each path's
  copy matches its own mechanism, but a client gets a different
  collection method depending on the door. No money behavior was
  changed in this build.
  RESOLVED (founder, Dec 9, 2026 ~9:58 PM — "Pay in 3 auto-charge
  wins everywhere"): the storefront already rode the SAME
  mechanism (shared createCheckoutSession saves the card
  off_session; the webhook calls maybeSchedulePayIn3 for every
  storefront Pay-in-3 case) — what differed was the COPY, which
  claimed instalments 2–3 were "not auto-charged". All such copy
  is corrected to the auto-charge truth in storefrontCheckout.ts
  (header + paid-email label + instalment label), p/[slug]
  (plan option, schedule summary, comment), the storefront
  success page, and the stale /api/checkout route comment. The
  Payment-Link fallback remains ONLY for a checkout whose card
  truly cannot be saved, and only that fallback message says the
  client pays each instalment by its due date. New smoke:
  scripts/smoke-pay-in-3-autocharge-unified.ts. No price changed;
  no Stripe price deleted or archived; the 50% missed-payment
  rule stays manual.
- **Deletions push-files cannot do**: portal/src/app/teacher-dashboard/page.tsx
  and portal/src/app/api/teacher/students/route.ts are deleted in
  this tree but will remain on GitHub until deleted by another
  mechanism; registration no longer offers the role, so the routes
  are orphaned, not reachable from any nav.
- Public /app landing still links /admin/verifications (pre-existing;
  admin-gated route). Cosmetic.
- 9 smoke suites fail at the PRE-EXISTING baseline too (verified
  against the ≈cb57f8ec tree): smoke-byo-messaging, smoke-diy-extras,
  smoke-founder-routing-admin, smoke-founder-routing-leads,
  smoke-google-connections, smoke-portal-move-to-app,
  smoke-pro-discovery-google, smoke-prof-missing-pieces,
  smoke-sixth-addition. Not regressions of this build.
- Signed-in live spot-checks, the first real payment (founder at
  checkout — LAST, standing order), and Search Console / Bing
  submission (founder-account steps, seo-pack/search-console-steps.md)
  are still owed.

## Verification (this tree)

- npx tsc --noEmit: 0 errors.
- npm run build: success; /free-tools/2026-changes prerendered.
- Smoke suite (exit-code run): 59 of 68 files pass; the 9 failures
  are exactly the pre-existing baseline failures above. Key suites:
  removals 40/40, changes-2026 99/99, seo-leadgen 176/176,
  stripe 33, case-workspace 8/8, real-cases 85, tier-bundle 57,
  paywall-interview 56, expert-additions 21.
- Locked prices: 132 (asserted by multiple suites).
