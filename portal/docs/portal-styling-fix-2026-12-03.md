# Portal styling fix — the whole portal renders plain (unstyled)

Date: Dec 3, 2026. Fix coordinator (build + verify + manifest + report; no push — the parent queues the push coordinator).
Founder's words, Dec 3 ~7:24 PM: "i need the link to me as the frondend paltform not plain" and "it need to be powerful as everthing else."

## 1. Root cause — verified against GitHub, not assumed

**The portal's only stylesheet never told Tailwind to emit anything.**

- `portal/src/app/globals.css` is the ONLY CSS file in the portal (`find src -name "*.css"` returns only this file) and the only CSS import (`portal/src/app/layout.tsx:2` — `import "./globals.css";`). The file IS loaded by every page.
- GitHub-current version at HEAD `c9aaef80c8ff3c3f1f5107ab0dd8c96d8d4dd1fb` fetched with `ghfetch.py` (blob SHA `5b6fa75c1b3180bc2488e4bff395ae1d37d0b3c3`) is **byte-identical to the local file** (`git hash-object` matches). It contains **zero** `@tailwind` directives — `grep -c "@tailwind"` = 0.
- What the file held (35 lines): the `.intake-large-print` scoped block (audio intake, Dec 3), `body { @apply bg-slate-50 text-slate-900 antialiased; }`, and the print styles (`.no-print` / `.print-area`).
- Without `@tailwind base;` / `components;` / `utilities;`, Tailwind emits NO utility classes. The pages use Tailwind utilities everywhere — 7,553 `className=` usages across `portal/src`, e.g. `/p/[slug]/page.tsx`: `mx-auto max-w-3xl px-4 py-8 text-slate-900`, `text-2xl font-bold`, `rounded border border-slate-300 bg-white px-3 py-2 text-sm`. With no generated utilities the browser falls back to default styling: black serif text on white, no colors, no cards, no layout. That is exactly what the browser verification saw Dec 3 ~7:26 PM on `/p/ernaj` (content all present, zero styling).
- Tailwind setup itself is correct and was NOT the problem: `tailwind.config.js` content `./src/**/*.{js,ts,jsx,tsx,mdx}`, theme extends niptei navy `#0b1f3a` / blue `#1d4ed8` / gold `#b45309`; `postcss.config.js` present (`tailwindcss: {}, autoprefixer: {}`); `tailwindcss ^3.4.7`, `autoprefixer ^10.4.19`, `postcss ^8.4.40` in devDependencies; Next 14.2.5.

**Correction to the record:** the plain rendering was dismissed in earlier Vercel checks as a "snapshot artifact." That explanation is RETRACTED. The portal has likely NEVER rendered styled — the old emitted CSS (measured below) was 1,551 bytes with zero utilities. The static site (immigration.niptei.com) is unaffected: its CSS is inline in the HTML file and it renders styled. This fix does NOT touch `static-site/index.html`.

## 2. The fix — surgical, 3 lines

File: `portal/src/app/globals.css` (35 → 39 lines). Diff vs GitHub `c9aaef80` is exactly 4 added lines at the top, nothing else changed:

```diff
+@tailwind base;
+@tailwind components;
+@tailwind utilities;
+
 /* Large-print intake (audio intake layer, Dec 3, 2026): scoped to the
  * intake root only (.intake-large-print on the engine root). ...
```

Everything else in the file is byte-identical to the GitHub version (`.intake-large-print` block, the `body { @apply ... }` rule, print styles). Local SHA after the fix: `16bc44c3a8be311341f5204013d4db4ce8ec47bf`.

## 3. Verification

All verification ran in a private isolated copy `~/workspace/.verify-styling-fix/portal/` (rsync of the local tree at fix time, `node_modules` symlinked, `.next` rebuilt from scratch). The shared copy `~/workspace/.verify-intake-type-fix/` was NOT used (contaminated, per the qualifier coordinator). Machine was quiet before the build (`pgrep -f "[.]bin/next build"` — nothing running).

### 3a. Type-check + production build — both pass

- `npx tsc --noEmit` — **exit 0**, zero errors.
- `rm -rf .next && npm run build` — **exit 0** (202s). Full route table built, including `/p/[slug]` (ƒ dynamic), `/login`, `/portal`, `/case-status`, `/free-tools/sponsor-income`.

### 3b. Emitted CSS — the core proof (a passing build is not enough)

**Before/after via the real Tailwind/PostCSS pipeline** (same config, same content scan; run with cwd = the portal copy so the `content` globs resolve):

| Version | Output bytes | `.max-w-3xl` | `.text-2xl` | `.bg-white` | Preflight | `.intake-large-print` |
|---|---|---|---|---|---|---|
| OLD — GitHub `c9aaef80`, no directives | 1,551 | NO | NO | NO | NO | YES |
| NEW — fixed, 3 directives | 40,226 | YES | YES | YES | YES | YES |

**Next.js build output** (`.next/static/css/864b865aa5fa53c9.css`, 28,875 bytes — smaller than the standalone run because Next minifies and chunks per page; the utilities are all present):

- `.max-w-3xl{max-width:48rem}`, `.text-2xl{font-size:1.5rem;line-height:2rem}`, `.bg-white{--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1))}` — all present and correct.
- `.rounded` (5 rules), `.font-bold`, `.px-4`, `.py-8`, `.border-slate-300`, `.text-slate-900`, `.bg-slate-50`, `.text-blue-600`, `.flex` (5), `.gap-2`, `.mt-2`, `.text-sm`, `.underline` — all present.
- Theme colors present in Tailwind v3 rgb form (hex grep misses them by design): navy `rgb(11 31 58/...)`, blue `rgb(29 78 216/...)`, gold `rgb(180 83 9/...)`; classes `niptei-navy` / `niptei-blue` present in the emitted CSS.
- Preflight present: `box-sizing:border-box`, `line-height:1.5`.
- Custom rules preserved: `.intake-large-print` and `.no-print` both present in the emitted CSS.

### 3c. Local serve — CSS is actually delivered and linked

Started the built app from the scratch copy (`npm run start`, port 3100) and curled the six key pages. All returned **HTTP 200** and all link the same built stylesheet `/_next/static/css/864b865aa5fa53c9.css`:

- `/`, `/p/ernaj`, `/login`, `/portal`, `/case-status`, `/free-tools/sponsor-income` — 200, CSS linked.
- The served CSS (HTTP 200, 28,875 bytes) is byte-identical to the built file (`cmp` — IDENTICAL) and contains the utilities + theme colors + preflight (re-grepped after serving).
- `/p/ernaj` HTML contains the styled classes (`mx-auto max-w-3xl px-4 py-8 text-slate-900`, `text-2xl font-bold`) and the correct title ("Professional storefront — Immigration with NIPTEI").

**Honest limit on the local render:** the local `/p/ernaj` showed "Looking up this profile…" and no "Erna Julien" — the profile loads client-side from Supabase and this machine has no Supabase env vars for the local server, so the name never populates locally. That is a local-environment limit, not a styling result: the page shell, the classes, and the CSS delivery are all proven above, and the live page already proves the content loads (Dec 3 browser check). The live check below is what confirms the name + styling together. Server stopped after the checks; port 3100 is free.

### 3d. Visual verification — NOT done locally, and why

There is **no headless browser on this VM** (no Chromium, no Playwright/Puppeteer in global or local node_modules). I could not screenshot a render locally. The CSS-output proof above (§3b–3c) is the strongest check available here: the exact utilities the pages' class names need are in the emitted file, and the pages link that file. The live visual pass is owed by the parent after the push — steps in §5.

## 4. Preflight — honest regression notes (not hidden)

Adding `@tailwind base` applies Tailwind's preflight reset. The design was built for Tailwind, so this is the intended state — but a scan found the unstyled elements preflight will change:

- **Bare headings (11, all in `portal/src/components/diy/DiyExtras.tsx`):** `<h3>`/`<h4>` with no `className` (e.g. "Free Packet Health Check — before you pay", "Fees — before you pay", "What each question means"). Preflight renders them at body size/weight instead of the browser-default bold larger heading. Minor cosmetic delta, confined to the DIY extras component.
- **Bare lists (6, all in `DiyExtras.tsx`):** `<ul>`/`<ol>` with no `className` lose default bullets/numbers and indentation.
- **Bare paragraphs (101 total):** preflight zeroes the default 1em top/bottom margins, so bare `<p>` text sits denser. Spread across files — top counts: `DiyExtras.tsx` (29), `app/p/[slug]/page.tsx` (13), `app/more-added/page.tsx` (10), `app/onboarding/popup-success/page.tsx` (8), `app/onboarding/popup-cancelled/page.tsx` (5), `components/pro/ClientInviteCard.tsx` (4), `app/backbone/page.tsx` (4), `components/preparer/CaseStatusSync.tsx` (3), `app/teacher-dashboard/page.tsx` (3), `components/comms/UnifiedThread.tsx` (2). The storefront's 13 bare `<p>` lose paragraph margins, but its layout comes from its utility classes (max-width, padding, card borders), so the page still renders as designed.
- **Specificity check done:** `.intake-large-print .rounded` (0,2,0) still beats Tailwind's `.rounded` (0,1,0), so the large-print radius override survives. The `body { @apply bg-slate-50 text-slate-900 antialiased; }` rule still applies after the directives.

Recommended follow-up (NOT in this fix — the task scoped it to the surgical globals.css diff): add `text-lg font-semibold` to the 11 bare headings and `list-disc pl-5` / `list-decimal pl-5` to the 6 bare lists in `DiyExtras.tsx`, and spot-check the storefront's bare paragraphs during the live visual pass. None of these is a blocker for shipping the fix — today those same elements render with browser defaults on an otherwise unstyled page; after the fix the whole page renders as designed except for these small items.

## 5. Live verification — owed by the parent after the push (browser task as nipteiapp@gmail.com)

Once the push lands and both Vercel deployments for the new HEAD go Ready:

1. Open `https://immigration-niptei.vercel.app/p/ernaj` — confirm it renders STYLED: navy/amber brand colors, cards with borders and background, the `max-w-3xl` centered column, spacing/layout, "Erna Julien" heading at `text-2xl font-bold`. NOT the black-serif plain column seen Dec 3.
2. Open `https://immigration-niptei.vercel.app/` (portal home) — styled, not plain.
3. Open `/login`, `/portal`, `/case-status`, `/free-tools/sponsor-income` — each renders styled (cards, spacing, colors).
4. On `/p/ernaj`, confirm the 4-question intake renders with its buttons/cards and the speed options show as designed.
5. Spot-check the preflight notes in §4: DIY flow headings/lists (DiyExtras) and storefront paragraphs — report any that look wrong; do not hide a regression.
6. Confirm the static site `https://immigration.niptei.com` is unchanged (this fix does not touch it).

## 6. What is NOT in this fix

- `static-site/index.html` — untouched (its CSS is inline; it already renders styled).
- No component edits, no class additions, no price/content changes.
- No migration. No charges, no deletions, no real accounts, no founder data changed. The live tree was modified only by the 3-line globals.css fix (the deliverable the push coordinator needs).

## 7. Push notes for the parent / push coordinator

- **Manifest:** `~/workspace/itfw-portal-styling-fix-push-manifest.txt` — 2 paths, NUL-delimited: `portal/src/app/globals.css`, `portal/docs/portal-styling-fix-2026-12-03.md`.
- **Base:** verified against GitHub HEAD `c9aaef80` (checker push). The diff is GitHub's globals.css + exactly the 3 directives. Re-verify the base at push time: four-feature, dashboards, and the fee-calculator build are in flight and may land first — none of them touches `globals.css` per the dedupe map, but never push on a stale base.
- **Verification summary:** tsc exit 0; `npm run build` exit 0; old emitted CSS 1,551 bytes / zero utilities → new emitted CSS 28,875 bytes (Next build) with all utilities + theme colors + preflight; 6 key pages served HTTP 200 with the CSS linked and byte-identical; custom `.intake-large-print` / print rules preserved.
- **Other gaps on `/p/ernaj` are NOT part of this fix** (per the parent's record): no photo, no listed languages, no public contact details, no services listed, no reviews, no fee-calculator total shown, Q2 hidden until a goal is chosen. Photo/languages/services come from her profile; the live profile editor is not built yet — needs her input / a separate build.
