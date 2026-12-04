# Buy page fixes — Dec 4, 2026

Founder approved Dec 4, 2026 ~5:48 AM ("Yes, build the Buy page fixes").
Base HEAD 438fcf66. Four fixes on the /buy page and the purchase routes
behind it, plus the tier-presentation refinements (Dec 4 ~6:00 AM, ~6:05 AM)
and the bundle-picker refinement (Dec 4 ~6:20 AM).

## What changed, per fix

### Fix 1 — The Buy button shows the full total, including speed

- `portal/src/app/buy/BuyForm.tsx` computes the DISPLAY total from the
  same locked tables the server charges from (`priceBundleSelection` /
  `FAMILY_ADJUSTMENT_BUNDLE` / `SINGLE_FORM_TIER_PRICES` /
  `speedOption`, all pure and client-safe): prep price + speed fee.
  The server re-derives everything and is the authority; the display
  must always agree with it, and the fee-calculator smoke asserts the
  parity (Premium bundle + Rush: display $2,998.00 = charged $2,998.00).
- The breakdown sits next to the button (service $2,799.00 + Rush
  $199.00). The Pay-in-3 split display uses the same `splitInvoices`
  the server uses, so the split always sums to the charged total.
- The cart button shows the whole-cart total (prep + speed, speed once
  per service — the same way the storefront route aggregates Prices).

### Fix 2 — Pay in 3: first payment now, other two scheduled on days the client picks

- The buy page has a date picker for instalments 2 and 3 (defaults +30
  / +60 days, min tomorrow). The days must be after today, the second
  after the first, both within a year — validated client-side and
  re-validated server-side (`validateInstallmentDates`, shared).
- The order stores the days on the instalment invoices (`invoices.due_at`)
  and the arrangements (`payment_arrangements.due_date`) via
  `validateIntakeOrder` → `createIntakeOrder`. Both purchase routes
  thread them: `/api/fee-calculator-purchase` and
  `/api/storefront-checkout` (cart meta version 1 gains the optional
  `installmentDueDates`; fulfillment re-validates and passes them on).
- Collection mechanism — **Stripe Subscription Schedule**
  (`portal/src/lib/payIn3Schedule.ts`, same pattern as the monthly 6/12
  stop in `lib/stripeClient.ts applyMonthlyStop`):
  - After `checkout.session.completed`, the webhook (`maybeSchedulePayIn3`)
    saves the card the client paid with (Checkout was told
    `setup_future_usage: "off_session"`) and creates ONE schedule per
    case: two phases, one per remaining instalment, each starting on the
    day the client picked (phase 1 starts at the schedule `start_date` =
    instalment 2's day; phase 1 ends = phase 2 starts = instalment 3's
    day; phase 2 ends 7 days after it bills; `end_behavior: "cancel"`).
  - Each phase bills its instalment once, automatically, to the saved
    card (`collection_method: "charge_automatically"` +
    `default_payment_method`). Each phase's Price is created at schedule
    time from the locked split amounts, with metadata
    `{ case_id, pay_choice: "installments_3", installment }` so
    `invoice.paid` maps back. These runtime Prices are NOT part of the
    132 locked catalog prices (marked `source: "pay_in_3_schedule"`,
    never reused for checkout). Their recurring interval is `"year"` so
    a phase never bills twice — the schedule cancels first.
  - Fallback when no card could be saved: Stripe Payment Links, one per
    remaining instalment, stored on
    `payment_arrangements.stripe_payment_link` and emailed to the client
    with the due dates; the case page shows the links.
  - The hook is idempotent (an existing schedule for the case in Stripe
    is not created twice) and self-gating (a case with no active
    `installments_3` payment_plans row is a silent no-op). It runs in
    the generic checkout branch AND after storefront fulfillment.
  - `invoice.paid`: `recordPayIn3ScheduleInvoicePaid` runs FIRST and
    matches a schedule invoice by Price metadata — marks the case
    invoice paid, the arrangement paid, adds the amount to
    `payment_plans.paid_cents`, and sends the WhatsApp receipt with
    THAT instalment's amount (not the full total). If it does not match,
    the normal `recordInvoicePaid` runs as before.
  - The schedule is shown on the success page (`popup-success`, which no
    longer says instalments "are not charged automatically"), the case
    page (`/api/my-cases` returns `paymentSchedule`; `RealCasesSection`
    renders a "Payment schedule — Pay in 3" block), and the paid
    bundle-selection email (new schedule section, EN/ES/HT).
  - The 50% missed-payment rule stays manual — the wording is kept
    wherever the schedule is shown.
  - PROOF: the storefront smoke (§8, fake Stripe client, no network)
    asserts the schedule payload field by field (start date, end
    behavior, phases, collection method, Price metadata), the
    payment-link fallback, the webhook hook (happy path, self-gate,
    fallback), and the invoice.paid mapping. The FIRST REAL PROOF that
    a schedule collects on the chosen day only comes when a client's
    instalment 2 date arrives — the founder must watch it.

### Fix 3 — Pick services from the cheatsheet on the buy page

- When a bundle is selected, the buy page shows its forms with required
  vs optional marks and the client checks off what they want
  (`FAMILY_BUNDLE_PICKER_FORMS` in `lib/intakeCalculator.ts`).
- Pricing: all 7 forms selected → the locked bundle price
  ($999 / $1,799 / $2,799); any subset → form-by-form at the locked
  single-form prices for the chosen tier (`priceBundleSelection`); never
  an invented combined price. I-130A is $0 (free with I-130); I-693 is
  $0 (the doctor charges separately).
- One case holds the selected forms (`determination.forms` = the subset;
  package title "Family Adjustment Bundle — N of 7 forms"). The bundle
  completion check iterates the bundle's forms and marks unselected ones
  "missing" — honest incompleteness. The paid-only bundle-selection
  email lists ONLY the forms actually bought (stages with none of the
  bought forms are skipped).
- Unchecking a required form is NOT silent: the warning shows, the
  bundle is marked incomplete, and the price switches to the single-form
  prices. The server accepts the subset; it never silently re-adds a
  dropped form.
- EXAMPLE (the brief's): Premium family bundle, Rush, 4 of 7 forms
  selected (I-130, I-485, I-864, I-765) — per-form Premium: I-130 $750
  + I-485 $1,500 + I-864 $250 + I-765 $350 = $2,850; + Rush $199 =
  **$3,049.00 total** (Pay in Full $3,049.00; Pay in 3 = $1,016.34 /
  $1,016.33 / $1,016.33, remainder-first split). The full bundle
  Premium + Rush is $2,998.00 — the subset costs MORE than the full
  bundle. That is the moment the bundle sells itself.
- Tier choice after the bundle (founder, Dec 4 ~6:00 AM): keep all three
  tiers — do NOT go Premium-only. All three shown side by side with who
  does what (Basic: you gather, we guide; Standard: we file, you follow
  our instructions — keeps the Most Popular badge; Premium: we handle
  everything, even an RFE or a missing document). Premium is the
  hero/recommended choice ("Best — we handle everything"). Nothing is
  pre-selected by us; the tier shown is the client's own earlier choice
  from the URL, changeable on this page. Locked tier prices and meanings
  unchanged — presentation only.
- Standard wording (founder, Dec 4 ~6:05 AM): "We file the form for you
  online — but if USCIS sends an RFE or anything else after filing, we
  do NOT handle it. That is what Premium is for." Premium: "We handle
  everything — filing, RFE, even a missing document." Online path only;
  the Standard-on-paper question (who mails the paper package) is still
  open.
- Bundle-picker refinement (founder, Dec 4 ~6:20 AM):
  - Required/primary bundle services are pre-selected
    (`FAMILY_BUNDLE_PRIMARY_FORMS`: I-130, I-485, I-130A, I-864, I-765,
    I-693). I-131 is NOT pre-selected.
  - Travel: the question "Do you want a travel document (I-131)?" —
    Yes adds I-131, No leaves it unselected (and the client does not pay
    for it). I-131 has no checkbox; it appears ONLY through the
    question. Answering Yes completes the bundle and drops the price to
    the locked bundle price (Premium default 6 of 7 = $2,850; all 7 =
    $2,799 — $51 less).
  - Criminal record: the question "Do you have a criminal record or
    criminal history?" — Yes shows plainly that additional fees apply:
    Criminal Disposition (Disposition Retrieval) — Basic $199, Complex
    $599, Deep Search and Archival $1,050 — the locked Stripe add-on
    Prices (`addon_disposition_basic` / `addon_disposition_complex` /
    `addon_disposition_deep`), never invented. The level depends on how
    complex the retrieval is. The fee is ADDITIONAL — it is NOT included
    in the button total and is charged separately from this checkout
    (this checkout charges the bundle/subset + speed only). The answer
    is not persisted on the case yet — see Open items.
  - Medical record / I-693: already included in the family bundle — no
    extra question, no extra fee (the picker note says so).
  - The work permit (I-765) stays a tickable checkbox (optional,
    pre-ticked). The founder named no work-permit question; if she wants
    one, it is a small follow-up — see Open items.

### Fix 4 (small) — Sign-in UX on the Buy button

- Signed out: the buy buttons read "Sign in to buy" and go to
  `/login?returnTo=<this page>` (selection kept in the URL) instead of
  erroring after the tap.
- Signed in as a non-client (preparer/attorney/admin): the honest note
  shows BEFORE the tap ("This checkout is for a client buying a service
  for their own account. Professionals buy nothing here.") and the
  buttons are disabled. The route already 403s — this surfaces it early.
  The role comes from `/api/me`; the buy()/buyCart() guards stay as
  defense-in-depth.

## Files changed

- `portal/src/lib/tierDescriptions.ts` — `TIER_PICKER_LINE` (founder's
  verbatim words) + `TIER_PICKER_HERO_LABEL`.
- `portal/src/lib/intakeCalculator.ts` — `FAMILY_BUNDLE_PICKER_FORMS`,
  `FAMILY_BUNDLE_PRIMARY_FORMS`, `CRIMINAL_DISPOSITION_PRICES`,
  `priceBundleSelection()`, `validateInstallmentDates()`,
  `installmentDueDates` + `bundleSelectedForms` on the order input,
  `isBundleSubset` on the determination, due-date override on
  instalments 2–3 (amounts still from `splitInvoices`).
- `portal/src/lib/feeCalculatorPurchase.ts` — `resolveBuyItemOrder`
  accepts `bundleSelectedForms` (subset → per-form tierSelections).
- `portal/src/lib/popupOnboarding.ts` — `resolvePopupPrices`: Pay in 3
  on a bundle subset returns the bundle tier Price as representative +
  `installmentBaseCents` = subset total; Pay in Full skips $0 prepItems
  (I-130A, I-693) when building Prices.
- `portal/src/lib/payIn3Schedule.ts` — NEW: `payIn3DateToUnix`,
  `createPayIn3Schedule`, `createPayIn3PaymentLinks`,
  `maybeSchedulePayIn3`, `recordPayIn3ScheduleInvoicePaid`.
- `portal/src/lib/checkoutSession.ts` — Pay-in-3 sessions set
  `payment_method_options.card.setup_future_usage: "off_session"` (saves
  the card so the schedule can charge it).
- `portal/src/lib/intakeOrder.ts` — `CreateIntakeOrderInput` gains
  `installmentDueDates` + `bundleSelectedForms`.
- `portal/src/app/api/fee-calculator-purchase/route.ts` — parses both
  new fields, passes them through.
- `portal/src/lib/storefrontCheckout.ts` — `StorefrontCartItem` +
  `bundleSelectedForms`; `StorefrontCartMeta` + `installmentDueDates`;
  `validateStorefrontCart` accepts + carries both; fulfillment passes
  both into `createIntakeOrder` per item.
- `portal/src/app/api/storefront-checkout/route.ts` — parses
  `installmentDueDates`, passes into validation, stores in cartMeta
  (items carry `bundleSelectedForms`).
- `portal/src/app/buy/BuyForm.tsx` — the UI: tier comparison, bundle
  form picker + travel/criminal questions, Fix 1 totals + breakdown +
  Pay-in-3 split, Fix 2 date picker, Fix 4 buttons + professional note.
- `portal/src/app/api/stripe/webhook/route.ts` — `maybeSchedulePayIn3`
  after checkout (generic + storefront branches);
  `recordPayIn3ScheduleInvoicePaid` first in `invoice.paid`.
- `portal/src/lib/bundleSelectionEmail.ts` — `selectedForms` filter +
  `paymentSchedule` section (EN/ES/HT); sender reads the case's forms
  + the arrangements.
- `portal/src/app/onboarding/popup-success/page.tsx` — reads the
  arrangements; shows the schedule instead of "not charged
  automatically".
- `portal/src/app/api/my-cases/route.ts` + `portal/src/lib/caseReadiness.ts`
  + `portal/src/lib/helperAccess.ts` — `paymentSchedule` per case
  (redacted for helpers, like the money).
- `portal/src/components/portal/RealCasesSection.tsx` — "Payment
  schedule — Pay in 3" block.
- `portal/scripts/smoke-fee-calculator-account-purchase.ts` — sections
  13–15 (22 new checks).
- `portal/scripts/smoke-storefront-checkout-v2.ts` — sections 8–9
  (16 new checks; §8 numbering note: the HELD intake-monthly follow-up
  had also planned a "section 8" — if it resumes, its coordinator must
  renumber).

## Verification (Dec 4, 2026, mirror at 438fcf66)

- `tsc --noEmit`: 0 errors.
- Full production build: 0 (Next.js production build, exit 0).
- Fee-calculator smoke: 112/112 (90 original + 22 new).
- Storefront smoke: 48/48 (32 original + 16 new).
- Quotability 32/32 + 9/9; locked prices 132.
- Regressions: founder-routing-static 14/14, master-homepage-static
  21/21, sponsor-qualifier-static 30/30, tier-bundle 57/57,
  dashboard-honesty 47/47, founder-routing-payments 46/46,
  security-auth-fixes 51/51.

## Open items / caveats

1. The schedule's first REAL proof only comes when a client's instalment
   2 date arrives — the founder must watch it. The smoke proves the
   payload and the hook with a fake Stripe client, not a live charge.
2. Pre-existing wart, NOT fixed (out of scope): the WhatsApp
   "payment_received" receipt in the generic checkout branch uses
   `meta.total_cents` (the FULL total) even for a Pay-in-3 first
   payment, so it states the full total as received when only
   Instalment 1 was paid. (The schedule-invoice receipt in
   `invoice.paid` uses the instalment amount correctly.)
3. The criminal-history answer is NOT persisted on the case — the buy
   page asks the question and shows the fee, but nothing records the
   answer for the preparer (unlike `spouseMedicalFlag`). Follow-up if
   the founder wants it recorded: add a flag on the order, like
   `spouseMedicalFlag`.
4. The Criminal Disposition fee is shown but NOT charged in this
   checkout. How it is collected (separate purchase, preparer adds it,
   or a future build) is undecided — the founder has not said.
5. The work permit (I-765) has no question — it stays a tickable
   checkbox. If the founder wants a "Do you want a work permit?"
   question like the travel one, it is a small follow-up.
6. The 48-hour overdue reminder sweep depends on migration 0055, still
   not applied live — payment-link instalments are not chased
   automatically until it runs (founder approval needed).
7. Storefront smoke §8 numbering collision with the HELD
   intake-monthly follow-up — see the note in the smoke header.
8. Vercel Ready check (both projects) + live spot-check: OWED — this
   build was verified locally only; the parent must dispatch the
   browser check. No Vercel dashboard Redeploy clicks were made.

## Out of scope (untouched)

- The HELD intake-monthly/dropdown follow-up (SmartIntakeCalculator
  monthly entries, the dropdown hoist); the popup-onboarding monthly
  entry; migrations 0055/0056.
- The storefront bundle offer card (`p/[slug]/page.tsx`) — the picker
  lives on /buy only in this build.
- The next round (static first impression; professional pricing;
  dashboard single-case flow) — queued separately; the portal parts
  follow once this build lands, to avoid file collisions.
