# Pay-in-3 / cheatsheet-cart new parts — Dec 4, 2026

Founder approval: Dec 4, 2026 ~7:59 AM ("Yes, build the new parts on the real platform"). The pasted checkout flow was mostly already built; this build adds ONLY the three genuinely new parts. The pasted code was NOT pasted in — its prices ($1,199 bundle 1, $899/$999/$499… bundles 2–16, I-90 $249, I-765 $199, translation $65), its profiles/cases schema, its daily charge-installments cron, its Twilio sender, its +14/+28 defaults, and its G-28 "$0 service" are all wrong against the real platform and none of them are in this build.

## 1. Add to Cart on the cheatsheet homepage — static-site/index.html

The 16-bundle table gains an Order column: a tier pick (nothing pre-selected) + an Add button per row, feeding the EXISTING cart (`addToCart` / `renderCart`) and the existing Buy flow (`/app/buy?item=bundle:BUNDLE:<tier>` or `form:<CODE>:<tier>`).

- Bundle 1 adds the whole bundle at the locked $999 / $1,799 / $2,799 (tier + the bundle card's Pay in Full / Pay in 3 choice, as before).
- Bundles 2–16 add ONLY the forms the portal Buy flow can sell alone (BUYABLE map ⊆ `FEE_CALCULATOR_GOAL_FOR_FORM` keys: N-400, I-90, I-765, I-589, I-131, I-751, I-539, I-129F, I-821), at their locked per-form prices. No combined price is invented for any other bundle.
- Bundle-only forms (I-130 / I-485 / I-864) are NEVER added alone — the refusal uses the Buy flow's own words verbatim: "This form is part of the Family Adjustment Bundle — buy the bundle below, or start the guided intake and your preparer will price the single form for you."
- Bundles with no buyable-alone forms (2, 10, 15) say so honestly instead of adding anything; partial bundles name the forms they did NOT add (e.g. bundle 5 adds N-400 only; I-912, N-648 and N-600 are not sold alone online). I-730 is in no bundle row and has no online purchase yet.
- Mobile: the table already stacks cells into cards; the Order cell stacks with them (no new CSS needed beyond the `.mh-tier` select style).

## 2. Pay Remaining Balance Early — portal

- `portal/src/lib/payIn3EarlyPayoff.ts` (new): pure helpers + the webhook hook.
  - `remainingPayIn3Instalments` — the unpaid instalment invoices for a case, from the real invoices rows (amount = service + USCIS fee). Matches "Instalment" (one l, as the real descriptions spell it) and "installment" alike — the first smoke run caught that the two-l matcher never matched a real row.
  - `buildPayEarlyCheckoutParams` — ONE Stripe Checkout Session for the remaining total (server-computed, never client-supplied), metadata `early_payoff=true`, never a plan that would re-schedule.
  - `cancelPayIn3ScheduleForCase` — finds the active Pay-in-3 Subscription Schedule WITHOUT a new column (Stripe customers by client email → schedules → match `metadata.case_id`), cancels it so Stripe never charges instalments 2/3 again. No schedule found is a warning, not an error (payment-link cases have none).
  - `recordPayIn3EarlyPayoff` — webhook hook: marks the unpaid instalment invoices paid, their `payment_arrangements` paid, adds the amount to `payment_plans.paid_cents`, cancels the schedule, writes a case thread note. Idempotent: only invoices unpaid at call time are transitioned, so a replay writes nothing twice.
- `portal/src/app/api/cases/[id]/pay-early/route.ts` (new): POST creates the session. Caller resolved server-side (`verifyConnectCaller`); only the case owner, the assigned professional, or an admin. 400 when the case is not on Pay in 3 or nothing remains; 501 when Stripe/Supabase is not configured; 502 when Stripe refuses. Never reads a request body.
- `portal/src/app/api/stripe/webhook/route.ts`: the early-payoff branch runs BEFORE the generic `recordCheckoutCompleted` — otherwise the generic path would invent a SECOND invoice row for this payment. The bundle-selection email is not re-sent (it went out when Instalment 1 was paid); the WhatsApp payment receipt reuses the existing dispatcher with the amount just paid.
- `portal/src/components/portal/PayRemainingEarlyButton.tsx` (new) + mount in `RealCasesSection.tsx` next to the Pay-in-3 schedule block, client only. Label shows the remaining total from the case's own schedule.

## 3. 3-day advance reminder before instalments 2 and 3 — portal

- `portal/src/lib/payIn3Reminders.ts` (new): SES email + in-app case thread message. NOT Twilio, NOT platform SMS.
  - Date rule: exactly 3 days before the charge date, date-only (no timezone shift).
  - Copy EN / ES / HT (agent-drafted, native-speaker review still open — same caveat as the overdue reminders): names the amount, date, instalment, case, and that the saved card will be charged (or that a payment link is coming, when the instalment is collected by link). No money and no PII in the subject.
  - Dedup: `notification_logs` stage key `pay_in_3_advance:<instalment>:<due date>` (migration 0010, LIVE). **No new migration, and no dependency on migration 0055** — the 48h overdue sweep is gated on 0055 (file only, NOT applied live); this sweep never touches that column.
  - Respects the client's `notification_preference` (email/all → send; in-app/sms-only → skip with a count).
- Wiring: the sweep rides the existing `/api/reminders` GET daily sweep (after the overdue loop) AND has its own cron-authenticated route `GET /api/cron/pay-in-3-reminders` — because the reminders GET returns 501 before the advance section while 0055 is missing. **Owed: a Vercel cron entry for the dedicated route** (portal/vercel.json does not exist in the repo; Hobby allows 2 cron jobs) — or fold it into the existing daily reminders job. Until then it can be called manually with the cron token.

## Milestone wording (surface only, no gating change)

- Buy flow (`BuyForm.tsx`, instalments_3 box): "Drafting begins after Payment 1 clears. Your final packet is released for mailing once the balance is paid — you can pay the rest early from your case page any time, and we will remind you by email 3 days before each charge."
- Case page (`RealCasesSection.tsx`, schedule block): "Drafting begins after Payment 1 clears. Your final packet is released for mailing once the balance is paid — pay the rest early below to unlock it sooner."
- The underlying gate is unchanged: packet release needs packet audit 100% + balance paid/current.

## /p/ernaj Add-to-Cart flag — investigated, NOT a code bug

The Dec 4 ~7:46 AM live check reported the Add Basic/Standard/Premium buttons on /app/p/ernaj "did not visibly respond (2 clicks timed out, Cart stayed 0)". Verified in this mirror at HEAD b514951:

- The three buttons (`portal/src/app/p/[slug]/page.tsx` ~line 1995) are `type="button"` with `onClick={() => addBundleToCart(tier)}`, no disabled condition, no form-submit trap.
- `addBundleToCart` → `addToCart` → `setCart(prev => [...prev, item])` + `setCoStep(1)` + `setCheckoutOpen(true)`.
- The checkout panel renders inline at line 2115 (`{checkoutOpen && (...)}`) as "Checkout — Step 1 of 6" — an in-page panel, not a modal and not a header cart.
- **The portal storefront has NO "Cart (N)" text anywhere in the file.** The "Cart (0)" the checker watched was the STATIC site's header cart (`cartCount`), not the portal storefront's cart. The flag is almost certainly a checker misread, not a code defect. No code change was made for it. **A live click test is still owed before calling it proven** (this build cannot drive a browser).

## Verification (mirror at b514951, before push)

- New `smoke-pay-in-3-new-parts`: **14/14** (static table + vm run of the handler; early-payoff helpers + webhook hook with fake Stripe/Supabase incl. idempotency replay; reminder date rule + EN/ES/HT copy + sweep with dedup/skips; route + mount guards; pasted-code guards).
- tsc: **0 errors**. Production build: **0 errors**.
- Regressions: fee-calculator-account-purchase 114/114, storefront-checkout-v2 49/49, webhook-fix 44/44, cheatsheet-homepage-static 16/16, master-homepage-static 21/21, tier-bundle 57/57, sponsor-qualifier-static 30/30, sponsor-qualifier-portal 42/42, founder-routing-static 14/14, case-status-inline 53/53, professional-pricing 13/13, case-workspace 8/8, popup-onboarding 35/35, dashboard-email 195/195. Locked prices **132**.
- Guards: $1,199 = 0, no Twilio platform send, no daily charge-installments cron, no `filing_unlocked` / `case_payments`, no writes to `profiles` / `cases`.
- Known wart (pre-existing, NOT introduced here): the WhatsApp receipt states the full total on Pay-in-3 first payments. The early-payoff receipt states the amount just paid.

## Owed after push

- Vercel Ready check on the new commit (both projects) + signed-in live spot-checks: the Pay Remaining Early button on a real Pay-in-3 case page (needs a dummy/client case on Pay in 3 + founder at checkout), the 3-day reminder (needs a case with an instalment due in 3 days, or a manual cron call), and the cheatsheet Add to Cart → Buy flow end to end.
- Vercel cron entry for `/api/cron/pay-in-3-reminders` (or fold into the existing daily job).
- Migration 0055 is still owed for the 48h overdue reminders — unchanged by this build; the advance reminder works without it via the dedicated route.
- First REAL proof of instalment-2 collection still only comes when a client's instalment-2 date arrives.
