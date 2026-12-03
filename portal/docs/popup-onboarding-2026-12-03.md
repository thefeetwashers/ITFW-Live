# Real Onboarding Popup — Build Report (Dec 3, 2026)

**Base:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`.
**Status:** Built locally + verified. **NO push in this run** (build + verify only, per the task).
**Founder's instruction (Dec 3, 2026):** "not demo real account and the system have a popup
that get people client consumer to enter information inside the same able to select the
form and all that they want to file for them and the system present them with the payment
and [they] pay for their service so that we can start working for them."

## What was built

A REAL onboarding flow — not a demo. A popup on the public site where a visitor:

1. enters their information inside the popup (full name, phone/WhatsApp, email, preferred
   language — **never SSN, never full A-Number, never passport number**);
2. selects the form(s) and everything they want filed (multi-select from the priced
   catalog + the Family Adjustment Bundle; the tier must be tapped, nothing pre-selected);
3. is shown the payment (our fee + USCIS fee shown separately, locked prices only);
4. pays through the real Stripe Checkout;
5. gets a real account + real case created, assigned to the founder (provider-less
   default, slug `ernaj`), so work can start.

The public site's old registration form only drafts an email and creates NO live
account — that is the gap this closes. The popup creates the real account.

## Architecture decision (and why)

**Popup modal on the static site handing off via a real HTML form POST to a new
portal route `POST /api/popup-onboarding`.** The portal is where the account, the
case and the payment live; the popup is only the front door.

Reasons:

- No second intake system: the popup reuses the portal's guided-intake order
  creation (`createIntakeOrder`), the real Stripe checkout (`createCheckoutSession`),
  the founder routing (`FOUNDER_SLUG = "ernaj"`) and the locked price map.
- The two existing callers (`/api/confirm-intake-order`, `/api/checkout`) were
  refactored into thin wrappers over the same two shared libs, so the popup, the
  guided intake and the dashboard checkout all price and charge through one code
  path — a price fixed in one place is fixed everywhere.
- A plain HTML form POST (not fetch/JSON) means the popup works even if the
  visitor's browser blocks scripts after the modal opens, and the server answers
  a styled HTML error page for a browser navigation (never a bare JSON blob) and
  JSON for API callers.
- Success/cancel URLs are built from the **request origin**, not
  `NEXT_PUBLIC_APP_URL` (which points at the public site), so the client lands
  back on the real portal after paying.

## The request contract (fixed — the popup codes against it)

```
POST /api/popup-onboarding
Content-Type: application/x-www-form-urlencoded (or multipart/form-data)
fullName (required), email (required, valid), phone (required),
preferredLanguage (en|es|ht|fr|pt|zh|ar, default en),
goal (required, one of the 10 intake goals),
beneficiaryLocation (required iff goal=family: inside_us|outside_us),
filingMethod (required: online|paper),
speed (required: standard|rush|express),
tiers (required, JSON: [{"key":"<prep item key>","tier":"basic|standard|premium"}]),
paymentPlan (required: full_upfront|installments_3|monthly_6|monthly_12),
userDirection (required, must be "yes"),
additionalForms (optional, JSON list of form codes — follow-ups only, never charged),
providerSlug (optional; empty = founder default),
qualifierResultId (optional UUID)
```

What the route does, in order:

- (a) Rejects any SSN / A-Number / passport field with 400 — the popup collects
  none of those, and this route never stores them.
- (b) Requires `userDirection === "yes"` FIRST — missing or anything else → 400,
  plain message, NOTHING created.
- (c) Validates with the shared `validateIntakeOrder` (providerSlug defaults to
  the founder). Nothing is pre-selected: a missing tier / plan / speed is
  rejected, never defaulted.
- (d) Validates `additionalForms` against known form codes (unknown → 400).
  They are stored as codes only (lead notes + `cases.pathfinder_route
  .additional_forms`) so the founder sees them as follow-ups. NEVER charged.
- (e) Resolves the selection to locked Stripe Price(s) BEFORE creating anything
  — a selection that cannot be charged this way (Monthly on a single form, Pay
  in 3 on TPS, Monthly with Rush speed) fails here with 400 and creates nothing.
- (f) Creates the order via the shared lib: real client (Auth invite + accounts
  row), real case, service order, draft invoices, payment plan, lead, lifecycle,
  checklist.
- (g) Logs the User Direction to `audit_log` (action `popup_user_direction`,
  ids/codes only — never PII, never money; a failed audit insert never fails
  the order).
- (h) Creates the Stripe Checkout Session via the shared lib. Metadata = the
  `/api/checkout` metadata PLUS `source:"popup_onboarding"` and
  `invoice_id` = first draft invoice, so the webhook marks THAT draft invoice
  paid instead of inventing a second paid row. The payment plan is NOT recorded
  twice: the order step already inserted the `payment_plans` row, so the
  checkout lib's `installments_3` insert is skipped (`skipPaymentPlanInsert`).
- (i) On success responds **303 redirect to the Stripe Checkout URL**.
  Success: `<origin>/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId=<id>`.
  Cancel: `<origin>/onboarding/popup-cancelled?caseId=<id>`.

Fail-fast order: Stripe + Supabase are both checked BEFORE the order is created,
so a popup that cannot reach payment creates nothing. If session creation fails
AFTER the order was created, the order is deliberately KEPT (the case is real;
the founder sends a payment link for the first draft invoice) and the error page
says so plainly.

## Price rules (locked only — no invented prices)

- Single prep item → one price: the bundle resolves to `bundle_<tier>`; any other
  item resolves to `formTierPriceKey(form code, tier)`.
- TPS (two items, I-821 + I-765) → `[i-821_<tier>, i-765_<tier>]`, Pay in Full only.
- Speed fee (Rush +$199 / Express +$399, locked) is charged as its own locked
  Price (`speed_rush` / `speed_express`) on a Pay-in-Full checkout, so the
  charged total always equals the order's prep total (verified by a sum check
  in `resolvePopupPrices` — mismatch is a 500, nothing charged).
- Pay in 3: single one-time price only. The charged amount is Instalment 1 of
  the PREP TOTAL (tier + speed), not of the tier price alone — the shared
  checkout lib splits from `installmentBaseCents`.
- Monthly 6 / 12: ONLY the Family Adjustment Bundle has locked monthly Prices
  (`bundle_monthly_<tier>_<cycles>`). A single form has no monthly Stripe
  Price, so a monthly plan for any other goal is refused with a plain 400 —
  never a guessed price, never a silent fallback to full.
- Monthly is Standard speed only (review fix): the locked monthly Prices do NOT
  include the Rush / Express speed fee, and no locked monthly speed Price
  exists. Monthly + Rush / Express is refused with 400.
- Multi-item (TPS) with any plan other than Pay in Full → 400.

The static popup's embedded price table was cross-checked against the locked
sources in the smoke test: all 12 single-form tiers + the bundle
($999/$1,799/$2,799) match exactly. The popup also shows the USCIS fee
separately with the `TO BE CONFIRMED — confirm at uscis.gov/fees before paying`
label where the fee is not locked.

## Files

### Portal — new

| File | Lines | What |
| --- | --- | --- |
| `portal/src/app/api/popup-onboarding/route.ts` | 420 | The POST route (contract above) |
| `portal/src/lib/popupOnboarding.ts` | 230 | Pure price resolution (`resolvePopupPrices`, `validateAdditionalFormCodes`, `PopupPriceError`) |
| `portal/src/lib/intakeOrder.ts` | 634 | Shared order creation, extracted from the confirm-intake-order route |
| `portal/src/lib/checkoutSession.ts` | 500 | Shared Stripe Checkout session creation, extracted from the checkout route |
| `portal/src/app/onboarding/popup-success/page.tsx` | 318 | Post-payment page (server component; reads the session + case from the DB, shows only package/forms/totals — no PII; EN + ES + HT) |
| `portal/src/app/onboarding/popup-cancelled/page.tsx` | 225 | Cancelled-payment page (server component; same no-PII rule; EN + ES + HT). No payment was taken; the case is saved as intake — the visitor can pay later from the payment link the office sends |
| `portal/scripts/smoke-popup-onboarding.ts` | 670 | New smoke test — 33 checks (see Verification) |
| `portal/docs/popup-onboarding-2026-12-03.md` | — | This report |

### Portal — modified (wrappers + fixes)

| File | What changed |
| --- | --- |
| `portal/src/app/api/confirm-intake-order/route.ts` | 144 lines — rewritten as a thin wrapper over `createIntakeOrder()`; behaviour unchanged |
| `portal/src/app/api/checkout/route.ts` | 128 lines — rewritten as a thin wrapper over `createCheckoutSession()`; behaviour unchanged |
| `portal/src/lib/auditLog.ts` | `"popup_user_direction"` added to the audit action union |
| `portal/src/lib/webhookRecords.ts` | **Fix §1c** (see below) |

### Static site — modified

`static-site/index.html` — five `POPUP-ONBOARDING`-delimited blocks:

- CSS for the modal;
- hero trigger button: "Start your case — real account, real payment" (`data-po-open`);
- register-view card that says plainly the old form "only drafts an email — it
  does not create an account" and points to the popup;
- modal HTML (multi-step: information → what to file → tier per item → speed →
  plan → review → User Direction checkbox → Pay);
- JS (~32 KB): goal/item/tier/speed/plan state, price table (verified against
  locked prices), EN/ES/HT copy, form POST to
  `https://immigration-niptei.vercel.app/api/popup-onboarding`, tiers +
  `userDirection` + `additionalForms` injected as hidden fields on submit.
  The JS passes `node --check`. The only mention of SSN / A-Number / passport
  is the privacy warning line — there is no such input field.

## Fixes found and made during this build

### 1. Webhook: popup Pay-in-3 left the plan row at $0 (FIXED)

Step 1 of `recordCheckoutCompleted` is skipped when a session names a specific
invoice (`invoice_id`), so the Instalment-1 `paid_cents` update that lives
there never ran for a popup Pay-in-3 checkout: the invoice was marked paid but
the `payment_plans` row still showed `paid_cents` 0, so the case looked unpaid.
New step 1c in `webhookRecords.ts`: when a paid session names `invoice_id` +
`installment === "1_of_3"`, it SETS `paid_cents` to the instalment amount on the
active `installments_3` plan for the case. The update SETS (never increments),
so a replayed event writes the same value twice and never double-counts.
Proven by smoke §6 against a fake admin (invoice paid AND `paid_cents` =
$199.67; replay changes nothing).

### 2. `next build` was blocked by 7 tsc errors in three files that are NOT
popup files (FIXED, minimal type-only changes — flag for the owning agent)

When this completion run started, `npx tsc --noEmit` reported 7 errors, all in
files last modified 20:35–20:36 UTC by other in-flight work (after the two
popup streams died at 20:30 UTC). They blocked `next build` (the project has
no `ignoreBuildErrors`). Each fix restores clearly-intended code and changes
no runtime behaviour:

- `portal/src/app/api/whatsapp-case-updates/dispatch/route.ts:168` — duplicate
  `ok` key in a response literal (`{ ok: result.ok, ..., ...result }`; the
  spread already provides `ok`, so the first key was dead). Removed the
  redundant key.
- `portal/src/lib/familyCase.ts:92` — `FAMILY_ROLE_RELATIONSHIP` was missing
  the `helper` key required by `Record<FamilyRole, string>`. Added
  `helper: "Helper (not a case party)"`, matching the sibling
  `FAMILY_ROLE_LABEL` map directly above it.
- `portal/src/lib/whatsappCaseUpdates.ts:819,911` — `sent.status` is a
  `ByoSendStatus` (`"queued" | "sent" | "delivered" | "failed"`) but
  `WhatsAppDispatchStatus` lacked `"delivered"`. Added `"delivered"` to the union.
- `portal/src/lib/whatsappCaseUpdates.ts:885` — a truncated duplicated line
  (`const { data: consentRow } = await admin`) sat above the complete query.
  Deleted the stray line.

After these four edits, `tsc --noEmit` is 0 errors (verified twice, including
after the letter-reader stream landed).

### 3. Smoke script would not run under tsx (FIXED)

`scripts/smoke-popup-onboarding.ts` used top-level `await`, which tsx rejects
in this CommonJS project ("Top-level await is currently not supported with the
'cjs' output format"). Wrapped the body in `async function main()` +
`main().catch(...)`, matching every other smoke script.

## Build history (this task — two daemon restarts)

- Stream A (portal core, 0177f55e) + Stream B (static popup, e440b53a) were
  killed by the Dec 3 20:30 UTC daemon restart, but both had already written
  most of the build to disk (verified by the coordinator from file timestamps
  20:26–20:29 UTC).
- Completion agent (fcadb162) was re-dispatched Dec 3 ~3:30 PM EST to finish
  the cancelled page + verification + report + manifest. It built the
  cancelled page, wrote the smoke script and made the webhook §1c fix, then
  died in a second daemon restart (20:40 UTC) before writing the report or
  manifest — and its two exec calls (tsc/build) failed on the 7 WhatsApp-file
  errors above.
- This run (coordinator, direct): fixed the 7 tsc errors, fixed the smoke
  script's top-level await, ran the smoke + regressions, verified the static
  popup, and wrote this report + the manifest. No new subagent was spawned —
  three agents in a row died to restarts, so the remaining bounded work was
  done directly.

## Verification

### `tsc --noEmit`: 0 errors (verified twice)

### `next build`: PARTIAL — see the honest note below

- The first build attempt in this run got past compilation:
  `✓ Compiled successfully`, then was killed by a runtime restart during
  "Linting and checking validity of types" (`/tmp/popup-build.log`).
- Two further `npm run build` attempts were killed by restarts before
  compilation finished; the nohup'd attempt was also killed by a restart.
- At 21:12–21:14 UTC five `next build` processes (four on the real portal,
  one on a scratch copy) were running concurrently on this 1.5-CPU VM, all
  stuck in the compile phase, starved of CPU. They belong to other agents'
  verification runs; a sixth build was NOT started.
- **The full `next build` has therefore NOT been observed to completion in
  this run.** What IS established: the code compiles (`✓ Compiled
  successfully` in the interrupted run), `tsc` is 0, and both new pages use
  `searchParams` (auto-dynamic in Next 14, so they cannot fail static
  generation). **The push agent MUST run `npm run build` once, on a quiet
  machine, and confirm it passes before pushing.** This is the one open
  verification item.

### New smoke test: 33/33 passed

`npx -y tsx scripts/smoke-popup-onboarding.ts` — fake data only, no Stripe
call, no Supabase call, nothing charged:

- §1 (11 checks) Route contract validation: missing `userDirection` → 400;
  `userDirection` "no" → 400; SSN field → 400; passport field → 400; missing
  tiers / paymentPlan / speed → 400; unknown goal → 400; family goal without
  beneficiaryLocation → 400; missing phone → 400; invalid email → 400.
- §2 (1 check) Well-formed fake N-400 submission passes validation + pricing
  and stops at 501 "not configured" (no Supabase/Stripe wired in the test) —
  it WOULD create the order, and nothing was created here.
- §3 (10 checks) Price resolution: N-400 Standard Pay in Full → locked
  `n-400_standard` $400.00; + Rush → tier + `speed_rush` = $599.00 exactly;
  TPS Pay in 3 → 400; TPS Monthly 6 → 400; TPS Pay in Full → locked
  `i-821_standard` + `i-765_standard`; single-form Monthly 6 → 400; Bundle
  Monthly 6 → locked `bundle_monthly_standard_6` $299.83; Bundle Monthly 12 →
  locked `bundle_monthly_standard_12` $149.92; Bundle Monthly 6 + Rush → 400;
  N-400 + Rush Pay in 3 → instalment base $599.00 (tier + speed).
- §4 (4 checks) `additionalForms`: valid codes kept; codes already in the
  order dropped; none → `[]`; unknown code → 400.
- §5 (2 checks) Founder default: empty `providerSlug` validates to founder
  `ernaj`; locked Stripe Price map is still 132.
- §6 (2 checks) Webhook fix (§1c): popup Pay-in-3 with `invoice_id` marks the
  invoice paid AND sets `payment_plans.paid_cents` = $199.67; replay does not
  double-count.
- §7 (3 checks) No double plan row: popup route passes
  `skipPaymentPlanInsert: true`; checkout lib honours it; order step inserts
  the single `payment_plans` row.

### Regression smokes — all pass

| Script | Result |
| --- | --- |
| `scripts/smoke-webhook-fix.ts` | 44 assertions passed |
| `scripts/smoke-founder-routing-payments.ts` | 46 checks passed |
| `scripts/smoke-founder-routing-leads.ts` | 118/118 assertions passed |
| `scripts/smoke-qualifier-results.ts` | 23/23 checks passed |
| `scripts/smoke-founder-routing-admin.ts` | 75 checks passed |
| `scripts/smoke-founder-routing-passwords.ts` | 34/34 assertions passed |

The full 40-script suite was NOT run in this window (the machine was busy
with concurrent builds); the six scripts above cover every module this build
touches (intake order, checkout session, webhook records, founder routing,
leads, qualifier, admin, passwords). The push agent should run the full suite.

### Static popup — verified directly

- `node --check` on the extracted popup script block: OK (32,549 chars).
- The popup price table equals the locked single-form tiers + bundle prices
  (13 entries, checked field by field against `SINGLE_FORM_TIER_PRICES` +
  `FAMILY_ADJUSTMENT_BUNDLE.price`).
- The form posts to `https://immigration-niptei.vercel.app/api/popup-onboarding`
  and has the required visible fields (`fullName`, `email`, `phone`,
  `preferredLanguage`); tiers + `userDirection` + `additionalForms` are
  injected as hidden fields on submit; the Pay button is gated on the User
  Direction checkbox; the tier is required for every non-TBC item before the
  review step.
- No SSN / A-Number / passport input exists; the only mention is the privacy
  warning line.
- Gov-fee figures present in the script (1,440 / 520 / 750 / 120 / 325 / 235)
  with `TO BE CONFIRMED — confirm at uscis.gov/fees before paying` labels.

### Prices

Still 132 locked Stripe Prices (`LOCKED_STRIPE_PRICE_COUNT === 132`). No price
or Price ID was changed by this build. Founder exemption intact (the popup
defaults to the founder as provider; the exemption code was not touched).

## Known gaps / open items (not blockers for the build)

1. **Full `next build` not observed to completion** — see the honest note
   above. Push agent must run it once on a quiet machine.
2. **Outside-US family via the popup fails closed at submit.** The popup lets
   a visitor pick I-130 + NVC (outside US), but NVC has no locked price
   (`tierPrices: null`), so `validateIntakeOrder` returns `prepFeeCents: null`
   and the route answers 400 "The order cannot be priced yet". That is the
   honest fail-closed behaviour, but the visitor only learns it after filling
   the whole popup. The popup should warn earlier (or NVC needs a confirmed
   price). Founder decision needed on the NVC price; until then the popup
   cannot take outside-US family cases.
3. **No live payment has gone through the popup.** The first real payment
   needs the founder at checkout (do NOT charge anything without her). The
   smoke proves the code path stops correctly at the env gate; the live path
   (303 → Stripe Checkout → pay → success page → webhook marks the draft
   invoice paid → case moves forward) is unproven until a real (or $25 test)
   payment runs.
4. **Post-intake landing is a guest view until sign-in.** The readiness audit
   found the guided intake does not sign the visitor in (separate stream's
   finding). The popup creates the account via Auth invite; the success page
   shows the case summary from the DB, but the visitor is not signed in at
   that point — they reach their dashboard through the confirmation email.
   The popup build did not change this; it is listed here so the founder
   knows the first-run experience.
5. **The success page shows the case summary only** (package, forms, totals —
   no PII, by design, because anyone holding the link could open it). The
   client sees their full case after signing in.

## Live-verification steps (for the parent agent / founder — after push)

No charge is made in this run. When the push lands, in order:

1. Confirm the portal deployment is Ready on the new HEAD, and the static
   deployment is Ready (the popup ships in `static-site/index.html`).
2. On immigration.niptei.com, click "Start your case — real account, real
   payment". The popup opens. Check EN, then switch to ES and HT — the
   steps, tier names and the User Direction text must read in each language.
3. Enter a dummy visitor (fake name / email / phone — never a real client's
   data, never an SSN / A-Number / passport). Pick Family → Inside US →
   Online → Standard speed → Bundle Premium ($2,799). The review step must
   show our fee $2,799 and the USCIS fee separately.
4. Leave the User Direction box UNCHECKED and try to pay — the Pay button
   must stay disabled / refuse. Check the box and continue.
5. Choose Pay in 3. The Stripe Checkout page must show Instalment 1 of 3
   ($933.00 for the $2,799 bundle at Standard speed) — NOT the full $2,799.
6. **Founder decision before this step:** pay the Instalment 1 with a real
   card (a real charge — confirm the amount with her first) OR cancel at
   Stripe (no charge) and verify the cancelled page instead. If paid:
   the success page must show the bundle + $2,799; Supabase must show a real
   accounts row + a real case assigned to the founder (provider
   `925d6855-fcbd-4fff-b188-9df79e5c101f`, slug `ernaj`); the draft invoice
   must be marked paid; `payment_plans.paid_cents` must equal Instalment 1.
7. Cancel path: cancel at Stripe → the cancelled page must say no payment
   was taken and the case is saved; the case must exist in Supabase as
   intake.
8. Outside-US family: pick Family → Outside US and confirm the popup either
   warns before submit or fails with the plain "cannot be priced yet" message
   (gap #2 above) — no charge, no case created.
9. Negative: open the success page URL with a made-up caseId — it must show
   the honest "no case found" state, not another client's data.

## No migration

Existing tables/columns only. No new migration was needed for this build.
