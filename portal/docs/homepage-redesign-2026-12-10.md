# Homepage Redesign — Dec 10, 2026

Built locally only (NOT pushed). Base: GitHub main HEAD
`c49880f08971010655fc1378a7195cb9492d6ced` (fix batch 2). Founder approved
the redesign example verbatim Dec 10 ~5:29 AM ("Yes — build it exactly
like this example"), then approved additions Dec 10 ~5:39 AM, the Review
price change Dec 10 ~5:40 AM, six expert improvements Dec 10 ~5:46 AM,
and the AR-11 price note Dec 10 ~5:51 AM. All are folded into this build.

## The new home view (static-site/index.html, view-home)

- ONE slim header: the `.topbar` strip, the `.pfbanner` Path Finder
  banner row, and the `.langbar-global` explainer row are gone; the brand
  tagline reads "Document preparation · Not a law firm". The brand bar row
  carries ☰ Menu, Log In, Register / Sign Up, Cart, and EN · ES · HT
  language quick words (see Improvements). The gold language bar (full
  7-language selector + Listen) stays below it. Sticky clearance rules
  unchanged (96px).
- Hero: exactly one H1 — "Tell us your situation. See your price. Start
  your case." — the approved subline, the ladder line (Improvements #2),
  ONE quiet free-checks line (2026 Changes Check → #news, Sponsor
  Qualifier → #sponsor, Packet Health Check → #freepacketcheck), and the
  free 15-minute call line. The lone Start Here button was replaced by
  the question block (Improvements #1).
- "What do you need?" question block (Improvements #1).
- The 16 bundles, grouped (Improvements #3), with the Family Bundle full
  card + trust line inside the Family group (Improvements #4). The Fee
  Calculator machinery is untouched: bundle rows keep their tier select,
  the on-row Pay in Full / Pay in 3 choice (mhPayChoice, synced with the
  card and drawer groups), Add bundle → cart → drawer Buy now →
  /app/buy. The bundle search is now group-aware (a group heading stays
  visible only while one of its bundles matches).
- DIY self-service strip (#mh-diy, Additions #1).
- Single-form strip: I-485 from $750, N-400 from $199, I-765 from $129,
  I-90 from $129, "All 107 forms →", government fees always separate.
- Steps strip: the full 5-step flow (Improvements #6).
- Menu: exactly the 12 approved doors, unchanged. Log In is door 12 and
  also sits in the brand bar with Register / Sign Up (Additions #3).
- Footer = the information hub: Services (All 16 Bundles, All 107 Forms,
  Fee Calculator, Membership) · Help (Case Tracker, Interview Prep,
  VAWA & Safety, Find an Attorney / DOJ, USCIS Updates & Changes,
  News & Deadlines) · Company (How We Are Real, Privacy, Terms,
  Contact), the non-attorney / not-USCIS disclaimer, the government-fee
  line, and the 7 languages. Every footer data-go target is a real
  existing view (smoke-verified); USCIS Updates & Changes links to the
  real portal page /app/free-tools/2026-changes (Additions #4).

## What moved off the home view — and where it remains reachable

Nothing was deleted. The following now live in the new `view-explore`
section (reachable from the home steps strip link and the footer),
byte-for-byte the same markup: the §501.1391 notice bar; the second hero
("Find your bundle. See your price. Start your case."); the "Your path —
4 steps" card; the "Choose your help — 3 ways" card; the 4-Gate Check;
the Translator's Certification block; the client sign-off block; the
Find a Preparer / Sponsor / For Professionals cards; the master-homepage
sections (Featured tools, Services, How It Works, USCIS links, triage);
the nationwide filing card; "We will not file if…"; account protection;
email capture; the share block; trust facts; the honest note; "No call
needed"; the Lawfully comparison and the 20-reasons list; the Case
Tracker blocks; "Filing, not just tracking"; NIPTEI Pro; "I want to be a
lawyer"; "Where do you want to start?"; the Green Card Bundle price
table; "What happens after you pay"; the completeness promise; "We are
the source"; News & Deadlines. The footer's nationwide homebox and
email-capture card moved there too. All other views are untouched.

## Buy-page total fix ($1,874 flag)

Root cause: `priceBundleSelection` and `resolveBuyItemOrder` were already
correct. The bug was the buy form's DEFAULT bundle selection:
`FAMILY_BUNDLE_PRIMARY_FORMS` — five forms (I-130, I-485, I-130A, I-864,
I-693). I-765 and I-131 joined only on a Yes answer, so a client who had
picked the complete bundle on the homepage landed on /app/buy priced as
a 5-of-7 subset: $499 + $1,200 + $0 + $175 + $0 = $1,874.

Fix: `portal/src/lib/intakeCalculator.ts` adds `FAMILY_BUNDLE_ALL_FORMS`
(all seven picker forms in filing order). `BuyForm.tsx` now defaults the
bundle selection to all seven forms in both `selectedFormsFor` and
`toggleBundleForm`; the work-permit / travel questions work in both
directions (Yes keeps/restores I-765 / I-131, No removes the form,
unanswered keeps it in — the bundle includes it); labels read "Yes —
keep I-765" / "Yes — keep I-131". A complete bundle now shows the locked
bundle price on the button ($999 / $1,799 / $2,799) and resolves to ONE
`family-adjustment-bundle` tier selection at checkout. A true subset
still prices form-by-form (the 5-form subset is $1,874 Standard — that
figure was a subset price, never the bundle price).

## Founder additions (Dec 10, ~5:39 AM)

1. DIY self-service message: the homepage #mh-diy strip and the BuyForm
   options explanation both say "You can file it yourself — DIY is $25
   per form ($99 for a DIY bundle). We give you the checklist and the
   filing guide." plus the RFE truth: "If USCIS sends you an RFE,
   answering it is NOT included in self-service." DIY is shown beside
   Basic / Standard / Premium + Review + Human Review + Attorney/DOJ.
2. Prices: held at the then-locked ladder until the separate confirmed
   change below.
3. Registration + Login: Register / Sign Up and Log In are visible in
   the brand bar row (links to /app/register and /app/login); Log In
   remains menu door 12. Login behaviour is unchanged.
4. Footer news/updates links: "USCIS Updates & Changes" →
   https://immigration.niptei.com/app/free-tools/2026-changes and
   "News & Deadlines" → the static view-news section. No 404s.
5. Storefront consistency (separated second part of this build):
   `portal/src/app/p/[slug]/page.tsx` gains a shared "Your options on
   every service" card on listed storefronts — DIY ($25/form, $99
   bundle, checklist + filing guide, RFE not included), Basic /
   Standard / Premium in you-do/we-do words, Review $75 · Review Bundle
   $398.90 · Human Review $199, Attorney/DOJ, and Pay in Full or Pay
   in 3 — the same language as the main site. Presentation only:
   storefront checkout behaviour and each provider's own per-service
   prices are untouched.

## Price changes (founder-confirmed)

### Review — Dec 10, ~5:40 AM ("Yes — change Review to $75 per form and $398.90 per bundle, everywhere")

- Review: $99 → **$75 per form**. Review Bundle: $399 → **$398.90**.
  Derived math updated with it: 6 × $75 = $450; the bundle saves $51.10
  (was 6 × $99 = $594, save $195). Review + Human Review stays $199,
  Human Review stays $199, DIY stays $25 / $99 bundle. Legitimate $99s
  (DIY Bundle, I-864 / G-639 / I-102 / I-864A Basic, consultation,
  attorney subscription) are untouched.
- Surfaces: static site copy, cart JS prices (single review 75, bundle
  398.90), the comparison table rows, JSON-LD; portal copy across buy,
  free-tools, storefront, pricing, components and libs; `serviceTiers.ts`
  review tier priceUsd 75; `stripePrices.ts` amountCents 7500 / 39890.
- Stripe — SWAP DONE (Dec 10, 2026): the two new Prices were created on
  the live immigration account `acct_1UVh7DPfd9SRUcvh` in the Stripe
  dashboard and verified there, and the `review_form` / `review_bundle`
  priceIds in `stripePrices.ts` are now swapped to them: review_form
  $75.00 = `price_1Ul52VPfd9SRUcvh73csgBKR` (product
  prod_Vgpmx0GY9cE9Th), review_bundle $398.90 =
  `price_1Ul531Pfd9SRUcvhJjVgDpeb` (product prod_Vgpm31EqhnRNlS). The
  retired $99 / $399 Prices (price_1UfS6TPfd9SRUcvhBTRVKrvQ /
  price_1UfS71Pfd9SRUcvhCNJTdWVJ) are retired from sale only — NOT
  deleted or archived (standing rule). The locked-price count the smokes
  assert is 132 — exactly what it means: LOCKED_STRIPE_PRICE_COUNT is the
  number of sale-price ENTRIES in stripePrices.ts, and the swap changed
  3 entries' IDs in place (review_form, review_bundle, ar-11_basic), so
  the count does not move. The code now references 132 distinct live
  Prices for sale; counting every Price that exists on the account for
  these products, there are 135 (the original 132 plus the 3 new ones),
  of which the 3 retired ones are no longer referenced anywhere in code.
  (An earlier draft of this note predicted "134" — that conflated entry
  count with Prices-created and predated the AR-11 swap; 132 entries /
  135 existing Prices is the correct statement.) The stripe smoke's old
  "every ID starts with price_1Uf" assertion was likewise updated: the
  Dec 10 Prices start with price_1Ul, so the smoke now asserts every ID
  carries the account fragment Pfd9SRUcvh.
- VAWA: the price change touched exactly ONE token inside the VAWA view
  ("Review $99 per form" → "$75"). Verified by token diff against the
  pre-redesign baseline: same length, that token only. The redesign
  smoke asserts the VAWA section is byte-identical to baseline after
  normalizing that one founder-ordered token back. Teaching content,
  examples, and the safety box are untouched.

### AR-11 — Dec 10, ~5:51 AM ("For AR-11 put $20 USD")

- AR-11 Basic ("we prepare it"): $25 → **$20**. Standard $40 / Premium
  $60 unchanged. DIY for AR-11 stays $25 (the founder is settling the
  DIY-vs-prepared wrinkle separately; nothing applied there).
- Surfaces: `stripePrices.ts` ar-11_basic amountCents 2000 — ID SWAP
  DONE (Dec 10, 2026): the new $20 Price was created on
  acct_1UVh7DPfd9SRUcvh in the Stripe dashboard (product
  prod_VWlBxtPi0sNiZS) and ar-11_basic now points at
  `price_1Ul53cPfd9SRUcvhrST6Cddg`; the retired $25 Price
  (price_1UfRlJPfd9SRUcvhjluEjR4o) stays in Stripe, never deleted or
  archived; the static forms-directory row tiers [20,40,60] (its DIY
  field stays 25) and the AR-11 tiers card copy.
- NOT applied (pending the founder's tap): the $129-flat question for
  I-765, I-90, I-912, I-102, G-325R, I-864, I-864A.

## Expert improvements (founder-approved Dec 10, ~5:46 AM)

1. "What do you need?" question block under the hero: Family Green Card
   · Citizenship · Renewal or TPS · Not Sure — four equal tappable
   answers. Each routes into the existing Path Finder with the choice
   carried in: `pfGo()` pre-sets the Path Finder's own selects
   (Family → goal "greencard"; Citizenship → who "self-citizen" + goal
   "citizenship"; Renewal or TPS → goal "renewal"; Not Sure → untouched,
   exactly the old Start Here path), then opens it. Verified in jsdom.
2. Ladder line under the headline: "Start at $25 doing it yourself. Add
   help only where you need it: Review $75 a form · $398.90 a bundle ·
   or we prepare it for you." No general "from $129" prep price was
   added (it would be untrue — AR-11 Basic is $20, I-912 $39).
3. The 16 bundles grouped under 4 plain headings, every bundle exactly
   once: Family (1, 2, 3, 12) · Citizenship & Renewals (5, 6, 4, 9) ·
   Protection (8, 7, 13, 14, 15) · Work & Status (16, 11, 10). Rows
   were reordered in the table; all row machinery is keyed by
   data-bundle, so cart behaviour is unchanged.
4. Trust line beside the Family Bundle card: "Prepared by The Feet
   Washers, Inc. · Check how we are real →" → the real view-checkreal
   section.
5. Top-bar languages: EN · ES · HT as visible tappable words in the
   brand bar row, implemented as `.gl-langbtn` buttons with
   data-glang — the site's existing language mechanism binds and syncs
   them with the full 7-language menu (jsdom-verified: clicking top-bar
   ES activates ES in the menu and deactivates EN). No second
   translation system.
6. Post-signing line after Step 5 of the flow strip: "After you sign,
   your case opens in your portal and you see every next step, every
   document, every deadline." The strip now spells out all 5 steps
   (questions → forms & price → account & info → Pay in Full or Pay in
   3 → sign the payment agreement with total, dates, the 50%
   missed-payment rule, and the non-refundable fee shown before
   payment), matching the live flow.

## Verification

- `tsc --noEmit`: 0 errors. Production build: success, 316 static pages.
- New smoke `smoke-homepage-redesign-2026-12-10`: 28/28 (redesign,
  buy-total fix, additions, price changes, improvements).
- jsdom visitor paths (agents/homepage-redesign-20261210/
  verify-redesign.mjs): 56/56 — home structure and order, 12 doors,
  header/footer, Explore, bundle row Pay in Full → cart → /app/buy
  (plan=full_upfront), Pay in 3 Premium (plan=installments_3),
  single-form add, burger, cart drawer, question-block routing +
  preselects, language quick-word sync, grouped search behaviour,
  mobile CSS rules, no street address.
- Regressions: fixbatch 15/15, fixbatch2 11/11, removals 40/40,
  seo-leadgen 176/176, changes-2026 99/99, pay-in-3-autocharge 12/12,
  pay-in-3-new-parts 14/14, storefront-checkout-v2 49/49,
  fee-calculator-account-purchase 114/114, cheatsheet-static 16/16,
  master-homepage 21/21, stripe 33/33, tier-bundle 57/57,
  founder-routing-uscis 57/57, instant-chat 42/42,
  professional-pricing 13/13.
- Pre-existing failures (fail identically on the pristine c49880f0
  baseline; NOT caused by this build): smoke-diy-extras ("resume URL
  points at the DIY page…") and smoke-founder-routing-leads ("slugged
  lead POST -> 201").
- Locked Stripe price count: 132. VAWA: byte-identical except the one
  founder-ordered price token (see above). JSON-LD: no street address.

## Smoke assertions changed — complete list

Redesign smoke (new file; assertions written for this build, then):
- VAWA check rewritten: byte-identical after normalizing the single
  founder-ordered Review price token ($75 → $99). Reason: the Dec 10
  price change says "everywhere"; the token diff proves nothing else
  in VAWA moved.
- Hero check rewritten: the lone Start Here button is gone (replaced by
  the question block, Improvements #1); the ladder line is asserted
  instead.
- Steps check rewritten: 3-step strip → the full 5-step flow +
  post-signing line (Improvements #6). The three original step texts
  remain and are still asserted.

smoke-fee-calculator-account-purchase.ts:
- "Yes — add I-765" → "Yes — keep I-765" (buy-total fix changed the
  question's semantics).
- Two check titles/comments retitled: the primary-forms constant now
  pins the 5-form SUBSET baseline (still true), not the default
  selection (now the complete bundle).
- "buy form does not show Review $99" → $75 (price change).

smoke-cheatsheet-homepage-static.ts:
- "review ladder missing" pin: Review $99 → $75 (price change).
- Bundle row order assertion: 1..16 numeric → the founder-approved
  group order [1,2,3,12,5,6,4,9,8,7,13,14,15,16,11,10] (Improvements
  #3). Every bundle still appears exactly once.

smoke-tier-bundle.ts:
- Review pins $99 / $399 → $75 / $398.90 (copy + LOCKED_PRICE_BY_KEY
  amounts 7500 / 39890).

smoke-changes-2026.ts, smoke-founder-routing-uscis.ts,
smoke-founder-routing-leads.ts, smoke-instant-chat.ts,
smoke-paywall-interview.ts, smoke-professional-pricing.ts:
- Review $99 pins/labels → $75 (price change; the underlying strings
  and scanner value changed with it).

smoke-diy-extras.ts:
- review_form / review_bundle amount pins 9900 / 39900 → 7500 / 39890.

No other assertions were changed. All static smokes pass unchanged
apart from the above because moved content remains in the file.
