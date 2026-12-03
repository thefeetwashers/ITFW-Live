# Founder Routing — Payment Rails + Founder Exemption (Step 7, both rails)

**Date:** Dec 3, 2026
**Status:** BUILT LOCALLY — nothing pushed, nothing deployed, no Supabase writes, no Stripe calls, no onboarding started.
**Repo:** thefeetwashers/ITFW-Live, main HEAD 49e3b004. Portal: `~/workspace/itfw-live/portal`.
**Scope:** founder-routing plan §3 item 2 / §4 Step 7 (both rails) + code-level founder exemption. The coordinator runs the one final build — no `npm run build` was run here.

## What was built

### Part 1 — Rail (a): invoice → platform-checkout links

- **New `POST /api/invoices/[id]/checkout`** (`portal/src/app/api/invoices/[id]/checkout/route.ts`).
  Creates a one-time Stripe Checkout Session (mode `payment`, platform account `acct_1UVh7DPfd9SRUcvh`) for the invoice's own total — `service_fee_cents + uscis_fee_cents`, integer cents, from the invoices row; non-positive totals are rejected (400), already-paid invoices get 409 (never charged twice). Metadata: `{ case_id, account_id, invoice_id, invoice: "invoice_checkout", total_cents }`. Caller is resolved server-side from their Bearer token (`verifyConnectCaller`, same pattern as the Connect routes) — never a client-supplied accountId. Only the invoice owner (client), the assigned professional (`provider_id`), or an admin may create the link (403 otherwise). The hosted URL is stored best-effort on the invoice row (`stripe_checkout_url`).
- **New lib `portal/src/lib/invoiceCheckout.ts`** — pure session builder (`buildInvoiceCheckoutParams`, custom `price_data` for the invoice total, the same shape `/api/checkout` uses for a Pay-in-3 first instalment), access check (`resolveInvoiceCheckoutAccess`), pre-checks (`validateInvoiceForCheckout`), and `createInvoiceCheckoutSession` with an injectable Stripe client (tests pass a fake; production passes `getStripe()`).
- **Webhook extended** (`portal/src/lib/webhookRecords.ts`):
  - `checkout.session.completed` with `invoice_id` metadata now marks THAT invoices row `paid` (+ `paid_at`), idempotently; an unknown id invents NO row. **The generic case_id/account_id invoice insert is skipped for these sessions** — otherwise paying one invoice would invent a second paid invoice row for the same case + amount.
  - The generic fallback is unchanged (a session without `invoice_id` still writes the generic invoice row — proven by smoke check 19–20).
- **BillingPipeline wired** (`portal/src/components/preparer/BillingPipeline.tsx`): the "Payment link skeleton — Stripe not connected" block is gone. There is now a real "Send payment link" action — invoice-id input + button that calls the new route with the signed-in session and shows/copies the Checkout URL. The honest "sending needs Twilio (not connected)" wording stays for reminders, which are genuinely still unwired; the example invoice rows above the action are still labelled examples (they have no real ids — the preparer pastes a real id from their invoice list).

### Part 2 — Rail (b): Stripe Connect onboarding path for her preparer profile

- **Verified the existing path works for a preparer profile** — no route change was needed: `POST /api/stripe/connect/create` accepts role `preparer`, reuses an already-linked account (never creates a second), creates via Accounts v2, stores the id on `professional_profiles`, and returns Stripe's hosted onboarding URL (`createOnboardingLink`, `account_onboarding`, merchant configuration). Proven with a fake Stripe client in the smoke test (checks 43–45). No Stripe call was made, no onboarding was started for anyone.
- **The missing piece was the UI entry point.** `StripeConnectSettings` (with its "Connect your Stripe account" / "Continue Stripe onboarding" action that opens Stripe's hosted page) only lived on the demo back-office page (role-switcher preview). It is now mounted on the real preparer dashboard (`portal/src/app/preparer-dashboard/page.tsx`), so the founder (and any preparer) can start/complete onboarding from her own dashboard.

### Part 3 — Code-level founder exemption (must survive a future sync/job)

Modelled on GOV.NIPTEI v0.1.13 (`gov-niptei/lib/subscriptions.ts`: `FOUNDER_EMAIL` / `isFounder` / `billingGuard`, and `components/FounderExemption.tsx`), adapted — not copied — because the schemas differ: here the founder is a **preparer** (`accounts.role = 'preparer'`, slug `ernaj`), not a role-`founder` account, so the check is by account id or email, never by role.

- **New `portal/src/lib/founderExemption.ts`** — single helper, imports the constants from `portal/src/lib/founder.ts` (created in parallel by the routing-core stream; present when this was verified):
  - `isFounderExempt(accountId?, email?)` — true ONLY for `925d6855-fcbd-4fff-b188-9df79e5c101f` / `thefeetwashers@gmail.com` (email match is case-insensitive, trims whitespace, same rule as GOV.NIPTEI's `isFounder`).
  - `founderBillingGuard()` / `canBeChargedPreparerFee()` — GOV.NIPTEI `billingGuard()` shape; founder → never billable.
  - `assertFounderListingActive(admin)` — the guard any webhook/sync/job calls when it touches her row: re-asserts `subscription_status: 'active'` and `is_published: true` ONLY when the account is already verified (same rule the webhook applies to paying professionals). It never writes an inactive value.
  - `FOUNDER_EXEMPTION_LABEL = "Founder — exempt from the $49/month preparer fee"`.
- **Enforced in:**
  1. `portal/src/lib/webhookRecords.ts` — a subscription event for her account skips the plan/status profile rewrite entirely and re-asserts her listing from the exemption instead (her plan is never rewritten by a payment event). Every other professional keeps the exact prior behaviour.
  2. `portal/src/lib/paywall.ts` — `decidePaidAccess()` now takes `isFounderExempt` evidence (set server-side in `getPaidAccessForAccount()` from the account id/email read from the database, never a client claim). Her preparer account bypasses the $49/mo gate. The existing admin/founder **role** bypass did NOT cover her, because her role is `preparer` — this flag is the only preparer-role bypass.
  3. `portal/src/app/api/register-role/route.ts` — a preparer registration with the founder's email starts at `subscription_status: 'active'` (exemption, not payment) instead of `'none'`, returns `next: { type: "founder_exempt" }` with no checkout step, and never offers a $49/mo checkout. `is_published` still stays `false` until verification is approved (exemption is not verification).
  4. `portal/src/app/api/checkout/route.ts` — a checkout for the `subscription_preparer` price with the founder's account id or email is refused (400, `founderExempt: true`); no session is created, nothing is charged. The guard denies only — the body-supplied id/email are never trusted to grant anything.
  5. `portal/src/components/onboarding/CheckoutSummary.tsx` — new optional `email` prop; when it is the founder's email and the role is preparer, the $49/mo Pay button is replaced by the exemption label.
- **UI label:** new `portal/src/components/FounderExemptionBanner.tsx` (shows only to the signed-in founder), mounted on the preparer dashboard.
- **Other places checked for `subscription_status` / `is_published` writes** (grep over `portal/src`): `register-role` (insert for new accounts — guarded above), `google-profile` (insert-only for new accounts, cannot touch her existing row — no guard needed), `p/[slug]/page.tsx:1232` (a new storefront *section* draft, not the profile — not a risk), `webhookRecords` (guarded above). The Stripe webhook route handles only `checkout.session.completed` and `invoice.paid` — there is no `subscription.deleted` / `invoice.payment_failed` handler that could flip anyone to past_due today, so there was no past_due path to guard; `assertFounderListingActive()` is the guard a future sync/job must call.

## What still needs the founder (only she can do these)

1. **Stripe Connect onboarding completion for her preparer profile** — open her preparer dashboard → "Connect your Stripe account" → Stripe's hosted pages → her business details, **ID + bank account**. The portal never sees those. Until she completes it, her preparer fees flow through rail (a) (platform-checkout invoice links) and payouts are NOT live (Stripe must report `charges_enabled` AND `payouts_enabled`).
2. Nothing else in this stream needs her: no password, no Supabase write, no deploy step.

## Verification

- `npx tsc --noEmit` → **exit 0** (run Dec 3, 2026; `portal/src/lib/founder.ts` from the parallel routing-core stream was present).
- `npx -y tsx scripts/smoke-founder-routing-payments.ts` → **all 46 checks passed** (fake Stripe + fake in-memory Supabase only — nothing sent, charged, or written). Covers: invoice session shape/metadata, access (owner / preparer / admin allowed, stranger 403), already-paid + non-positive rejection, webhook marks the named invoice paid / invents no row / replay-safe / generic fallback unchanged, exemption true only for the founder (id + email, case/whitespace-tolerant), paywall founder allowed vs other preparer denied on the $49/mo unlock, webhook subscription guard (founder plan untouched, listing stays active/published; other preparer plan+status set as before), Connect onboarding URL shape, locked price count still **132**.
- **Not run, by instruction:** `npm run build` (coordinator runs one final build — parallel builds clash). The route handler itself was not invoked in the smoke test (it needs live Supabase + Stripe env); its session creation is covered through the exported builder with a fake client.

## Files changed / created

Created:
- `portal/src/lib/founderExemption.ts` — exemption helper + billing guard + listing assert
- `portal/src/lib/invoiceCheckout.ts` — invoice-checkout builder / access / validation
- `portal/src/app/api/invoices/[id]/checkout/route.ts` — POST invoice payment-link route
- `portal/src/components/FounderExemptionBanner.tsx` — founder-only label
- `portal/scripts/smoke-founder-routing-payments.ts` — 46-check smoke test
- `portal/docs/founder-routing-payments-exemption-2026-12-03.md` — this report

Edited:
- `portal/src/lib/webhookRecords.ts` — invoice_id paid-marking, generic-insert skip, founder subscription guard
- `portal/src/lib/paywall.ts` — founder exemption evidence + bypass
- `portal/src/app/api/register-role/route.ts` — founder-exempt registration (no $49 checkout)
- `portal/src/app/api/checkout/route.ts` — founder $49/mo checkout refusal
- `portal/src/components/onboarding/CheckoutSummary.tsx` — optional email prop + exemption label
- `portal/src/components/preparer/BillingPipeline.tsx` — real "Send payment link" action
- `portal/src/app/preparer-dashboard/page.tsx` — StripeConnectSettings + FounderExemptionBanner mounted

NOT touched (per constraints): `portal/src/lib/stripePrices.ts` (LOCKED_STRIPE_PRICE_COUNT still 132), `stripeConnect.ts` (locked money rule unchanged), leads / freeTools / intakeCalculator / SmartIntakeCalculator / bookings / quote-requests, my-cases / caseReadiness, admin/verifications page, `audit.ts`, `index.html`, the scanner, and the portal move to `immigration.niptei.com/app`.

## Deliberately left out

- **No live end-to-end payment test.** A dummy-case invoice payment through the live platform account still needs doing after deploy (never a real client payment as the first test) — the webhook paid-marking is proven only against the fake client so far.
- **CheckoutSummary email threading:** the register page does not pass the registrant's email into `CheckoutSummary` (the email lives inside `RoleForms` state), so the summary's founder label only activates when the `email` prop is supplied. The server-side guards (`register-role`, `/api/checkout`) are the enforcement and do not depend on the prop; threading the email through `RoleForms` is a small follow-up if the founder wants the label visible at registration. The founder already has an account, so she never registers.
- **No `subscription.deleted` / payment-failed handler** was added — there is none today for anyone, and adding a new webhook event type is outside this stream's scope. If one is added later, it must call `assertFounderListingActive()` for the founder's row.
- **No invoice-send flow change:** `POST /api/invoices` (send via SES) is untouched; the payment link is a separate step the preparer sends to the client.
