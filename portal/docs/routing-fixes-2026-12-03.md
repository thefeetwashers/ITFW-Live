# Founder-Routing Fixes — Live-Verification Failures (Items 3, 8, 9 + Notes)

**Date:** Dec 3, 2026
**Status:** BUILT LOCALLY + VERIFIED, **NOT pushed, NOT deployed, no Supabase writes.**
**Repo:** thefeetwashers/ITFW-Live.
**Base note (flag, not blocking):** the task named GitHub main HEAD
`652db46b`, but no worker in this run could verify it — local git HEAD is
`0bac70d` ("ITFW Live: static Live Public webapp"), `portal/` is untracked
in local git, and no git remote is configured. All work was done on the
working-tree files as found, which already contained the 652db46b USCIS
sandbox build. **The parent must confirm the push-manifest → HEAD mapping
before any push.**
**How it was built:** 4 parallel streams (one per item group) + coordinator
integration. The coordinator also fixed two gaps the streams surfaced
(the draft-email second caller; the founder's booking queue never loading).
No stream touched another stream's files; DEPLOY.md was not edited (its
section is for the push step).

**What this build fixes:** the failures found by the live 9-item verification
of the founder-routing build (browser task Dec 3, 2026, 12:23–12:45 PM EST,
commit 5e1a7ae9) — Item 8 (home-page CTAs), Item 3 (provider-less booking),
Item 9 caveats (`?slug=` ignored), the Item 2 note (`/portal?caseId=` shows
example content), the Stripe 501 note, and the draft-email hardening flagged
by the USCIS sandbox build. The routing build's report is
`portal/docs/founder-routing-build-2026-12-03.md`.

**Constraints held (verified):** locked prices unchanged — 132 distinct
Stripe Price IDs in `portal/src/lib/stripePrices.ts`
(`LOCKED_STRIPE_PRICE_COUNT` is 132; smoke-stripe §1 passes); founder
exemption intact (`/api/checkout` still refuses a preparer-subscription
session for the founder via `isFounderExempt`; register-role exempt;
smoke-founder-routing-payments 46/46); no email-template changes (the
email-consistency build is queued next); no chatbot; no tax-preparer
referral (rejected by the founder, never built); v33 design unchanged
except the CTA/checkout retargets in §1.

---

## 1. Item 8 — home-page CTAs never land on /p/ernaj

### What was wrong (evidence)

Two separate causes, one in the deployment and one in the code:

**(a) The deployed static site is serving stale HTML — the 24 retargeted
CTAs are correct in the repo.** The routing build changed 24 service CTAs in
`index.html` to `https://immigration-niptei.vercel.app/p/ernaj` (new tab,
`data-go` removed). The tree still has all 20 lines / 24 anchors correct.
The site's JavaScript intercepts **only** `a[data-go]` clicks
(`index.html:5508` and `:5578`), so a click on a retargeted CTA cannot
scroll in-page — it must open a new tab. The live test clicked "Choose a
Form" and "Open the Path Finder" and both scrolled in-page only, which is
only possible if the live site is serving pre-5e1a7ae9 HTML. A fresh fetch
of `https://immigration.niptei.com/` (Dec 3, ~12:56 PM EST) shows no
`vercel.app/p/` link target anywhere in the extracted page. **The fix for
the deployed site is a redeploy of the Vercel project `itfw-live` — not
code, and not in this run.** This local fix changes nothing live until
that redeploy happens and the CTAs are re-tested live.

**(b) The cart checkout was never retargeted — and it ends in a fake order
confirmation.** The live test also clicked the Green Card Bundle "Basic —
$999" tier (selected the tier only), "Add bundle to cart" (cart became 1,
no navigation), then cart Checkout (showed the in-page "✓ Order
Confirmation — Thank you — your order is confirmed" with no payment, no
Stripe session, no email). None of those buttons was among the 24
retargeted CTAs. The bundle tier buttons are choice controls — selecting a
tier in-page is correct behaviour, not a failure. But the checkout action
completing in a fake confirmation is a real defect: a visitor leaves
believing they ordered.

### What changed

- `index.html` — **cart checkout `#ctCheckoutBtn` handler** (~:7191):
  after the existing guards (empty-cart message; payment-choice guard),
  instead of filling the `ocItems` / `ocSvc` / `ocPay3` / `ocPayChoice`
  fields and calling `go("orderconfirm")`, it now opens
  `https://immigration-niptei.vercel.app/p/ernaj` in a new tab
  (`window.open`, `_blank` + `noopener`), closes the cart drawer, and
  toasts "Opening Erna Julien's storefront to complete your order — your
  cart selection stays saved in this tab." The cart stays a truthful
  selection preview (payment-choice stamping + `renderCart()` kept).
- `index.html` — **storefront checkout `#sfCheckoutBtn`, second handler**
  (~:6895): the one other purchase-completing button found by the sweep.
  It also filled the order-confirmation fields and ended with
  `go("orderconfirm")`. Same retarget, after its existing guards (Complex
  RFE return, payment-choice guard, $0-total return). Its first handler
  (renders the in-page "Request ready" summary) was left alone — it takes
  no payment and never navigated to the confirmation.
- After this change there are **0 calls to `go("orderconfirm")`** left in
  the file. The Order Confirmation section itself (:5058) is untouched —
  it is now unreachable from any purchase flow (still reachable via
  in-page nav links as the live order-page mirror).
- Deliberately left alone: `addToCart` / `addDIY` / `addReview` (they only
  push to the cart + `renderCart()` + toast, never navigated anywhere —
  covered by the checkout retarget); `#lsHireBtn` (law-student "Start My
  Case" renders an in-place preview explicitly labelled "Static-page
  preview only — nothing was charged or saved", takes no payment, never
  calls `go("orderconfirm")`); invoice buttons (not purchases); all
  button labels, locked prices, and v33 design.

### Verification

`portal/scripts/smoke-founder-routing-static.ts` — **14/14 checks pass**
(founder-URL count updated 24 → 26: 24 CTA anchors + 2 checkout
`window.open` calls; new checks that both checkout handlers open the
founder URL in a new tab, that no checkout handler anywhere still renders
the in-page confirmation, and that no `[data-add]`/DIY/Review handler
does).

---

## 2. Item 3 — provider-less booking had no working flow

### What was wrong (evidence)

- `/book`, `/booking`, `/consultation`, `/appointments`, `/contact` all
  404 on the portal — no provider-less booking page existed.
- The portal "Book a call / office visit" button fired
  `alert("Example only — booking is not connected in this build.")`.
- The `/p/ernaj` call-request form said "Call request collected" — but
  it saved the request as a `preparer_leads` **lead** (via `insertLead`),
  never as a booking. The live test checked `consultation_requests` (0)
  and `preparer_appointments` (0) and correctly found nothing there; it
  did not check `preparer_leads`, where the request did land. So the
  request reached the founder's Lead Sheet but never her booking queue,
  and had no Accept / Propose / Decline workflow.
- **The API itself was already correct:** POST `/api/bookings` defaulted
  provider-less requests to the founder and stored them in
  `preparer_appointments`. The failures were all at the call sites and
  the missing page — plus one more the live test could not see: the
  founder's queue component never loaded anything (see "Queue fix").

### Canonical-table decision

**`preparer_appointments` is the ONE canonical table for booking
requests. No second write path was created.** Reasoning: the API already
writes there (migrations 0012 + decision columns 0017), GET reads there,
and the Accept / Propose / Decline workflow (PATCH decision) operates on
those rows. `consultation_requests` (0017) is a separate table that
nothing writes to and nothing reads for the queue — routing bookings
there would split the queue and orphan the decision workflow.
`preparer_leads` stays for enquiries / quotes / orders only.

### What changed

- **NEW `portal/src/app/book/page.tsx`** — `/book` no longer 404s
  (`/booking`, `/consultation`, `/appointments`, `/contact` still 404 —
  out of scope; `/book` is the one canonical page). Client component with
  `<Suspense>` around `useSearchParams`. Fields: name*, email*, phone
  (optional), mode phone/video/in_person, length 15 min free / 30 min $99
  via locked `bookingPriceCents`, time preference weekday/evening/weekend/
  any, preferred time (free text), language (all 7 platform codes, native
  labels), timezone (default `America/New_York`). No provider → POSTs
  with no `preparerId` and no `providerSlug`, so the API's founder
  default applies; `?provider=<slug>` is passed through as
  `providerSlug`. The founder id is never hardcoded in the page (the API
  owns the default). Success shows the real confirmation **including the
  returned `note`**; failure shows the honest API error and never claims
  the request was collected. Copy stays honest: calendar NOT connected,
  request collected only, the professional confirms the time directly.
- **`portal/src/app/api/bookings/route.ts` (POST)** — new `providerSlug`
  param, resolved server-side by `resolvePreparerBySlug()` (the same
  `professional_profiles.slug` lookup `/api/leads` uses). An unknown slug
  **400s and saves nothing** — never a silent founder fallback.
  Precedence: `providerSlug` > `preparerId` > verified-caller (new, see
  below) > founder default; if both slug and id are given and resolve to
  different accounts → **400**. `routedToFounder` is true only when
  neither was given — an explicit `providerSlug: "ernaj"` lands on the
  founder with `routedToFounder: false`, mirroring `/api/leads`.
  **Rate limiting was absent — added**, mirroring `/api/leads` exactly
  (`PUBLIC_INTAKE_LIMIT`, 10/min per IP, honest 429). **Phone schema
  gap (found, not fixable without a migration):** `preparer_appointments`
  has NO phone column (0012 base + 0017 decision columns + 0036 video
  columns only). No migration was in scope, so a supplied
  `requesterPhone` is kept in the free-text `preferred_time` as
  `"… — Phone: <number>"` where the professional reads it, rather than
  being silently dropped. A later migration adding `requester_phone`
  should store it cleanly and drop this fold-in.
- **`portal/src/app/p/[slug]/page.tsx` — `submitBooking` ONLY** — now
  `fetch` POSTs `/api/bookings` with `preparerId: profile.account_id`
  (chosen over `providerSlug`: the page already has the profile row, so
  no extra lookup and no slug ambiguity). The `insertLead` call for
  bookings is **removed** — one canonical write. Success shows the real
  confirmation with the returned `note`; failure shows the honest error
  and **never** claims "Call request collected" when nothing was stored.
  Two directly-attached false statements fixed in the same change: the
  header comment (said free-call requests go to the Lead Sheet) and the
  referral paragraph under the booking form (claimed a referral source is
  recorded — bookings have no referral columns). `insertLead` itself,
  `submitQuote`, and `submitOrder` are untouched and still use it.
- **Queue fix (coordinator, after stream B reported it):**
  `portal/src/components/preparer/AppointmentsRenewals.tsx` — mounted in
  `PreparerDashboard` (line 233, default "command" tab) — **seeded its
  list with one hardcoded `EXAMPLE_REQUEST` ("Example Client B"), had no
  `useEffect`/GET on mount, and only POSTed (a manual "Log request"
  that sent `preparerId: "example-preparer"`, an id that matches no
  account, so the insert always failed) and PATCHed decisions. A request
  stored in `preparer_appointments` never appeared in the founder's
  queue. Fixed: the component now loads the signed-in professional's own
  rows from GET `/api/bookings` on mount (Bearer token, same pattern as
  CaseStatusSync); loading / error / honest empty states ("No
  consultation requests yet — new requests from your storefront and the
  /book page appear here."); the example seed and its local-only decision
  branch are gone; "Log request" sends the session token and no id (the
  route derives the caller — see below). Renewal sections untouched.
- **`portal/src/app/api/bookings/route.ts` (GET + POST, coordinator):**
  GET is now Bearer-scoped — no token → 401; no `preparerId` → the
  caller's own requests; a `preparerId` that is present must be the
  caller's own account (anyone else's list → 403; admins use the admin
  read views). Reads use the service-role client: the RLS policy
  (`preparer_id = current_account_id()`) makes the anon client return
  zero rows for every list, so the old anon read was a blind empty list,
  not a real one. POST: when no slug/id is given and a session Bearer
  token is present, the request is recorded under the verified caller
  (the dashboard "Log request" case) — never the founder; a token that
  is present but does not verify fails closed (401). Guests (`/book`,
  storefront) send no token and keep the founder default.
- **`portal/src/app/portal/page.tsx`** — the "Book a call / office
  visit" button is now `<Link href="/book">`, same tab (see §4 for the
  rest of that file's changes).

### Verification

`portal/scripts/smoke-founder-routing-leads.ts` — **118/118 assertions
pass** (64 pre-existing + 39 new in §12–§14 + 15 new in §15). New
checks: slugged booking → 201 under the other preparer; explicit
`"ernaj"` → 201 on the founder id with `routedToFounder: false`; unknown
slug → 400 naming the slug, nothing saved; slug/preparerId conflict →
400, nothing saved; phone kept in stored `preferred_time` (with and
without a preferred time); 11th booking POST in a minute → 429 with
"Too many booking requests", nothing stored; static call-site checks for
`/book`, `submitBooking`, and the canonical table; §15 queue checks —
GET with the founder token returns only the founder's rows (2 founder,
no other), another account's id → 403, no token → 401, POST with a token
and no ids stores under the verified caller, an invalid token 401s and
stores nothing, and the queue component fetches on mount with the token,
seeds no example row, and its Log request sends no id.

---

## 3. Item 9 caveats — `?slug=` ignored; `/intake` ignores `?provider=`

### What was wrong

- `/leads?slug=<slug>` routed to the founder — `LeadGeneratorFromParams`
  read only `params.get("provider")`.
- `/intake?provider=<slug>` always showed Erna — `intake/page.tsx` had
  no provider/slug handling at all, so `SmartIntakeCalculator` always
  received no slug and defaulted to the founder.
- `/p/[slug]` pages do **not** link to `/leads` or `/intake` with query
  params — they embed `<SmartIntakeCalculator providerSlug={slug} />`
  directly. The only in-app builder of `/leads?...` links is
  `withRouting()` in `free-tools/page.tsx`, which uses **`?provider=`**
  (plus `?ref=`). So `?provider=` is the established convention;
  `?slug=` is the new alias (matching the "slug" naming on `/p/[slug]`).

### What changed

- `portal/src/components/leads/LeadGeneratorFromParams.tsx` —
  `providerSlug = params.get("provider")?.trim() ||
  params.get("slug")?.trim() || null`; `?provider=` wins when both are
  present, an empty value counts as absent (a bare `?provider=` never
  blocks `?slug=`). The founder default line is untouched: only "neither
  param + no referral code" falls back to `FOUNDER_SLUG`.
- `portal/src/app/leads/page.tsx` — comment only, documents the alias.
- `portal/src/app/intake/page.tsx` — client component, now reads
  `?provider= ?? ?slug=` via `useSearchParams` and passes
  `providerSlug={providerSlug ?? undefined}` to `SmartIntakeCalculator`,
  restructured into `IntakePageContent` behind a `<Suspense>` wrapper
  (same split as `/leads` — required for `useSearchParams` in a
  prerendered page). `SmartIntakeCalculator.tsx` was **not** touched —
  it already keeps a present slug verbatim.
- A present slug/provider is never overridden by the founder default, on
  either page.

### Verification

`portal/scripts/smoke-founder-routing-leads.ts` §11 (11 checks) and
`portal/scripts/smoke-real-cases.ts` §8 — both pass inside the 118/118
and 88/88 runs: both params read on `/leads` and `/intake`,
provider-wins ordering, founder default intact, slug passed to the
calculator, `<Suspense>` wrap, calculator untouched.

---

## 4. Item 2 note — `/portal?caseId=<real id>` shows example I-130 content

### What was wrong (root cause)

In `portal/src/app/portal/page.tsx` itself — **not** in
`RealCasesSection` or `/api/my-cases` (both read first, both untouched;
`/api/my-cases` is correct — server-side scoping, 401s a guest — and
`RealCasesSection` only ever renders real rows). The my-cases effect
returned early for a guest (`if (!token) return;`), leaving
`myCases === null`, and `null` meant three different things (not checked
/ not signed in / check failed) — all of which fell through to the final
`else` branch rendering the full example I-130 dashboard. The live
test's guest landing (intake does not sign the visitor in) hit exactly
this path.

### What changed

- `portal/src/app/portal/page.tsx` — new `casesState`
  (`"loading" | "signed-out" | "signed-in" | "unavailable"`). Render now
  branches, in order: (a) `?caseId=` present + check running →
  "Checking your case…" (no example flash); (b) `?caseId=` present + not
  a real case the session can see → honest state "No case is loaded for
  this link — case {id} is not in this account", with wording that
  distinguishes **not signed in** ("Sign in as the client to see the
  case" + `/login` link, plus a note that starting intake does not sign
  you in) from **signed in, no matching case** (no cases → `/intake`
  link; has other cases → "View your cases" → `/portal`) and **check
  failed** ("couldn't be checked… nothing is shown rather than
  guessing"). That branch contains **no example content anywhere** — no
  tracker, payment, renewal, or example sections, no "See an example
  case" button. (c) Unchanged: real cases → `RealCasesSection`; signed-in
  client with no cases → honest empty state + explicit opt-in example
  button; everyone else → labelled example dashboard, example only after
  the explicit click.
- Same file: the "Book a call / office visit" button is now
  `<Link href="/book">Book a call / office visit</Link>`, same tab, same
  styling. The remaining `alert(` in the file is the unrelated "Download
  Signed Service Agreement" placeholder — left as-is.

### Verification

`portal/scripts/smoke-real-cases.ts` — **88/88 checks pass** (12 new §8
checks: state tracking, signed-out vs signed-in wording, unmatched gate,
honest state + `/login`, loading state, positional checks that the
unmatched branch sits before the example dashboard and holds no
`EXAMPLE_` data and no example button, `/book` link, alert gone).

---

## 5. Item 5 — Stripe 501 note on the registration page

### What was wrong (root cause)

**(a) Stale hardcoded string — confirmed. (b) Wrong key name — ruled
out. (c) Env genuinely missing on the live deployment — cannot be decided
from the repo; the fix makes the page report the live truth either way.**

Evidence: `CheckoutSummary.tsx` (old `:76` `CHECKOUT_MESSAGE` const and
`:173` footer) rendered a static claim — "STRIPE_SECRET_KEY is not set in
Vercel / .env.local yet, so checkout returns 501" — with no fetch, no
check, no state. It would say 501 on any deployment, keys or no keys.
(b) is ruled out: code reads exactly one name, `STRIPE_SECRET_KEY`, via
`getStripe()` (`portal/src/lib/stripeClient.ts`), and `.env.example`
lists the same canonical name. The $49/mo listing checkout goes through
POST `/api/checkout` → `getStripe()` → 501 only when that key is absent;
`subscription_preparer` (`price_1UfRQoPfd9SRUcvhJCKYrmoX`, $49/mo) is
validated against the locked map. (c) is undecided: no evidence in the
repo of the Nov 28 key-set — the only Nov 28 Stripe reference is the
webhook `form_code` fix; the working-tree `DEPLOY.md` §2 still says
`STRIPE_SECRET_KEY` "Not read yet / Needs founder Stripe account
confirmation (asked Nov 16, still unanswered)", which is stale either
way. **What decides it:** after deploy, load the registration page — the
new live status read shows "connected" or "not connected" — and/or check
in Vercel that `STRIPE_SECRET_KEY` is set on the live deployment.

### What changed

- `portal/src/app/api/checkout/route.ts` — added `GET` returning
  `{ stripeConfigured: boolean }` only (via `getStripe() !== null`; no key
  material, no secret, no checkout started). `POST` untouched, including
  the founder-exemption refusal for `subscription_preparer`.
- `portal/src/components/onboarding/CheckoutSummary.tsx` — fetches
  `GET /api/checkout` on mount (`stripeConfigured: boolean | null`;
  `null` = still checking, claims neither state). Configured → "Stripe
  checkout is connected…"; not configured → the honest 501 note; the "How
  checkout works" button shows the message matching live status. Old
  `CHECKOUT_MESSAGE` const deleted. Founder-exemption branch untouched.
- No real checkout was started, nothing charged, no email sent.

### Verification

`portal/scripts/smoke-stripe.ts` — **33/33 assertions pass** (§8: GET
`/api/checkout` with a key set → 200 + `stripeConfigured: true`, with no
key → `false`, asserting no key material in either response; §9: source
checks that `CheckoutSummary` fetches the live status, shows the
connected state, and no longer contains the old hardcoded 501 claim or
`CHECKOUT_MESSAGE`; §1: the 132-price lock check).

---

## 6. Item 6 — draft-email auth hardening

### What was wrong (two defects, one route)

1. **Unverified caller id:** POST `/api/case-status/draft-email` took
   `professionalId` from the request body with no verification — the same
   flaw class as the Dec 3 BYO messaging and `changedBy` fixes. Anyone
   could send a draft-email as any professional.
2. **Blind read (confirmed):** the route read `cases` + `accounts` through
   `getSupabase()` (`portal/src/lib/supabase.ts` = anon key, no session,
   no `auth.setSession` anywhere in the route), so under RLS
   (`cases_select`: `client_id` or `assigned_provider_id =
   current_account_id()`) anon matched zero rows for every real case and
   `.single()` failed — the exact bug the Dec 1 `/api/dashboard-email`
   fix solved.

### What changed

- `portal/src/app/api/case-status/draft-email/route.ts` —
  `resolveDiyCaller(req)` FIRST (401 no/invalid token, 403 no account,
  501 Supabase unconfigured); `professionalId = caller.accountId`,
  `body.professionalId` never read (removed from the contract comment and
  code; unused `UUID_RE` import removed); participation enforced via
  `myCasesScope(callerRole)` + `assigned_provider_id` — assigned provider
  or admin/founder only, others get the same 404 "Case not found"; case
  + caller-role + client reads moved to a local `serviceClient()`
  (service-role, `admin ?? supabase` fallback, mirroring
  `/api/case-status`); sender role derived from the verified caller's
  real role (attorney/nonprofit/admin/preparer) for the in-app copy and
  audit trail (was hardcoded `"preparer"`); in-app copy now always
  attempted (a verified sender always exists); audit `actor_id` = the
  derived id. `GET` (metadata-only templates) unchanged. Writes stay on
  the anon client, exactly as `/api/case-status` does — see the caveat in
  "Open items".
- `portal/src/components/nextstep/OneClickActions.tsx` — `draftEmail()`
  now sends the session Bearer token via the existing `sessionToken()`
  helper (same pattern as `sendStatusUpdate` / `DashboardEmailComposer`),
  reports "Sign in first…" with no token, and never sends
  `professionalId` (it never did — now guaranteed). Also fixed a latent
  display bug in the same function: the preview response carries
  `draft.subject`, not top-level `subject`, so it previously always
  showed "(no subject)".
- **Second caller (coordinator fix, found after stream D reported):**
  `portal/src/components/preparer/CaseStatusSync.tsx:274`
  (`sendDraft()`) also called POST `/api/case-status/draft-email` with NO
  Bearer token and WITH `professionalId` in the body. After the hardening
  it would 401. Fixed the same way: sends the session token (the file
  already had a `sessionToken()` helper), reports "Sign in first…" with
  no token, and no longer sends `professionalId` (the prop is still
  accepted for backward compatibility with callers but is ignored — the
  route derives the sender). Verified there are no other fetch callers:
  the only other mentions are comments in `draftedEmails.ts` and
  `dashboard-email/route.ts`.

### Verification

`portal/scripts/smoke-status-sync.ts` — **62/62 assertions pass** (60
from stream D + 2 new for the second caller). §6 checks: draft-email no
token → 401; forged `body.professionalId` + no token → 401; invalid
Bearer token → 401; source checks that the route never reads
`body.professionalId`, verifies the caller first, enforces participation
via `myCasesScope` + `assigned_provider_id`, reads via `serviceClient()`,
derives the sender from the caller, and that both `OneClickActions` and
`CaseStatusSync` send Bearer tokens and no `professionalId` in any
request body. No email sent, no DB touched.

---

## Verification — whole build

- `npx tsc --noEmit --incremental false` (portal/) — **exit 0, no errors.**
- `npm run build` (portal/) — **exit 0, no errors.** `/book` is in the
  route table (○ `/book`, 3.36 kB); `/portal`, `/leads`, `/intake`,
  `/api/bookings` all present.
- **All 40 smoke scripts pass** (run sequentially after the build):
  backbone 113 · business-tools 52 · byo-messaging 68 · case-tracking 42 ·
  daily-home 15 · dashboard-email 194/194 · dashboard-embedded 6 ·
  diy-extras 61 · diy-flow 201 · diy-save-resume 67 · expert-additions
  (exit 0) · expert-tools 73 · final-sweep 9 · form-chains 70 ·
  founder-routing-admin 59 · **founder-routing-leads 118/118** ·
  founder-routing-passwords 34/34 · founder-routing-payments 46 ·
  **founder-routing-static 14/14** · founder-routing-uscis 57 ·
  fullstack-sweep 28 · google-connections 166 · instant-chat 42 ·
  leads-pipeline 59/59 · more-added 18 · paywall-interview 56 ·
  pro-discovery-google 58/58 · **real-cases 88/88** ·
  role-gate-portal-fix 38 · seo-leadgen 153 · ses 10/10 ·
  sixth-addition 113 · standout-five 70 · **status-sync 62/62** ·
  stripe-connect 49 · **stripe 33/33** · surprise-seo 50 · twenty
  (exit 0) · uscis 56/56 · webhook-fix 44. No email sent, no row written
  to a real database, nothing charged.
- Locked prices: **132** distinct Stripe Price IDs
  (`LOCKED_STRIPE_PRICE_COUNT` = 132). Founder exemption intact (see
  header). No migration was created in this build — none was needed
  (the tables already exist; the phone-column gap in §2 is documented
  for a later migration).

## Files changed (19 + this report)

- `index.html` — cart + storefront checkout retargets to /p/ernaj (§1).
- `portal/src/app/book/page.tsx` — NEW provider-less booking page (§2).
- `portal/src/app/api/bookings/route.ts` — `providerSlug` resolution,
  rate limit, Bearer-scoped GET, token-derived POST (§2).
- `portal/src/app/p/[slug]/page.tsx` — `submitBooking` only: POSTs
  `/api/bookings`, no more `insertLead` for bookings (§2).
- `portal/src/components/preparer/AppointmentsRenewals.tsx` — queue
  loads real rows on mount; no example seed; Log request fixed (§2).
- `portal/src/components/leads/LeadGeneratorFromParams.tsx` —
  `?slug=` alias on /leads (§3).
- `portal/src/app/leads/page.tsx` — alias documented in a comment (§3).
- `portal/src/app/intake/page.tsx` — reads `?provider= ?? ?slug=`,
  passes it to the calculator behind `<Suspense>` (§3).
- `portal/src/app/portal/page.tsx` — real-case gating + honest
  unmatched-`caseId` state + "Book a call" → `/book` (§4, §2).
- `portal/src/app/api/checkout/route.ts` — new `GET` live Stripe
  status; POST untouched (§5).
- `portal/src/components/onboarding/CheckoutSummary.tsx` — live status
  read, hardcoded 501 claim deleted (§5).
- `portal/src/app/api/case-status/draft-email/route.ts` — Bearer
  verification, server-derived sender, participation, service-role
  reads (§6).
- `portal/src/components/nextstep/OneClickActions.tsx` — draft-email
  sends the Bearer token; preview subject bug fixed (§6).
- `portal/src/components/preparer/CaseStatusSync.tsx` — second
  draft-email caller hardened the same way (§6).
- `portal/scripts/smoke-founder-routing-static.ts` — 14 checks (§1).
- `portal/scripts/smoke-founder-routing-leads.ts` — 118 checks (§2, §3).
- `portal/scripts/smoke-real-cases.ts` — 88 checks (§4).
- `portal/scripts/smoke-stripe.ts` — 33 checks (§5).
- `portal/scripts/smoke-status-sync.ts` — 62 checks (§6).
- `portal/docs/routing-fixes-2026-12-03.md` — this report.

Full list with no other files: `~/workspace/itfw-routing-fixes-push-manifest.txt`.

## What still needs live verification (after push + deploy)

Order matters — item 1 first, because it gates everything else on the
static site:

1. **Redeploy the static site (Vercel project `itfw-live`) and re-test
   Item 8 live.** The 24 retargeted CTAs are correct in the repo, but the
   deployed site was serving pre-5e1a7ae9 HTML at the last check; this
   build's cart-checkout fix is likewise invisible live until the
   redeploy. Then, in a browser: click "Choose a Form" / "Open the Path
   Finder" (expect a new tab at
   `https://immigration-niptei.vercel.app/p/ernaj`); add a form/bundle to
   the cart, pick a payment choice, click Checkout (expect the same new
   tab and NO in-page order confirmation).
2. **Item 3 live:** open `/book` (expect the page, not 404), submit a
   provider-less request → 201 and a row in `preparer_appointments` with
   `preparer_id = 925d6855-fcbd-4fff-b188-9df79e5c101f`,
   `decision = pending`, correct `price_cents` (0 / 9900);
   `/book?provider=ernaj` and `?provider=<unknown>` → founder row /
   honest 400 in the live UI; from a real storefront `/p/<slug>`, submit
   a call request → row in `preparer_appointments` (not
   `preparer_leads`), confirmation shows the API note; open
   `/preparer-dashboard` as the founder → the stored request is listed
   and Accept / Propose / Decline works on it.
3. **Item 9 live:** `/leads?slug=<other-pro-slug>` and
   `/intake?slug=<other-pro-slug>` → enquiry/order routes to that
   professional, not the founder; `/leads?provider=X&slug=Y` → X wins;
   no-param visits still route to the founder.
4. **Item 2 live:** as a signed-out visitor, open
   `/portal?caseId=<real case id>` → the honest "No case is loaded for
   this link — sign in…" state with **zero** example I-130 content; then
   sign in as the client and reopen the same link → the real case with
   the "Your new application was started" banner.
5. **Item 5 live (the (c) question):** after deploy, open the
   registration page as a preparer — expect "Stripe checkout is
   connected" if Vercel has `STRIPE_SECRET_KEY`, else the honest 501
   note. Also confirm the key's presence in Vercel (names only, never
   values). A real $49/mo checkout must NOT be run as a test without the
   founder's go-ahead.
6. **Item 6 live:** a signed-in assigned preparer previews + sends a
   draft-email for one of their cases (expect success, from both
   `OneClickActions` and the preparer dashboard's `CaseStatusSync`); a
   signed-in non-assigned professional and a client on the same case
   (expect 404 "Case not found"); a forged `professionalId` in the body
   (expect it ignored — send attributed to the verified caller). Also
   confirm the in-app copy + `notification_logs`/`audit_log` writes land
   live (see the caveat below).
7. **Deployment on the new HEAD still to verify** (the languages deploy
   on 7c0c358d was already unverified before this build; this build's
   deploy adds to the same queue).

## Open items / not fixed here

- **Phone column:** `preparer_appointments` has no `requester_phone`
  column — phones are folded into `preferred_time` for now (§2). A
  follow-up migration adding `requester_phone` should store it cleanly
  and drop the fold-in.
- **Draft-email writes stay on the anon client** (same as
  `/api/case-status`): if RLS blocks anon inserts live, the fallback is
  the all-service-client pattern `/api/dashboard-email` uses. Live
  check 6 covers it.
- **Static site routes `/booking`, `/consultation`, `/appointments`,
  `/contact` still 404** — `/book` is the one canonical booking page;
  the others were out of scope.
- **`/portal` "Download Signed Service Agreement"** still fires its
  placeholder alert (unrelated to this build).
- **The Order Confirmation section on the static site** is still
  reachable via in-page nav links as the live order-page mirror — no
  purchase flow leads into it anymore.
- **DEPLOY.md was not updated in this run** — its § section for this
  build is for the push step.
