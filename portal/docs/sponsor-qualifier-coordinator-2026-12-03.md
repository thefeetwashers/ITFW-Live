# Sponsor Qualifier (upfront) — coordinator report (Dec 3, 2026)

**Status: BUILT LOCALLY + VERIFIED. NO PUSH in this run.**
**Push readiness: NOT READY — the tree does not currently produce a green
`next build`, because of 3 prerender errors in OTHER streams' pages (see
§5). This build's own files are clean. Do not push until those 3 pages are
fixed by their owners and a fresh quiet-tree build re-runs green.**

- **Base:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`
  (both streams agree; an earlier push run reported `6273116b` — that was an
  earlier push. **The push agent must re-verify main HEAD before pushing.**)
- **Streams:** Stream 1 static site (agent `585dc8ef-115e-4d19-8e39-26adc7c221bb`,
  done 20:03 UTC); Stream 2 portal (agent `f3966c71-d893-44e8-b28a-b6ac040e5211`,
  done 21:02 UTC).
- **Phase 0 source of truth:** `portal/docs/sponsor-qualifier-verification-2026-12-03.md`
  (§1–§15; §12–§15 added by the coordinator for follow-ups #2/#3/#4).
  Nothing was built from a paste. Hard filter applied throughout (§15).
- **Manifest:** `~/workspace/itfw-sponsor-qualifier-front-push-manifest.txt`
  (23 paths, no migration).
- **Per-stream reports:** `portal/docs/sponsor-qualifier-static-2026-12-03.md`
  (Stream 1), `portal/docs/sponsor-qualifier-portal-2026-12-03.md` (Stream 2).

## 1. What was built

### Stream 1 — static site (`static-site/index.html` only, 8,042 → 8,955 lines)
- Hero-adjacent card (line 441): "Can you sponsor? Check in 2 minutes…"
  → Qualifier / Hub / Checklists.
- Expanded `#view-sponsor` (917–1113): EN/ES/HT switcher; region selector
  (contiguous/Alaska/Hawaii) + military 100% toggle; full 125%/100%/150%
  tables; Step 1 income check (IDs `sqSize/sqIncome/sqRel/sqBtn/sqResult`
  kept); I-912 screener with scope note; Step 2 asset questionnaire (one
  type at a time, net-value rule, first car $0, foreign/home-country
  questions + transfer-cap question); Step 3 asset calculator (shortfall
  auto-fill, 3×/5×, retirement 30% ESTIMATE fallback, sponsor + I-864A
  household-member + beneficiary assets, transfer cap applied ONCE across
  all foreign assets); 4-rule home-country callout; 5 worked examples +
  kept HH4 example; proof checklist; officer packet-order + cover-letter
  outline; joint-sponsor/domicile/I-864A gap sweep; 6-item "Before You
  Calculate" `<details>` accordion (items 3/4 built once in the gap sweep).
- New views: `#view-sponsor-intake` (1114, bridge to existing guided
  intake + vault — no second system), `#view-sponsor-checklists` (1140,
  trilingual I-130/N-400/I-90 + beneficiary 1-pager, Print → Save as PDF;
  I-765/I-131/I-485 listed as PENDING), `#view-sponsor-hub` (1191, master
  index — the #2/#3/#4 master page built once).
- One unified EN/ES/HT switcher (`setLang`, `SQ_I18N` 358/358 keys).
- Sticky WhatsApp/SMS button (line 8949): `wa.me/17729716129` +
  `sms:+17729716129`, dismissible, shown only on qualifier + hub views,
  96px bottom padding so it never covers inputs.
- 3× label fixed everywhere → "Spouse or child (age 18+) of a U.S.
  citizen" (coordinator-verified by grep; only remaining "minor child" is
  the F2A category, correct as-is). Pricing view got the one missing
  qualifier link (line 1380).
- Old contiguous-only sponsor JS removed and replaced in place.

### Stream 2 — portal (`portal/src` + 1 smoke)
- Unified qualifier at `/free-tools/sponsor-income`: same content as the
  static qualifier (switcher, region + military, income → qualified/
  shortfall, I-912 with scope note, questionnaire, calculator, 4-rule
  home-country callout, beneficiary callout, 5 examples, proof checklist,
  officer section, Dec 2026 updates, 6-item FAQ accordion, gap sweep,
  sticky button, soft lead capture). Single locked FPG source of truth
  (`SPONSOR_125_2026`/`FPG_2026` in `formChecklists.ts`) — no figure
  retyped.
- Master index `/free-tools/checklists` (built once, merging follow-ups
  #2/#3/#4) + intake landing `/free-tools/sponsor-intake` (bridge to
  existing `/intake` + `/portal#document-vault`, no second intake system)
  + 7 checklist pages (`/i-130`, `/n-400`, `/i-90`, `/i-765` pending,
  `/i-131`, `/i-485`, `/beneficiary-assets`), trilingual, print/save-as-PDF
  via `window.print()` — no new download system invented.
- "Minor child" fixed everywhere in the portal — 0 occurrences remain in
  `portal/src` (coordinator-verified by grep). The `isSpouseOrMinorChildOfUSC`
  code identifier was deliberately KEPT (existing smokes depend on it).
- Label-only edits to `feeWaiverChecker.ts` (scope constants),
  `formChecklists.ts`, `moreAdded.ts`, `more-added/page.tsx`,
  `SponsorIncomeChecker.tsx` (now unused — left in place, see §4),
  `freeTools.ts`, `seo.ts` (new sitemap/meta for the new routes).

### Fixed paths (both streams agree)
Qualifier `/free-tools/sponsor-income`; intake `/free-tools/sponsor-intake`;
checklists master `/free-tools/checklists` + `/free-tools/checklists/i-130`,
`/n-400`, `/i-90`, `/i-765`, `/i-131`, `/i-485`, `/beneficiary-assets`.
Static site links out with full `https://immigration-niptei.vercel.app` URLs.
Static smoke asserts all 10 fixed portal links.

## 2. Coordinator verification (re-run by the coordinator, not stream claims)

| Check | Result |
|---|---|
| Overlap between streams | NONE. No shared production file. |
| Portal smoke `smoke-sponsor-qualifier-portal.ts` | **42/42 pass** (re-run by coordinator) |
| Static smoke `smoke-sponsor-qualifier-static.ts` | **30/30 pass** (re-run by coordinator) |
| `npx tsc --noEmit` (final run) | **0 errors** (see §5 for the earlier 4-error run) |
| Prices still 132 | PASS (smoke-enforced, `LOCKED_STRIPE_PRICE_COUNT === 132`) |
| Founder exemption | Intact (smoke-enforced) |
| "Minor child" in `portal/src` | 0 occurrences |
| 3× label in static site | Corrected everywhere (grep-verified) |
| Money-ladder example absent | `17,812` = 0 hits in `static-site/index.html` |
| Static portal links | All 10 fixed paths present |
| `npm run build` (isolated copy) | **NOT green** — 3 prerender errors in OTHER streams' pages (§5). This build's 4 new routes compiled + prerendered fine. |
| Regression smokes | `smoke-expert-additions` 21/21 pass. `smoke-founder-routing-static`, `smoke-stripe` (tail), `smoke-founder-routing-admin` (tail) crash on the live tree's `bundles.ts` syntax break — another stream's in-flight tier-bundle edit, NOT this build (§5). `smoke-stripe`'s early checks pass, incl. prices 132. |

## 3. Coordinator decisions (integration)

1. **SponsorIncomeChecker.tsx kept, not deleted.** Stream 2 left it in place
   (unused after the page switch). Deleting it risks breaking a smoke that
   imports it; deletion is a later cleanup, not part of this push.
2. **I-131 / I-485 checklist labeling — known inconsistency, left as-is.**
   The static checklists page says I-765/I-131/I-485 are "not published
   yet... listed as pending" (lines 1252, 1266), while the portal DOES
   publish I-131 and I-485 checklist pages (existing platform templates
   reused verbatim). Only I-765 is pending on both. The static wording
   describes its own in-page checklists, and its portal-links card tells
   visitors to use the in-page checklist only "if a new link does not open
   yet" — after push the I-131/I-485 portal links WILL open, so visitors
   get working checklists. Nothing is false, but it will confuse a reader.
   Changing it now would break static smoke check 27. **Follow-up edit
   (after push):** update the static pending wording to point at the live
   portal I-131/I-485 pages; keep I-765 pending on both.
3. **"6 months of pay stubs" — two pre-existing lines, NOT fixed.**
   Line 4639 (spouse-route checklist) and line 6540 (`RFE_ITEMS`:
   "Recent pay stubs (usually the last 6 months)") — both outside the
   qualifier, both pre-date this build. (Correction to the static report:
   the second line is 6540, not 6465.) The hard filter drops the window
   from the qualifier ("recent pay stubs" only); these two lines need a
   founder decision in a separate edit.
4. **ES/HT translations are agent-drafted and UNREVIEWED on both streams.**
   Only the founder-supplied asset-calculator labels (marked `(*)`) are
   verbatim founder text. Both pages carry a review-pending note in ES/HT
   mode. Do not call translations final until a native speaker reviews them.
5. **I-765 checklist stays PENDING on both streams.** No standalone I-765
   template exists in the codebase and item-level content was not verified
   against the current Form I-765 instructions in this run. The portal page
   shows the pending notice with the exact reason; the static page lists it
   as pending. Nothing invented.

## 4. Dropped / not verified (merged hard-filter list — none of these is on any published page)

| Dropped / not published | Reason |
|---|---|
| "1× for spouse-owned assets" blog claim | CONTRADICTS 8 CFR § 213a.2(c)(2)(iv). Regulation governs. |
| Nolo's garbled I-864P region table | Mislabelled columns; locked figures used instead. |
| "Last 6 months of pay stubs" window | Third-party guide only, no official source. Page says "recent pay stubs". |
| Any hardcoded lockbox address | Form- and state-dependent; page links the live USCIS Lockbox chart. |
| 30% retirement figure as a rule | ESTIMATE only, labelled "NOT a USCIS figure"; clients told to use their plan statement's actual net. |
| June 2026 fee-waiver proposal as law | Proposal only, not final; mentioned only as pending. |
| KBB / Kelley Blue Book as a named requirement | Third-party brand, not a USCIS rule. Proof rows say "a current independent valuation". |
| I-765 standalone checklist | Not built — no standalone template; item-level content unverified vs current I-765 instructions. Pending, not published. |
| Static in-page I-131 / I-485 checklists | Not built in the static stream (per-item lists not re-verified there). Portal publishes them from existing templates; static lists them as pending (see §3 item 2). |

## 5. Build verdict — full story (why "not green" is not this build's fault)

The shared `portal/` tree had at least five subagents building concurrently
all evening, sharing one `.next`. The coordinator therefore verified the
build in an ISOLATED COPY on the home disk (rsync excluding `node_modules` /
`.next`, `node_modules` symlinked, own `.next`, never concurrent).

- **tsc, first run (shared tree): 4 errors, ZERO in this manifest** —
  `src/lib/letterReader.ts` ×2 (RegExpStringIterator) + stale
  `.next/types` ×2 (route-helper exports). All other streams' in-flight work.
- **tsc, final run (shared tree, 21:24 UTC): exit 0, ZERO errors.** The other
  streams fixed their files while this pass ran (route helpers moved to
  `src/lib/fileNames.ts`; `letterReader.ts` / `bundles.ts` edited 21:20–21:22).
- **Isolated build #1 (snapshot ~21:08 UTC): exit 1 at type-check** —
  `src/app/api/documents/upload/route.ts`: "sanitizeFileName is not a valid
  Route export field." STALE SNAPSHOT: the snapshot predated the 21:10
  route-helper fix. Webpack had already printed "✓ Compiled successfully"
  (incl. the new qualifier pages in `.next/server/app/free-tools/`).
- **Isolated build #2 (fresh snapshot 21:24 UTC, after tsc went clean):
  exit 1 at the FINAL export step — NOT compile, NOT types.**
  `✓ Compiled successfully` → type-check passed → `✓ Generating static
  pages (217/217)` → "Export encountered errors on following paths":
  `/letter-reader`, `/rfe`, `/post-filing` — all three:
  "useSearchParams() should be wrapped in a suspense boundary at page …"
  All three pages call `useSearchParams()` directly (grep-confirmed).
  Letter-reader DOES import `Suspense` and has a `<Suspense>` block — the
  failing call evidently renders outside it; the fix is to move the call
  inside the existing boundary (or add one where missing). **None of the
  three pages is in this build's manifest. This build's 4 new routes
  (`sponsor-income`, `sponsor-intake`, `checklists`, `checklists/[form]`)
  compiled to `.next/server/app/free-tools/` and prerendered with no error.**
- **Regression-smoke crashes (same evening, same cause class):**
  `src/lib/bundles.ts` is syntactically broken on the live tree RIGHT NOW
  (tier-bundle stream mid-edit: `];` closes the array, then a bare
  `{ formCode: "I-485+CAA", ... }` object dangles outside it — mtime
  21:20 UTC). Any smoke importing it crashes at esbuild transform time.
  That is why `smoke-founder-routing-static`, `smoke-stripe` (tail) and
  `smoke-founder-routing-admin` (tail) crash when the coordinator re-runs
  them. It is NOT this build — the snapshot used for build #2 predated the
  breaking edit, which is why build #2 compiled.

**What the push agent must do before pushing:**
1. Wait for (or chase) the owners of `/letter-reader`, `/rfe`,
   `/post-filing` to fix the Suspense-boundary prerender errors, and the
   tier-bundle owner to finish the `bundles.ts` edit (syntax break).
2. Fresh rsync of the tree to a scratch dir on the home disk (exclude
   `node_modules`, `.next`; symlink `node_modules`), run `npm run build`
   there — never concurrently with other streams' builds in the shared dir.
3. Re-run `npx tsc --noEmit` (expect 0), both new smokes (portal 42/42,
   static 30/30), and the regression smokes named in §2.
4. Re-verify GitHub main HEAD (base recorded above is `2cfe22d3…`; it will
   have moved) and apply the 23 manifest paths onto it.

## 6. What is still open (founder / parent decisions)

- **ES/HT native-speaker review** — every Spanish and Kreyòl string needs a
  pass before translations are called final (§3 item 4).
- **I-765 checklist** — pending on both streams; needs item-level
  verification against the current Form I-765 instructions before it can be
  published.
- **"6 months of pay stubs" lines (4639 + 6540)** — founder decision: fix
  to "recent pay stubs" in a separate edit, or leave.
- **Static I-131/I-485 pending wording** — follow-up edit after push to
  point at the live portal pages (§3 item 2).
- **Live verification after deploy** — the 11-step portal checklist (Stream 2
  report §"Live-verification steps") + the 8-step static checklist (Stream 1
  report §"Live-verification steps"): switcher in all three languages,
  calculator math (incl. foreign cap $10,000 on $100,000, beneficiary
  conditions), sticky button on mobile, all 7 checklist pages, intake links,
  prices 132, founder exemption.
- **First real payment through the real flow ($25 DIY)** — still open from
  the 6→7 ladder; needs the founder at checkout before any real charge.
