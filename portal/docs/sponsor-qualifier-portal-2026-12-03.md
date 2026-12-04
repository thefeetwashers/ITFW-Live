# Sponsor Qualifier — portal free-tool upgrade (Stream 2, Dec 3, 2026)

**Base:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822` (case-status save-fix +
money-ladder privacy + report repair — landed while this build ran; this stream
does NOT touch those files and does not revert them). Local working tree is at
`0bac70d` with `portal/` untracked, so the manifest base below is the
coordinator-supplied HEAD, to be re-verified by the push agent against GitHub
main before pushing. **Build + verify only — NO push in this run.**

**Built ONLY from:** `portal/docs/sponsor-qualifier-verification-2026-12-03.md`
(§1–§15). Pasted HTML/wording was never used as a source — the unified page
structure, the FAQ accordion shape (`<details>`/`<summary>` wired to the
language switcher), and the sticky button follow the verified rules in that
report. Hard filter applied throughout (§15).

## What changed where

### New files

| Path | What it is |
|---|---|
| `portal/src/lib/sponsorQualifier.ts` (1,882 lines) | Pure logic + ALL trilingual content. Income check, 3×/5×, net-value asset calculator, foreign transfer-cap rule, beneficiary income/assets, 5 worked examples, proof checklist, officer packet, Dec 2026 updates, 6-item FAQ, gap sweep, checklist packet data, UI strings (EN/ES/HT), sticky-button constants. Reuses the single locked FPG table — **no figure retyped**. |
| `portal/src/components/free-tools/SponsorQualifier.tsx` | The unified qualifier page UI: EN/ES/HT switcher, income check, I-912 check, one-at-a-time questionnaire, calculator, home-country 4-rule callout, beneficiary callout, examples, proof table, officer section, updates, FAQ accordion, gap sweep, CTA + lead capture. Browser state only — nothing stored/sent. |
| `portal/src/components/free-tools/StickyContactButton.tsx` | Sticky WhatsApp + SMS button, public number only: `https://wa.me/17729716129`, `sms:+17729716129`. Fixed bottom-right; pages using it add `pb-24` so it never covers calculator inputs. |
| `portal/src/components/free-tools/ChecklistDetail.tsx` | One trilingual checklist as a printable page (switcher + Print / save as PDF via `window.print`). No new download system invented. |
| `portal/src/app/free-tools/sponsor-intake/page.tsx` | **FIXED PATH** `/free-tools/sponsor-intake` — intake & upload landing (bridge only): real `INTAKE_STEPS` reused, what to have ready, upload link `/portal#document-vault`, text/call (772) 971-6129. Links into existing guided intake + vault; no second intake system. |
| `portal/src/app/free-tools/checklists/page.tsx` | **FIXED PATH** `/free-tools/checklists` — the master index/services page, built ONCE (follow-ups #2 + #3 + #4 all asked for the same page): qualifier + intake/upload + all 7 checklists. |
| `portal/src/app/free-tools/checklists/[form]/page.tsx` | Checklist pages: `/i-130`, `/n-400`, `/i-90`, `/i-765` (pending), `/i-131`, `/i-485`, `/beneficiary-assets`. Trilingual via the switcher pattern. |
| `portal/scripts/smoke-sponsor-qualifier-portal.ts` | New smoke: **42 checks, all pass** (see Verification). |
| `portal/docs/sponsor-qualifier-portal-2026-12-03.md` | This report. |

### Edited files

| Path | Change |
|---|---|
| `portal/src/lib/feeWaiverChecker.ts` | ADDITIVE only: `FEE_WAIVER_ELIGIBLE_FORMS` (13 forms), `FEE_WAIVER_I821_NOTE`, `FEE_WAIVER_SCOPE_NOTE` (I-130 NOT eligible; I-485 public-charge-exempt only; I-765 except DACA; June 2026 N-400 proposal NOT final). No existing function touched. |
| `portal/src/lib/formChecklists.ts` | Label fix only (2 strings): "minor child" → "spouse or child (age 18+)" in the sponsor-math comment + the `i864-assets` checklist title. No figures touched. |
| `portal/src/lib/moreAdded.ts` | Label fix only (3 strings): same correction in comments + `SPONSOR_CALCULATOR_NOT_A_DECISION`. `isSpouseOrMinorChildOfUSC` parameter name KEPT (existing smokes use it). |
| `portal/src/app/more-added/page.tsx` | Label fix only (2 strings). |
| `portal/src/components/free-tools/SponsorIncomeChecker.tsx` | Label fix only (1 string). Now UNUSED — nothing imports it anymore (the page uses `SponsorQualifier`); left in place, not deleted. |
| `portal/src/lib/freeTools.ts` | `sponsor_income` hub entry retitled/reworded to the full qualifier; id, href, arrivalChannel unchanged. Header comment updated. |
| `portal/src/lib/seo.ts` | `/free-tools/sponsor-income` meta retitled; `/free-tools` description; nav labels; **new** sitemap paths + meta for `/free-tools/sponsor-intake`, `/free-tools/checklists` + all 7 checklist pages. |
| `portal/src/app/free-tools/sponsor-income/page.tsx` | Now renders `SponsorQualifier` + `StickyContactButton`; links to checklists + intake. |

### NOT touched (per brief)

`static-site/index.html`, `portal/src/lib/caseStatusSync.ts`,
`portal/src/lib/notify.ts`, `portal/src/app/api/case-status/**`,
`portal/src/app/api/case-status/draft-email/**`, the back-office role
switcher, any price file, any migration. The save-fix build's files were
not edited (its manifest lists case-status routes, `uscis.ts`,
`dailyHome.ts`, `CaseStatusSync.tsx`, `TodayHome.tsx`, `PortalShell.tsx` —
none of them are in this stream's changed paths).

## Single source of truth (FPG)

- `SPONSOR_125_2026` + `FPG_2026` (100/125/150/400%) in
  `portal/src/lib/formChecklists.ts` — the ONLY table. `sponsorQualifier.ts`
  calls `requiredSponsorIncome()`, `fpgThreshold()` and
  `feeWaiver150Threshold()`; it contains **zero** hand-typed dollar figures
  for thresholds (worked-example amounts are the verified example numbers,
  recomputed in the smoke from the same functions).
- 150% is the locked 100% column × 1.5 (via `feeWaiverChecker.ts`); 400% via
  `fpgThreshold(..., 400)`.

## What was built (brief → delivery)

1. **Full qualifier on `/free-tools/sponsor-income`** — region selector
   (contiguous/Alaska/Hawaii) + military 100% toggle; income check →
   qualified / shortfall; I-912 150% check WITH scope note.
2. **Asset questionnaire** — one asset type at a time (7 types), only
   confirmed assets counted; first/primary vehicle always $0.
3. **Home-country questions** — "Do you own a home, land, or property in
   your home country?" + "Do you have bank accounts or investments outside
   the U.S.?" — answer: YES, they CAN count IF legally transferable within
   12 months, net value only. Copy says "your home country" — never
   "3rd world country" (smoke-enforced in user-facing copy).
4. **Asset calculator** — net-value inputs (gross − debt/penalty;
   retirement 30% is an ESTIMATE, labelled "NOT a USCIS figure");
   shortfall AUTO-FILLS from Step 1; 3×/5× follows the corrected 18+
   label; owner per asset (sponsor / beneficiary / household member
   I-864A); result: required vs total countable, qualified / short by $X,
   next step (joint sponsor I-864 / household member I-864A).
5. **Five worked examples** (4 verified + beneficiary Ex. 5), each
   labelled EXAMPLE with rule + math + proof documents.
6. **Proof checklist** per asset type + the certified-translation row
   (8 CFR § 103.2(b)(3)).
7. **Present it to the officer** — packet order, cover-letter outline,
   freeze reminder (corrected wording), lockbox reminder (link to the
   live USCIS chart, NO address hardcoded), binding-contract disclosure.
8. **Dec 2026 updates** — I-864 + I-864A editions 08/24/26, lockbox
   Dec 1 + Jan 4, 2027 grace, freeze, N-400 proposal not final.
9. **Home-country 4-rule callout** (§11): 12-month convertibility (with
   the consulates-have-refused-real-estate caution), transfer-cap rule
   (ILLUSTRATIVE EXAMPLE labelled: $10,000/yr cap on $100,000 owned →
   only $10,000 counts), valuation + USD conversion, certified
   translations; wiring tip labelled "Practical tip (not a USCIS rule)".
10. **Beneficiary** (§12): callout + questionnaire/calculator fields
    (separate labelled owner fields) + continuing-income conditions
    (spouse OR same principal residence + lawful + will continue from
    the same source; job not yet begun never counts); assets in Part 7,
    Items 6–10 of the petitioner's I-864; no I-864A for assets alone;
    Ex. 5 verified ($27,050 − $17,050 = $10,000; ×3 = $30,000;
    $10,000 + $25,000 = $35,000 → qualifies, no I-864A).
11. **"Before You Calculate" FAQ** (§14, 6 items, native
    `<details>`/`<summary>`, wired to the switcher): household size
    (form wording "unmarried children under 21"; "still obligated to
    support" — ends at naturalization / 40 quarters / death / permanent
    departure; extra relatives ONLY via I-864A promise; counting help
    sits NEXT TO the household-size input), I-864W (4 classes, pointer
    never a guarantee), domicile (joint sponsor CANNOT fix a missing
    domicile), joint sponsor (max TWO per family; one immigrant cannot
    have more than one; second only splits a family; 100% military line
    does NOT extend; joint and several liability; precise I-864A rule
    incl. the dependent exception), Alaska/Hawaii, tax transcript
    (Total Income line, Line 9 on the 2024 and 2025 Form 1040; current
    income evidence "technically optional, but practically essential" —
    NOT a mandate; NO "6 months" window).
12. **Gap sweep** (§13): joint sponsor, I-864A household member,
    military 100%, domicile, beneficiary income/assets, income from
    abroad (covered: counts only if it will continue in the U.S. after
    returning; assets may cover the shortfall). OPEN item: I-765
    standalone checklist (see Dropped / not verified).
13. **Checklists packet** — I-130, N-400, I-90, I-485, I-131 from the
    platform's EXISTING templates (EN titles verbatim; ES/HT translated
    per item) + beneficiary 1-page checklist (8 items) + I-765 PENDING.
    Print / save as PDF via `window.print()` — the platform's only
    download mechanism; none invented.
14. **Master index** `/free-tools/checklists` — built ONCE (merges
    follow-ups #2, #3, #4). **Intake landing** `/free-tools/sponsor-intake`
    — bridge to existing `/intake` + `/portal#document-vault`.
    (Verified: `/intake` is the guided public intake; document upload
    lives in the signed-in portal's Document Vault; guest upload invites
    exist there too. The landing page says sign-in is needed first.)
15. **Sticky contact button** — WhatsApp + SMS for (772) 971-6129 on the
    qualifier page AND the master index page. **Soft lead capture** —
    existing `ToolLeadCapture` (toolId `sponsor_income`) after a result,
    plus text/call (772) 971-6129 links. No paywall on the qualifier.
16. **"Minor child" label fixed everywhere in the portal** — 0
    occurrences remain in `portal/src` (smoke-enforced). The
    `isSpouseOrMinorChildOfUSC` code identifier was deliberately KEPT
    (existing smokes depend on it).

## Translation flags (founder / native-speaker review needed)

- **ALL ES/HT strings on this build are agent-drafted and UNREVIEWED.**
  The only ES/HT text used verbatim from the founder's locked labels is
  the asset-calculator labels marked `(*)` in `sponsorQualifier.ts`
  (from `itfw-2026-sponsor-qualifier-and-fees.md`). Everything else —
  questionnaire questions, callout bodies, FAQ answers, checklist item
  translations, officer section, intake/master-index copy — was drafted
  for this page. The qualifier page shows a review-pending note in ES/HT
  mode (`TRANSLATION_REVIEW_NOTE`); checklist pages show "Translation
  pending — shown in English" per item where a translation is missing
  (currently none are missing for the 6 ready checklists).
- Numbers, dates and dollar amounts are never altered by translation
  (amounts are computed numbers, formatted identically).
- The switcher is built to accept the other four platform languages
  later (`QualifierLang` + `QUALIFIER_LANGS_COMING_NOTE`); fr/pt/zh/ar
  are NOT translated in this run.

## Dropped / not verified (hard filter, §15)

| Dropped / not published | Reason |
|---|---|
| "1× for spouse-owned assets" blog claim | CONTRADICTS 8 CFR § 213a.2(c)(2)(iv) (3× spouse/child 18+; 1× only certain INA 320 orphans). Regulation governs. |
| Nolo's garbled I-864P region table | Mislabelled columns; locked figures used instead. |
| "Last 6 months of pay stubs" window | Third-party guide only, no official source. Page says "recent pay stubs". (Also removed from the packet-order list, which previously would have carried it.) |
| Any hardcoded lockbox address | Form- and state-dependent; page links the live USCIS Lockbox chart and tells visitors to verify. |
| 30% retirement figure as a rule | It is an ESTIMATE, labelled "NOT a USCIS figure" everywhere it appears; clients are told to use their plan statement's actual net payout figure. |
| June 2026 fee-waiver proposal as law | Proposal only, not final; mentioned only as pending. |
| "At most two joint sponsors" as an early claim | NOT dropped — verified in §13 and published with the full joint-sponsor rules. (Listed here only because an earlier draft deliberately omitted it as unverified; §13 verified it.) |
| I-765 standalone checklist | NOT built. No standalone I-765 template exists in the codebase (I-765 appears only inside the I-485 and I-821 checklists) and item-level content was not verified against the current Form I-765 instructions in this run. Listed as PENDING on `/free-tools/checklists` and on `/free-tools/checklists/i-765` with the exact reason. I-485 and I-131 checklists WERE built (existing templates reused verbatim). |
| Sponsor's foreign-income treatment as an early "open" item | NOT dropped — verified in §13 (counts only if it will continue in the U.S. after returning) and published in the gap sweep + domicile FAQ. |
| Checklist item translations for I-765 | Same as I-765 above — nothing invented. |
| KBB / Kelley Blue Book as a named requirement | Third-party brand, not a USCIS rule. Proof rows say "a current independent valuation". |
| Part number for beneficiary assets on the 08/24/26 edition | Published as Part 7, Items 6–10 per the verified I-864A Instructions (§12). |

## Verification

- **New smoke** `portal/scripts/smoke-sponsor-qualifier-portal.ts`:
  **42/42 checks pass** (income math incl. regions, 3×/5×, net-value +
  foreign-cap + beneficiary math, all 5 examples recomputed, I-912
  150%/400% + scope, translations, lockbox/freeze, hard-filter drops,
  packet + FAQ + gap sweep, pages + sticky button, prices 132,
  founder exemption).
- **Full regression sweep** (all `scripts/smoke-*.ts` except the new one,
  run Dec 3 evening): **46 of 47 scripts pass.** The one failure,
  `smoke-twenty.ts`, is NOT this stream: it asserts the N-400 civics run
  plan JSON contains no "the constitution" (official-answer leak check);
  the failure is in `src/lib/interviewPrep.ts` /
  `src/lib/interviewSimulator.ts` — files this stream never touched
  (interviewSimulator.ts was modified 19:44 UTC Dec 3 by the concurrent
  civics-simulator work). No reference to interviewSimulator exists in
  any file in this stream's manifest.
- **Four scripts added by other streams DURING the sweep**
  (not in the sweep run): `smoke-service-agreement` passes 48/48.
  Three fail, all in other streams' in-flight code, none in this
  stream's manifest:
  - `smoke-popup-onboarding` — the script itself uses top-level `await`
    in CJS format (esbuild: "Top-level await is currently not
    supported", lines 235+ of the script).
  - `smoke-tier-bundle` — "catalog order missing combined bundle
    I-821D+I-765" (catalog work).
  - `smoke-whatsapp-case-updates` — `src/lib/whatsappCaseUpdates.ts:886`:
    duplicate declaration of `consentRow` (syntax error in that file).
- **tsc --noEmit:** run twice on the shared tree Dec 3 evening — **0
  errors** in the final run (an earlier run showed 26–30 errors in
  `supervisor-invites`, `today`, `guides`, `qualifier-results`,
  `visa-bulletin-watches`, `interviewSimulator` — all files this stream
  never touched, all changing while other streams edited them; the
  final run, after those streams settled, is clean, including zero
  errors in every file in this stream's manifest). The isolated-copy
  build below re-verifies types.
- **npm run build:** the shared-tree build could NOT be completed
  cleanly in this run — NOT a code failure: at least five subagents
  were running `next build` concurrently in the same `portal/`
  directory, sharing one `.next`, and each build corrupted the
  others' cache (observed: `/_document` PageNotFoundError from a
  killed build's partial `.next`; missing
  `.next/server/middleware-manifest.json`; webpack pack-cache rename
  ENOENT — the last two caused in part by this stream's own
  `rm -rf .next`, which is not repeated). Every build attempt that
  reached compilation printed **"✓ Compiled successfully"** (twice
  for this stream's tree), and the compiled output contained the new
  pages (`sponsor-income`, `sponsor-intake`, `checklists`,
  `checklists/[form]`). A clean build was therefore run in an
  ISOLATED COPY (`/tmp/portal-qualifier-build`, rsync of the tree at
  copy time, `node_modules` symlinked, own `.next`) — see result
  below.
- **npm run build — NOT green in this run (environment, not code).**
  Full story, because the push agent must re-run it:
  (a) Shared-tree build #1 (warm cache): **"✓ Compiled successfully"**,
  then died at "Collecting page data" with `/_document`
  PageNotFoundError — a stale-`.next` artifact from a build killed
  mid-flight by a runtime restart, not a code error (this is a pure
  App Router project; no `pages/` directory exists). (b) Shared-tree
  build #2 (clean `.next`): **"✓ Compiled successfully"**, then
  "Linting and checking validity of types ...", then killed by another
  runtime interruption. (c) Isolated-copy build #1
  (`/tmp/portal-qualifier-build`, own `.next`): **"Failed to compile"
  with EXACTLY ONE webpack error** — `src/lib/whatsappCaseUpdates.ts`
  lines 885–886, duplicate `const { data: consentRow }` — a file in
  ANOTHER stream's in-flight work (WhatsApp case updates), not in this
  stream's manifest; no file of this stream was named in the error.
  Its owner fixed the duplicate at 20:45:56 UTC Dec 3 (verified: one
  occurrence remains). (d) Isolated-copy build #2: died with
  **ENOSPC** — `/tmp` is a 512M tmpfs and the build's `.next` alone
  reached 415M. (e) Home-copy build
  (`~/workspace/.build-qualifier-isolated`, 140G free): killed by
  repeated runtime interruptions before compiling; a final foreground
  attempt was killed the same way. **Standing evidence that the code
  itself builds:** tsc 0 (above); webpack "✓ Compiled successfully"
  twice with this stream's pages present as compiled output in
  `.next/server/app/free-tools/` (sponsor-income, sponsor-intake,
  checklists, checklists/[form]); webpack's only ever reported error
  was the (since fixed) whatsapp duplicate; my smoke 42/42 in both
  the shared tree and the isolated copy. **The push agent MUST re-run
  `npm run build` on a quiet tree before pushing** (and must NOT run
  it concurrently with other streams' builds in the same directory —
  at least five builds were running in the shared `portal/` at once,
  each corrupting the others' `.next` cache; observed failures:
  missing `.next/server/middleware-manifest.json`, webpack pack-cache
  rename ENOENT). The isolated-copy recipe that works: rsync the tree
  (excluding `node_modules`, `.next`) to a scratch dir on the home
  disk, symlink `node_modules`, run the build there.
- **Prices:** still 132 (`LOCKED_STRIPE_PRICE_COUNT === 132`, smoke-enforced).
- **Founder exemption:** intact (`isFounderExempt` true for founder
  account id + email, false for others, smoke-enforced).
- **No migration.** No new intake system, no chatbot, no tax-preparer
  referral, no prices invented, no USCIS facts without a uscis.gov /
  8 CFR / I-864 Instructions source.

## Live-verification steps (for after push)

1. Deploy on the new HEAD; confirm the Vercel deployment is Ready.
2. `/free-tools/sponsor-income` loads; switch EN → ES → HT: every
   section switches together (income, questionnaire, calculator,
   examples, checklist, officer, FAQ); numbers identical in all three.
3. Income check: HH4 contiguous, income $30,000, other → required
   $41,250, shortfall $11,250, assets needed $56,250 at 5×.
4. Calculator: shortfall auto-fills; add bank $15,000 + stocks $8,000
   on a $7,000 shortfall at 3× → covers ($23,000 ≥ $21,000).
5. Foreign: real-estate entry $100,000, transferable yes, cap $10,000
   → countable $10,000. Transferable no → $0.
6. Beneficiary: income $10,000 with all four condition boxes checked →
   counts; uncheck "will continue" → $0.
7. Sticky button (mobile viewport): WhatsApp opens
   `wa.me/17729716129`; SMS opens `sms:+17729716129`; button does not
   cover any calculator input (scroll the page; inputs stay tappable).
8. `/free-tools/checklists` lists all 7 checklists; open I-130, N-400,
   I-90, I-485, I-131, beneficiary-assets — each renders trilingually
   with a working Print / save as PDF button; `/i-765` shows the PENDING
   notice, not a checklist.
9. `/free-tools/sponsor-intake`: "Start the guided intake" goes to
   `/intake`; "Open the Document Vault" goes to `/portal#document-vault`.
10. No "minor child" anywhere on the qualifier page or the
    `/more-added` calculator; "Spouse or child (age 18+)" everywhere.
11. Prices still 132; founder exemption intact (founder account is not
    charged).

## Open questions / follow-ups for the founder

- ES/HT review: every Spanish and Kreyòl string needs a native-speaker
  pass (flagged above). Nothing else blocks launch, but do not call the
  translations final until reviewed.
- The old `SponsorIncomeChecker.tsx` is now unused (kept, not deleted).
  Delete it in a later cleanup if the coordinator agrees.
- Sitemap: the new pages were added to `PUBLIC_SITEMAP_PATHS` + meta,
  so they will appear in `/sitemap.xml` on the next deploy.
- The local working tree could not be rebased onto GitHub main (no
  remote access from this VM); the push agent must apply these paths
  onto HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822` (or newer) and
  re-run tsc/build + the new smoke before pushing.
