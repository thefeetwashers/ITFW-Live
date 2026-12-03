# Static-site folder restructure — Dec 3, 2026

## What this is

The static site (Immigration with NIPTEI, v33) moved from the repo root into its
own folder `static-site/`, so Vercel project `itfw-live` can be connected to Git
with Root Directory `static-site/` and publish ONLY the static site — never the
portal source. Pure move: no content, design, CTA, or price change.

Built locally + verified. NOT pushed in this run.

## New layout

```
ITFW-Live/
  static-site/
    index.html    1,362,209 bytes (the v33 static site, self-contained)
    vercel.json       299 bytes (cleanUrls + security headers only)
  portal/         (Next.js portal — untouched by this move)
  supabase/       (migrations — untouched)
  README.md       (updated: new path + Root Directory note)
  DEPLOY.md       (NOT edited in this run — updates listed below)
```

## Byte-identical proof

Checksums taken BEFORE the move (repo root), AFTER the move (`static-site/`),
and against GitHub base `cf69b037b9e464cfecc5d0d3c083bed5c0968d41` (fetched from
`raw.githubusercontent.com/thefeetwashers/ITFW-Live/cf69b037...` — the repo
reads back publicly). All three agree:

| file | bytes | md5 | sha256 |
|---|---|---|---|
| `index.html` | 1,362,209 | `4840210fd062cbec3e0fe21a93882e74` | `7fb793c3f3bc64ad689a0a65fb51e7648934f5cd7367b0efd73a960f41b1ae21` |
| `vercel.json` | 299 | `0d0b136369627c4cebdb8eb8e88730f4` | `3dda4e4531e0d4547c68c378eca4bf81087012153ce8712144115a0d679a6fb8` |

The root `index.html` + `vercel.json` are GONE (moved, not copied — verified:
`test ! -e index.html && test ! -e vercel.json` passes at the repo root).

## What `static-site/` will deploy

`find static-site -type f` returns exactly two files: `index.html`,
`vercel.json`. No portal source, no `.env`, no secrets, no other file.

Self-contained check on `static-site/index.html`:
- Zero relative local asset references. The only `src=`/`href=` values are
  absolute `https://` links, `data:`, `tel:`, `mailto:`, `sms:`, and `#`
  anchors. The two apparent exceptions are runtime-built absolute USCIS
  links (`uscisURL()` returns `https://www.uscis.gov/...`, line 5409).
- Only 3 external scripts, all absolute CDN URLs: Tesseract.js @5 (jsDelivr),
  jsPDF 2.5.1 and QRCodeJS 1.0.0 (cdnjs). No local JS/CSS/image files exist
  to deploy alongside the page.
- `vercel.json` has no paths in it (`cleanUrls: true`, security headers on
  `/(.*)`, `trailingSlash: false`) — it applies unchanged from the new Root
  Directory.

## References updated (4 edits, 3 files)

| file | change |
|---|---|
| `portal/scripts/smoke-founder-routing-static.ts:39` | read path `../../index.html` → `../../static-site/index.html` (comment line 8 updated the same way) |
| `portal/scripts/smoke-expert-additions.ts:119` | `join(ROOT, "index.html")` → `join(ROOT, "static-site", "index.html")` |
| `README.md:9-11` | `index.html` → `static-site/index.html`; size corrected `~1.1 MB` → `~1.36 MB` (the file is 1,362,209 bytes — the old figure was already stale); added "deployed by Vercel project `itfw-live` with Root Directory `static-site/`" |

No other functional code reads the root `index.html` / `vercel.json` — the
grep across `portal/src/` + `portal/scripts/` finds only these two readers.

## References deliberately NOT updated

- `portal/src/lib/safety.ts` + `portal/src/components/safety/QuickExitButton.tsx`
  + `portal/src/app/safety/page.tsx` — comment cross-references of the form
  `index.html:4541` (line numbers of the hotline content). The content and
  its line numbers inside the file are unchanged by the move; only the folder
  changed. Left as-is to avoid churn; they now mean `static-site/index.html`.
- Historical reports in `portal/docs/*` (founder-routing-*, routing-fixes-*,
  `AUDIT-2026-11-24.md`, etc.) — they describe the state at the time they
  were written. Do not rewrite history.
- `portal/DEPLOY.md` — stale by design (do not follow it). Its
  `index.html` mentions (lines 5, 691, 694, 924, 1022) are left untouched.

## DEPLOY.md updates still needed (DO NOT edit in this run — apply with the push)

Repo-root `DEPLOY.md` is the canonical deploy doc. It was NOT edited here
(another build agent is working in the same tree). These exact updates are
needed, by line:

- **Line 531:** `git add index.html README.md vercel.json .env.example
  .gitignore supabase DEPLOY.md` → `git add static-site/index.html
  static-site/vercel.json README.md .env.example .gitignore supabase
  DEPLOY.md`
- **Line 537:** "migrations 0003–0020 are untracked and
  DEPLOY.md/README.md/index.html …" → `index.html` becomes
  `static-site/index.html`.
- **Line 560 (§ Static export note):** "`index.html` in this repo is the
  exported …" → `static-site/index.html`.
- **Line 687:** "`index.html`, `portal/package.json`," (file list) →
  `static-site/index.html`.
- **Line 703:** "the repo root holds the static v33 `index.html` and must …"
  → "static-site/ holds the static v33 `index.html` …".
- **Line 705:** "No `portal/vercel.json` exists; Vercel auto-detects Next.js
  14.2.5." → add: the `itfw-live` project uses `static-site/vercel.json`
  with Root Directory `static-site/`.
- **New section (suggest after the itfw-live deploy section):** record the Git
  connect — project `itfw-live` → GitHub repo `thefeetwashers/ITFW-Live`,
  Production Branch `main`, Root Directory `static-site/`, Framework Preset
  Other (static, no build command); the Drop prebuilt deployment `FgLzyTGab`
  (Nov 24, 2026) is superseded; pushes to `main` now auto-deploy the static
  site.

## Verification (this run)

- Checksums before / after / GitHub base: identical (table above).
- `static-site/` listing: exactly 2 files, no secrets.
- Self-contained: 0 relative local asset refs.
- `portal/src/lib/stripePrices.ts`: **132 unique Stripe Price IDs** —
  locked count unchanged (a raw `price_1` line count of 133 includes one doc
  comment on line 33).
- `portal/` and `supabase/` untouched except the two smoke-script path edits
  and this report (per task instructions; no portal app code changed).
- Smoke scripts against the NEW path:
  - `npx -y tsx scripts/smoke-founder-routing-static.ts` — **14/14 pass**
    (24 founder CTAs, checkout retargets, locked $999/$1,799/$2,799).
  - `npx -y tsx scripts/smoke-expert-additions.ts` — **21 checks, 0 failures**.

## Push manifest

`~/workspace/itfw-static-site-folder-push-manifest.txt` — 6 paths to push
plus 2 root deletions (see below). The push agent MUST verify each path
against its sync base before pushing (the CaseStatusSync mount-fix agent is
working in the same tree concurrently; its files do not overlap these, but
re-check anyway) and read back byte-identical after the push.

**Deletions are part of this push.** The snapshot push must ALSO delete the
old files at the repo root on GitHub — `index.html` and `vercel.json` — or a
stale copy stays at the root and will drift from `static-site/`. If the
snapshot tool cannot express deletions, delete them via the GitHub API/MCP in
the same run and verify by read-back that the root paths are gone.

## Live verification (after push + Git connect)

1. Vercel project `itfw-live` (account nipteiapp-9260, signed in as
   nipteiapp@gmail.com): Settings → Git → connect GitHub repo
   `thefeetwashers/ITFW-Live`, Production Branch `main`; set Root Directory
   to `static-site/`; Framework Preset Other (static), no build/install
   command. (GitHub authorization for Vercel's GitHub App is needed — the
   founder's GitHub sign-in, if the browser asks for it.)
2. Expect an automatic Production deployment on the new HEAD (or trigger a
   Deploy). Confirm the deployment's source is `static-site/` and its status
   is Ready.
3. Open https://immigration.niptei.com and confirm it serves the NEW
   `index.html`: 24 service CTAs point at
   https://immigration-niptei.vercel.app/p/ernaj; cart checkout opens
   `/p/ernaj` in a new tab (no in-page "Order Confirmation"); bundle prices
   $999 / $1,799 / $2,799.
4. Confirm the old Drop deployment `FgLzyTGab` (Nov 24, 2026) is no longer
   Current.
5. Confirm the portal at https://immigration-niptei.vercel.app is untouched
   (no portal code changed in this move).
