# Professional pricing + dashboard single-case flow — Dec 4, 2026

Built in mirror `~/workspace/.verify-prof-pricing-dashboard`, base GitHub
main `2bdb0761` (Filing Companion), merged onto `423dd60` before push (the
buy follow-ups push landed mid-build: it touched `intakeCalculator.ts` in
comments + the `FAMILY_BUNDLE_PRIMARY_FORMS` filter only — no overlapping
hunks; stash → reset → stash pop, applied cleanly, no conflicts). Founder
go-ahead granted Dec 4 ~6:57 AM for THIS copy ("Yes, go ahead with this
copy", tapped + typed).

## Part A — Professional pricing

A professional's storefront is the cheatsheet filled with their services.
The platform's locked prices are the default. A professional may set their
OWN price per service (existing `professional_form_fees.custom_fee_cents`)
and add their own services as new `professional_addons` rows with
`is_locked_price=false`.

- New `src/lib/professionalPricing.ts`: own-price range ($1–$10,000, whole
  dollars; $0 means "not set"), lookup, sanitize, and
  `loadOwnFormPrices` — which returns `{}` for the founder, so her
  storefront ALWAYS uses locked prices. The whole Family Adjustment Bundle
  keeps the locked bundle price ($999 / $1,799 / $2,799) by construction:
  its prep-item key never appears in the own-price map. DIY ($25), Review
  ($99), Human Review ($199) and speed fees (Rush +$199, Express +$399)
  stay locked.
- Charge resolution changed in `intakeCalculator.ts` (`computePrepTotal` /
  `validateIntakeOrder`), `intakeOrder.ts`, `popupOnboarding.ts`
  (`resolvePopupPrices`), `storefrontCheckout.ts` (fulfillment re-validates
  from the checkout-time map stored in the cart marker), `checkoutSession.ts`
  (custom items inline `price_data`, custom-only carts, Pay-in-3 custom
  fallback), and `src/app/api/storefront-checkout/route.ts` (loads own
  prices after profile lookup; disables the single-Price fast path when
  custom items exist). An own price replaces the tier price entirely for
  that form — the tier chooses the service level, not the price.
- New `src/app/api/professional-pricing/route.ts` (GET/POST, owner-only):
  founder setPrice refused, quoted-form setPrice refused, locked add-ons
  immutable, own add-ons CRUD. SetPrice 0 clears (upsert to 0; the loader
  treats 0 as "not set").
- New `src/app/portal/pricing/page.tsx`: back-office price/service editor.
- Storefront display (`src/app/p/[slug]/page.tsx`): an own-priced form shows
  "This professional's price … at any tier — the tier chooses the service
  level, not the price"; otherwise the locked tiers stand. The "$0.00"
  listed-fee line is hidden when no price is set. Own prices are shown as
  theirs, never as the platform's locked prices. The 9 LOCKED_ADDONS stay
  locked and unchangeable.

## Part B — Dashboard single-case flow

New unified case workspace page `src/app/portal/case/[caseId]/workspace/page.tsx`
(new route + new components, no existing dashboard rewritten), tying together
in one view:

1. Case header (real case from GET /api/my-cases: forms, status, client /
   provider, open balance, document counts, next step).
2. Missing documents — the real bundle completion check
   (`BundleCompletionCheck`), with the preparer override where the caller
   may use it.
3. Client uploads — new `src/components/case-workspace/CaseUploads.tsx`
   (list + upload through the existing POST /api/documents/upload; JPEG /
   PNG / PDF, max 10 MB; 5 real vault categories; retake note shown).
4. Document review queue — `DocumentReviewQueue` with a new optional
   `caseId` prop (client-side filter; without it the whole queue renders
   exactly as before).
5. In-dashboard email composer (`DashboardEmailComposer`, scoped to the case).
6. Deadlines — only the case's real dates (opened, assigned, last USCIS
   status check); when no deadline is on file the page says so plainly. No
   example deadlines.
7. Case status — `CaseStatusInlineChecker` reused, already mounted pattern
   (not rebuilt).

New `GET /api/cases/[id]/documents` route: lists the case's vault rows
(file name, category, review status, retake note, upload date, uploader
role). A missing case and a non-participant get the same 404.

Role gates: only the assigned provider / admin / founder / owning client /
assigned law student — enforced by loading the case only from the caller's
own `/api/my-cases` list. The client never sees the review queue or the
email composer; status save (`canSave`) and bundle override
(`canOverride`) are assigned-provider / admin only.

## Mount follow-up (NOT done here — another coordinator owns the files)

The case cards in `RealCasesSection.tsx` + the Command Center
(`PreparerDashboard.tsx`) are owned by the Filing Companion mount
coordinator (pushed Dec 4 ~7:22 AM, commit `6b41b22b`, which added the
"Filing Companion →" link on each case card). A "Case workspace →" link
belongs on each case card there, in a small follow-up push once that
coordinator lands. This build does NOT edit those files. The workspace
page itself already links back to the Filing Companion
(`/portal/filing-companion?caseId=…`).

## Verification (re-run on the merged tree at 423dd60)

- `tsc --noEmit`: 0.
- Production build: 0 (compiled successfully, 206 static pages). New routes
  present: `/api/professional-pricing`, `/portal/pricing`,
  `/portal/case/[caseId]/workspace` (7.33 kB).
- New smokes: `scripts/smoke-professional-pricing.ts` 13/13; `scripts/smoke-case-workspace.ts` 8/8.
- Regressions: `smoke-storefront-checkout-v2` 49/49,
  `smoke-popup-onboarding` 35/35, `smoke-tier-bundle` 57/57,
  `smoke-professional-dashboards` 104/104, `smoke-filing-companion` 12/12,
  `smoke-fee-calculator-account-purchase` 114/114,
  `smoke-uscis-filing-guides` 422/422, `smoke-real-cases` 88/88.
- No charges, no real accounts, no deletions, no founder data changed.

## Still owed (live verification, needs the parent / founder)

- Snapshot-push from a GitHub-faithful mirror (re-verify base against the
  NEW GitHub main HEAD at push time — HEAD moved to `3ec6e79` (all-forms),
  then `6b41b22b` (filing-companion mount), then `423dd60` (buy follow-ups)
  during this build; merge onto the then-current HEAD, never overwrite;
  append the sync record, never overwrite it).
- Vercel Ready check on BOTH projects on the new HEAD + live spot-check.
- Signed-in live checks: set an own price on a NON-founder test professional
  → storefront shows it as theirs → checkout charges exactly that price;
  founder storefront (`/p/ernaj`) always locked; workspace renders
  email / missing-docs / uploads / review / deadlines / status in one view;
  role gates hold. These need a signed-in session and must NOT be claimed
  until run.
