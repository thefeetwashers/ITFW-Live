# Storefront checkout v2 — Dec 4, 2026

The storefront (portal/src/app/p/[slug]/page.tsx) now sells, not just
records. A client picks services (and the Family Adjustment Bundle),
picks Pay in Full or Pay in 3, picks online or paper filing, gives
their details + mailing address, creates an account or signs in
BEFORE payment, and pays with secure Stripe checkout. On payment the
order becomes REAL cases (one per payable service) + invoices, and
the success page + paid email give the dashboard link and the
sign-in guidance (sign in with the email and the password they
created). An unpaid order stays a lead in the Lead Sheet — no case
is created for an unpaid order.

## The flow (founder's step order, Dec 4 ~4:42 AM, amended ~4:55 AM)

1. **Select the service** — the Family Adjustment Bundle offer card
   (Basic $999 / Standard $1,799 / Premium $2,799, tier select,
   nothing pre-selected), a single-service `<select>` dropdown, or a
   per-card Order button. Everything lands in a cart; each cart item
   gets its own tier (nothing pre-selected). TPS (I-821) asks for
   the companion I-765 tier in the same step. Quoted forms never
   enter the cart — they go to the quote form. DIY ($25) / Review
   ($99) / Human Review ($199) are lead-only: recorded, never
   charged at checkout, paid from the case page after a case exists.
2. **Payment plan — Pay in Full or Pay in 3 ONLY** (founder,
   Dec 4 ~4:55 AM: "i only for them to pay in full or allow them to
   choose only 3 paymnt palnt not 6 mont not 12 month"). Nothing
   pre-selected. Pay in 3 is shown as unavailable with the reason
   when the cart has more than one payable item or a TPS item —
   never hidden, never defaulted. Monthly 6/12 is gone from the
   checkout, the buy page, and the fee-calc route; both routes
   reject a monthly value fail-closed (400, nothing created).
   The monthly Stripe Prices are NOT deleted or archived — they
   simply stop being offered. The Monthly Subscription Schedule
   webhook handling stays as-is and is now UNUSED (no monthly
   subscriptions will be created).
3. **Filing method** — online or paper, client picks, nothing
   pre-selected. When paper is picked, the paper tier meanings
   (the founder's words, Dec 4 ~4:48 AM) are shown in full.
4. **Information** — name, mailing address (street/city/state/ZIP),
   email, phone, language, add-ons, and the mandatory User Direction
   checkbox (timestamped audit log, action
   `storefront_checkout_user_direction`).
5. **Account BEFORE payment** — the account must exist before the
   Stripe session is created. Signed-in visitors see their account;
   new clients create one at checkout (email + a password they
   choose — the password goes straight to Supabase Auth from the
   browser and is cleared from state immediately after; it is never
   sent to our API, never stored, never logged); returning clients
   sign in. With email confirmation on, signUp returns a user with
   no session yet — the route still creates the accounts row from
   the Auth user id, and the success page tells the client to
   confirm their email first, then sign in with the password they
   chose.
6. **"Buy now — secure checkout"** — one Stripe Checkout Session
   for the whole cart (the selected service, tier, plan and filing
   method shown on the checkout and on the success page, with the
   dashboard link after payment). A second button, "Record my order
   without paying yet", keeps today's lead-only behaviour.

## Account-before-payment, case-on-payment

The route (POST /api/storefront-checkout) resolves the account
server-side BEFORE anything is created — Bearer token (the
signed-in caller), `authUserId` from the browser signUp response
(verified with `admin.auth.admin.getUserById`, email must match),
or an accounts lookup by email (fail-closed 400 when no account
exists: "Create an account or sign in first"). It validates +
prices the cart against the LOCKED tables, creates the Lead Sheet
lead (the cart rides in the notes as a `STOREFRONT_CART` marker),
then creates ONE Stripe session. NO case is created here.

On payment, fulfillment (webhook `checkout.session.completed`,
source `storefront_checkout`, or the success page's session API
as a self-healing fallback) creates one real case per payable cart
item through the shared `createIntakeOrder`, marks each case's
first invoice paid, sends the paid-only bundle-selection email per
case, a WhatsApp payment receipt per case, and ONE paid email for
the order (lists every case, dashboard link, sign-in guidance
conditional on whether the client is new, non-refundable
restatement, attorney/DOJ option, government fees separate).
Fulfillment is idempotent (claim markers in the lead notes:
`STOREFRONT_FULFILLING` / `STOREFRONT_FULFILLED` / per-item
`STOREFRONT_CASE` / `STOREFRONT_FAILED` /
`STOREFRONT_PAID_EMAIL_SENT`). The lead's pipeline_stage becomes
`converted` when at least one case is created.

## The free 15-minute call is never a gate

"Know the service you want? Order below — no call needed." vs
"Not sure yet? Book a free 15-minute call." The call form stays
ONLY for clients who need help choosing, with its honest wording
verbatim: "Booking calendar NOT connected — this form collects your
request instead. No booking is made and no calendar event is
created; the professional confirms the time with you directly. A
longer 30-minute consultation is $99 (not legal advice unless from
a licensed attorney)."

## Owner platform / founder-default entry

The checkout entry accepts a provider-less (founder-default)
selection: an empty `providerSlug` routes to the founder
(accounts 925d6855, slug ernaj). The main site's service selection
goes straight to HER dashboard with no profile detour (the static
site's buttons + cart checkout are re-pointed by a separate
coordinator — static-site/index.html is NOT touched here).
/p/ernaj stays live as her public listing. The /buy page now has a
cart mode: when more than one item is buyable, "Check out the whole
cart at once" posts the whole cart to /api/storefront-checkout
with the signed-in client's Bearer token.

## Payment-plan billing — REPORT, do not assume

- Pay in Full = done at checkout.
- Pay in 3 = Instalment 1 charged at checkout; instalments 2–3 are
  due on their contract dates, INVOICED, and NOT auto-charged by
  Stripe. This is still the behaviour after this build — the
  founder has NOT decided whether instalments 2–3 should
  auto-charge, and the build does NOT change it. (Her Dec 4 ~4:48 AM
  words describe Monthly auto-charge, which is now moot — Monthly
  is removed. Whether Pay-in-3 instalments 2–3 should also
  auto-charge is an OPEN founder decision.)
- Monthly (6/12) auto-charge via Subscription Schedule was the
  locked design and is now UNUSED — no monthly subscriptions will
  be created; the webhook handling stays as-is, harmless.
- Missed-payment rule (verbatim, shown for Pay in 3 before
  payment): "If you miss a payment, 50% is added to the total
  amount." ($999 → $1,498.50; $1,799 → $2,698.50; $2,799 → $4,198.50.)

## Paper filing + tier meanings (founder's words, Dec 4 ~4:48 AM)

The client signs the form ONLINE once the preparer has completed
it, and the preparer mails it as part of the service. The tier
meanings (lib/tierDescriptions.ts `PAPER_TIER_MEANING`, shown ONLY
for paper filing — above the service cards, in checkout step 3
when paper is picked, and in the step-6 review for paper orders):

- **Premium (BEST):** the preparer handles EVERYTHING — completes
  the forms, files/mails the paper package, and handles anything
  that comes up afterwards, including an RFE or a missing document,
  even if it is only one missing document.
- **Standard:** the preparer completes the form and gives
  instructions to paper-mail the application; if there is an RFE,
  it is on the client.
- **Basic:** the preparer gives a checklist of the documents needed
  and the client mails it themselves; if there is an RFE, it is on
  the client.

The LOCKED tier meanings (`TIER_MEANING`) are UNCHANGED for
online/default display.

### OPEN QUESTION — Standard on paper (flagged, not settled)

Locked "we assemble the packet and file the form for you" vs her
paper words "gives instructions to paper-mail the application" —
who puts the Standard paper package in the mailbox? The paper
display uses her words verbatim; the locked meaning is NOT
silently rewritten. The founder needs to settle it.

## Other founder decisions honoured

- **16-bundle rule:** only the Family Adjustment Bundle has a
  locked combined price. Other bundles are ordered form by form
  with locked single-form prices; the storefront says "Combined
  bundle price not set — needs founder decision" and does NOT build
  other bundle checkouts.
- **I-821D is NOT buyable online** — there is no DACA intake goal
  (only I-821 TPS + companion I-765). The route refuses it with
  the honest guided-intake next step. Making it buyable needs a
  new intake goal — a founder decision, not built here.
- **I-130 / I-485 / I-864 alone and I-730 are NOT buyable online
  alone** (pre-existing rule, preserved): the bundle or guided
  intake is the honest next step.
- **Address:** no migration was needed — `accounts` already has
  `mailing_address` jsonb (migration 0001). The address is stored
  per case in `cases.pathfinder_route.mailing_address`, in the lead
  notes, and on the accounts row (set on create; on an existing
  account updated only when currently null, never silently
  overwritten).
- **Stripe is PRODUCTION (live):** `lib/stripeClient.ts` uses
  `STRIPE_SECRET_KEY` only (no test-mode branch); the 132 prices
  are the live account's. No `sk_test`, no test-mode code path in
  the checkout flow (asserted by the smoke). The Vercel env value
  itself is a live-check item for the parent (cannot be proven
  from the VM).
- **Installment contract — LIVE:** the founder said (Dec 4 ~4:42 AM)
  it has already been reviewed by a licensed attorney — no attorney
  name was given and none is invented. The exact label string
  "Draft contract template — for a licensed attorney to review
  before live use" appears NOWHERE in the portal code (verified by
  repo-wide grep + the smoke's source walk). The label lived only
  on the static page; the static coordinator removed it there
  (15cb29e9 + 0bdaa4ff). The portal never renders the installment
  contract document (only the missed-payment rule, with no draft
  label). `bundleSelectionEmail.ts`'s header comment is updated to
  say the installment contract was reviewed; the REFUND POLICY
  keeps its label (a different document, still needing review).
  The Service Agreement is untouched (its draft label was already
  removed Dec 3).
- **Unlock rule preserved:** DIY always unlocked (incl. waivers and
  asylum, with the 1-year asylum deadline warning); preparer
  clerical-only; G-28 attorney/DOJ only. Attorney/DOJ option +
  Review $99 / Human Review $199 shown on every form/package, DIY
  and Preparer modes both.
- **Paid-only email + non-refundable:** the bundle-selection email
  goes ONLY after payment (enforced in the fulfillment + the
  email lib's own paid check); the non-refundable service fee is
  shown at the payment step BEFORE payment and restated in the
  paid email.
- **No fake order confirmation:** the success page verifies the
  Stripe session itself and shows cases ONLY when they actually
  exist in the DB; otherwise it says honestly "payment received —
  cases being created, check your email". No case list is ever
  invented.

## Add-on discrepancy — fixed in this build

Root cause (verified): the 9 add-on rows exist and are correct
(profile 9a4f220b, account_id 925d6855, published, active — the
account-mismatch hypothesis was disproven by the live diagnostic),
the page query runs for signed-out visitors, and the empty-state
message only shows when the query succeeds with 0 rows — yet the
anonymous read returned 0 rows. The remaining suspect is the RLS
layer: the public-listed SELECT policy on `professional_addons`
from migration 0015 likely never landed live, even though the
table DDL did. (The parent will confirm with a `pg_policies`
check in a later browser run.)

Fix: the read now goes through a SECURITY DEFINER RPC,
`listed_profile_addons(p_profile_id)`, mirroring
`listed_profile_storefront` (migration 0015, NOT 0014 — the
functions `is_profile_listed` + `listed_profile_storefront` are
defined in 0015). The RPC inlines the listing gate (is_published
+ subscription_status='active' + (role='preparer' OR
accounts.is_verified)) so it does not depend on `is_profile_listed`
or the 0015 policy at all. The page calls the RPC; the owner edit
path still reads the table directly (their RLS policy allows it),
so the owner panel keeps working for unlisted profiles and before
0056 runs. The empty-state text ("No additional services listed…")
shows ONLY when the RPC ran and returned none — while the RPC is
missing, the "not loaded yet" state shows instead.

**Migration 0056 is a FILE ONLY — NOT applied live.** It runs via
the SQL Editor with founder approval (same as migration 0055).
Verify after it runs: an anonymous call returns the 9 add-ons for
9a4f220b and 0 rows for an unknown id; the storefront then renders
them as choices. Do NOT re-insert the rows.

## Files changed (18)

- `supabase/migrations/0056_itfw_listed_profile_addons_rpc.sql`
  (NEW — file only, not applied live)
- `portal/src/lib/storefrontCheckout.ts` (NEW — cart validation +
  pricing + fulfillment + paid email)
- `portal/src/app/api/storefront-checkout/route.ts` (NEW)
- `portal/src/app/api/storefront-checkout/session/route.ts` (NEW)
- `portal/src/app/onboarding/storefront-success/page.tsx` (NEW) +
  `StorefrontSuccessPoller.tsx` (NEW)
- `portal/src/app/onboarding/storefront-cancelled/page.tsx` (NEW)
- `portal/src/app/p/[slug]/page.tsx` (6-step cart checkout, bundle
  offer card, single-service dropdown, address fields, account
  step, add-ons via RPC, free-call-never-a-gate, footer Stripe line)
- `portal/src/lib/intakeOrder.ts` (mailing address storage + lead
  note fix: the stale "Stripe checkout is NOT connected" line is
  gone)
- `portal/src/lib/tierDescriptions.ts` (`PAPER_TIER_MEANING`)
- `portal/src/lib/auditLog.ts` (new action
  `storefront_checkout_user_direction`)
- `portal/src/lib/bundleSelectionEmail.ts` (comment only — the
  installment contract was reviewed; the refund policy keeps its
  label)
- `portal/src/app/api/stripe/webhook/route.ts` (storefront branch;
  the monthly-stop block is untouched and now unused for
  storefront sessions)
- `portal/src/app/api/fee-calculator-purchase/route.ts` (monthly
  guard — 400 fail-closed)
- `portal/src/app/buy/page.tsx` (monthly removed; plan narrowed)
- `portal/src/app/buy/BuyForm.tsx` (monthly removed; multi-item
  cart-checkout button posting the whole cart to the new route)
- `portal/scripts/smoke-storefront-checkout-v2.ts` (NEW — 32 checks)
- `portal/docs/storefront-checkout-v2-2026-12-04.md` (this file)

NOT touched: static-site/index.html (owned by the static
coordinators), any stay-and-return file, any Stripe price.

## Verification (mirror ~/workspace/.verify-storefront-checkout-v2/,
## GitHub-faithful at 0bdaa4ff)

- tsc 0; full production build 0.
- New smoke `smoke-storefront-checkout-v2.ts`: **32/32 passed**
  (route 400s incl. monthly fail-closed; locked pricing N-400
  Standard $400, bundle Standard Pay in 3 base $1,799, TPS $544;
  quoted/unbuyable/missing-field 400s; quotability 32/32 priced +
  9/9 quoted; migration 0056 shape; RPC call + empty-state gate;
  no Monthly in the checkout UI; no $0.00; no test key/mode;
  paper meanings verbatim; missed-payment rule; installment
  draft label absent from all portal source; locked prices 132).
- Regressions: founder-routing-static 14/14,
  master-homepage-static 21/21, sponsor-qualifier-static 30/30,
  fee-calculator-account-purchase 90/90 (GitHub version, run
  against the GitHub static file at 0bdaa4ff), tier-bundle 57/57,
  dashboard-honesty 47/47, founder-routing-payments 46/46,
  security-auth-fixes 51/51.
- Base check: every edited push-set file was diffed against its
  GitHub HEAD (0bdaa4ff) version — each diff shows ONLY the
  intended edits.

## Known scope note (flag for the founder)

The Monthly removal was applied to the checkout surfaces named in
the task (storefront checkout v2, buy page/BuyForm,
fee-calculator-purchase route, storefront-checkout route). The
shared libs (lib/order.ts `PaymentPlanType`,
`resolvePopupPrices`, `createCheckoutSession`, `splitInvoices`,
the bundle monthly Stripe Prices) still carry monthly support,
and POST /api/popup-onboarding still accepts monthly_6/monthly_12
— that route was NOT named in the task and its UI offers monthly,
so changing it would break its UI. Founder decision needed:
close that entry too, or leave the popup's monthly offer as-is.

## Open questions for the founder (not settled in code)

1. Standard on paper — who puts the Standard paper package in the
   mailbox? (Locked "we file" vs her "gives instructions to
   paper-mail".)
2. Pay-in-3 instalments 2–3 — auto-charge via Stripe, or stay
   invoiced/not auto-charged? (Current behaviour: invoiced, not
   auto-charged. Do NOT change without her decision.)
3. I-821D buyability — needs a DACA intake goal to buy online.
4. Popup-onboarding monthly entry — close it too? (See scope note.)
5. Static contract Monthly cross-check — the static contract
   preview was made Pay-in-3-only by the monthly coordinator
   (2b99e3d3); the live check confirmed it.

## Live steps still owed (parent / browser)

- Vercel Ready check on the new HEAD after the push.
- Run migration 0056 via the SQL Editor with founder approval,
  then verify the anonymous RPC read returns 9 add-ons and the
  storefront renders them as choices.
- `pg_policies` confirmation for the 0015 add-on policy.
- Signed-in storefront buy + real payment with the founder at
  checkout (the signed-in buy on the storefront and the real
  payment are owed live-verification steps — NOT run here).
- The fee-calc route's successUrl/cancelUrl lack APP_BASE_PATH
  (`${origin}/onboarding/popup-success?...` — pre-existing bug,
  out of scope here; the §10 live steps will catch it).
