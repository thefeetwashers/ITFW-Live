# Portal move to immigration.niptei.com/app — build report

**Date:** Dec 3, 2026 (evening)
**Base verified:** GitHub main `c9aaef80` (public case-status checker, Dec 3 ~7:21 PM)
**Head at build time:** `c9aaef80` — see §9: HEAD has since moved to `2a6c7f7b`
  (four-feature, Dec 3 ~8:04 PM, via styling `145b7846`). The push coordinator
  MUST re-base onto the then-current HEAD and merge the 2 shared files (§9).
**Status:** BUILT + VERIFIED in an isolated GitHub-mirroring copy. NOT pushed.
**Manifest:** `~/workspace/itfw-portal-move-to-app-push-manifest.txt`
  (111 paths, NUL-delimited, no migration).
**Copy:** `~/workspace/.verify-portal-move/` (private; machine-quiet verification).

## 0. The decision (locked, founder, Dec 3 ~7:28 PM)

> "i love this powerful paltform al want every page even my sicne thsi my
> paltform wehn pay go to this webapp https://immigration.niptei.com/ it like
> tieh thefeetwashers@gmail.com to servcie every client" +
> "the other profression will have th own link tot he office for own client"

- **immigration.niptei.com is THE one platform.** The public site stays at the
  root (the styled v33 frontend she loves — untouched by this move). The portal
  moves to **immigration.niptei.com/app**.
- Her storefront + every page live there. Payments go through this webapp, tied
  to her account (thefeetwashers@gmail.com, founder, slug `ernaj`) to serve
  every client.
- Every other professional keeps their own link to their own office for their
  own clients: **immigration.niptei.com/app/p/&lt;their-slug&gt;** (same
  `/p/<slug>` model, now on the main domain instead of
  immigration-niptei.vercel.app/p/&lt;slug&gt;).

## 1. Plan reconciliation

Plan read first: `portal/docs/portal-move-to-app-plan-2026-12-03.md` (scoped
plan, decided Nov 30, 2026, never started). The tree moved a lot since it was
written. Every plan item was re-verified against the repo at `c9aaef80` before
building. Where the plan's counts or claims were stale, the actual state won.

| Plan item | Plan said | Actual at c9aaef80 | Done |
|---|---|---|---|
| 1. `next.config.js` basePath `'/app'` | 1 line | config was just `{ reactStrictMode: true }` | Yes — basePath added |
| 2. static `vercel.json` rewrite `/app/*` → portal deployment | — | no rewrites existed (cleanUrls, security headers, trailingSlash false only) | Yes — 2 rules added (bare `/app` first, then `/app/:path*`) |
| 3. fetch sites | 83 | **99 literal `/api` fetch sites across 61 files** (same-line double-quoted + template literals, incl. multi-line `fetch(\n "/api..."`) + 4 manual sites = **103 converted** | Yes — all via `apiUrl()` |
| 4. raw `<a href="/…">` anchors | 7 | **12 literal + 4 variable = 16** | Yes — all via `appPath()` |
| 5. `window.location` | 10 files | **15 files; only 3 need fixes** | Yes — auth/callback (2), login (1), googleAuth.ts redirectTo |
| 6. `NEXT_PUBLIC_APP_URL` / `PORTAL_URL` | 15 files | **19 files**; `PORTAL_URL` in `notificationTemplates.ts:34` is a HARDCODED constant `"https://immigration.niptei.com"` (public root) | Yes — constant + 5 fallbacks changed to `/app` |
| 7. Supabase redirect URLs | add `/app/login` | + `/app/auth/callback` and vercel.app `/app/login` also needed | Dashboard step (§7) — NOT changed by this build |
| 8. Google OAuth redirect URI | — | `googleOAuth.ts:167` env-wins-else-derived; state cookie is host-only (see §8 limitation) | Code ready; dashboard step (§7) |
| 9. Stripe webhooks | — | **PLAN ITEM 9 IS WRONG** (found Dec 3 ~7:30 PM): with basePath `'/app'`, API routes are served under `/app` on the portal's own domain too, so BOTH webhook endpoints must move to `/app/` URLs | Dashboard step (§7) — NOT changed by this build |
| 10. static-site links | ~22 occurrences | **77 occurrences on 43 lines** | Yes — all 74 `https://immigration-niptei.vercel.app/...` → `https://immigration.niptei.com/app/...`; 3 bare prose mentions rewritten (si.goNote) |
| 11. sitemap/robots | update static robots.txt + sitemap.xml comments | **CORRECTION: static-site/robots.txt + sitemap.xml DO NOT EXIST on GitHub** (repo has only `static-site/index.html` + `static-site/vercel.json`; curl returned "404: Not Found" for both). Nothing to update there. Portal `seo.ts` + `robots.ts` + `layout.tsx` updated instead | Yes (portal side) |
| 12. middleware | — | Confirmed: no `src/middleware.*` exists; none needed | Confirmed |

### Additional findings (not in the plan)

- **Storefront/referral/guest URLs already written as
  immigration.niptei.com/p/&lt;slug&gt; in portal code are currently WRONG and
  become right only with `/app`**: `register-role` (:212 error text, :612
  `publicProfile`), `google-profile:174`, `legal-back-office` (:315, :362),
  `company-back-office` (:166, :481), `p/[slug]/page.tsx` (:42 comment, :947,
  :2146), `r/[code]/page.tsx:1` (comment), `referrals.ts` (:63, :65, :69),
  `RoleForms.tsx` (:591, :681, :766), `ClientIdentityCard.tsx:89`,
  `PreparerProfileCard.tsx:50`, `SmartIntakeCalculator.tsx:60` (comment) — all
  now use `PORTAL_PUBLIC_URL` (`https://immigration.niptei.com/app`) or
  `appPath()`.
- **`/guest` route does NOT exist** (no `src/app/guest`; no "guest" in
  static-site/index.html). `invites.ts:20` and `professionalInvites.ts:74`
  build `https://immigration.niptei.com/guest/<token>` — a PRE-EXISTING broken
  link. OUT OF SCOPE for the move: not changed (it 404s on either domain).
  Needs a build decision, not a move fix.
- **`safeReturnTo` must prefix with `APP_BASE_PATH`, idempotently**:
  `googleOAuth.ts:362` (fallback `"/preparer-dashboard"`) and
  `qualifierResults.ts:633` (returns null on unsafe; rejects `/api/`, `/auth/`,
  `/login`, `/register` — validate FIRST on the raw value, then prefix; never
  double-prefix a value already starting with `"/app/"`).
  `redirectAfterLogin()` in `loginCodes.ts:131` prefixed inside that ONE
  function (its only callers are `verify-code/route.ts:208,228`). `roleDestination()`
  in `googleAuth.ts` (currently caller-less) also prefixed for correctness.
- **`buy/page.tsx` is LOCAL-ONLY** (fee-calculator build, not on GitHub, not in
  this copy): its `PORTAL_ORIGIN` hardcoded
  `"https://immigration-niptei.vercel.app"` (:54; used :232, :260) must become
  `appPath("/")` when it lands. Flagged to the fee-calculator coordinator.
- **`notify.ts` `${baseUrl}/api/…`** — fixed with a new `originApiUrl` helper
  (appends `/app` to a provided origin if missing; `"/app/api/…"` when baseUrl
  is empty; idempotent). No callers found outside `lib/notify.ts`.
- **Helper design (new file `src/lib/apiPath.ts`)**: `APP_BASE_PATH = "/app"`,
  `apiUrl(path)` → `"/app" + path`, `appPath(path)` → `"/app" + path`,
  `withBase(path)` (idempotent prefix), `originApiUrl(origin, path)` (origin +
  `/app` + path, idempotent), `PORTAL_PUBLIC_URL =
  "https://immigration.niptei.com/app"` (canonical, for display/links). Single
  source of truth; all 103 fetch sites + 16 anchors + navigation fixes use it.
  House style: lib files import via the `@/lib/apiPath` alias.
- **`<Link href="...">` and `router.push/replace` are prefixed automatically
  by Next.js and need NO change** (verified: `portal/page.tsx:358/403/618/764/845`,
  admin pages' nav Links, legal-back-office `router.replace`, `r/[code]`
  `router.replace`, `DiyGuidedFlow` `router.push`, `PortalShell`
  `router.replace`, `book/page.tsx:135` Link, `QualifierHumanHelpHandoff:214`
  Link, `professionals/page.tsx:268` Link with `storefrontUrl()`). Raw
  `<a href={...}>` templates that are external (USCIS, CEAC, mailto, tel:,
  vault signed URLs, news source URLs) left alone.
- **Source fix**: `diyDrafts.ts` `diyDraftResumeUrl()` returned
  `/diy?caseId=...&form=...` (rendered in a raw anchor in DiyExtras) — now
  returns `appPath(...)` at the source. `qualifierIntakeUrl()` /
  `qualifierCaseUrl()` (`/intake?qr=…`, `/portal?caseId=…`) are consumed only
  by `<Link>` — left bare. `verifiedDirectory` `storefrontUrl()` (`/p/<slug>`)
  consumed only by `<Link>` — left bare.
- **Popup onboarding**: builds success/cancel URLs from the request origin
  (`${origin}/onboarding/popup-success…`) — fixed to
  `${origin}${APP_BASE_PATH}/onboarding/…` (imported `APP_BASE_PATH`; header
  comment updated) or the post-payment landing 404s after the move.
  `PUBLIC_SITE_URL` (line 103, used :145 for a "Back to immigration.niptei.com"
  link) stays the root.
- **Founder routing preserved**: provider-less leads/intake/bookings/DIY →
  founder (ernaj); admin = nipteiapp@gmail.com; her owner link =
  immigration.niptei.com; other professionals' `/p/<slug>` route to THEIR
  office/clients. No `founder.ts` URL changes needed (`FOUNDER_PROFILE_PATH` =
  `/p/ernaj` is app-relative; consumed by `<Link>` (auto-prefixed) and by 2
  raw anchors (wrapped with `appPath` at the anchor)).

## 2. What changed, file by file

### New file
- **`portal/src/lib/apiPath.ts`** — the helper (see §1). All move URL logic
  goes through it.

### Portal config + metadata
- **`portal/next.config.js`** — added `basePath: '/app'`.
- **`portal/src/lib/seo.ts`** — `sitemapEntries()` builds
  `${SITE_URL}/app${path}`; `publicMetadata()` canonical =
  `${SITE_URL}/app${path}`. `PRIVATE_PATH_PREFIXES` (app-relative) left
  unchanged (used by `isPublicSitemapUrl` on app-relative paths); `robots.ts`
  maps them with the `/app` prefix for its disallow output.
- **`portal/src/app/robots.ts`** — sitemap field
  `${SITE_URL}/app/sitemap.xml`; disallow entries `/app`-prefixed.
- **`portal/src/app/layout.tsx`** — `metadataBase` + openGraph url changed to
  `"https://immigration.niptei.com/app"` (the portal's own address).
  Organization JSON-LD url stays the root (brand homepage); askNiptei
  `platformPrices` URL stays root (prices live on the public site); email
  footers (`"Immigration with NIPTEI — https://immigration.niptei.com"`) stay
  root (brand home); family-portal/leads/pipeline/preparer-dashboard/
  popup-success/popup-cancelled "Back to immigration.niptei.com" links stay
  root.

### Static site (public root — untouched as a site, links only)
- **`static-site/index.html`** — 77 occurrences on 43 lines moved:
  25× `/p/ernaj`, 9× `/intake`, 5× `/free-tools/checklists`, 4× each
  `/free-tools/checklists/n-400`, `/i-90`, `/i-130`, `/beneficiary-assets`,
  3× each `/i-765`, `/i-485`, `/i-131`, 3× `/book`, 3× bare domain in prose,
  2× each `/free-tools/sponsor-intake`, `/free-tools/sponsor-income`,
  `/api/popup-onboarding`, 1× `/free-tools`. All 74
  `https://immigration-niptei.vercel.app/...` →
  `https://immigration.niptei.com/app/...`. Special line 1308 (si.goNote):
  the in-page NOTE saying "Live links open the portal at
  immigration-niptei.vercel.app. The portal move to the immigration.niptei.com
  address is decided but not started, so portal links still use the vercel.app
  address." — REWRITTEN (EN + ES + HT, key si.goNote, line 5540) to "Live
  links open the portal at immigration.niptei.com/app." (ES: "Los enlaces en
  vivo abren el portal en immigration.niptei.com/app." HT: "Lyen an dirèk yo
  louvri pòtal la nan immigration.niptei.com/app."). After the move the smoke
  asserts ZERO remaining vercel.app portal links in the static file.
  NOTE: the GitHub static file does NOT contain the fee-calc build's fcBuy/cart
  edits (those are local-only; the fee-calc push carries them) — the move's
  static diff is against the GitHub version; the push coordinator merges the
  fee-calc hunks (fcBuy ~5304, cart checkout ~7497, buy window.open ~7798 in
  the local tree) with the move's link changes.
- **`static-site/vercel.json`** — 2 rewrite rules added (bare `/app` first,
  then `/app/:path*` → the portal deployment).

### Fetch sites (103, via `apiUrl()`)
99 literal `/api` fetch sites across 61 files + 4 manual sites. Each got
`import { apiUrl } from "@/lib/apiPath";`. Plus `ToolLeadCapture.tsx`
(`target.postTo` — `freeTools.ts`: `postTo` is the literal `"/api/leads"` —
wrapped at the fetch call site), 2 in `src/lib/notify.ts` using
`${baseUrl}/api/...` (fixed with `originApiUrl`), 1 in
`PublicCaseStatusChecker.tsx` using `${PUBLIC_CASE_STATUS_API_PATH}` (constant
in `publicCaseStatus.ts`, now `apiUrl("/api/public/case-status")`).
External ones left alone (Google OAuth/Gmail/Drive URLs, Twilio/SMSGate/TextBee/
WhatsApp Graph in `byoMessaging.ts`, `uscis.ts` fetchImpl injection for tests).
No axios/XMLHttpRequest. No `form action="/api"`.

### Anchors (16, via `appPath()`)
Literal: `portal/page.tsx` `/post-filing`, `/rfe`, `/interview-simulator`;
`admin/clients`, `admin/payments`, `admin/money-ladder`, `VerificationQueue`,
`PreparerDashboard` ×2 — all → `/login` or `/portal`;
`SmartIntakeCalculator.tsx:205` + `LeadGenerator.tsx:151` → `/professionals`;
`LeadGenerator.tsx:320` → `/portal/questionnaire`.
Variable: `LeadGenerator.tsx:148` + `SmartIntakeCalculator.tsx:202`
(`href={FOUNDER_PROFILE_PATH}`, `/p/ernaj`); `DiyExtras.tsx:227`
(`href={reviewer.profilePath}`) + `:229` (`href={reviewer.directoryPath}`,
`"/professionals"`).

### Navigation / redirects
- `auth/callback/page.tsx:145` (`/login?step=code&email=…&oauth=1` → appPath),
  `:152` (`/onboarding?google=1` → appPath).
- `login/page.tsx:253` (`/onboarding` → appPath). `:247`
  (`returnTo ?? body.redirectTo` — values already carry `/app` via
  safeReturnTo/redirectAfterLogin, no change).
- `googleAuth.ts:128` (`redirectTo: ${window.location.origin}/auth/callback` →
  origin + `APP_BASE_PATH` + `/auth/callback`).
- No fix needed (reads only or server-provided URLs): `p/[slug]:334`,
  `onboarding:68`, `portal:78`, `service-agreement:185`,
  `stripe/connect/return:46`, `stripe/connect/refresh:35` (URLSearchParams
  reads); `BuyForm:176` (body.checkoutUrl — Stripe URL),
  `SmartIntakeCalculator:195` (data.redirectUrl), `CheckoutButton:60`
  (data.url — Stripe), `GoogleConnectionsPanel:313` (data.url — Google auth
  URL), `QuickExitButton:41` (external safety URL). `window.open`: only Stripe
  onboarding URLs (server-provided) — no change.
- `login/page.tsx:99` reads returnTo via `safeReturnTo(params.get("returnTo"))`
  (imports it from `@/lib/qualifierResults`); links building
  `/login?returnTo=…` (`intake/page.tsx:256`, `BuyForm:206`,
  `QualifierResultSaveButton:219`) pass app-relative paths and need no change;
  `QualifierResultSaveButton:65` builds returnTo from
  `window.location.pathname` (already `/app/…` when served under `/app` —
  hence idempotency).

### URL constants / fallbacks (all now `/app`)
- `notificationTemplates.ts:34` — `PORTAL_URL` hardcoded constant
  `"https://immigration.niptei.com"` → `"https://immigration.niptei.com/app"`.
  Its consumers append portal paths (`docResend.ts:188`
  `${PORTAL_URL}/portal?vault_document=…`, `:193`
  `${PORTAL_URL}/vault/shared/…`; templates use bare `{{portalUrl}}` as "view
  in your portal" links; `generate-packet:870` "Review at: ${PORTAL_URL}") —
  all land under `/app` once the constant changes. `generate-packet:69`
  comment updated too.
- `register-role/route.ts:436` (appUrl, used for generateLink redirectTo
  `${appUrl}/login?email_confirmed=1` at :454).
- `stripeConnect.ts:88` (`CONNECT_APP_URL`; refresh/return URLs at :348–349).
- `helperAccess.ts:54` (`helperPortalUrl()`; helperAcceptLink →
  `/helpers/accept`).
- `checkoutSession.ts:334` (fallback `"https://immigration.niptei.com"`;
  success/cancel URLs built as appUrl + successPath/cancelPath; comment at :98
  updated).
- `invoices/[id]/checkout/route.ts:43` (`APP_URL` fallback
  `"https://immigration.niptei.com"`; used at :135 in
  `createInvoiceCheckoutSession` — lib builds `${appUrl}/portal?checkout=success…`
  / `…/portal?checkout=cancelled`).
- `googleIntegrations.ts:272` — prose updated to name the `/app` URI as
  canonical and the old vercel.app URI as retired ("do not register it").
- `portal/.env.example` — `NEXT_PUBLIC_APP_URL` comment + webhook comment
  updated to `/app`.
- `DEPLOY.md` — 4 URL updates (line 60 `NEXT_PUBLIC_APP_URL` value → `/app`;
  lines 73 + 252 webhook URLs → `/app`; line 794 sitemap URL →
  `/app/sitemap.xml`) + §25 appended (this move). Line 754 (stale
  separate-project plan) left as history.

### Smokes updated as part of the move (16 files)
These assert the OLD (pre-move) URL shapes and would fail on the moved tree
without the updates. Each update accepts the `/app` form (and, where it costs
nothing, still accepts the old form for pre-move code):
- `smoke-portal-move-to-app.ts` (NEW — 16 checks; see §5).
- `smoke-founder-routing-static.ts` — `FOUNDER_URL` → `/app/p/ernaj`; the
  hardcoded founder-anchor regex (line 118) → the `/app` URL.
- `smoke-sponsor-qualifier-static.ts` — base vercel.app → niptei.com/app;
  the check FLIPPED (now asserts the `/app` shape IS present and no vercel.app
  link remains); header comment updated.
- `smoke-master-homepage-static.ts` — INTAKE/BOOK/FREE_TOOLS URLs → `/app`
  versions.
- `smoke-google-connections.ts` — `NEXT_PUBLIC_APP_URL` →
  `https://immigration.niptei.com/app`; expected redirectUri
  `…/app/api/google-connections/callback`; `safeReturnTo` expectations →
  `/app/preparer-dashboard` / `/app/back-office` (+ an idempotency check).
- `smoke-popup-onboarding.ts` — Request URL vercel.app/api/popup-onboarding →
  `/app` address (no successUrl assertion exists in that smoke — it only
  source-checks skipPaymentPlanInsert).
- `smoke-founder-routing-payments.ts` — appUrl args →
  `"https://immigration.niptei.com/app"`.
- `smoke-dashboard-email.ts`, `smoke-dashboard-honesty.ts`,
  `smoke-founder-routing-admin.ts`, `smoke-founder-routing-leads.ts`,
  `smoke-real-cases.ts`, `smoke-role-gate-portal-fix.ts`,
  `smoke-status-sync.ts`, `smoke-stripe.ts`, `smoke-seo-leadgen.ts` — stale
  literal `fetch("/api/…")` assertions now accept
  `fetch(apiUrl("/api/…")`; `redirectAfterLogin` expectations →
  `/app/admin/verifications`, `/app/preparer-dashboard`, `/app/portal`;
  seo-leadgen strips the `/app` base when deriving paths from sitemap URLs
  (and the private-entries guard tests the stripped path).

### NOT touched by the move
- `portal/src/app/globals.css` — NOT touched. (The styling fix is a separate
  in-flight push; it landed as `145b7846` after this build's base. The move's
  manifest does not contain globals.css, so the push cannot clobber it.)
- No migration. No DNS, Vercel, Stripe, Supabase, or Google Cloud setting
  changed (those are §7 dashboard steps).
- No prices changed (132 locked Stripe Prices intact — verified, §5).
- No founder data, no real accounts, no deletions, no charges.

## 3. Verification — build

Copy: `~/workspace/.verify-portal-move/` — repaired to be GitHub-faithful at
`c9aaef80` before editing (full tree comparison via the GitHub API tree
endpoint + `git hash-object` per file; static-site + supabase symlinks replaced
with real directories; 7 stale security files, package.json/lock, and 1 smoke
replaced with GitHub versions; 3 local-only dashboards files deleted; 2 missing
smokes fetched). Pre-edit snapshots kept at `/tmp/move-before-src` (portal/src),
`/tmp/move-before-index.html`, `/tmp/move-before-vercel.json`,
`/tmp/move-before-DEPLOY.md`, `/tmp/move-before-next.config.js`.

- **`npx tsc --noEmit`** (copy's portal, machine quiet) — **exit 0**.
- **`npm run build`** (clean `.next`, machine quiet) — **exit 0**.
  Note: Next's build route table lists routes by their page path WITHOUT the
  basePath prefix (e.g. `/portal`, `/p/[slug]`) — that is display only. The
  proof of the prefix is `routes-manifest.json` (`"basePath": "/app"`) plus the
  live serve below.
- **Local serve** (`next start -p 3101`, then stopped; port free):
  - `GET /app/` → 308 (trailing-slash normalisation to `/app`)
  - `GET /app/login` → 200; `GET /app/case-status` → 200;
    `GET /app/free-tools/sponsor-income` → 200; `GET /app/p/ernaj` → 200;
    `GET /app/portal` → 200
  - `GET /login` (bare) → **404**; `GET /api/public/case-status` (bare) → **404**
    (basePath enforced)
  - `GET /app/api/public/case-status?receipt=EAC9999103402` → **501** (the
    route exists under `/app`; 501 is the honest "USCIS not configured" — no
    USCIS env vars on this machine)
  - Served `/app/case-status` HTML contains canonical
    `immigration.niptei.com/app/case-status`; served `/app/login` HTML contains
    `/app/forgot-password`, `/app/login`, `/app/register` links.

## 4. Verification — smokes (all in the copy, machine quiet)

| Smoke | Result |
|---|---|
| **smoke-portal-move-to-app (NEW, 16 checks)** | **16/16 passed** |
| smoke-founder-routing-static | 14/14 |
| smoke-popup-onboarding | 33/33 |
| smoke-founder-routing-payments | 46/46 |
| smoke-google-connections | 167/167 |
| smoke-master-homepage-static | 21/21 |
| smoke-sponsor-qualifier-static | 30/30 |
| smoke-sponsor-qualifier-portal | 42/42 |
| smoke-security-auth-fixes | 51/51 |
| smoke-dashboard-honesty | 47/47 |
| smoke-status-sync | 107/107 |
| smoke-founder-routing-leads | 118/118 |
| smoke-founder-routing-admin | 75/75 |
| smoke-founder-routing-passwords | 34/34 |
| smoke-real-cases | 88/88 |
| smoke-audio-intake | 119/119 |
| smoke-byo-messaging | 68/68 |
| smoke-case-tracking | 42/42 |
| smoke-final-sweep | 9/9 |
| smoke-form-chains | 70/70 |
| smoke-backbone | 113/113 |
| smoke-role-gate-portal-fix | 38/38 |
| smoke-stripe | 33/33 |
| smoke-seo-leadgen | 163/163 (see note) |
| smoke-dashboard-email | 194/194 (see note) |

Notes on the two counts that differ from the four-feature coordinator's copy:
- **seo-leadgen 163 vs 177**: the 14-check gap is four-feature's `seo.ts`
  additions (tier-bundle sitemap entries), which are not in this
  `c9aaef80`-based copy. They land with the four-feature push (`2a6c7f7b`);
  the move's `/app` prefix applies on top at merge time. Not a move failure.
- **dashboard-email 194 vs 195**: the 1 skipped check is the bundle-selection
  email draft, which comes from `bundleCheatsheet.ts` — also a four-feature
  file absent at `c9aaef80`. Same explanation.

### The new smoke — what it checks
`portal/scripts/smoke-portal-move-to-app.ts` (16 checks, all passed):
1. `next.config.js` sets basePath `"/app"`.
2. Static `vercel.json` rewrites `/app` to the portal deployment.
3. `apiPath` helpers prefix idempotently (incl. query strings).
4. No bare `fetch("/api...")` remains in `portal/src`.
5. No raw `<a href="/...">` remains in `portal/src`.
6. No `window.location.assign("/...")` with a bare portal path remains.
7. Static site: zero vercel.app links, all portal links are `/app` (+ the new
   si.goNote sentence present, old EN/ES/HT sentences gone).
8. `PORTAL_URL` is the `/app` address.
9. Sitemap entries and canonical URLs carry `/app`.
10. `robots.txt` sitemap + disallow are `/app`-prefixed (source).
11. Public case-status path, DIY resume URL, referral/storefront links carry `/app`.
12. Popup success/cancel URLs carry `/app` (source).
13. `safeReturnTo` / `redirectAfterLogin` / `roleDestination` return `/app` paths.
14. Google OAuth redirect URI defaults to the `/app` callback.
15. Locked Stripe price count is still 132.
16. Founder exemption intact.

Three smoke bugs of mine were caught and fixed during the run (all in the
smoke, not the code): repo-root vs portal path helpers; two over-broad
assertions (`"not started"` and `"poko kòmanse"` also occur in legitimate
sponsor-qualifier content — narrowed to the goNote-specific phrases); the
`readRoot` rename missed two call sites.

### Smokes NOT runnable in this copy (explained, not hidden)
- **smoke-tier-bundle** (57/57 in the four-feature coordinator's copy): the
  file itself does not exist at `c9aaef80` (it is a four-feature file, now live
  on GitHub as `2a6c7f7b`). A temp fetch of the smoke + `bundleCheatsheet.ts`
  from `2a6c7f7b` confirmed it also needs `bundleCompletion` (another
  four-feature lib). The smoke's assertions about move-edited files were
  checked by hand instead: `intake/page.tsx` (`SPOUSE_MEDICAL_FLAG_*`),
  `SmartIntakeCalculator.tsx` (`spouseMedicalFlag`),
  `confirm-intake-order/route.ts` (`spouseMedicalFlag`),
  `intakeOrder.ts` (`spouseMedicalExtraItems`) — the move changed none of
  those strings. Its `href="/professionals"` assertion is on
  `BundlesCheatsheet.tsx` lines 235/256/274 — all `<Link>` (auto-prefixed,
  no move change needed). `RealCasesSection.tsx:132` `/today` is also a
  `<Link>`. The temp files were deleted after the check (verified absent).
  The tier-bundle smoke's remaining assertions are about four-feature content
  absent at `c9aaef80` (`extraItems`, `BundleCompletionCheck`,
  bundle-completion-override route, migration 0054) — base differences,
  resolved when the push merges onto `2a6c7f7b`.
- The copy's `supabase/migrations/` holds 4 files fetched from GitHub at
  `c9aaef80` for smoke runs only (`0001_itfw_core.sql`, `0027_itfw_backbone_tracking.sql`,
  `0038_itfw_byo_messaging.sql`, `0040_itfw_google_oauth_tokens.sql`).
  They are byte-identical to GitHub and are NOT in the push manifest.

## 5. What is still true after the move (checked)

- Locked prices: **132 Stripe Prices** (smoke-founder-routing-payments 46/46
  re-verifies the full set; move smoke check 15 re-counts 132).
- Founder exemption intact (move smoke check 16): founder =
  thefeetwashers@gmail.com (preparer, slug ernaj, verified + published);
  admin = nipteiapp@gmail.com; neither pays a monthly subscription.
- Founder routing intact (smokes founder-routing-static 14/14, -leads 118/118,
  -admin 75/75, -payments 46/46): provider-less → founder; admin queue;
  storefront at `https://immigration.niptei.com/app/p/ernaj`.
- No fake confirmation anywhere; bundle email still paid-only; service fee
  still non-refundable (shown before payment); unlock rule unchanged (DIY
  always, preparer clerical-only, G-28 attorney/DOJ only); no brand hard-coded
  (no NIPTEI/NCOGDINC in the cheatsheet or anywhere new).

## 6. Merge base + what the push coordinator must do

**Build base: `c9aaef80`. HEAD has moved since: `c9aaef80` → `145b7846`
(styling fix, globals.css only) → `2a6c7f7b` (four-feature, 45 paths, Dec 3
~8:04 PM).** The sync record has 46 entries, last `2a6c7f7b` (parent-verified
Dec 3 ~8:04 PM). The dashboards push and fee-calculator push may land before
this one — re-verify HEAD at push time and merge from the then-current HEAD,
never overwrite.

**Overlap with four-feature (`2a6c7f7b`, 45 paths): exactly 2 files.**
Apply the move's hunks below ON TOP of the `2a6c7f7b` versions (do NOT push
this copy's `c9aaef80`-based versions of these two files whole):

1. `portal/src/components/SmartIntakeCalculator.tsx` — 4 hunks:
   - add `import {apiUrl, appPath} from "@/lib/apiPath";` after the founder
     import (line ~28);
   - comment `immigration.niptei.com/p/<slug>` →
     `immigration.niptei.com/app/p/<slug>`;
   - `fetch("/api/confirm-intake-order"` →
     `fetch(apiUrl("/api/confirm-intake-order"`;
   - `href={FOUNDER_PROFILE_PATH}` → `href={appPath(FOUNDER_PROFILE_PATH)}`;
     `href="/professionals"` → `href={appPath("/professionals")}`.
   (Four-feature's additions to this file — spouseMedicalFlag content — are
   in different regions; no conflict expected.)
2. `portal/src/app/student-dashboard/page.tsx` — 2 hunks:
   - add `import { apiUrl } from "@/lib/apiPath";` after the DashboardTop import;
   - `fetch("/api/student/cases"` → `fetch(apiUrl("/api/student/cases"`.
   (Four-feature's addition — BundlesCheatsheet mount — is in a different
   region; no conflict expected.)

**Overlap with the styling fix (`145b7846`): none.** The move does not touch
`globals.css` and it is not in the manifest.

**Overlap with the fee-calculator build (unpushed):** `static-site/index.html`
(the fee-calc build's 15 hunks: fcBuy ~5304, cart checkout ~7497, buy window.open
~7798 in the local tree) and possibly `buy/page.tsx` (its `PORTAL_ORIGIN`
must become `appPath("/")` when it lands — see §1). Merge the fee-calc hunks
with the move's link changes; diff before pushing. Also
`smoke-fee-calculator-account-purchase.ts` is LOCAL-ONLY and asserts the OLD
vercel.app `/buy` URLs (:457, :476) — the fee-calc coordinator must update it
when it re-bases.

**Overlap with the dashboards push (in flight):** if it lands first,
re-reconcile its shared files the same way (PreparerDashboard, role
dashboards, my-cases, RealCasesSection, caseReadiness, bundleCheatsheet —
the move's hunks in those files are the same `apiUrl`/`appPath` form; apply
them on top of the landed versions).

**Verify-copy safety note:** this copy's `static-site/index.html` is a REAL
file (inode 1669600), NOT a hardlink to the live tree (live tree inode
1669590) — `rm` in this copy is safe. The fee-calc incident (hardlink delete
of the live index.html) does not apply here.

## 7. Dashboard steps owed (parent / founder — NOT done by this build)

Do these in order. Nothing here was changed by the build itself.

### Vercel — project `immigration-niptei` (portal)
| Setting | Old value | New value |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://immigration-niptei.vercel.app` | **`https://immigration.niptei.com/app`** |
| `GOOGLE_REDIRECT_URI` | `https://immigration-niptei.vercel.app/api/google-connections/callback` | **`https://immigration.niptei.com/app/api/google-connections/callback`** |

(After changing env vars, redeploy the portal so the new values take effect.
The itfw-live project needs no env change.)

### Supabase — project "Immigration"
ADD these Redirect URLs (KEEP all existing ones; Site URL stays
`https://immigration-niptei.vercel.app`):
- `https://immigration.niptei.com/app/login`
- `https://immigration.niptei.com/app/auth/callback`
- `https://immigration.niptei.vercel.app/app/login`

CORRECTION to the plan's verification step (g): after the move,
`https://immigration-niptei.vercel.app/login` (no prefix) 404s. The working
direct URL is `https://immigration.niptei.vercel.app/app/login`.

### Google Cloud console — OAuth client "ITFW Portal API"
Register TWO new Authorized redirect URIs (keep the old one listed until the
cutover is verified, then it can be removed — the old one without `/app` 404s
after basePath):
- `https://immigration.niptei.com/app/api/google-connections/callback`
- `https://immigration.niptei.vercel.app/app/api/google-connections/callback`

### Stripe dashboard — update BOTH webhook endpoints (edit URL only; editing
an existing endpoint's URL does NOT rotate its secret; creating a new endpoint
would need a new `STRIPE_WEBHOOK_SECRET` in Vercel)
| Endpoint | Old URL | New URL |
|---|---|---|
| `we_1UfTffPfd9SRUcvh0XHcaGKr` | `https://immigration.niptei.com/api/stripe/webhook` | **`https://immigration.niptei.com/app/api/stripe/webhook`** |
| `we_1UgW98Pfd9SRUcvhD33ITkiT` | `https://immigration-niptei.vercel.app/api/stripe/webhook` | **`https://immigration.niptei.vercel.app/app/api/stripe/webhook`** |

Checkout success/cancel URLs are env/origin-driven and land under `/app`
once the env + popup fixes land; no Stripe-side change for Checkout itself.

### DNS / domains — NO CHANGE
IONOS CNAME `immigration → e6285fa37c4c09c6.vercel-dns-017.com.` stays.
No new domain, no domain move. The portal is reached through the existing
immigration.niptei.com domain via the static project's `/app` rewrites.

## 8. Known limitations (not hidden)

1. **Google connect from direct vercel.app access will fail the OAuth state
   check after the move.** The OAuth state cookie (`GOOGLE_OAUTH_STATE_COOKIE`,
   set in `google-connections/route.ts:232` and `connect/route.ts:58` —
   httpOnly, secure when APP_URL is https, sameSite lax, path `/`, NO Domain
   attribute = host-only) must round-trip on the SAME host as the callback URL.
   With a single canonical redirect URI, Google connect started from direct
   vercel.app access fails the state check honestly; it works from the canonical
   niptei.com/app front door. Origin-derived redirect URI is a follow-up
   option, NOT part of this move.
2. **`/guest` invite link is a pre-existing broken link** (see §1). Not fixed
   by the move; needs a build decision.
3. **`buy/page.tsx` (fee-calculator build) is local-only** and still hardcodes
   the vercel.app origin — flagged, not fixed here.
4. **Static `robots.txt` / `sitemap.xml` do not exist on GitHub** — the
   stay-and-return SEO work must create them `/app`-aware when it lands.
5. **No local visual render** — no headless browser exists on this VM, so no
   screenshot; the CSS/serve proof (§3) is the strongest check available
   here. The LIVE VISUAL PASS is owed after the push (§10).
6. **The portal still renders with the pre-styling-fix CSS in this copy**
   (globals.css at `c9aaef80`) — the styling fix landed separately as
   `145b7846` and is not in this build's base. The move does not depend on it.

## 9. Live-verification steps (owed after the push + dashboard steps)

Run as a browser task (Environment 1, as nipteiapp@gmail.com) after BOTH
Vercel projects' latest Production deployments on the new HEAD are Ready.

1. **Static site still loads styled** at https://immigration.niptei.com
   (root untouched).
2. **Portal home loads at https://immigration.niptei.com/app/** (not a 404,
   not the static site).
3. **Storefront loads at https://immigration.niptei.com/app/p/ernaj** —
   styled (after the styling fix is live), founder's name, no "plain" render.
4. **`/app/login`, `/app/portal`, `/app/case-status`,
   `/app/free-tools/sponsor-income`, `/app/intake`, `/app/book`** all load.
5. **Bare portal paths 404**: https://immigration.niptei.com/login and
   https://immigration.niptei.com/portal must NOT serve the portal (the
   portal lives only under `/app` on this domain).
6. **Direct vercel.app still works**: https://immigration-niptei.vercel.app/app/login
   loads; https://immigration-niptei.vercel.app/login (no prefix) 404s.
7. **Static CTAs land under `/app`**: click a service CTA on the public home
   page → opens `https://immigration.niptei.com/app/p/ernaj` (new tab).
8. **Popup onboarding end-to-end (no charge)**: fill the popup on the public
   site → POST goes to `/app/api/popup-onboarding` → Stripe Checkout opens →
   cancel → lands on `/app/onboarding/popup-cancelled` (not a 404).
9. **Public case-status checker**: `/app/case-status`, receipt
   `EAC9999103402` → mock result with sandbox label; bad receipt rejected
   honestly.
10. **Sponsor qualifier**: `/app/free-tools/sponsor-income` renders; save
    button fails honestly until stay-and-return lands its routes (known gap,
    unchanged by the move).
11. **Google connect from the canonical front door**: sign in at
    `/app/login`, connect Google, verify the callback lands at
    `/app/api/google-connections/callback` and the panel shows Connected.
    (Direct vercel.app connect is expected to fail the state check — see §8.1;
    do not file it as a move bug.)
12. **Stripe webhook fire**: after the dashboard URL updates (§7), trigger a
    test event to each endpoint and confirm 200s in the Stripe dashboard.
    Then a $25 test Checkout Session (no charge) through the popup flow.
13. **Founder routing spot-check**: provider-less lead from the public site
    still lands with the founder (ernaj); a slugged lead (`?slug=` or
    `/p/<slug>`) still routes to that professional, never the founder.

## 10. Manifest

`~/workspace/itfw-portal-move-to-app-push-manifest.txt` — NUL-delimited,
**111 paths**, all verified to exist in the copy:
- `DEPLOY.md` (§25 appended)
- `portal/.env.example`
- `portal/next.config.js`
- `portal/docs/portal-move-to-app-2026-12-03.md` (this report)
- 16 scripts (15 updated + 1 new move smoke)
- 88 changed `portal/src` files + new `portal/src/lib/apiPath.ts`
- `static-site/index.html`
- `static-site/vercel.json`

No migration. The copy's `supabase/migrations/*.sql` (4 files fetched from
GitHub for smoke runs) are NOT in the manifest — they already exist on GitHub.
