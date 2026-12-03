# Founder Routing — Leads + Intake (Steps 1–4) — Build Report

**Date:** Dec 3, 2026
**Status:** BUILT LOCALLY — nothing pushed, nothing deployed, no Supabase writes, no `npm run build` (coordinator runs one final build).
**Repo:** thefeetwashers/ITFW-Live, portal at `~/workspace/itfw-live/portal`.
**Plan:** `portal/docs/founder-routing-plan-2026-12-03.md` (§1a–1e, §4 Steps 1–4).
**Founder (single source of truth):** Erna Julien, `thefeetwashers@gmail.com`, account id `925d6855-fcbd-4fff-b188-9df79e5c101f`, slug `ernaj`.

## What was built

Provider-less intake now goes to the founder — the named default, never a guessed preparer. Every flow below keeps the same rule: a slug / code / preparerId that IS present is never overridden; only the absence of one falls back to the founder.

### Step 0 — `portal/src/lib/founder.ts` (NEW)

Single source of truth, imported everywhere below; the id/slug are never re-hardcoded:

- `FOUNDER_ACCOUNT_ID = '925d6855-fcbd-4fff-b188-9df79e5c101f'`
- `FOUNDER_SLUG = 'ernaj'`, `FOUNDER_EMAIL = 'thefeetwashers@gmail.com'`, `FOUNDER_PREPARER_NAME = 'Erna Julien'`
- `FOUNDER_PROFILE_PATH = '/p/ernaj'`, `FOUNDER_ROUTED_NOTE`, `FOUNDER_BOOKING_NOTE`
- `isFounderSlug()` / `isFounderAccountId()` helpers

### Step 1 — Leads

- `portal/src/app/api/leads/route.ts` — `resolvePreparer()`: with neither `providerSlug` nor `referralCode`, it first verifies the founder's own profile exists in `professional_profiles` (slug `ernaj`, account id matches the constant) and returns `{ ok: true, preparerId: FOUNDER_ACCOUNT_ID, routedToFounder: true }`. **Fail closed:** if the founder profile lookup errors or the profile is missing/mismatched, it still 400s and saves nothing. A bad slug still 400s; a referral code still resolves exactly as before. POST appends `"Routed to the founder (no provider link used)."` to the lead notes and responds with `routedToFounder` (boolean, always present) plus `preparerId`. GET `?preparerId=` requirement untouched — list scoping must stay scoped.
- `portal/src/lib/freeTools.ts` — `toolLeadCaptureTarget()`: provider-less now returns `{ postTo: "/api/leads", referralCode: null, providerSlug: FOUNDER_SLUG }` instead of `postTo: null`. Header comment updated to state the founder default. The `postTo: null` return shape is kept only as a defensive type for callers; it is never returned today.
- `portal/src/components/leads/LeadGenerator.tsx` — effective slug = prop slug, else (no referral code) the founder slug; a referral code is never overridden (slug stays null so `/api/leads` resolves the referrer). Shows an honest line on provider-less entry: the enquiry goes to Erna Julien — NIPTEI founder, with a link to `/p/ernaj` and to `/professionals` to pick someone else.
- `portal/src/components/leads/LeadGeneratorFromParams.tsx` — same default at the `?provider=` / `?ref=` entry point.
- `portal/src/components/leads/ToolLeadCapture.tsx` — same explicit default; header comment updated (the old "route deliberately refuses" text is gone). The `postTo === null` UI branch is kept as a defensive shape only.

### Step 2 — Guided intake

- `portal/src/lib/intakeCalculator.ts` — `validateIntakeOrder()`: an empty/blank `providerSlug` now defaults to `FOUNDER_SLUG` instead of erroring. `ValidatedIntakeOrder` now returns the resolved `providerSlug` so callers use it, not the raw input. A slug that is present is kept as-is; unknown slugs still fail later, in the confirm route's profile lookup.
- `portal/src/components/SmartIntakeCalculator.tsx` — accepts a missing `providerSlug` (defaults to `ernaj`); the blocking missing-step and the `!providerSlug` confirm guard are removed (all other guards kept). Provider-less entry shows: "Your preparer: Erna Julien — NIPTEI founder (/p/ernaj) — you can pick a different professional" with a link to `/professionals`. The confirm POST sends the effective slug. Used provider-less today by `/intake` and `/portal` (both render it with no slug); `/p/[slug]` keeps passing its own slug.
- `portal/src/app/api/confirm-intake-order/route.ts` — no lookup change (it already looks up by slug and does not gate on `is_published`). It now uses `validated.providerSlug` for the lookup and responds with `routedToFounder: true/false`. The lead row's `lead_source` already reads `smart-intake /p/<slug>`, so a founder order lands in her pipeline as `/p/ernaj`.

### Step 3 — Bookings and quote requests

- `portal/src/app/api/bookings/route.ts` — POST: `preparerId` is now optional; when absent it defaults to the founder's account id and the response carries `routedToFounder: true` and the note `"Requested via the founder (no provider link used)."` plus `preparerId`. A `preparerId` that is present is never overridden. GET still requires `preparerId`. **Schema note:** `preparer_appointments` (migrations 0012 + 0017) has NO notes/label column, so the founder label cannot be stored on the row without a migration — it is carried in the POST response, and the stored row is identifiable by `preparer_id = <founder id>`. No migration was written (out of scope).
- `portal/src/app/api/quote-requests/route.ts` — **no provider routing: changed nothing.** `buildQuoteRequestRow()` takes only the requester's own `accountId`/`caseId` (optional); there is no provider slug or preparer field, and notification goes to the platform intake contact. There is nothing to default.

### Step 4 — DIY (provider-less by design, untouched where it matters)

- `/api/checkout`, DIY unlocks, DIY pricing: **not changed**.
- `portal/src/lib/diyReviewUpsell.ts` — new `diyReviewPreparer()` (founder: Erna Julien, `/p/ernaj`, directory `/professionals` as the pick-another option) and `DIY_REVIEW_PREPARER_NOTE`. Review options, prices (Review $99 / Human Review $199 / Bundle $399, locked) and the print-without-review rule are untouched, and every attorney option stays available — nothing removes one.
- `portal/src/components/diy/DiyExtras.tsx` — `DiyReviewUpsell` now shows the reviewer line ("Your review will be done by Erna Julien — NIPTEI founder… or pick a different professional") with links. This is the DIY flow's "get a preparer / human review" offer; no other DIY page or lib offers a preparer choice (`diyAfterFiling.ts` / `diyTransfer.ts` carry no provider routing and were not changed).

### Scanner follow-up (Dec 3, 2026, same day)

The public scanner at `/scanner` posts leads with `providerSlug: "ernaj"` but its tool attribution was lost (`toolUsed: null`) because `validateLeadCapture` rejected unknown tool ids.

- `portal/src/lib/freeTools.ts` — new `EXTRA_TOOL_USED_IDS = ["scanner"]`; `TOOL_USED_IDS` is now the five hub ids plus the scanner id. The scanner is NOT a free-tools hub card, so it is not in `FREE_TOOLS`.
- `portal/src/lib/leadScoring.ts` — the `TOOL_USED_IDS` mirror gains `"scanner"` (the two lists stay identical, as the file's comment requires).
- **Arrival channel deliberately NOT extended:** `"scanner"` was NOT added to `ARRIVAL_CHANNEL_VALUES`. The scanner sends `arrivalChannel: "other"` and its attribution is carried by `tool_used = "scanner"`. The database CHECK on `arrival_channel` (migration 0028) also lists only the existing values.
- **Two open items for the scanner attribution to work live (see § "Deliberately left out"):**
  1. Migration 0033's CHECK on `preparer_leads.tool_used` still lists only the five hub ids — a migration must add `'scanner'` there, or a live lead with `toolUsed: "scanner"` will fail the CHECK and POST `/api/leads` will 500 (a CHECK violation is not a missing-column error, so the route's fallback does not apply). The code accepts `"scanner"` today; the live insert cannot save it yet.
  2. `portal/src/components/scanner/Scanner.tsx:152-153` still sends `toolUsed: null, arrivalChannel: "other"` — it needs a one-line flip to send `toolUsed: "scanner"`. That file belongs to the scanner stream; it was not edited here.

## Files changed

| File | Change |
|---|---|
| `portal/src/lib/founder.ts` | NEW — founder constants, single source of truth |
| `portal/src/app/api/leads/route.ts` | Founder fallback in `resolvePreparer()` (fail-closed), founder note on the lead, `routedToFounder` + `preparerId` in the response |
| `portal/src/lib/freeTools.ts` | `toolLeadCaptureTarget()` founder default; `EXTRA_TOOL_USED_IDS = ["scanner"]`, `TOOL_USED_IDS` = hub ids + scanner |
| `portal/src/components/leads/LeadGenerator.tsx` | Provider-less default to `ernaj` (referral never overridden); founder note in the UI |
| `portal/src/components/leads/LeadGeneratorFromParams.tsx` | Same default at the `?provider=` / `?ref=` entry point |
| `portal/src/components/leads/ToolLeadCapture.tsx` | Same explicit default; header comment updated |
| `portal/src/components/SmartIntakeCalculator.tsx` | Missing slug defaults to founder; blocking step + confirm guard removed; preparer line + `/professionals` link |
| `portal/src/lib/intakeCalculator.ts` | `validateIntakeOrder()` defaults empty slug to founder; returns resolved `providerSlug` |
| `portal/src/app/api/confirm-intake-order/route.ts` | Uses `validated.providerSlug`; `routedToFounder` in the response |
| `portal/src/app/api/bookings/route.ts` | POST `preparerId` optional → founder default; `routedToFounder` + founder note in the response; GET unchanged |
| `portal/src/lib/diyReviewUpsell.ts` | `diyReviewPreparer()` founder default + note; prices/options untouched |
| `portal/src/components/diy/DiyExtras.tsx` | `DiyReviewUpsell` shows the founder reviewer line with links |
| `portal/src/lib/leadScoring.ts` | `TOOL_USED_IDS` mirror gains `"scanner"`; arrival-channel list deliberately unchanged |
| `portal/scripts/smoke-founder-routing-leads.ts` | NEW — 54 assertions (see Verification) |
| `portal/scripts/smoke-seo-leadgen.ts` | Updated 2 stale assertions that encoded the old refusal (tool-capture no-route; `TOOL_USED_IDS` == hub ids only) + scanner acceptance check |

## Verification

All run locally Dec 3, 2026. No push, no deploy, no Supabase writes, no `npm run build`.

- `npx tsc --noEmit` — **exit 0**. (Note: an earlier run in this session showed 2 errors in `src/app/api/auth/change-password/route.ts` and `src/lib/scanner.ts` — other streams' in-progress files, never touched here. Both are gone at the final run; the other streams fixed them.)
- `npx -y tsx scripts/smoke-founder-routing-leads.ts` — **54/54 assertions passed.** The smoke sets dummy Supabase env vars and replaces global `fetch` with an in-memory PostgREST + GoTrue stub, so no call leaves the machine and no row is written anywhere real. It proves: founder constants exact; provider-less lead POST 201 saved under the founder id with the founder note and `routedToFounder: true`; slugged lead for another professional unchanged (`routedToFounder: false`); bad slug 400s and saves nothing; `toolLeadCaptureTarget()` founder default with slug/referral never overridden; `validateIntakeOrder()` empty-slug default + present slug kept + unknown slug passes validation but 404s in the confirm route; provider-less intake POST 201 with case/order/invoice/lead rows under the founder id; slugged intake unchanged; provider-less booking POST 201 under the founder id with the founder note; booking naming another preparer unchanged; bookings GET without `preparerId` still 400s; scanner `toolUsed: "scanner"` accepted with `arrivalChannel: "other"`, scanner-style lead saves with `tool_used: "scanner"`; DIY review default is the founder with prices and print-without-review unchanged.
  - One stub caveat: the in-memory stub does NOT enforce database CHECK constraints, so the smoke proves the code path for `toolUsed: "scanner"`, not the live insert (see the migration 0033 open item above).
  - One check that caught a real mistake during the run: a scanner-style lead sends an explicit slug, so it is correctly `routedToFounder: false` — the flag means "no slug/code was given", not "the founder is the preparer".
- `npx -y tsx scripts/smoke-seo-leadgen.ts` — **153/153 checks passed** (includes the locked Stripe price count still 132).
- `npx -y tsx scripts/smoke-leads-pipeline.ts` — **59/59 assertions passed** (unchanged behaviour for the existing lead flow).

## Deliberately left out / not changed

- **No push, no deploy, no Supabase writes, no `npm run build`.** No live verification yet: the founder-profile lookup against real Supabase still needs a live check (provider-less lead → 201 under the founder id) after the coordinator's push.
- **`portal/src/lib/stripePrices.ts` untouched** — `LOCKED_STRIPE_PRICE_COUNT` still 132 (proven by the seo smoke).
- **Quote requests:** no provider routing exists; changed nothing (see Step 3).
- **DIY checkout / unlocks / pricing:** untouched. Attorney options (Find Attorney/DOJ + Review $99 / Human Review $199) untouched everywhere.
- **GET list scoping:** `/api/leads` GET and `/api/bookings` GET still require `preparerId` — a list must be scoped.
- **Bookings label storage:** no notes column exists on `preparer_appointments`; no migration written (see Step 3 schema note).
- **Forbidden / other streams' files untouched:** `audit.ts`, `webhookRecords.ts`, `paywall.ts`, `my-cases`, `caseReadiness.ts`, `admin/verifications`, invoices, `BillingPipeline`, `stripeConnect`, `index.html`, the scanner (except the note above), `src/components/portal/SmartIntakeCalculator.tsx` (a separate older component with no importers found — not named in the task, left alone).
- **Portal move to `immigration.niptei.com/app`:** not in scope, not started.
- **Scanner live attribution:** needs (1) a migration adding `'scanner'` to the migration 0033 `tool_used` CHECK and (2) the one-line flip in `Scanner.tsx` to send `toolUsed: "scanner"`. Until both land, scanner leads keep saving with `toolUsed: null` (as today) — which is safe; the code change is inert live until the flip happens, and must not be flipped before the migration.
- **7 languages, masked DOB/A-Number/SSN/passport, no preparer-lock changes, immigration-only network:** no change in this build; nothing added or removed on any of those rules.
