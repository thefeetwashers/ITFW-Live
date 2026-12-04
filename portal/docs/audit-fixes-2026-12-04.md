# Audit fixes — C1, C2, C3, B2/C18 + payment-test prep (Dec 4, 2026)

Fixes for the ITFW Live audit (`~/workspace/itfw-live-audit-2026-12-04.md`),
built in a private GitHub-faithful mirror at live main HEAD
`77569b12007cc678cbd0465b4e81fc6af4c79d4c` ("Prof missing pieces").
The local tree `~/workspace/itfw-live` is stale/partial and was NOT used:
every fixed file was taken from GitHub main and confirmed by blob hash
before editing (freeTools.ts `90d63696`, SmartIntakeCalculator.tsx
`c6c0341f`, book/page.tsx `d3ddf34c`, intakeCalculator.ts `7467a8bc`,
seo.ts `7dc43c2f`).

## FIX 1 — Free-tools share link (audit C1, verified live broken)

`portal/src/lib/freeTools.ts` — `shareLinks()` built
`` `${SITE_URL}${path}` `` with `SITE_URL = "https://immigration.niptei.com"`
(no `/app`), so the copied link was `https://immigration.niptei.com/free-tools`
(404). Now: `` `${SITE_URL}${withBase(path)}` `` (`withBase` from
`src/lib/apiPath.ts`, idempotent — a path already starting with `/app` is
left alone). One fix covers ALL FOUR ShareButtons call sites, all of which
route through `shareLinks()`:

- `/free-tools` → `https://immigration.niptei.com/app/free-tools`
- `/free-tools/sponsor-income` → `https://immigration.niptei.com/app/free-tools/sponsor-income`
- `/free-tools/visa-bulletin` → `https://immigration.niptei.com/app/free-tools/visa-bulletin`
- `/scanner` → `https://immigration.niptei.com/app/scanner`

(The local-only `/free-tools/2026-changes` page is NOT on GitHub main and is
NOT in this push — it belongs to the in-flight 2026 coordinator.)

## FIX 2 — Monthly 6/12 out of Smart Guided Intake (audit C3/B6)

`portal/src/components/SmartIntakeCalculator.tsx:425` — the picker now renders
`LOCKED_PAYMENT_PLANS.filter((p) => p.id === "full_upfront" ||
p.id === "installments_3")`: Pay in Full + Pay in 3 only. The missing-step
copy at line 133 now reads "Choose a payment plan — Pay in Full or Pay in 3."
(same component, same fix). `monthly_6` / `monthly_12` stay in
`LOCKED_PAYMENT_PLANS` (`src/lib/intakeCalculator.ts:744-749`) and in the
Stripe-price map — unused, NEVER deleted or archived, per the founder rule.
The older `components/portal/SmartIntakeCalculator.tsx` has no payment-plan
picker at all (no Monthly reference) — nothing to fix there.

Other places that still name Monthly 6/12 — REPORTED, not fixed in this push
(different components / not client offers, per the task scope rule):

- `components/nextstep/PaymentCentre.tsx:208` — payment-arrangement editor
  on dashboards (via CaseCommandPanel) offers all four plans; the save is
  demo-only ("saved locally in this demo only — it is NOT written to
  Supabase yet"). Needs its own fix decision.
- `app/company-back-office/page.tsx:174-175,338` — back-office lead view +
  example-order plan picker (staff-facing, EXAMPLE_ORDER).
- `components/portal/OrderSections.tsx:16` — PLAN_LABEL map for the EXAMPLE
  order summary (label only, not an offer).
- `lib/leads.ts:50-51` (`LEAD_PAYMENT_PLANS`, CSV lead import, staff-facing)
  and `lib/nextStepEngine.ts:756-757` (same list for the PaymentCentre).
- `app/onboarding/popup-success/page.tsx:222-223,295-298` — post-purchase
  display of the plan actually bought (not an offer).
- Backend acceptance stays: `/api/checkout`, `/api/fee-calculator-purchase`,
  `/api/storefront-checkout` (monthly rejected fail-closed with 400 there),
  and the webhook monthly-stop still accept monthly_6/12 values; popup
  onboarding already rejects them with 400. No client UI offers them after
  this fix except the PaymentCentre editor above.
- `static-site/index.html` Monthly lines (audit B7) are out of scope for
  this portal push; live status of those lines is still unconfirmed.

## FIX 3 — /book?slug= alias (audit C2)

`portal/src/app/book/page.tsx` — `providerSlug` is now
`searchParams.get("provider")?.trim() || searchParams.get("slug")?.trim() ||
null`: `?slug=ernaj` books Erna; `?provider=` still wins when both are given;
no slug still falls through to the founder default, and the API still 400s
on an unknown slug instead of silently falling back. Header comment updated.

## FIX 4 — Filing Companion target (audit B2/C18): ALREADY EXISTS, nothing built

`portal/src/app/portal/filing-companion/page.tsx` EXISTS on GitHub main
(pushed Dec 4, 2026 in commit `2bdb0761`, blob `e6b048e9`; read-back 6/6 in
that push). It renders a per-case guided walkthrough
(`?caseId=<id>`, caller-gated by `/api/filing-companion`):
FilingCompanionPanel (one form's walkthrough, per-step tick-off) from the
existing components (`src/components/filing-companion/FilingCompanionPanel.tsx`,
`src/lib/filingCompanion.ts`, `src/lib/filingCompanion.ts` filing-method data
as it exists in the repo). The case-card links added in push `6b41b22b`
(`RealCasesSection.tsx`, `PreparerDashboard.tsx`) point to
`/portal/filing-companion?caseId=<id>` via `appPath` — the target exists, so
the links land somewhere. NO page was built in this push.

STILL OWED (not fixed here — needs the founder's word on locked data):
the I-485 / I-751 "paper only" vs USCIS "online OR by mail" conflict
(audit C5): `filingCompanion.ts` / `bundleCheatsheet.ts` / `bundles.ts` say
paper-only; uscis.gov says online or by mail. The companion data is shipped
as-is in the repo; do not "fix" it without the founder deciding the locked
wording.

## §5 — Payment test: first real $25 DIY payment (PREPARE ONLY, no charge)

No card was entered, no Checkout Session was created, nothing was charged.
All evidence is code-level, from the GitHub-faithful mirror at 77569b12.

### What is READY (file:line evidence)

- Locked price: `portal/src/lib/stripePrices.ts:181` —
  `diy_form`, `price_1UfS5APfd9SRUcvh47Ks9Lw0`, 2500 cents ($25), `one_time`.
  Locked map still 132 prices.
- Entry point (NOT /app/buy — see below): `portal/src/app/diy/page.tsx:35-36`
  takes `?caseId=<uuid>&form=<CODE>` and renders `DiyGuidedFlow`.
  `portal/src/components/diy/DiyGuidedFlow.tsx:1157` renders a
  `CheckoutButton` with `priceId={single.priceId}` (the $25 DIY price),
  `plan="full"`, `accountId`, `caseId`, `formCode` ("Pay $25.00 — unlock
  Form <CODE>"). The $99 DIY Bundle button is at :1177.
- `portal/src/components/CheckoutButton.tsx:46` POSTs to `/api/checkout`
  with `{ priceId, plan, email, accountId, caseId, formCode }`.
- `portal/src/app/api/checkout/route.ts` delegates to
  `createCheckoutSession()` in `portal/src/lib/checkoutSession.ts`, which
  rejects unknown Price IDs with 400 (locked map only), refuses a second
  charge for an already-paid DIY unlock with 409 (`checkoutSession.ts:323`),
  and defaults `success_url` to `/portal?checkout=success&session_id=…`
  and `cancel_url` to `/portal?checkout=cancelled` (`:413-416`).
  Session creation was proven live Nov 30 (real LIVE $25 DIY session, no
  card, no charge).
- Webhook: `portal/src/app/api/stripe/webhook/route.ts:129-132` verifies the
  Stripe signature (`constructEvent`; 400 without one, 501 when
  `STRIPE_WEBHOOK_SECRET` is unset). `checkout.session.completed` (generic
  path, :302) calls `recordCheckoutCompleted()` in
  `portal/src/lib/webhookRecords.ts`, which inserts an `invoices` row
  (status `paid`, `form_code` set, :288) AND a `diy_unlocks` row (status
  `paid`, :~430), idempotent on the paid description + Stripe session id.
  The bundle-selection email and WhatsApp payment receipt fire best-effort
  on the same path (never fail the webhook).
- M1/M2 code exists and is wired — but ONLY on the invoice-first rail (see
  blocker): `portal/src/lib/invoiceEmails.ts:56` (`sendInvoiceEmailWithLink`,
  M1) and `:157` (`sendInvoicePaidEmail`, M2); M1/M2 copy in
  `portal/src/lib/emailCopy.ts:88` (M1) and `:173` (M2), EN/ES/HT;
  idempotent via `notification_logs`.

### BLOCKER — M1 and M2 do NOT fire on the DIY $25 path

- M1 is sent ONLY from `POST /api/invoices`
  (`portal/src/app/api/invoices/route.ts:124`) at invoice creation. The
  webhook's generic DIY path inserts the invoice row directly
  (`webhookRecords.ts:288`) and never calls `sendInvoiceEmailWithLink`.
- M2 is gated on `recorded.markedInvoicePaid && recorded.invoiceId`
  (`webhook/route.ts:402`). That is true ONLY for rail-(a) invoice-first
  sessions (`POST /api/invoices/[id]/checkout`, which puts `invoice_id` in
  the session metadata). A DIY `/api/checkout` session carries no
  `invoice_id`, so `markedInvoicePaid` stays false and NO M2 is sent.
- "Case marked paid": no `cases`-row update exists in the webhook path.
  Paid state is recorded as the `invoices` row (paid) + the `diy_unlocks`
  row (paid); the DIY unlock check (`src/lib/diy.ts`) reads those rows.
  The observable proof of the payment is the unlock, not a case-status flip.
- CONSEQUENCE: if the founder pays the $25 DIY as specified, she will get
  the Stripe receipt and the DIY form will unlock, but she will NOT receive
  the M1 invoice email or the M2 paid-confirmation email. Do NOT claim the
  M1→M2 chain works for DIY until one of these is built (not in this push):
  send M1 from the webhook after the generic invoice insert, and set
  `markedInvoicePaid` for the generic insert so M2 fires — or route DIY
  through an invoice-first flow.
- ALSO NOTE: `/app/buy` does NOT sell DIY $25. `portal/src/app/buy/page.tsx:118-119`
  says DIY/Review/Human Review are "Paid from your case page after your case
  is created — it is not part of this checkout." The test must start at
  `/app/diy?caseId=…&form=…`, not at `/app/buy`. A real case must exist first
  (signed in, case created via intake/popup onboarding), and the $25 unlocks
  ONE form (`?form=I-485` etc.; `DIY_FORM_CODES` = all registry form codes).

### Founder steps for the first real $25 DIY payment (she sits at checkout)

1. Sign in at https://immigration.niptei.com/app/login with the client
   account that owns a real case. Note the case id (UUID, from the case page
   URL or the portal).
2. Open https://immigration.niptei.com/app/diy?caseId=<CASE-UUID>&form=I-485
   (any DIY form code works; I-485 is the example).
3. Scroll to the locked DIY box ("DIY — $25.00 — unlocks Form I-485 for this
   case") and click "Pay $25.00 — unlock Form I-485".
4. On Stripe Checkout, pay $25 with a real card. (This is a REAL $25 charge
   on the LIVE Stripe account acct_1UVh7DPfd9SRUcvh — it is not a test-mode
   payment. Do not use a test card; it will fail.)
5. After payment, Stripe returns to
   https://immigration.niptei.com/app/portal?checkout=success&session_id=…
6. Watch for, in this order: (a) the Stripe success page and the $25 charge
   in the Stripe Dashboard; (b) back on the DIY page, press "I've paid —
   check again" — the form must show UNLOCKED (print/save/email available);
   (c) in Supabase, `invoices` has a new row for the case (status `paid`,
   `form_code` I-485) and `diy_unlocks` has a row (status `paid`); (d) the
   bundle-selection email arrives; (e) EXPECT NO M1 invoice email and NO M2
   paid-confirmation email — that is the known blocker above, not a surprise.
   A second click on the same Pay button must refuse with 409 "Already paid"
   instead of charging again.
7. If the checkout button shows "Stripe checkout not connected yet —
   STRIPE_SECRET_KEY is not set", STOP: the Vercel env var is missing and
   nothing can be charged until it is set (cannot be verified from code).

### Not verified by this build (needs the parent/browser)

- Vercel Ready on the new commit (both projects) — NOT verifiable here.
- Live checks: copied `/app/free-tools` link loads; `/book?slug=ernaj`
  books Erna (and `?provider=ernaj` still works); intake picker shows
  exactly two plans; Filing Companion link lands signed-in;
  `/app/diy?caseId=…&form=I-485` shows the $25 button; the $25 payment
  itself (founder steps above).
- Stripe webhook endpoint + `STRIPE_WEBHOOK_SECRET` presence in Vercel
  cannot be verified from code (last known: webhooks
  `we_1UfTffPfd9SRUcvh0XHcaGKr` → immigration.niptei.com/app/api/stripe/webhook
  and `we_1UgW98Pfd9SRUcvhD33ITkiT` → immigration-niptei.vercel.app/...).

## Verification (mirror at 77569b12)

- tsc: 0 errors (`./node_modules/.bin/tsc --noEmit`, Dec 4, 2026).
- Production build: exit 0 (`npm run build`); `/portal/filing-companion`,
  `/book`, `/free-tools`, `/diy` all in the build output.
- New smoke `portal/scripts/smoke-audit-fixes-2026-12-04.ts`: 9/9.
- Regressions: filing-companion 12/12, webhook-fix 44/44,
  storefront-checkout-v2 49/49, fee-calculator-account-purchase 114/114,
  pay-in-3-new-parts 14/14.
- Locked Stripe price map: 132 (unchanged).
- Push: NOT PUSHED — GitHub MCP returned HTTP 429 (too many requests) while
  fetching the last payment-chain files, and a 429 is a hard stop for that
  provider in this task, so no push was attempted. The push set is fully
  verified in the mirror and the NUL-delimited paths file is ready at
  `~/workspace/itfw-audit-fixes-2026-12-04-push-manifest-paths.nul`
  (5 paths, mirror `~/workspace/.verify-audit-fixes-20261204`). Before the
  push, re-fetch GitHub HEAD: if it moved past 77569b12, merge from the new
  HEAD first (never overwrite a landed change); if any of these 5 files was
  changed by another push, STOP on that file and report the conflict.
  The sync record was NOT updated (it advances only on a confirmed push).
- NOT touched: migrations 0055/0057/0058, Stripe prices, Facebook/Instagram/
  TikTok, any other app, GovWin Stripe acct_1UYhRHPZebjmuzoH. No video
  posted or uploaded. No live browser verification done.
