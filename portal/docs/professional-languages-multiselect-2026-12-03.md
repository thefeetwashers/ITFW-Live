# Professional languages — multi-select build report

Date: 2026-12-03. Founder request (~12:16 PM EST): professionals must be
able to select ALL the languages they can provide service in
(multi-select, not one). Built locally and verified; NOT pushed,
NOT deployed, NO Supabase data touched, NO migration.

## Base verification (before editing)

- Post-push HEAD is **5e1a7ae9** (founder-routing build, 81 paths, sync
  record 20 entries, push agent verified by GitHub read-back).
- `gh` CLI is NOT authenticated on this machine and no GitHub MCP
  tool is available to this agent, so a fresh GitHub read-back was
  NOT possible here. Verification done instead: the sync record
  confirms HEAD 5e1a7ae9 with `register-role/route.ts`,
  `founder.ts` and `founderExemption.ts` in the push; the working
  copy contains the pushed content (founder exemption markers
  present in `register-role/route.ts`: `founderExemptPreparer`,
  `subscription_status: founderExemptPreparer ? "active" : "none"`).
  The other files edited here (RoleForms, verifiedDirectory,
  professionals/page, i18n, storefront, both smoke scripts) were
  NOT in the routing push, so no merge conflict was possible from
  that build. No file was edited before this check.
- The founder exemption on the `register-role` insert is INTACT
  (verified after editing: lines ~361/388/560/567 unchanged in
  meaning; `languages_spoken` added as a separate field on the
  same insert).

## What was built (plan's 6 steps)

### Step 1 — Registration picker (RoleForms)
`portal/src/components/onboarding/RoleForms.tsx`.
- New `serviceLangs: LanguageCode[]` state (empty default) + one
  shared `serviceLanguagesFieldset` checkbox group over all 7
  platform languages from `LANGUAGES` — same toggle pattern as the
  storefront owner edit ("Languages you speak").
- Shown ONCE for preparer / attorney / nonprofit (after slug for
  preparer, after bar states for attorney, after the plan fieldset
  for nonprofit). NOT shown for client / student / teacher.
- The existing single "Preferred language" (the user's OWN language)
  is untouched — the picker is a different field with its own
  explainer ("This is separate from your own preferred language for
  your account").
- Each professional submit body now sends `languagesSpoken:
  serviceLangs`.

### Step 2 — Register-role stores it
`portal/src/app/api/register-role/route.ts`.
- Reads `body.languagesSpoken` via new shared helper
  `parseServiceLanguages` (`portal/src/lib/i18n.ts`): dedupes,
  trims, lowercases; accepts an array or a comma-separated string.
- Fail closed: ANY unknown code → 400 validation error naming the
  code ("Unknown language code(s): xx — select only from the 7
  platform languages …"). An unknown code is never stored.
- `languages_spoken` added to the `professional_profiles` insert.
  Empty array is allowed ("not listed yet"; the owner can fill it
  later in the storefront edit). Founder exemption on the same
  insert untouched.
- **Parity fix (beyond the plan, same bug class):**
  `portal/src/app/api/google-profile/route.ts` inserts the same
  `professional_profiles` row for Google-registered professionals
  and would have silently DROPPED the languages picked on the form
  (the form posts the same payload there). Same helper, same
  validation, same insert field. Without this, a Google registrant's
  selections would vanish. Founder exemption is NOT present in the
  Google route (pre-existing — the routing build's exemption work
  covered register-role only); flagged below, not changed here.

### Step 3 — Directory multi-select filter
`portal/src/lib/verifiedDirectory.ts`,
`portal/src/app/professionals/page.tsx`.
- `DirectoryFilters` gains `languages?: LanguageCode[]` (match-any:
  a profile matches when it speaks AT LEAST ONE selected
  language). The single `language?` field is REMOVED; the only
  production caller was `professionals/page.tsx`, and both smoke
  callers were updated.
- The listing gate still runs FIRST (verified-only before any
  filter — unchanged ordering, never weakened).
- `professionals/page.tsx` parses repeated `lang` params
  (`?lang=en&lang=es`) or a comma-separated list, dedupes them,
  and renders a checkbox group (all 7 from `LANGUAGES`) instead of
  the single-select dropdown. GET form kept; `revalidate = 0`
  (Dec 3 stale-cache fix) untouched.

### Step 4 — Directory display labels
`portal/src/app/professionals/page.tsx`.
- Renders native labels via new `nativeLanguageLabel` helper
  (`portal/src/lib/i18n.ts`): "English · Español", not "en, es".
  Unknown codes fall back to the code itself (never invents a
  label). Same "Not listed" fallback when empty.
- Storefront display already correct (SPOKEN_LABEL) — unchanged.

### Step 5 — Verification
- `npx tsc --noEmit`: **0 errors** (one fix during the run: Set
  spread in `page.tsx` needed `Array.from(...)` under this
  tsconfig target).
- `npm run build`: **0 errors** (`/professionals` still ƒ Dynamic).
- `smoke-pro-discovery-google.ts`: **58/58** (was 48; new §6, 10
  checks — registration parse/dedupe/reject, native labels,
  directory match-any, gate-first). Prices unchanged.
- `smoke-standout-five.ts`: **70 checks** (was 65; +5 in §5 —
  match-any, exclusion, parse, reject, native labels). Locked
  Stripe price count still **132** (asserted in §5).
- All other 37 smoke scripts pass (full list in "Regressions"
  below). Prices still **132** in `portal/src/lib/stripePrices.ts`
  (untouched).

### Step 6 — The founder's own row
- NOT set. Her `languages_spoken` stays empty (`{}`) until SHE
  confirms which languages she serves clients in. She sets them via
  the existing storefront owner edit once deployed — no SQL needed,
  never invented. (Step 8 of the founder-routing build already
  lists languages as TO BE CONFIRMED.)

## No migration, no view change
- `professional_profiles.languages_spoken` is already
  `preferred_language[]` (migration 0001) — no migration.
- `public_profiles` view already exposes the column (migration
  0013) — no view change.
- `accounts.preferred_language` (own language, single) untouched.
- Legacy `preparer_profiles` table untouched (not the live table).
- Storefront edit picker + display untouched (already correct).

## Two stale smoke expectations corrected (test-only, no behaviour change)
Both blocked the new §6 checks from executing (assert throws on
first failure), and both were verified stale against the source:
1. `smoke-pro-discovery-google.ts` expected gmail scopes exactly
   `[gmail.send]`. Real set since Dec 1 is `[gmail.send,
   gmail.readonly]` — readonly is used ONLY for
   `gmail.users.getProfile` (the live status check); the portal
   never lists or reads mail (`googleIntegrations.ts:75-79`,
   `googleOAuth.ts:28,514`). Expectation updated to the real 4-scope
   set; least privilege still holds (no gmail.modify, no full access).
2. Same script expected the SMS 501 detail to name
   `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN`. Since the Nov 29 BYO
   messaging build (migration 0038), SMS goes through the
   professional's OWN connected provider (Twilio / SMSGate /
   TextBee) in their back office, never platform env keys
   (`docResend.ts`). Expectation updated to the current detail.

## Regressions (all pass)
- founder-routing-leads 54/54, admin 59/59, payments 46/46,
  passwords 34/34, static 10/10, uscis 57/57, real-cases 76/76,
  stripe 23, stripe-connect 49/49, webhook-fix 44,
  fullstack-sweep 28/28, diy-flow 201, google-connections 166,
  byo-messaging 68/68, business-tools 52/52, dashboard-email
  194/194, seo-leadgen 153/153, leads-pipeline 59/59,
  backbone 113, case-tracking 42, daily-home 15, diy-extras 61,
  diy-save-resume 67, expert-additions 21, expert-tools 73,
  final-sweep 9, form-chains 70, instant-chat 42, more-added 18,
  paywall-interview 56, role-gate-portal-fix 38, ses 10,
  sixth-addition 113, status-sync 38, surprise-seo 50,
  twenty (pass), dashboard-embedded 6.
- No pre-existing failures remain in any smoke script.

## Files changed (9 — see push manifest)
- `portal/src/lib/i18n.ts` — `nativeLanguageLabel` +
  `parseServiceLanguages`.
- `portal/src/components/onboarding/RoleForms.tsx` — serviceLangs
  state + shared fieldset + 3 payloads + 3 form insertions.
- `portal/src/app/api/register-role/route.ts` — parse, 400 on
  unknown code, `languages_spoken` on the insert (exemption intact).
- `portal/src/app/api/google-profile/route.ts` — parity (same).
- `portal/src/lib/verifiedDirectory.ts` — `languages[]` match-any
  filter, single `language` removed.
- `portal/src/app/professionals/page.tsx` — repeated-`lang` parse,
  checkbox filter, native-label display.
- `portal/scripts/smoke-pro-discovery-google.ts` — new §6 (10
  checks) + 2 stale expectations corrected.
- `portal/scripts/smoke-standout-five.ts` — §5 updated to
  `languages[]` + 5 new checks.
- `portal/docs/professional-languages-multiselect-2026-12-03.md`
  — this report.

## Still needs the founder
1. **Her own languages** — she sets them in the storefront edit
   after deploy (languages, WhatsApp, office hours, years of
   experience are all still TO BE CONFIRMED from her).
2. **Live verification after deploy** (no dummy needed for the
   directory half; a fresh dummy professional for the registration
   half): register a dummy preparer picking 2 languages → row
   stores both codes; `/professionals?lang=<one of them>` lists
   them with native labels; `?lang=<a language they don't speak>`
   excludes them; the founder's row still shows "Not listed" until
   she sets hers.
3. **Flagged, NOT fixed here:** the Google registration route has
   no founder exemption (its insert sets `subscription_status:
   "none"` unconditionally). The founder already has an account, so
   this bites only if she ever re-registers via Google — worth a
   follow-up for symmetry with register-role.
