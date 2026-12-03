# Founder Routing — Steps 5 + 8: Root-Domain CTAs + Founder Storefront Content

**Date:** Dec 3, 2026
**Status:** BUILT LOCALLY, NOT pushed, NOT deployed, NO Supabase writes.
**Repo:** thefeetwashers/ITFW-Live — working tree HEAD `0bac70d` (the task brief
said main HEAD `49e3b004`; the tree I worked in is at `0bac70d` — flag for the
coordinator, not something I changed).
**Founder:** Erna Julien, thefeetwashers@gmail.com, account
`925d6855-fcbd-4fff-b188-9df79e5c101f`, slug `ernaj`.
**Founder storefront URL (Step 5 target):** `https://immigration-niptei.vercel.app/p/ernaj`
(the portal domain — the portal move to `immigration.niptei.com/app` is decided
but NOT started, so the `/app` URL shape is not used anywhere in this work).

---

## Step 5 — Static-site CTAs (index.html only)

### What changed

24 visitor service-selection CTAs on 20 lines of `~/workspace/itfw-live/index.html`
now point at the founder's storefront. Label text, classes, and all other v33
content are unchanged. Each CTA also lost its `data-go` attribute and gained
`target="_blank" rel="noopener"` (see "Why data-go had to go" below).

| Line | CTA label | Old target | New target |
| ---: | --- | --- | --- |
| 394 | 🧭 Start here — 5 questions, 2 minutes, free | `#pathfinder` | founder URL |
| 424 | Open the Path Finder | `#pathfinder` | founder URL |
| 437 | Start with the Path Finder | `#pathfinder` | founder URL |
| 437 | Choose a Form | `#forms` | founder URL |
| 444 | File Online — All 50 States | `#nationwide` | founder URL |
| 444 | Start with the Path Finder — free | `#pathfinder` | founder URL |
| 453 | Order a Service — Choose a Form | `#forms` | founder URL |
| 453 | Order on a Professional's Storefront | `#storefront` | founder URL |
| 518 | Choose a form — see our fee and the USCIS fee side by side | `#forms` | founder URL |
| 535 | Open Path Finder | `#pathfinder` | founder URL |
| 546 | See the bundle & pick a tier | `#forms` | founder URL |
| 607 | Start with the Path Finder | `#pathfinder` | founder URL |
| 658 | Find your family route — Path Finder | `#pathfinder` | founder URL |
| 792 | Start here — free Path Finder | `#pathfinder` | founder URL |
| 811 | Start with the Path Finder — free | `#pathfinder` | founder URL |
| 811 | Choose a Form | `#forms` | founder URL |
| 1143 | Choose My Help & Form | `#forms` | founder URL |
| 3608 | Book free — I-693 card | `#forms` | founder URL |
| 4342 | Start with the Path Finder | `#pathfinder` | founder URL |
| 4453 | Choose a Form — see the two fee columns | `#forms` | founder URL |
| 4654 | Free Path Finder — find your route | `#pathfinder` | founder URL |
| 4757 | Free Path Finder — find your route | `#pathfinder` | founder URL |
| 4981 | Start My Case → | `#register` | founder URL |
| 5580 | Open the full Path Finder | `#pathfinder` | founder URL |

"New target" = `https://immigration-niptei.vercel.app/p/ernaj` in every row.

### Selection rule (so the next reader can audit the scope)

A CTA was retargeted **iff** it is a visitor-facing service-start action: a
`btn`-class (or the hero `lt-start`) anchor whose label starts, files, orders,
books, or chooses a service, or opens the Path Finder to find a route. That is
the plan §5 set: "Start", "File Online", Path Finder entry, plus the
choose-a-form / order-a-service / pick-a-tier / start-my-case equivalents.

### Deliberately NOT changed

- **Nav dropdown links** (lines 412–420, 5224–5228) and **all non-button inline
  text links** (`#pathfinder`, `#pricing`, `#forms`, … in body copy) — those are
  site navigation and reading links, not service selection. Retargeting them
  would break the whole v33 site's navigation.
- **"How online filing works — all 50 states"** (lines 851, 891, 4766, 5230,
  `#nationwide`) and **"Browse All Forms" / "See all 107 forms" / "See the
  bundle" / "How DIY works"** (lines 536, 3491–3493) — informational
  browse/read links, not start actions.
- **"Register / Sign Up"** (lines 409, 421) and **"Claim your storefront —
  register free"** (4985) — role-choice / professional registration, not
  client service selection. (Only "Start My Case →" at 4981, the client-side
  start action, was retargeted.)
- **Tool links** ("Get a human Free Packet Check", trackers, RFE Decoder,
  Case Watch, etc.), **portal / back-office links**, **"Find a
  Professional/Attorney/DOJ Nonprofit"** links, **law-student / clinic
  links** — different flows that still work in-page.
- **No `#pricing` button exists**: no `btn`-class anchor in the file points at
  `#pricing` (only nav links do), so there was no pricing CTA to retarget.
- **Sample slug `/p/niptei` — LEFT UNTOUCHED.** It is example/template copy,
  not a visitor CTA: line 1866 billing text ("PRO plan $49/month — publishes
  immigration.niptei.com/p/niptei"), lines 1458, 2050, 2054 (profile pills),
  2407 (template pill), 2681, 2708, 2752, 4783. None of these is one of the
  retargeted CTAs. The storefront-template section (`#storefront`) is
  professional-side demo content; only the single visitor CTA "Order on a
  Professional's Storefront" (453) was retargeted.
- No copy, design, price, phone, email, or other link was changed anywhere.

### Why data-go had to go (functional, not cosmetic)

The static site's router intercepts **every** `a[data-go]` click and calls
`preventDefault()` (`index.html:5508` and `:5578`). Changing only the `href`
would have left all 24 CTAs navigating in-page — the retarget would silently
do nothing. So each retargeted anchor also drops `data-go` (and line 546's
`data-bundle="1"`, which only acted through that handler). The smoke test
asserts no founder-URL anchor carries `data-go`.

### Verification (Step 5)

- Diffed `index.html` against a pre-edit backup (`/tmp/index.html.before-step5`):
  exactly **20 lines changed**, and each differs **only** by the CTA anchor swap
  (href + `data-go` removal + `target="_blank" rel="noopener"`). 24 occurrences
  of the founder URL; all `/p/niptei` sample references byte-identical;
  locked prices `$999` / `$1,799` / `$2,799` still present.
- **Honest note on `git diff --stat`:** it does NOT show index.html as the only
  file changed, because the working tree was already dirty before I started:
  `DEPLOY.md` and `README.md` were already modified (other parallel work), and
  `index.html` itself already carried large uncommitted changes vs HEAD
  (`0bac70d`). My own delta on top of that pre-existing state is only the 20
  lines / 24 anchors above. No other file was touched by me.
- Smoke: `portal/scripts/smoke-founder-routing-static.ts` — **10/10 checks pass**
  (`npx -y tsx scripts/smoke-founder-routing-static.ts`).
- `npx tsc --noEmit` in `portal/`: **exit 2, but zero errors from my work.**
  The errors are in other parallel workers' files (`.next/types/app/api/leads/route.ts`
  — Step 1 leads route; `src/app/api/auth/change-password/route.ts`;
  `src/lib/audit.ts` ×3; `src/lib/scanner.ts`). My smoke file has no type errors
  and runs clean under tsx. My change is HTML-only; `npm run build` was not run
  (coordinator runs one final build).

---

## Step 8 — Founder storefront content pack (NO code; SQL for the parent to apply)

### How the storefront renders today (read from `portal/src/app/p/[slug]/page.tsx`)

- Heading = `display_name` (migration 0015 column) falling back to account name;
  **there is NO `headline` column** in `professional_profiles` (migration 0001)
  or anywhere else — "headline" in the plan maps to `display_name`.
- Bio = `professional_profiles.bio` (shown only if set).
- "Languages: Not listed" = `languages_spoken` empty (`p/[slug]/page.tsx:1396`).
  Rendered via `SPOKEN_LABEL` / `LANGUAGES` — 7 codes only:
  `en` English, `es` Spanish, `ht` Haitian Creole, `fr` French, `pt` Portuguese,
  `zh` Chinese, `ar` Arabic (`portal/src/lib/i18n.ts`).
- "No services listed yet" = zero rows in `professional_form_fees` for the
  profile (`page.tsx:1475`). Services come from that table (migration 0001),
  **not** from add-ons/sections — add-ons appear only inside checkout step 4,
  sections render as free-form profile sections.
- "Platform plan: —" = `subscription_plan` not found in the `PLAN_PRICE` map
  (`page.tsx:1410`; map covers `preparer_pro_49` $49/mo, `attorney_pro_99`
  $99/mo, nonprofit `$24.50` / `$49.50`). Her plan value is not in the map.
- "Verified & Listed" badge (`page.tsx:1887`) and the `✓ Verified` chip are
  untouched by this pack — no logic changed.
- Owner check: `page.tsx:72-77` area — the signed-in owner (accounts row =
  profile `account_id`) sees the edit banner + editor. The editor
  (`saveProfileEdits`) can set display name, company, bio, languages, years,
  phone, email, WhatsApp, address, office hours, law-student flag. It can
  **NOT** set `service_area`, `practice_areas`, `consultation_fee_cents`, or
  form fees — those need SQL below.
- **AHCA licence rule:** the page header states "No AHCA home-care licence
  anywhere on this page — it is not relevant to an immigration storefront."
  The bio below therefore does **not** mention AHCA License #242168, even
  though that licence is verified for The Feet Washers, Inc.

### (a) Draft headline + bio (her plain voice)

**Display name (headline):** Erna Julien

**Bio:**

> I am Erna Julien. I am the founder of The Feet Washers, Inc. I help families
> with their immigration paperwork. I am based in Fort Pierce, Florida. I serve
> families across Florida and the whole United States. I prepare your papers
> with care. I check every form, every fee, and every signature before anything
> is filed. I am a document preparer. I am not a lawyer, and I do not give legal
> advice. If your case needs a lawyer, I will tell you. Call or text me at
> (772) 971-6129.

First person, short simple sentences, no mention of AI. Every claim in it is
verified: founder of The Feet Washers, Inc.; Fort Pierce, FL; serving Florida
and the U.S. (site topbar, line 369); phone (772) 971-6129. Degrees (MBA,
Bachelor's in Business Management, ABA certificate in progress) are verified
but are **not** put in the bio — they are education, not immigration
credentials, and the storefront must not imply a legal credential.

### (b) Exact SQL — professional_profiles (parent applies; DO NOT run blind)

```sql
-- Founder storefront content — Erna Julien, slug ernaj.
-- Account id verified in the plan: 925d6855-fcbd-4fff-b188-9df79e5c101f.
-- Leaves languages_spoken UNCHANGED ({}): languages are NOT VERIFIED.
-- Leaves years_experience, office_hours, whatsapp_number NULL:
--   not verified. Do NOT guess them.
-- Does NOT touch is_published, is_verified, subscription_plan,
-- subscription_status, slug, role, or verification fields.
UPDATE public.professional_profiles
SET
  display_name = 'Erna Julien',
  company_name = 'The Feet Washers, Inc.',
  bio = 'I am Erna Julien. I am the founder of The Feet Washers, Inc. I help families with their immigration paperwork. I am based in Fort Pierce, Florida. I serve families across Florida and the whole United States. I prepare your papers with care. I check every form, every fee, and every signature before anything is filed. I am a document preparer. I am not a lawyer, and I do not give legal advice. If your case needs a lawyer, I will tell you. Call or text me at (772) 971-6129.',
  service_area = '["Fort Pierce, Florida", "Florida", "United States"]'::jsonb,
  practice_areas = ARRAY['Family-based immigration', 'Adjustment of status', 'Naturalization', 'Consular processing'],
  consultation_fee_cents = 9900,
  public_phone = '(772) 971-6129',
  public_email = 'thefeetwashers@gmail.com'
WHERE account_id = '925d6855-fcbd-4fff-b188-9df79e5c101f'
  AND slug = 'ernaj';
```

Notes on each value:

- `service_area` — from the site's own verified copy: "Based in Fort Pierce,
  Florida — serving families across Florida and the entire United States."
  Rendered by `serviceAreaText()` as "Fort Pierce, Florida, Florida, United
  States". Founder to confirm the wording.
- `practice_areas` — free text, derived from the locked form catalog
  (I-130 / I-485 / N-400 / consular). **Founder to confirm** — no controlled
  vocabulary exists for this column, and it is not visibly rendered in the
  profile card I read (stored on the `public_profiles` view row).
- `consultation_fee_cents = 9900` — the locked 30-min consultation price
  ($99), matching the storefront's own "30-min consultation request ($99)".
  Locked price, not invented.
- `public_phone` / `public_email` — already public on the site (topbar,
  storefront "not found" card). `whatsapp_number` left NULL: WhatsApp at that
  number is **not verified** — TO BE CONFIRMED BY THE FOUNDER.
- `languages_spoken` — **TO BE CONFIRMED BY THE FOUNDER, left as `{}`.**
  The site's 7 languages are the *site's* languages, not hers. Until she
  confirms, the storefront honestly keeps saying "Languages: Not listed".
- `years_experience` — **TO BE CONFIRMED, left NULL.** Never guessed.

### (c) Exact rows — services, section, add-on (parent applies)

**Services — `professional_form_fees` (this is what clears "No services listed
yet").** `custom_fee_cents` = each form's **locked Standard tier** from
`portal/src/lib/bundles.ts` (verified, not invented). `profile_id` is looked up
from the account — the profile uuid is not in the plan, so do not hardcode it.
**Founder to confirm each row before applying** — the Standard tier is a locked
platform price, but the choice to list the form at that fee is hers.

```sql
-- 5 forms with locked per-form service fees. Forms WITHOUT a locked service
-- fee (I-130+NVC, I-821+I-765, I-90, I-131, I-864) get NO row here:
-- their prep fee is TO BE CONFIRMED, never invented.
INSERT INTO public.professional_form_fees
  (profile_id, form_code, is_offered, custom_fee_cents, is_locked)
SELECT p.id, v.form_code, true, v.fee_cents, false
FROM public.professional_profiles p
JOIN (VALUES
  ('I-130', 49900),   -- Standard $499 (locked: Basic $299 / Standard $499 / Premium $750)
  ('I-485', 120000),  -- Standard $1,200 (locked: Basic $750 / Standard $1,200 / Premium $1,500)
  ('N-400', 40000),   -- Standard $400 (locked: Basic $199 / Standard $400 / Premium $600)
  ('I-589', 105000),  -- Standard $1,050 (locked: Basic $900 / Standard $1,050 / Premium $1,200)
  ('I-821', 29500)    -- Standard $295 (locked: Basic $189 / Standard $295 / Premium $400)
) AS v(form_code, fee_cents) ON true
WHERE p.account_id = '925d6855-fcbd-4fff-b188-9df79e5c101f'
  AND p.slug = 'ernaj'
ON CONFLICT (profile_id, form_code) DO NOTHING;
```

The storefront then shows, per form, the locked tier line the page already
renders: "DIY $25/form · Review $99/form · Human Review $199 · Basic $999 ·
Standard $1,799 · Premium $2,799" is the page's generic tier text; the actual
per-form tier price comes from the bundle template (`levelPriceCents`). The
Family Adjustment Bundle itself is Basic $999 / Standard $1,799 / Premium
$2,799 for the 7-form bundle (I-130, I-485, I-130A, I-864, I-765, I-131, I-693)
— those are bundle prices, not per-form prices, and are not restated as a fee
row above.

**Section — `storefront_sections` (migration 0015):**

```sql
INSERT INTO public.storefront_sections
  (professional_id, section_type, title, body, sort_order, is_published)
VALUES (
  '925d6855-fcbd-4fff-b188-9df79e5c101f',
  'how_i_work',
  'How I work',
  'You start with the Path Finder, or you choose a form. I tell you every document you need. We gather and check them together. I prepare your packet in USCIS order. I check the form edition, the fee, and every signature. Government fees are always separate from my prep fee. I never file a packet that cannot work. If your case needs a lawyer, I will tell you.',
  0,
  true
);
```

**Add-on — `professional_addons` (migration 0015, locked price enforced by CHECK):**

```sql
INSERT INTO public.professional_addons
  (professional_id, name, description, price_cents, is_locked_price, is_active, sort_order)
VALUES (
  '925d6855-fcbd-4fff-b188-9df79e5c101f',
  'Consultation — 30 min',
  '30-minute consultation — $99. Not legal advice unless from a licensed attorney.',
  9900,
  true,
  true,
  0
);
```

Other locked add-ons available if the founder wants them (exact locked
name + price, from `portal/src/lib/storefront.ts` / migration 0015 CHECK —
nothing else may be added as `is_locked_price = true`):
Certified Translation (per page) $45/page (4500); Packet Rescue $199 (19900);
RFE Response — Basic $399 (39900) / Standard $799 (79900) / Premium $1,499
(149900); FBI Background Check Prep $149 (14900); FOIA Request Prep $149
(14900); Mock Interview $199 (19900). Any non-locked service must be added as
`is_locked_price = false` with a price the founder sets herself.

### Alternative path — owner editor on /p/ernaj (no SQL)

The founder signs in as thefeetwashers@gmail.com, opens
`https://immigration-niptei.vercel.app/p/ernaj`, clicks **"Edit my storefront"**,
fills display name / company / bio / languages (7 checkboxes) / phone / email /
WhatsApp / office hours, presses **Save** (draft — not published until she
presses **Publish**), and adds sections / add-ons in the same editor. Use this
for the bio and languages. **It cannot do the rest:** `service_area`,
`practice_areas`, `consultation_fee_cents`, and the `professional_form_fees`
rows have no editor field — those need the SQL above.

### What this pack does NOT fix (open items for the parent)

1. **"Platform plan: —"** will still show after this SQL. Her
   `subscription_plan` value is not in the page's `PLAN_PRICE` map. Do not fix
   it by setting a plan in content SQL — it needs a parent/coordinator decision
   (map value vs. founder-exemption plan value).
2. **Languages stay "Not listed"** until the founder confirms which of the 7
   she speaks. Nothing to apply until she says so.
3. **WhatsApp number, office hours, years of experience** — all TO BE
   CONFIRMED, all left NULL.
4. **Form-fee rows use the locked Standard tier** — the founder must confirm
   each form + fee before the parent applies the INSERT.
5. **No photo** — none invented; she can upload one in the owner editor
   (private vault, signed URL only).

---

## Files changed (by me, this run)

- `index.html` — 24 CTA anchors on 20 lines only (see table above).
- `portal/scripts/smoke-founder-routing-static.ts` — new, 10 checks, all pass.
- `portal/docs/founder-routing-static-storefront-2026-12-03.md` — this report.

Nothing pushed, nothing deployed, no Supabase writes, no `npm run build`.
