# Storefront branding — navy/amber for the storefront template (Dec 3, 2026)

## What this is

The founder said "Yes, brand my storefront" (Dec 3, 2026 ~8:06 PM). The live
visual pass (Dec 3 ~8:05 PM, browser task abf93b70) found `/p/ernaj` STYLED
(Tailwind loading — cards, grids, badge, sans-serif) but plain gray/white/black
with NO navy/amber branding, unlike the rest of the portal (home, `/login`,
`/case-status`, `/free-tools/sponsor-income` all show navy headlines + amber
callouts). The styling fix made the page not-plain; this build adds the
branding. Her original ask was that her storefront look "powerful as
everything else".

## What changed (1 file, className-only)

**`portal/src/app/p/[slug]/page.tsx`** — the shared storefront TEMPLATE, so
this brands every professional's storefront (the founder's + all others, each
still showing their own profile data). 2,152 lines, line count unchanged.
Branded SHA: `5900a9a14ed5b2cf45218f53c44dba7e3a0b98c5` (GitHub version at base:
`c217e81c00d88f1e12f18a52bbb3875ac9444ca9`).

46 changed lines, ALL className-only. No text changed, no logic changed, no
imports added or removed, no prices changed, no content changed. Full diff vs
GitHub is className substitutions only (verified by `diff`).

Theme (from `portal/tailwind.config.js`, unchanged): `niptei: { navy:
"#0b1f3a", blue: "#1d4ed8", gold: "#b45309" }`. The pattern mirrors the portal
home (`portal/src/app/page.tsx`) and `/case-status`: eyebrow in
`text-niptei-blue`, H1 `text-3xl font-bold text-niptei-navy`, amber callouts
`border-amber-300 bg-amber-50`, cards `hover:border-niptei-blue`.

| Line(s) | Change | Why |
|---|---|---|
| 940 | `py-8` → `py-10` | Match home / case-status page padding |
| 941–945 | Back-link `<p>` → navy banner `rounded bg-niptei-navy px-4 py-3 text-sm font-semibold text-white`; link `text-blue-600` → `text-white underline` | Header/banner — the brand bar at the top of the page |
| 946 | H1 `mt-2 text-2xl font-bold` → `mt-4 text-3xl font-bold text-niptei-navy` | Match the portal home H1 exactly |
| 987, 1010, 1031, 1404 | H2 `text-xl font-bold` → `+ text-niptei-navy` (4×) | Section headings navy |
| 1083, 1458, 1503, 1556, 1802, 1853, 1864, 1947, 1980, 2021 | H2 `text-lg font-bold` → `+ text-niptei-navy` (10×) | Section headings navy |
| 1189, 1289, 1523, 1911, 1918, 1928, 1935 | `font-bold` → `font-bold text-niptei-navy` (7×: 2× h3 editor headings, 4× amenity h2s, 1× service form-code label) | Headings/labels navy |
| 1394 | Profile card `rounded border border-slate-300 bg-white p-5` → `+ border-t-4 border-t-niptei-gold` | Gold top accent on the profile card (card accent) |
| 1395 | Verified badge `bg-green-100 … text-green-900` → `bg-niptei-navy … text-white` | The "✓ Verified & Listed" badge now carries the brand navy |
| 1054, 1183, 1282, 1380, 1538, 1783, 2009, 2091 | `bg-blue-700` → `bg-niptei-blue` (8×: edit/save buttons, order-this-service, Continue, quote submit, booking submit) | CTA buttons on the brand token. NOTE: `niptei-blue` IS `#1d4ed8` = Tailwind `blue-700` — same hex, token made explicit |
| 1017, 1021, 1462, 1470, 1478 | `text-blue-600` → `text-niptei-blue` (5×: email/phone/WhatsApp links) | Links on the brand token (`#2563eb` → `#1d4ed8`, slightly darker) |
| 1507, 1722, 1840, 2140 | `text-blue-700` → `text-niptei-blue` (4×: uscis.gov/fees links, add-to-order) | Links on the brand token (same hex) |
| 1061 | `border-blue-700` → `border-niptei-blue`, `text-blue-800` → `text-niptei-navy` | Preview button, brand border + navy text |
| 984, 1047, 1073, 1749 | `text-blue-900` → `text-niptei-navy` (4×: EXAMPLE badge, owner banner, Stripe note) | Dark-blue text on the navy token |
| 2108 | Footer `border-t border-slate-300` → `border-t-2 border-t-niptei-navy` | Navy rule above the footer disclaimers |

Counts in the edited file: `niptei-navy` 30×, `niptei-blue` 18×,
`niptei-gold` 1×. Zero `blue-600/700/800/900` remain in the file.

## Deliberately NOT changed

- **No content, no prices, no invented profile data.** The page still
  honestly shows "No photo provided" / "No services listed yet" /
  "Languages: Not listed" until her profile has them. Those come from her
  profile; the live profile editor is NOT built yet; this build invents
  nothing.
- **No hard-coded brand.** The page shows the viewing professional's own
  brand from their profile; that logic is untouched.
- **No intake-calculator / quote-form / Ask NIPTEI logic changes.** The
  quote form and booking form are in this file and their SUBMIT buttons are
  branded (see table), but no form logic, validation, or copy changed.
- **SmartIntakeCalculator + AskNipteiChat (shared components) untouched.**
  Their buttons already render in brand blue (`bg-blue-700` = `#1d4ed8` =
  `niptei-blue` in the calculator; `bg-blue-600` in the chat) and both
  components are shared across the portal (`/intake`, `/diy`, `/portal`,
  …). Recoloring them would restyle other pages and add merge surface with
  the dashboards / fee-calculator pushes for ~zero visual change. If the
  founder wants those two components' buttons recolored too, that is a
  separate small shared-component change.
- **Preflight cosmetic follow-up NOT folded in.** The bare h3/h4/p in
  `DiyExtras.tsx` (styling-fix report §4) is untouched — the branding did
  not require it.
- **Owner-editor slate buttons (`bg-slate-700`) and the green confirm
  button (`bg-green-700`, "Confirm order") left as-is** — secondary actions
  stay neutral, confirm stays green (semantic).
- **Amber callouts (`bg-amber-50` / `border-amber-300`) left as-is** — they
  already match the portal's amber-callout pattern.
- **`static-site/index.html` untouched** (portal-only build).

## Base + reconciliation

- Live HEAD at build start: **`2a6c7f7b0cfa82a7853b8f4773330a391819aad3`**
  (four-feature). Recorded from `list_commits` before any work.
- **Base moved during verification:** the fee-calculator push landed as
  **`7b96aa3ac59378fdf5b694f5d296c78a4c7ba2e3`** while this build ran. Its
  13-path manifest has ZERO overlap with this set and ZERO overlap with
  this file's import closure (the only shared file is the smoke script
  `smoke-founder-routing-static.ts`, not a source file). GitHub's
  `p/[slug]/page.tsx` at `7b96aa3a` was fetched and is **byte-identical to
  `2a6c7f7b`** (SHA `c217e81c…` both heads, `diff` empty). This build's
  verification therefore stands against the new HEAD for this file. The
  push coordinator must still re-verify HEAD at push time.
- **Portal-move build reconciliation:** the move coordinator's copy
  (`~/workspace/.verify-portal-move/`) HAS touched `p/[slug]/page.tsx`
  (2153 lines vs GitHub's 2152). Its 6 hunks vs GitHub `2a6c7f7b`:
  (1) line 23 adds `import { apiUrl } from "@/lib/apiPath";`
  (2) line 43 comment `/p/<slug>` → `/app/p/<slug>`;
  (3) line 349 `fetch('/api/referrals?...')` → `fetch(apiUrl(...))`;
  (4) line 687 `fetch("/api/bookings", …)` → `fetch(apiUrl("/api/bookings"), …)`;
  (5) line 948 display text `immigration.niptei.com/p/{slug}` → `…/app/p/{slug}`;
  (6) line 2147 footer text `Storefront: immigration.niptei.com/p/{slug}` →
  `…/app/p/{slug}`.
  All six are routing/text changes in different lines from this build's
  className changes — the closest are my H1 className hunk (line 946) vs
  the move's H1 text hunk (line 948) and my footer hunk (line 2108) vs the
  move's footer text hunk (line 2147). NO textual conflict: every className
  string this build replaced is byte-identical in the move's version, so
  the push coordinator can re-apply the SAME replacements mechanically
  (same strings, same counts — see table above) on top of the move's
  version if the move lands first. Do NOT overwrite the move's routing
  work with this file.
- **Local `layout.tsx` drift is NOT mine:** the live tree's
  `portal/src/app/p/[slug]/layout.tsx` (27 lines, `generateMetadata` with
  `publicMetadata`) differs from GitHub's 16-line version — that is
  stay-and-return SEO work, unpushed. The move copy's `layout.tsx` is
  byte-identical to GitHub. This build does not touch `layout.tsx`.
- **Local page.tsx was byte-identical to GitHub at build start** (SHA
  `c217e81c…`), so the branding was applied to the true GitHub version.

## Verification (private GitHub-mirroring copy `~/workspace/.verify-storefront-branding/`, machine quiet)

Copy source: the four-feature coordinator's proven GitHub mirror at
`2a6c7f7b`, cloned to a private copy. Its `globals.css` was the PRE-FIX
version (SHA `5b6fa75c…`, no `@tailwind` directives) — swapped to GitHub's
fixed version at `2a6c7f7b` (SHA `16bc44c3a8be311341f5204013d4db4ce8ec47bf`,
verified by fetch). Its `tailwind.config.js` matches GitHub
(`0d6e19de…`). Its `static-site/index.html` is GitHub's (`9e3c5730…`).
`node_modules` is a symlink to the live tree's (build-only; the push
coordinator must replace symlinked dirs with real copies before pushing,
per the four-feature lesson).

- **Import-closure audit (all 13 imports of `page.tsx`, SHA-compared
  against GitHub at `2a6c7f7b`): 13/13 MATCH** — `supabase.ts`,
  `SmartIntakeCalculator.tsx`, `EoirRosterLinks.tsx`, `reviews.ts`,
  `AskNipteiChat.tsx`, `i18n.ts`, `bundles.ts`, `tierDescriptions.ts`,
  `stripe.ts`, `stripePrices.ts`, `CheckoutButton.tsx`, `order.ts`,
  `storefront.ts`. No import added or removed by this build, so the
  closure is unchanged by construction — and verified anyway.
- **`npx tsc --noEmit` — exit 0.**
- **`npm run build` — exit 0** (clean `.next`; full route table;
  `ƒ /p/[slug] 18 kB 249 kB` present).
- **Emitted CSS proof (not just a passing build):**
  `.next/static/css/4471e306bea4aa7c.css`, 28,699 bytes, contains
  `.bg-niptei-navy`, `.text-niptei-navy`, `.bg-niptei-blue`,
  `.text-niptei-blue`, `.border-t-niptei-gold`, `.border-niptei-blue`
  (1 occurrence each) + theme rgb values (`rgb(11 31 58…)` navy,
  `rgb(29 78 216…)` blue, `rgb(180 83 9…)` gold) + preflight
  (`box-sizing:border-box`). The built page JS
  (`.next/server/app/p/[slug]/page.js`) contains `bg-niptei-blue` 8×,
  `bg-niptei-navy` 2×, `border-t-niptei-gold` 1×, `text-niptei-navy` 27×.
- **Local serve (port 3101, then stopped; port free):** `/p/ernaj` HTTP
  200 (12,869 bytes), links the built CSS `4471e306bea4aa7c.css`, and the
  SERVED CSS file contains all five brand utilities. `/` HTTP 200,
  `/case-status` HTTP 200. The profile itself loads client-side from
  Supabase (no env vars locally), so the served page shows the "Looking up
  this profile…" state — page shell + CSS delivery are proven; the name +
  branding together need the live check.
- **Smoke `smoke-founder-routing-static` — 14/14 PASS** (locked prices
  $999/$1,799/$2,799 + $25/$99/$199 intact; founder storefront URL
  intact). This is the only storefront smoke; no other smoke covers this
  file's rendering.
- **No local visual render:** no headless browser exists on this VM (no
  Chromium/Playwright/Puppeteer), so no screenshot was possible. The
  CSS-output proof above is the strongest check available here; the LIVE
  VISUAL PASS is owed after the push (see §5) — do not claim a visual
  check that did not happen.

## Live verification owed after the push (parent's job)

1. Both Vercel deployments for the new HEAD go Ready (immigration-niptei
   + itfw-live), via a browser task as nipteiapp@gmail.com.
2. Visual pass on `https://immigration-niptei.vercel.app/p/ernaj`:
   navy banner bar at the top with the white "← Immigration with NIPTEI"
   link; H1 "Professional profile: …" in navy, larger; "✓ Verified &
   Listed" badge navy with white text; profile card with a gold top
   border; all section headings (Contact, Services, Add-ons, What clients
   say, Request a quote, Free 15-minute call, …) in navy; quote + booking
   submit buttons in brand blue; footer with a navy top rule.
3. Same visual pass on `/`, `/login`, `/portal`, `/case-status`,
   `/free-tools/sponsor-income` — no regressions (this build touches only
   the storefront template, but confirm nothing else shifted).
4. Confirm the page still honestly shows "No photo provided" / "No
   services listed yet" (no invented content) and locked prices unchanged.

## Push notes (for the push coordinator)

- Manifest: `~/workspace/itfw-storefront-branding-push-manifest.txt`
  (NUL-delimited, 2 paths, no migration):
  `portal/src/app/p/[slug]/page.tsx`,
  `portal/docs/storefront-branding-2026-12-03.md`.
- The branded file is in the live tree at SHA `5900a9a1…` (copy the live
  tree's file and SHA-match it; do not take the file from any other copy).
- Re-verify base against the then-current HEAD before pushing (the
  dashboards push is running; the portal-move build is running; the
  fee-calculator push already landed as `7b96aa3a`).
- If the portal-move build lands first, re-apply the replacements in the
  table above mechanically to the move's version of `page.tsx` (same
  strings, same counts — the move's 6 hunks touch different lines) and
  re-run tsc + build + the founder-routing-static smoke before pushing.
  Never overwrite the move's routing work.
- Use a PRIVATE GitHub-mirroring copy (never the contaminated shared copy
  `~/workspace/.verify-intake-type-fix/`). Replace symlinked source dirs
  with real copies before pushing (push-files rejects them — ELOOP).
- No charges, no deletions, no real accounts, no founder data changed.
  `static-site/index.html` untouched.
