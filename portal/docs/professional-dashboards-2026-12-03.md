# Powerful Professional Dashboards + Client Linking — Build Report
Dec 3, 2026

Founder direction (Dec 3, ~6:16 PM): "make the dashboard portal
powerful for each professional that link and connected client wit
the profrssional". Built from a long pasted thread from another AI
(Form & Bundle Selector widget, Client Dashboard diagram, client +
4-role staff portal design + Supabase SQL, Storage RLS + Stripe
webhook, create-checkout + 48h overdue nudge, AWS SES staff alerts,
provider_settings + BYO Stripe/email/SMS, provider-settings.html +
multi-tenant platform prompt).

**Every word of the paste was treated as a PROPOSAL to check, not a
direction.** The audit below lists each paste error corrected and
each thing that already existed (reused, not rebuilt).

## Status — three separate facts

- **Built locally: YES.** tsc 0, `npm run build` exit 0, smoke
  104/104, regressions green (see Verification). Scratch copy
  `~/workspace/.verify-professional-dashboards/`.
- **Pushed: NO — HOLD.** The push is sequenced behind the portal
  build going green. That gate CLEARED Dec 3 ~6:27 PM (Vercel
  confirmed the immigration-niptei deployment for a3aea597 Ready,
  popup-success loads 200, popup trigger live). The pushes queued
  ahead of this one (security/auth, dashboard honesty, audio,
  qualifier, four-feature, case-status checker) go first per the
  parent's order; this build's push coordinator re-verifies base
  against the then-current HEAD when its turn comes.
- **Verified live: NO.** Nothing here is live until pushed +
  deployed + verified live. Live-check steps are at the end of
  this report.

## Phase 1 — Audit: paste mapped to the real portal

### Already exists (reused, not rebuilt)

- Role dashboards: /preparer-dashboard (Command Center + Lead
  Sheet + Visa Bulletin & Templates + My Public Profile +
  Communication Hub + Escalation & Handoff), /attorney-dashboard
  (+ SupervisorReviewQueue, G-28 workspace link),
  /student-dashboard (own cases via /api/student +
  StudentSignoffPanel), /doj-dashboard (+ AssignedCasesSection +
  SupervisorReviewQueue), /client-dashboard, /back-office,
  /legal-back-office, /company-back-office.
- Real-case wiring: GET /api/my-cases (scope by role via
  myCasesScope in caseReadiness.ts), AssignedCasesSection mounted
  on preparer / attorney / DOJ / client dashboards, founder
  routing (provider-less leads / intake / bookings / DIY default
  to founder thefeetwashers@gmail.com, slug ernaj; admin =
  nipteiapp@gmail.com). One system: accounts → cases →
  documents / invoices. Client Management + Case Management are
  ONE database — no second system was built.
- provider_settings table EXISTS (migration 0014): key/value per
  provider_key enum, encrypted_key_reference (vault ref ONLY,
  never plaintext), key_last4, config jsonb, status, test_status;
  owner-only RLS. ByoSettings component + /api/byo/* routes +
  test-send.
- BYO Stripe Connect: professional_profiles.stripe_connect_
  account_id + status + onboarded_at (migration 0039);
  /api/stripe/connect/* routes; StripeConnectSettings component.
  Locked money rule (0039 header): the platform NEVER holds
  client money, NEVER takes a cut of professional fees.
- BYO messaging: messaging_provider_connections (migration
  0038), ByoMessagingSettings (Twilio / SMSGate / TextBee /
  WhatsApp), WhatsApp case updates (migration 0048,
  lib/whatsappCaseUpdates.ts).
- invoices table EXISTS (migration 0001): service_fee_cents +
  uscis_fee_cents separated, invoice_status enum (draft / open /
  pending / paid / void / refunded / past_due), stripe_invoice_id,
  stripe_checkout_url, due_at, paid_at. /api/invoices is REAL
  (GET provider list + POST send-by-SES). BillingPipeline +
  InvoiceActions components exist.
- documents table EXISTS (migration 0001): review_status enum
  (uploaded / under_review / accepted / retake_requested),
  retake_note, reviewed_by, reviewed_at, vault_category,
  storage_bucket/path, uploaded_by_role. Upload route POST
  /api/documents/upload writes to the `vault` bucket.
- packet_audit_items EXISTS (migration 0005) + Packet Audit page
  wired to real data (dashboard honesty fix).
- reminder_nudges EXISTS (migration 0005): 48h interval,
  next_due_at / last_sent_at, channel sms/whatsapp, opt-out
  respected (lib/nudges.ts, NUDGE_INTERVAL_HOURS = 48).
- BUNDLES_CHEATSHEET (lib/bundleCheatsheet.ts, pure data): all
  16 bundles with stages / forms / priceNote (locked combined
  price for bundle 1 only) / proofToGather / full document
  checklists. BUNDLE_TEMPLATES in bundles.ts. stripePrices.ts:
  132 locked prices. Bundle completion check
  (bundleCompletion.ts + BundleCompletionCheck). Bundle selection
  email paid-only (bundleSelectionEmail.ts, SES from
  updates@niptei.com, idempotent; manual resend unpaid → 402).
- Student supervisor sign-off (SupervisorReviewQueue,
  StudentSignoffPanel, /api/supervisor-signoff, migrations
  0051/0053); case_student_assignments (migration 0004): a
  student sees only cases a verified attorney/DOJ explicitly
  assigned them; a student can NEVER be the assigned provider
  alone.
- SES platform sender (lib/email.ts, PLATFORM_SENDER_EMAIL
  updates@niptei.com, us-east-1). DashboardEmailComposer,
  UnifiedThread, CaseStatusSync, DailyCommand, RfeTracker,
  DeadlineRadar, RenewalRadarSection, VaultExpirySection,
  /api/cron/deadline-reminders with checkCronAuth.
- I-942 already eliminated in real code
  (bundleCheatsheet.ts, N-400 Part 10 note). I-914 edition
  already "verify the current edition at uscis.gov" in real code.
- Auth pattern (security fixes, copied exactly):
  resolveDiyCaller → {ok, accountId, role}; service-role client
  loads the case row; myCasesScope(role); canNotifyForCase /
  canGeneratePacketForCase in lib/caseAuth.ts (missing case and
  non-participant both → 404 "Case not found"; rate limit
  10/min in notify-stage). /api/me returns {ok, accountId, role,
  verificationStatus} only.

### Demo / stub (fixed, not rebuilt from scratch)

- MissingItemsTracker: local-only example approve/retake buttons
  ("Example data, local only") — the REAL document review had no
  API. Fixed by the new review endpoint + queue below; the
  tracker stays as the labelled template browser.
- /api/reminders: 501 stub with an outdated comment (said Twilio
  + SES not connected; SES IS connected). Rewritten below.
- Attorney dashboard: G-28 drafts "local example state" in
  legal-back-office; "no supervision-assignment API yet" note
  (supervisor-invites now exist — the note is stale; rewiring is
  out of scope for this build).
- RealCasesSection: provider shown without contact (email/phone
  dropped); invoices shown as one combined open total (prep +
  USCIS not separated on the card). Fixed below.
- nudges.ts header comment outdated (said nothing is actually
  sent). Fixed below.
- No /portal/settings directory; no checkout link on /portal
  (payment happens through the existing invoice-send + Stripe
  checkout machinery — invoice rows carry stripe_checkout_url;
  POST /api/invoices sends the invoice by SES).

### Genuinely missing (built in Phase 2)

1. Document review endpoint + real review queue (no API wrote
   documents.review_status / retake_note).
2. Form & Bundle Selector as a real portal page + save endpoint
   (no interactive selector page existed; BUNDLES_CHEATSHEET was
   reference-only).
3. Provider Integrations & Settings dedicated page (ByoSettings +
   StripeConnectSettings + ByoMessagingSettings existed as
   components mounted in back-office pages; no single page).
4. 48h overdue reminder real sender (SES email EN/ES/HT + 50%
   rule + 48h dedup).
5. Client → professional contact (provider email/phone in
   my-cases + render).

### Paste corrections (each verified against the real repo)

1. Parallel tables (profiles / cases / ordered_forms /
   checklist_items / case_deadlines / provider_settings /
   invoices keyed to auth.users) — REJECTED. Real schema is
   accounts-based; all of these already exist in real form.
2. `client-documents` bucket — REJECTED. Real bucket is `vault`
   (private, only bucket).
3. Resend as platform sender — REJECTED. SES is the platform
   sender (founder, Nov 28). Resend remains only a BYO provider
   key option.
4. Twilio as platform SMS — REJECTED. BYO model (TextBee /
   WhatsApp); no Twilio SDK installed; platform returns
   not_implemented honestly.
5. Supabase Edge Functions (Deno) — REJECTED. Platform is
   Next.js API routes.
6. Form I-942 in Bundle 5 — REMOVED (eliminated; reduced fee
   built into N-400 Part 10).
7. Form I-914 "Mandatory Ed. 09/14/26" — CORRECTED to "verify
   the current edition at uscis.gov" (unverified).
8. G-1450 / G-1650 in the orderable single-forms list — REMOVED
   from the orderable list; payment section only.
9. Example placeholder brand in provider-settings.html —
   REMOVED (never existed in the repo; brand comes from the
   professional's profile, fallback "Your practice").
10. "NIPTEI" hard-coded brand on shared components — replaced
    with profile-driven brand. (The smoke caught one of my own
    header comments naming the placeholder — fixed; the rule is
    absolute, even in comments.)
11. Paste's provider_settings (business_name / support_email /
    stripe key columns incl. plaintext API keys) — REJECTED.
    Real 0014 table stores vault references + last4 only, never
    plaintext keys.
12. "USCIS auto-submit via API" — the paste's own note is right:
    no public USCIS submission API; the packet is
    submission-ready (myUSCIS upload folder / print-ready
    lockbox PDF). generate-packet already exists.
13. Stripe "application fee" suggestion — REJECTED. Locked money
    rule: platform never takes a cut of professional fees
    (0039 header).
14. Paste's invoices table (amount_due / due_date / status
    due|paid|overdue) — REJECTED. Real invoices table (0001)
    with service_fee_cents + uscis_fee_cents + invoice_status
    enum already exists.
15. Paste's "profiles" role model (client / preparer / student /
    attorney / doj_rep on auth.users) — REJECTED. Real roles are
    account_role on accounts + professional_profiles
    (preparer / attorney / nonprofit) + law_student via a
    separate flow.

## Phase 2 — What was built

### A. Document review (the real tool, replacing the example buttons)

- `portal/src/lib/documentReview.ts` (NEW, pure): ReviewDecision
  (accepted | retake_requested | under_review);
  validateRetakeNote (retake REQUIRES a non-empty note, max 500
  chars; accept / under-review note optional, max 500);
  canReviewDocument — admin → all; provider + assigned → all;
  law_student + assigned via case_student_assignments →
  under_review ONLY; case's own client → NEVER; anyone else →
  false. reviewStatusLabel helper. Note languages EN/ES/HT.
- `portal/src/app/api/documents/review/route.ts` (NEW): GET
  review queue (documents uploaded / under_review on the
  caller's assigned cases, joined with case forms + client name
  + client preferred language; provider → assigned cases;
  admin → all; student → case_student_assignments rows;
  client → 403) + POST {documentId, decision, retakeNote?,
  noteLanguage?} (Bearer via resolveDiyCaller; missing document
  and non-participant both → 404 "Case not found"; rate limit
  20/min per account; writes review_status / retake_note /
  reviewed_by / reviewed_at). The retake note is written in the
  client's preferred language by default (the queue returns it);
  no language column is stored.
- `portal/src/components/preparer/DocumentReviewQueue.tsx`
  (NEW, client): fetches GET /api/documents/review + role from
  /api/me; lists the queue (case / client / file / category /
  uploaded-at); Accept / Request retake (note + language
  EN/ES/HT, defaults to the client's language) / Mark under
  review; hides Accept/Retake for law_student (under review
  only); honest loading / signed-out / empty / error states;
  refreshes after action.
- Mounted on all four role dashboards: PreparerDashboard
  Command Center tab (immediately before
  <MissingItemsTracker /> — the queue is the real tool, the
  tracker stays as the labelled template browser),
  attorney-dashboard (new "Document review queue" section after
  the case pipeline), doj-dashboard (same), student-dashboard
  (after the Assigned cases section; component is role-aware).

### B. Client–professional link, both directions (one system)

- `portal/src/lib/caseReadiness.ts` (edit): MyCaseSummary.
  provider now {id, fullName, role, email, phone} (nullable).
- `portal/src/app/api/my-cases/route.ts` (edit): the provider
  object now fills email + phone from the accounts row (the
  query already selected them). No DOB / A-Number / SSN /
  passport number is ever selected.
- `portal/src/components/portal/RealCasesSection.tsx` (edit):
  the client card now shows the provider's email + phone, and
  each invoice is listed separately with Prep fee vs USCIS
  government fee (serviceFeeCents vs uscisFeeCents), status,
  due / paid dates — the separated payment centre, never one
  combined number.

### C. Form & Bundle Selector (real portal feature)

- `portal/src/lib/bundleSelector.ts` (NEW, pure): imports
  BUNDLES_CHEATSHEET + LOCKED_STRIPE_PRICES + BUNDLE_TEMPLATES.
  EDITION_ALERTS (verified only): I-864 08/24/26 mandatory
  since Oct 1, 2026; I-131 04/22/26 mandatory from Dec 21,
  2026; I-485 paper only $1,440, mandatory 09/18/26 edition;
  I-693 valid only while its I-485 is pending (rule changed
  June 11, 2025); I-589 1-year filing warning; I-914 "verify
  the current edition at uscis.gov". TIER_MEANINGS (founder
  Dec 3 ~3:15 PM). FAMILY_BUNDLE_ID "family-adjustment";
  familyBundleTierPriceCents via LOCKED_PRICE_BY_KEY
  (bundle_basic / standard / premium = $999 / $1,799 /
  $2,799). selectorBundles() / bundleById(). singleFormOptions()
  derived at runtime from LOCKED_STRIPE_PRICES (one_time +
  formCode; excludes payment forms, G-28, I-942).
  bundleFormCodes returns {required, conditional, optional} of
  ORDERABLE codes only (display-only entries — "Civil
  documents", "Joint evidence", "Waiver evidence", "I-864
  exemption", "I-485 Supplement J", "I-914 Supplement A",
  "N-400 Part 10" — are never saved). priceSummaryForSelection:
  family bundle → locked combined tier price; other bundles →
  per-form locked prices + "Combined bundle price not set —
  needs founder decision" (never summed into a bundle total);
  single mode → sum of individually priced items = cart total
  (null + flag if any form unpriced). validateSelection:
  mode bundle|single; tier basic|standard|premium; formCodes
  non-empty strings, max 40; rejects I-942, G-1450/G-1650,
  and G-28 sent directly (any role); bundle mode — unknown
  bundle rejected, codes must belong to the bundle, required
  codes must all be present; single mode — codes must have a
  locked single-form price; **G-28 is appended server-side ONLY
  when the VERIFIED caller role is attorney or nonprofit**
  (never from the request). Fixed during verification: the $0
  G-28 line no longer counts as "unpriced" and voids an
  attorney's single-form cart total.
- `portal/src/app/api/cases/[id]/bundle-selection/route.ts`
  (NEW): POST {mode, bundleId?, formCodes, tier} (Bearer;
  authorize via canManageCaseForms — new in caseAuth.ts:
  admin, own client, assigned provider, or assigned student;
  validate via bundleSelector with the VERIFIED caller role;
  save cases.forms = formCodes + merge pathfinder_route
  .bundleSelection {mode, bundleId, tier, selectedAt,
  selectedBy}; a case already filed (or past filing) cannot
  have its forms changed — 400; return {ok, caseId, forms,
  bundleId, tier, priceSummary, editionAlerts, paymentNote}.
  No payment taken, no invoice created here — payment happens
  through the existing invoice + Stripe checkout flow.
- `portal/src/components/portal/BundleSelector.tsx` (NEW,
  client) + `portal/src/app/portal/bundles/page.tsx` (NEW):
  loads /api/me (role) + /api/my-cases (caller's cases); case
  picker; mode tabs Bundle (16) / Single; bundle select with
  required (pre-checked, locked) / conditional / optional
  checkboxes; single-form checkboxes with the selected tier's
  locked price; tier radio with founder meanings; G-28 tag
  only when role is attorney/nonprofit ("added by the server
  when you save"); edition alerts for selected forms only;
  payment section (G-1450 card / G-1650 ACH rules, prep vs
  USCIS separated, plans Pay in Full / Pay in 3 / Monthly 6 /
  Monthly 12, 50% rule verbatim); Save → POST
  bundle-selection → price summary. No case → honest "Start
  intake first" with a link to /intake. Header is neutral —
  NO hard-coded brand, NO hard-coded email/phone. Compliance
  footer in EN/ES/HT.
- `portal/src/lib/caseAuth.ts` (edit): added
  canManageCaseForms (same policy shape as
  canGeneratePacketForCase). canReviewDocument stays in
  documentReview.ts — not duplicated.

### D. Provider Integrations & Settings (real portal page)

- `portal/src/app/portal/settings/integrations/page.tsx`
  (NEW, client): professional-only (role from /api/me;
  clients see an honest professional-only note; law students
  are told integrations belong to their supervising
  professional). Sections: (1) Practice identity — from the
  professional profile (company_name, slug, languages) with
  a link to /p/<slug>; brand shown as the professional's
  company_name, fallback "Your practice". (2) Stripe Connect
  — reuses StripeConnectSettings. (3) Email sender — reuses
  ByoSettings (provider_settings incl. aws_ses / resend) +
  note: platform SES with Reply-To = your account email (zero
  DNS). (4) SMS / WhatsApp — reuses ByoMessagingSettings
  (TextBee / WhatsApp BYO; SMSGate paused).
- `portal/src/app/api/me/route.ts` (edit): additive optional
  `profile` field {companyName, slug, languages} read from
  professional_profiles (read-only; absent for clients and
  for professionals with no profile row yet).
- Honest gap recorded on the page itself: the live profile
  EDITOR is still not built (PreparerProfileCard is
  local-only example) — the page says so instead of linking
  to a dead editor. No new write surface was added.

### E. Separated payment centre + 48h overdue reminder

- `portal/src/lib/overdueReminders.ts` (NEW, pure):
  MISSED_PAYMENT_RULE verbatim ("If you miss a payment, 50%
  is added to the total amount."); reminderLanguage (EN/ES/HT,
  EN fallback — reminder copy exists only in those three);
  isInvoiceOverdue (status open/pending/past_due AND due_at
  in the past); isOverdueReminderDue (48h dedup via
  NUDGE_INTERVAL_HOURS); buildOverdueReminder (subject + body
  in EN/ES/HT with the 50% rule, invoice reference, amount,
  due date, provider phone). Invoices have no human
  invoice-number column (migration 0001), so the reminder
  refers to the invoice as INV-<first 8 of the id> plus the
  invoice description.
- `portal/src/app/api/reminders/route.ts` (REWRITE of the 501
  stub): POST {invoiceId} (manual, provider-triggered):
  Bearer; load invoice + case + client; authorize via
  canNotifyForCase (assigned provider / admin — the client
  cannot trigger a reminder for their own invoice);
  overdue check; 48h dedup via
  invoices.last_overdue_reminder_at (migration 0055 — if the
  column is missing, 501 naming migration 0055, the
  established honest-fail pattern); notification_preference
  respected (email|all → send; in_app|sms-only → skip with
  the reason); send via SES (platform sender); message in
  the client's preferred language (EN/ES/HT, EN fallback);
  update last_overdue_reminder_at; return {ok, sent, skipped
  reason}. GET with checkCronAuth (same pattern as
  /api/cron/deadline-reminders): sweep invoices where status
  in (open, pending, past_due) AND due_at < now AND
  (last_overdue_reminder_at IS NULL OR < now−48h); send each;
  return counts. **WhatsApp leg: email is the guaranteed leg.
  No WhatsApp send was added** — the WhatsApp case-updates
  stream already sends stage / document / deadline / payment
  triggers via dispatchWhatsAppCaseUpdate, and wiring a second
  WhatsApp path for invoices would duplicate it. Follow-up:
  route the overdue reminder through that stream's payment
  trigger if the founder wants the text leg too.
- `supabase/migrations/0055_itfw_invoice_overdue_reminder.sql`
  (NEW, FILE ONLY — do NOT apply live from the VM): one
  column `invoices.last_overdue_reminder_at timestamptz` +
  comment. No new table, no RLS change (inherits invoices
  RLS). Migrations run via the browser SQL Editor route with
  founder approval.
- `portal/src/lib/rateLimit.ts` (edit): DOCUMENT_REVIEW_LIMIT,
  BUNDLE_SELECTION_LIMIT, OVERDUE_REMINDER_LIMIT (20/20/10
  per minute per account).
- `portal/src/lib/nudges.ts` (edit): header comment fixed —
  the SES email leg is live in /api/reminders; SMS/WhatsApp
  sending stays on the BYO model.

### Files NOT touched (per the brief)

dailyHome.ts, deadlineReminders.ts, intake/page.tsx, and the
SmartIntakeCalculator orbit — the comprehensive fix agent's
files. The audit proved none of them were required for this
build.

## Phase 3 — Verification (isolated scratch copy)

Scratch copy `~/workspace/.verify-professional-dashboards/`
(rsynced from the local tree, symlinked node_modules; machine
quiet — checked with the `[.]bin/next build` pgrep pattern).
All runs in the copy, never in the live tree:

- **New smoke `smoke-professional-dashboards`: 104/104 PASS.**
  Review matrix (admin / provider / student / client / denied),
  retake-note validation, selector (16 bundles, exclusions,
  I-914 wording, family prices, non-family "not set",
  validateSelection matrix incl. G-28 server-add + attorney
  total not voided), overdue copy in 3 languages + 48h + overdue
  logic, wiring source checks, migration shape, brand checks
  (no NCOGDINC, no hard-coded NIPTEI in any new file), prices
  132, founder exemption intact.
- **tsc --noEmit: exit 0, zero errors.** (First run found 9
  errors in my files — all fixed in the live tree, then
  re-verified: 3× `getSupabase()` possibly-null guards, 2×
  Map/Set iteration → Array.from, 1× canNotifyForCase called
  with 3 args instead of 2, 2× wrong field names in
  BundleSelector (`cents`/`formCode` vs `amountCents`/`code`),
  1× G-28 line voiding the cart total. The smoke also caught a
  NCOGDINC mention in one of my own header comments — fixed.)
- **`npm run build`: exit 0.** Route table includes
  /api/documents/review, /api/cases/[id]/bundle-selection,
  /api/reminders, /portal/bundles (5.21 kB),
  /portal/settings/integrations (5.97 kB).
- **Regressions (same copy):** smoke-dashboard-honesty 47/47,
  smoke-real-cases 88/88, smoke-founder-routing-payments 46/46,
  smoke-security-auth-fixes 51/51, smoke-tier-bundle 57/57.
- Prices still 132; founder exemption intact.

### Dependency closure — what the push coordinator must verify

My code imports three files that are NOT in this build's
changed set; the push coordinator must confirm each against
GitHub HEAD (a3aea597, the green base) with the
GitHub-mirroring method (swap in GitHub versions of every
drifted file + delete local-only files, then tsc) — the same
method that caught the security push's missing
supervisorSignoff module on Dec 3 ~6:33 PM:

- **portal/src/lib/bundleCheatsheet.ts — REQUIRED, in the
  manifest.** Local-only (never synced — absent from the sync
  record entirely); bundleSelector.ts imports
  BUNDLES_CHEATSHEET from it. Without it the portal build
  fails with module-not-found.
- **portal/src/lib/bundles.ts — DIFF-CHECK, not in the
  manifest.** Last synced 62108304 (Nov 28); local mtime Dec 3
  21:34 (after the sync). bundleSelector.ts imports
  BUNDLE_TEMPLATES from it and degrades gracefully when an
  entry is missing (falls back to the form code) — but NOT if
  the export itself is missing. If the GitHub version lacks
  the export, the push coordinator must include the local
  file (or a minimal staged version) — and must stop and
  report if it carries unrelated in-flight work.
- **portal/src/lib/stripePrices.ts — DIFF-CHECK, not in the
  manifest.** Last synced 62108304; local mtime Nov 24 23:43
  (BEFORE the sync) — almost certainly identical to GitHub.
  Verify by blob SHA; include only if it differs.
- **Shared files in this manifest:** caseAuth.ts is local-only
  (created by the security build, never synced) — the manifest
  ships the full local file, which carries the security
  helpers (canNotifyForCase, canGeneratePacketForCase) PLUS my
  canManageCaseForms. If the security push lands first, the
  push coordinator must re-verify base and confirm the diff is
  exactly my addition. rateLimit.ts ships the full local file:
  NOTIFY_STAGE_LIMIT (security) + QUALIFIER_RESULT_LIMIT
  (qualifier build — its consumer is local-only, so the
  constant is inert on GitHub) + my three new limits. The
  security coordinator already noted my three constants as
  in-flight work and staged a security-only rateLimit.ts —
  the reverse now applies: my push must not clobber the
  security constants.
- **Not in this manifest, correctly:** login/route.ts (carries
  both dashboard-honesty Fix 5 and security B8 — sequencing
  is security first, then honesty; this build does not touch
  it), generate-packet/route.ts (blocked on the missing
  supervisorSignoff module — the stay-and-return coordinator's
  problem, not this build's).

## Manifest

`~/workspace/itfw-professional-dashboards-push-manifest.txt`
— 25 paths, NUL-delimited (the machine-readable convention
from the intake-type-fix push). No migration is applied live
by this build; migration 0055 is a file in the manifest for
the SQL Editor route with founder approval.

## Open items / follow-ups (not built, stated plainly)

1. **Live verification (after the push):** /portal/bundles
   loads for a signed-in dummy preparer + a dummy client;
   save a family-bundle selection and confirm cases.forms +
   pathfinder_route.bundleSelection; save a single-form
   selection as an attorney dummy and confirm G-28 is appended;
   document review queue: upload as a dummy client, accept as
   the dummy preparer, request a retake as the dummy preparer
   with an ES note, mark under review as a dummy student;
   /portal/settings/integrations loads for a dummy preparer
   and shows their company name; POST /api/reminders with a
   dummy overdue invoice (after migration 0055 runs live) and
   confirm the SES email arrives in the client's language with
   the 50% rule, and that a second send within 48h is skipped.
2. **WhatsApp leg for overdue reminders** (see §E above) —
   route through the existing WhatsApp case-updates payment
   trigger if the founder wants the text leg.
3. **Live profile editor** — PreparerProfileCard is still
   local-only example; editing company_name / languages /
   slug live is a separate build.
4. **Blur detection on uploads** — offered Dec 3 ~12:23 PM,
   awaiting the founder's word; NOT built here (the review
   queue's retake note covers "blurry" manually).
5. **Migration 0055 must run live** (SQL Editor, founder
   approval) before POST /api/reminders or the cron sweep can
   send anything — until then they return 501 naming 0055.
6. **ES/HT copy** (retake-note UI strings, overdue reminder
   bodies, selector help text) is agent-drafted; native-speaker
   review is still open, as it is for the rest of the portal.
7. **/api/me `profile` field** is additive and read-only; no
   existing caller is affected (the response shape only gains
   a field for professionals with a profile row).
