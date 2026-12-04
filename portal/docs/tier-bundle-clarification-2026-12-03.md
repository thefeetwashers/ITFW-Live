# Tier + Bundle Clarification — Stream 4 Report

**Date:** Dec 3, 2026 · **Author:** Stream 4 subagent (coordinator 5e8c6503)
**Repo:** `~/workspace/itfw-live` · **Base given:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`
**Base found locally:** `0bac70d` ("ITFW Live: static Live Public webapp + Supabase migrations") — the
stated base commit `2cfe22d…` is NOT present in the local clone and no git remote is configured
(`git fetch origin main` fails: no access rights / no remote), so the base could not be verified.
All work below is against local HEAD `0bac70d` plus the uncommitted working tree.
**Scope:** build locally + verify only — NO push in this run.
**Status:** COMPLETE Dec 3, 2026 ~22:55 UTC — all builds verified (smoke 57/57, tsc 0,
regressions pass, build exit 0). Ready for push per the manifest; live verification (§8)
still to do after push.

**RESUME Dec 3, 2026 ~21:05 UTC (Stream 4, fourth run):** report 19,014 bytes / manifest 3,175 bytes
verified against the tree (HEAD 0bac70d, no writes since 20:59 UTC checkpoint; `I-821D+I-765`
in `SERVICE_CATALOG_ORDER` line 333, I-765WS checklist item present). Smoke PASS 38/38
recorded by runs 2–3 — re-verifying this run. **New in this run: the expanded 10-bundle
brief (founder Dec 3 ~3:58 PM) is folded in now** — Phase 0 verification of each bundle
against USCIS rules first, then new bundle templates in `bundles.ts`, catalog order, static
"More bundles" block, smoke §6 checks, then tsc / build / smoke / regressions / diff review.
NO push in this run.

**PROGRESS ~21:10 UTC (fourth run):** Phase 0 done (I-942 elimination, I-864W discontinued,
I-589 $100 + $105/yr, U-visa Supplement B / I-192, VAWA (c)(31)/(c)(9) verified by web
search; desk-sheet figures reconciled — see §9). `bundles.ts` updated: 4 new templates
(`I-129F+K1`, `I-918`, `I-360`, `G-1450` universal) + enrichments (I-130+NVC I-130A +
stages; I-589 (c)(8) waiting-period note; I-821 fee breakdown $50 + $30 + $520 H.R. 1;
TPS bundle countries note + I-131 optional + I-601 only-if-applies; N-400 N-648/N-600/I-912;
I-90 I-912) + catalog order += the 4 new codes. Next: static "More bundles" block,
Bundles Cheatsheet component + 4 dashboard mounts, smoke §6 checks, then verification.

**PROGRESS ~21:15 UTC:** Bundles Cheatsheet built: `src/lib/bundleCheatsheet.ts` (10 bundles,
stages, required/optional/conditional marks, locked-form flags, TPS + H.R. 1 notes, no I-942,
no I-864W) + `src/components/cheatsheets/BundlesCheatsheet.tsx` (role-aware: preparer /
law-student see locked forms as "Get an attorney — Find Attorney / DOJ" → /professionals;
attorney / DOJ see all forms fileable). Mounted compact in all four dashboards:
preparer-dashboard, student-dashboard, attorney-dashboard, doj-dashboard. Next: static
"More bundles" block (all ten), smoke §6 checks, then tsc / build / smoke / regressions.

**RESUME Dec 3, 2026 ~21:13 UTC (Stream 4, fifth run):** report 20,658 bytes / manifest 3,175 bytes
verified against the tree (HEAD 0bac70d; cheatsheet lib + component + 4 dashboard mounts
confirmed present; `bundles.ts` has the 4 new templates + catalog order; smoke §6 exists;
static "More bundles" block present). Six cheatsheet additions (a)–(f) NOT yet applied —
folding them in now, plus founder's bundles 11–16 (catalog now 16; second handoff this run).
NO push in this run.

**PROGRESS ~21:20 UTC (fifth run):** `bundles.ts` — bundles 11–16 added: I-539 template
enriched (I-134 + I-765 checklist items, bundle-11 note); new templates `I-485+CAA`,
`I-131+PAROLE`, `I-914`, `I-601A`, `I-140+I-485` (all: no combined serviceFee — TO BE
CONFIRMED; I-140 / I-129 / I-907 quoted, NOT priced — no locked price exists in the tree
despite the paste calling I-140/I-129 "priced forms", flagged in the report); catalog order
+= the 5 new codes. Lockbox Dec 1, 2026 change verified by web search (11 forms, grace
period postmarked on/before Jan 4, 2027). Next: cheatsheet lib — bundles 11–16 + the six
additions (a)–(f).

**PROGRESS ~21:24 UTC (fifth run) — BRAND CORRECTION (founder Dec 3 ~4:15 PM, replaces the
earlier branding line):** grep of bundle setup + cheatsheet files for `NCOGDINC` (any case)
= **0 occurrences** — the pasted header/footer was never copied into the portal (memory
confirms the same 0-result grep ~4:15 PM). Hard-coded brand/phone removed from the
cheatsheet: `bundleCheatsheet.ts` header comment rewritten (no brand named at all), the 4
literal `(772) 971-6129` in priceNotes replaced with a `{PHONE}` token; `bundles.ts` had
no brand/phone/Fort Pierce (grep 0). `BundlesCheatsheet.tsx` now takes optional
`brandName` / `phone` props from the viewing professional's profile
(`professional_profiles.display_name` / `company_name`, `public_phone` — all exist in the
schema, migration 0015), fallback brand "Your practice", fallback phone "your preparer",
`{PHONE}` substituted at render. OPEN: the four dashboards pass no props yet (none of
them loads the signed-in professional's profile row today) so the neutral fallback shows
until the profile wiring lands — named follow-up, not invented here. Six additions
(a)–(f) now rendered in the component (fee column, 4-gate box + PA-2026-05, lockbox note,
red-flags strip, deadlines strip, proof-to-gather lines). Next: bundles 11–16 in the
cheatsheet data, then static "More bundles" block, smoke §7, verification.

**PROGRESS ~21:28 UTC (fifth run):** cheatsheet data now 16 bundles — `bundleCheatsheet.ts`
+= bundles 11–16 (I-539, CAA, parole, T visa, waivers, employment) with fee column (37
`uscisFee` fields), filing mode where verified, proof-to-gather on all 16 bundles, and the
5 new landing codes; static site "More bundles" block += the same 6 bundles (locked
per-form prices only, combined price TO BE CONFIRMED, I-140/I-129/I-907 quoted). Next:
smoke §7 checks, then tsc / build / smoke / regressions / diff review.

**PROGRESS ~21:34 UTC (fifth run) — URGENT bundles.ts syntax error: RESOLVED in the current
tree.** The Stream 2 build failed while the file was mid-edit (mtime 21:14→21:17 UTC) — the
Bundle 12 CAA object had landed after the array's closing `];`. Verified now: the only
`];` in `bundles.ts` is at line 563, AFTER all five new templates (I-485+CAA, I-131+PAROLE,
I-914, I-601A, I-140+I-485); `npx tsc --noEmit` exit 0; smoke §6 check 44 ("cheatsheet
data: 16 bundles, links resolve") passes, proving the templates are inside BUNDLE_TEMPLATES.
`npm run build`: compiles + type-checks, 217/217 pages generated — BUT export errors on 3
pages owned by OTHER builds, all the same cause (`useSearchParams()` with no Suspense
boundary): /letter-reader (page.tsx:79), /post-filing (page.tsx:51), /rfe (page.tsx:68).
No Stream 4 file is in the error list. Fix routed to the owning builds (letter-reader →
four-feature coordinator; post-filing + rfe → stay-and-return coordinator); NOT fixed in
this run — do not claim the build is green until those three pages are fixed. (Note: the
"BUILD EXIT: 0" line in the log is the exit of `tail`, not of the build — the export
errors are real.)

**PROGRESS ~21:35 UTC (fifth run):** smoke fixed (case-sensitive "reference only" check)
and re-running. NEW in scope (founder Dec 3 ~4:21–4:31 PM): UNLOCK RULE (DIY always
unlocked; preparer clerical-help only with boundary + Attorney/DOJ recommended + Review
$99 / Human Review $199; G-28 alone stays attorney/DOJ only); BUNDLE COMPLETION CHECK
(cheatsheet as the LIVE completion checklist wired to the real packet audit); BUNDLE
SELECTION EMAIL (PAID-ONLY — never before payment; NON-REFUNDABLE notice at the payment
step + in the email; overrides the Nov 19 refund-percentage proposal); printable
cheatsheet check-off mode done in parallel by the artifact builder (90 checkable items).
Next: unlock-rule corrections, then full document checklists, spouse flag, completion
check, selection email, regressions, report/manifest final.

**PROGRESS ~21:47 UTC (fifth run):** smoke PASS 53/53 (52 + §8 unlock-rule check).
Unlock rule fully verified: G-28 alone locked (1 row), 7 clerical-only rows, DIY $25 +
boundary + Attorney/DOJ recommended + Review $99 / Human Review $199 + 1-year warning
all asserted. tsc: 1 error total in the whole portal, in another stream's file
(`PublicCaseStatusChecker.tsx` — `rtl` property; case-status-checker build, not Stream 4);
Stream 4 files are clean.

**PROGRESS ~21:55 UTC (fifth run) — FULL DOCUMENT CHECKLISTS (founder Dec 3 ~4:18 PM):**
`bundleCheatsheet.ts` += `documents: string[]` on all 16 bundles — folded in from the two
uploaded trilingual PDFs (I-751, I-129F, I-589, CAA, I-539, parole — EN items extracted
with pdftotext) + the existing `formChecklists.ts` templates (i130-nvc, i485, n400, i90,
i821-i765, i751, i539, i129f, i589, i864) for the rest; U visa / VAWA / T visa / waivers /
employment from the in-tree bundle checklists (USCIS-derived). Component renders the full
checklist in full mode + every bundle link now reads "— forms + full document checklist".

**PROGRESS ~22:00 UTC (fifth run) — SPOUSE MEDICAL / DISABILITY FLAG (founder Dec 3
~4:18 PM):** new `src/lib/spouseMedicalFlag.ts` (question + EN/ES/HT up-front copy —
ES/HT agent-drafted, UNREVIEWED, pending native-speaker review — + the two auto-add
items + N-648 link + 180-day clock). Wired: intake page asks the question (trilingual,
Yes/No, answer saved to localStorage) and shows the up-front copy when YES;
`SmartIntakeCalculator` reads the flag into the confirm body;
`/api/confirm-intake-order` passes it through; `createIntakeOrder` adds the two items via
new `extraItems` support in `insertChecklistRows` (inbox_items + packet_audit_items).
Popup side NOT touched — popup coordinator owns the popup question; the shared lib already
accepts `spouseMedicalFlag`, so the popup only needs to pass it (follow-up design in §10).
Smoke PASS 55/55 (53 + §9 documents + spouse-flag checks).

**PROGRESS ~22:15 UTC (fifth run) — BUNDLE COMPLETION CHECK (founder Dec 3 ~4:27 PM,
Addition A):** new `src/lib/bundleCompletion.ts` (pure lib: `matchBundleForCase` —
best-overlap bundle for a case's forms; `bundleCompletion` — per-form + per-document
states from the REAL `packet_audit_items` rows, fee-paid from the case's invoices;
`readyToFile` only when every item is complete). `/api/my-cases` now returns per-case
`auditItems` (label/rule/status/blocking) so the client can compute completion live.
New component `src/components/portal/BundleCompletionCheck.tsx` mounted in
`RealCasesSection` per case — covers the client portal case view AND the preparer's
dashboard for the open case (`/portal` serves both roles). Override: new table
`bundle_completion_overrides` (migration 0054, NOT yet applied live) + API route
`GET/POST/PATCH /api/cases/[id]/bundle-completion-override` (Bearer-verified, assigned
preparer/admin only for write, reason required, revocable, client can read never write).
Cheatsheet panel accepts optional `completionByBundle` prop and shows "N of M complete"
+ ready badge per bundle. OPEN: the four dashboard mounts pass no case yet (their case
lists live in child components / are not loaded on those pages), so the panel there
still shows the reference view until the open case is threaded through — named
follow-up in §11, not invented. Popup selection point NOT touched — popup coordinator
owns it; the hook is `matchBundleForCase` on the popup's selected forms + the same
component, follow-up in §11.

**PROGRESS ~22:30 UTC (fifth run) — BUNDLE SELECTION EMAIL (founder Dec 3 ~4:29 PM,
PAID-ONLY correction ~4:31 PM, Addition B):** new `src/lib/bundleSelectionEmail.ts`
(builders EN/ES/HT — ES/HT agent-drafted, UNREVIEWED — + `sendBundleSelectionEmail`:
reads case + client + PAID invoices, gates on paid, idempotent via a stored-copy
marker, sends via SES from updates@niptei.com, stores the exact copy in messages +
message_sends; email failure never blocks the case). Webhook
`checkout.session.completed` paid branch calls it best-effort (never fails the
webhook; route file was NOT in the popup push manifest, so the edit is safe).
Manual resend route `POST /api/cases/[id]/bundle-selection-email` (client / assigned
preparer / admin; unpaid → 402 + honest "sends after payment" message).
NON-REFUNDABLE: "Our service fee is non-refundable" now shows on the guided-intake
confirm screen (last screen before the payment link) + restated in the email. The
Stripe hosted payment step itself is a FOLLOW-UP: add `custom_text.submit.message`
to both `stripe.checkout.sessions.create` calls in `checkoutSession.ts` (lines 421,
459) — NOT edited here because that file IS in the popup push manifest. Popup payment
step copy is likewise the popup coordinator's. Smoke PASS 57/57 (55 + §10 completion
+ email checks). tsc --noEmit: 0 errors total (the supervisor-signoff errors from
the other stream are gone too). Next: build + regressions + diff review + report/manifest final.

**PROGRESS ~22:50 UTC (fifth run) — CROSS-STREAM REPAIR CONFIRMED (WhatsApp stream,
Dec 3 ~4:57 PM EST):** the WhatsApp stream repaired `bundles.ts` — it deleted the
premature `];` at old line 440 that had closed `BUNDLE_TEMPLATES` before Bundles 12–16.
Verified now, no re-paste: the file has exactly ONE closing `];` (line 567), AFTER all
five new templates (CAA 442, PAROLE 468, I-914 489, I-601A 512, I-140+I-485 538); the
Bundle 12 CAA object is intact (full note, 5-item checklist, feeBreakdown, I-864
exemption note — no content changed); `I-140+I-485` is in `SERVICE_CATALOG_ORDER`
(line 593). `npx tsc --noEmit`: bundles.ts parses clean (0 errors in it); smoke PASS
57/57 again, proving Bundles 12–16 are inside `BUNDLE_TEMPLATES`. NOTE: one tsc run
during this check showed 3 transient errors in another stream's mid-edit file
(`generate-packet/route.ts` — security/auth fix stream, `accountRow` redeclare); the
immediate re-run showed 0 errors total. My files: 0 errors in both runs. The background
`npm run build` started ~22:35 UTC was killed by SIGTERM (exit 15, ~109 s in) — a daemon
restart, not a build failure; re-running it now.

**PROGRESS ~22:55 UTC (fifth run) — BUILD GREEN + STREAM COMPLETE:** `npm run build`
exit 0, 220/220 static pages generated, zero errors — the 3 Suspense export errors from
other builds are gone (fixed by their owners). Final verification: smoke-tier-bundle
57/57, tsc 0, regressions form-chains 70 / seo-leadgen 184 / final-sweep 9, build exit 0.
Report §§9–12 written; §5 files table + §6 verification updated; manifest rewritten with
the full 40-path file list + checked boxes. NO push in this run. Status line updated to
COMPLETE below.

**PROGRESS ~21:40 UTC (fifth run) — UNLOCK RULE (founder Dec 3 ~4:21 PM) applied to the
portal panel:** `bundleCheatsheet.ts` — `locked` now means G-28 ONLY (1 occurrence: the
new G-28 row in bundle 10); the 7 former locks (I-601, I-601A, I-212, I-589) are now
`clericalOnly: true`; new constants `UNLOCK_CLIENT_CHOOSES_BANNER`,
`CLERICAL_BOUNDARY`, `ATTORNEY_RECOMMENDED_LABEL`, `ASYLUM_ONE_YEAR_WARNING`,
`G28_EXPLAINER`. `BundlesCheatsheet.tsx` — "Client chooses" banner + G-28 explainer on
top; clerical-only forms show the boundary + DIY $25 + Review $99 / Human Review $199 +
"Attorney / DOJ recommended — Find Attorney / DOJ" (I-589 also gets the 1-year warning);
every other form shows "or hand off to an attorney / DOJ if you prefer" (handoff rule,
client's choice, never forced); G-28 alone shows "Attorney / DOJ only — Get an attorney".
`bundles.ts` — I-601A template note + fee line + 3 checklist labels rewritten to the
unlock rule; I-589 note += the unlock sentence + 1-year warning. NOT changed (out of the
rule's list): I-918 (U visa) and I-360 (VAWA) stay attorney/DOJ paths — recorded in §10.
Next: full document checklists, spouse flag, completion check, selection email.

**PROGRESS ~21:31 UTC (fifth run):** static site "More bundles" block += bundles 11–16.
NEW (founder Dec 3 ~4:18 PM, three additions — same stream, same report): (1) optional
handoff rule — preparer CAN hand off to attorney/DOJ but does NOT have to; locked forms
stay attorney/DOJ only; (2) FULL document checklists for all 16 bundles, folded in from
the two uploaded trilingual checklist PDFs + existing I-130/N-400/I-90 checklists, verified
USCIS requirements only; (3) spouse-in-medical-care / with-a-disability intake flag in the
guided intake (popup side is the popup coordinator's — report as follow-up, do NOT edit
popup files). Next: smoke §7, then (1)–(3) in order.

## 0. What was already in the working tree when this stream started

A large part of this stream's foundation was already present as uncommitted work
(all `??` untracked vs HEAD `0bac70d`): `portal/src/lib/tierDescriptions.ts`
(founder tier meanings/badges/completeness promise), the tier-differentiated
`portal/src/lib/serviceTiers.ts`, the 15-template `portal/src/lib/bundles.ts`
(incl. I-765 standalone, I-751, I-539, I-129F templates), `ServiceCatalog.tsx`,
`TierSummary.tsx`, `portal/scripts/smoke-tier-bundle.ts`, and the static site's
`TIER_DESC` / `PREMIUM_BOX` / bundle tables / "Our Service Fee" card.
This stream did NOT re-do that work; it audited it, found the gaps below, and
is fixing only the gaps. The pre-existing smoke test FAILED on arrival
(22/23 checks passed; check 23 failed — see §5).

## 1. Step 0 audit — bundles offered today

### (a) Static site (`static-site/index.html`, v33)

| Offering | Tiers / prices | Tier meaning shown? |
|---|---|---|
| Marriage & Family Green Card Bundle (7 forms: I-130, I-485, I-130A, I-864, I-765, I-131, I-693) | Basic $999 / Standard $1,799 / Premium $2,799; one-by-one $1,527 / $2,448 / $3,250; save $528 / $649 / $451; Pay in 3 $333 / $599.67 / $933 | YES — TIER_DESC on every tier button, PREMIUM_BOX, "Our Service Fee" card; Standard "Most Popular", Premium "Best option" |
| DIY Bundle (all 6 Adjustment forms) | $99 (one by one $150, save $51) | Yes (DIY = you file it yourself) |
| Review Bundle (all 6 forms) | $399 (one by one $594, save $195) | Yes |
| Review $99/form · Review + Human Review $199 | As listed | Yes |
| **Combined bundles I-130+NVC, I-821+I-765, I-821D+I-765** | **NOT PRESENTED on the static site at all** | **GAP — fixed by this stream (§6)** |

Single-form cards: every priced form shows all three tier buttons with the full
TIER_DESC, both badges, Pay in 3, PREMIUM_BOX, and "Nothing is pre-selected".
Flat forms: I-730 $299 flat, no tiers (correct — locked flat price).

### (b) Portal

| Surface | Tier meaning shown? |
|---|---|
| `ServiceCatalog` (Master Form & Service Bundle Catalog, mounted on `/portal` and preparer dashboard) | YES — "What each tier means" (TIER_MEANING + TIER_SHORT + badges), bundle $999/$1,799/$2,799 with 7 forms, I-130A free, I-693 free booking ($250–$500 to doctor), completeness promise, Pay in 3 no extra fee, free 15-min call (772) 971-6129, DIY/Review ladder ($25/$99/$399/$199) |
| `TierSummary` (client portal) | YES — meaning, included / NOT included, badge, completeness promise |
| `serviceTiers.createCaseFromOrder` plain-English plan | YES — leads with tier meaning |
| Per-form landing pages `/forms/[code]` | **NO — GAP: prices shown ("Basic $X / Standard $Y / Premium $Z") with NO tier description, no badges, no Premium-best positioning, no completeness promise, no Pay in 3, no free call — fixed by this stream (§6)** |
| Public storefront checkout `/p/[slug]` Step 2 (choose a tier) | **NO — GAP: radio labels only, no tier meaning, no badges; and LEVEL_LABEL showed bundle prices ("Basic — $999") next to the form's real price ("I-130: $299") — fixed by this stream (§6)** |
| Catalog order | 14 entries; **I-821D+I-765 template exists but was NOT in SERVICE_CATALOG_ORDER, so the DACA bundle was unreachable — fixed by this stream (§6)** |

## 2. Combinability check — what CAN be bundled (verified, not invented)

Verified Dec 3, 2026 against USCIS sources (see §7 for URLs):

| Bundle | USCIS rule | Status |
|---|---|---|
| Green Card Bundle (I-130 + I-485 concurrent + I-130A + I-864 + I-765 + I-131 + I-693) | Concurrent filing of I-130 + I-485 for a spouse inside the U.S.; I-130A free with I-130; I-693 medical by civil surgeon | Offered, locked $999/$1,799/$2,799 |
| I-130 + NVC | SEQUENTIAL, not concurrent: I-130 approval → USCIS transfers case to NVC → DS-260 + I-864 + civil docs in CEAC, DOS fees $120 AOS + $325 IV, embassy interview | Template exists; combined prep price TO BE CONFIRMED (no invented price); presented on both surfaces by this stream |
| I-821 + I-765 (TPS + EAD) | Concurrent filing expressly allowed — USCIS TPS page ("submit I-765 at the time of filing Form I-821") and the I-765 concurrent-filing table, categories (a)(12) TPS granted / (c)(19) TPS pending → I-821 | Template exists; combined prep price TO BE CONFIRMED; presented on both surfaces by this stream |
| I-821D + I-765 (+ I-765WS) (DACA renewal + EAD) | USCIS I-821D page: "Individuals filing Form I-821D must also file Form I-765, and Form I-765WS." Renewals only are processed (initial requests accepted but not processed under the Fifth Circuit Jan 17, 2025 order) | Template existed but was NOT in the catalog order (fixed); I-765WS was missing from the bundle checklist (fixed); combined prep price TO BE CONFIRMED; presented on both surfaces by this stream |

### Considered but NOT bundled (with reason)

- **I-589 + I-765 (asylum + EAD, category (c)(8)):** an asylum-based EAD is possible while an
  I-589 is pending, but eligibility turns on the asylum clock / waiting period and the rules have
  changed repeatedly. No locked template, no locked combined price, and the timing needs an
  attorney's word. NOT bundled; the two forms stay separately priced.
- **I-140 + I-485 (employment-based concurrent filing):** concurrent filing exists for some
  employment cases, but eligibility depends on visa availability / priority-date currency and
  there is no locked combined template or price. NOT bundled; forms stay separately priced.
- **I-129F → NVC/K-1 (fiancé(e) consular):** sequential like I-130+NVC, but no locked combined
  template or price exists and the K-1 visa fee / NVC stage is TO BE CONFIRMED in the I-129F
  template. NOT bundled as a priced bundle; I-129F stays single-form.
- **N-400 + I-912:** not a bundle — the reduced fee is built into N-400 Part 10 and the I-912
  waiver is $0 with an approved waiver; already reflected in the N-400 fee line.
- **I-864 + I-864A:** not a bundle — I-864A is a $150 add-on (locked `addon_i864a`), the household
  member signs it; shown as an add-on wherever the bundle is presented.
- **I-751 + I-90, I-485 + I-131 alone, I-821 + I-131:** no locked combined template or price and
  no client benefit beyond the forms already covered inside the Green Card Bundle / TPS bundle.
  NOT bundled.

## 3. Completeness / gap sweep (both surfaces)

### Gaps found and FIXED by this stream

1. **DACA bundle unreachable (portal):** `I-821D+I-765` template existed in `bundles.ts` but was
   missing from `SERVICE_CATALOG_ORDER`. Fixed: added to the order (after `I-821+I-765`).
   The pre-existing smoke test asserted this and was failing on arrival because of it.
2. **I-765WS missing from the DACA bundle (portal):** USCIS requires I-765WS with every I-821D
   filing, but the `I-821D+I-765` checklist did not mention it — so a form the client signs was
   not covered in the bundle presentation. Fixed: checklist item added + renewals-only note.
3. **Per-form pages had prices but no tier description (portal `/forms/[code]`):** fixed — the
   page now renders "What each tier means" from `tierDescriptions.ts` (meanings, badges,
   completeness promise, Pay in 3 no extra fee, free 15-min call); combined-bundle pages
   (no locked combined fee) show the per-form prices + combined price TO BE CONFIRMED.
4. **Storefront checkout Step 2 had labels but no tier meanings (portal `/p/[slug]`):** fixed —
   each Basic/Standard/Premium option now shows its badge + short line + full meaning, plus the
   completeness promise and free-call line. Also fixed `LEVEL_LABEL`: it printed the BUNDLE
   prices ("Basic — $999") next to a single form's real price ("I-130: $299"). Labels are now
   bare tier names; the price shown is always the form's own locked tier price.
5. **Combined bundles absent from the static site:** fixed — a "More bundles — forms filed
   together" block was added to the bundle card (`bundleHTML()`), presenting I-130+NVC,
   I-821+I-765 and I-821D+I-765 with per-form locked prices, combined price TO BE CONFIRMED,
   no checkout for the combined price, and the free-call path to set the price.
6. **Bundle card did not state I-130A free / I-693 free booking (static site):** the savebanner
   did, the bundle card itself only mentioned the doctor fee. Fixed — the card now states
   "I-130A is included with I-130 at no extra charge. I-693 is a free medical-exam booking —
   the doctor's fee ($250–$500) is paid to the doctor." plus the I-864A $150 add-on line.
7. **I-864A $150 add-on missing from the portal bundle paragraph (ServiceCatalog):** fixed —
   same line as the static site, so both surfaces match.

### Checked and already correct (no change)

- Bundle $999/$1,799/$2,799 on both surfaces; savings $528/$649/$451; Pay in 3 no extra fee
  ($333 / $599.67 / $933); monthly $166.50/$83.25 · $299.83/$149.92 · $466.50/$233.25.
- Badges: Standard Gold "Most Popular" (most chosen) kept; Premium green "Best option"
  (full service) — distinct badges, both visible, on both surfaces. Static site: `pop` /
  `best` spans on tier buttons + pills in tables + "Our Service Fee" card. Portal:
  `TIER_BADGE` in ServiceCatalog / TierSummary / serviceTiers.
- Premium positioned as the best option (founder decision): PREMIUM_BOX on every static
  form/bundle card ("⭐ Best option — Premium. Your document preparer handles everything… We
  submit your application online on your behalf — and if the form must be mailed, we gather the
  whole package and send it to immigration for you."); portal TIER_MEANING.premium identical.
- Founder tier definitions verbatim on both surfaces (static `TIER_DESC` == portal
  `TIER_MEANING`, asserted by smoke test): Basic = list of documents, client gathers them;
  Standard = we file the form + verbal instructions; Premium = preparer handles everything,
  online submission + mailed package.
- Completeness promise identical on both surfaces (wrong edition/fee rejection fixed free;
  NOT an approval guarantee).
- Extras present on both surfaces: Review $99/form, Review Bundle $399, Human Review $199,
  DIY $25/form, DIY Bundle $99, Pay in 3 no extra fee, free 15-min call (772) 971-6129.
- Every form with locked tier prices (12 forms in `SINGLE_FORM_TIER_PRICES`) has a matching
  bundle template with identical fees; I-130A has no Stripe price (free with I-130);
  I-693 has no Stripe price (free booking; doctor $250–$500 paid to the doctor).
- 132 locked Stripe prices intact; no price changed anywhere.
- Founder exemption intact (preparer $49/mo; founder never charged for her own account) —
  untouched by this stream. No USCIS production claims added (USCIS API stays sandbox/mock).
  No chatbot added. Qualifier, popup, online-agreement and readiness-audit files untouched.

### Cross-surface mismatches (flagged, not all fixed)

- **Static "USCIS Government Fees" card lists "I-130: $675" flat, while the portal marks the
  I-130 USCIS fee TO BE CONFIRMED** (`bundles.ts`: "not in the locked fee list; $675 TO BE
  CONFIRMED"). The static card sits outside the bundle/tier section this task covers, so it
  was flagged, not edited. OPEN ITEM: confirm the I-130 USCIS fee against uscis.gov/fees
  (Form G-1055) and make both surfaces say the same thing.
- **Combined-bundle checkout does not exist:** there is no Stripe price for I-130+NVC,
  I-821+I-765 or I-821D+I-765, so `/api/checkout` rejects them (unknown price key). Clients
  can only buy the forms individually or ask for a quote. OPEN ITEM: founder must set the
  three combined bundle prices; only then can Stripe prices be created and checkout wired.

### Open items (unverifiable — listed, never published as fact)

1. Combined prep prices for I-130+NVC, I-821+I-765, I-821D+I-765 — founder to set.
2. I-130 USCIS fee $675 — TO BE CONFIRMED (see mismatch above).
3. I-765 USCIS (EAD) fee and I-821D USCIS fee — TO BE CONFIRMED; public sources conflict
   ($555 online / $605 paper vs $405 / $495 for DACA renewal). Platform correctly shows the
   G-1055 schedule / uscis.gov/fees; do not publish a number until verified.
4. DACA initial requests: accepted but not processed under the current court order — stated
   as a caution with a pointer to uscis.gov/i-821d, not as a filing promise.

## 4. Founder decision — how it was applied

- (a) All forms that can be bundled ARE bundled: Green Card Bundle + I-130+NVC + I-821+I-765
  + I-821D+I-765, on BOTH surfaces now (static site gained the three combined bundles).
- (b) Every form the client signs is covered: bundle lists now include I-130A (free), I-693
  (free booking), I-765WS (DACA package), I-864A ($150 add-on, household member signs).
- (c) Premium is the BEST option: "Best option" badge + PREMIUM_BOX + first-class positioning
  on both surfaces; Standard keeps "Most Popular" (most chosen) — the two badges mean
  different things and both stay visible.
- (d) Tier definitions in the founder's words, same meaning on both surfaces (see §3).

## 5. Files changed (this stream)

| File | Change |
|---|---|
| `portal/src/lib/bundles.ts` | `SERVICE_CATALOG_ORDER` += `I-821D+I-765`; I-821D+I-765 checklist += I-765WS item + renewals-only note; bundles 11–16 templates (I-539 enriched, `I-485+CAA`, `I-131+PAROLE`, `I-914`, `I-601A`, `I-140+I-485`); unlock wording on waivers/asylum |
| `portal/src/components/portal/ServiceCatalog.tsx` | Family Adjustment Bundle paragraph += I-864A $150 add-on line |
| `portal/src/app/forms/[code]/page.tsx` | "What each tier means" section (meanings, badges, Pay in 3, completeness promise, free call); combined-bundle note where no locked combined fee |
| `portal/src/app/p/[slug]/page.tsx` | `LEVEL_LABEL` Basic/Standard/Premium → bare tier names (bundle prices removed — this flow prices per form); Step 2 shows badge + short line + full meaning per tier; completeness promise + free-call line under Step 2 |
| `static-site/index.html` | `bundleHTML()`: I-130A-free / I-693-free-booking / I-864A-$150 line; new "More bundles — forms filed together" block (I-130+NVC, I-821+I-765, I-821D+I-765 + bundles 11–16; per-form locked prices; combined price TO BE CONFIRMED; no combined checkout) |
| `portal/scripts/smoke-tier-bundle.ts` | §§5–10 checks (PASS 57/57) |
| `portal/src/lib/bundleCheatsheet.ts` (NEW) | 16 bundles, stages, fee column, 4-gate box, lockbox note, red-flags, deadlines, proof-to-gather, `documents[]` checklists, unlock rule, `{PHONE}` token, no hard-coded brand |
| `portal/src/components/cheatsheets/BundlesCheatsheet.tsx` (NEW) | Role-aware panel, full/compact, `brandName`/`phone` props, `completionByBundle` prop |
| `portal/src/app/preparer-dashboard/page.tsx`, `student-dashboard/page.tsx`, `attorney-dashboard/page.tsx`, `doj-dashboard/page.tsx` | Cheatsheet mount, compact |
| `portal/src/lib/spouseMedicalFlag.ts` (NEW) | Spouse medical/disability question + EN/ES/HT up-front copy + 2 auto-add items + N-648 link |
| `portal/src/lib/formChecklists.ts` | `insertChecklistRows` `extraItems` support |
| `portal/src/lib/intakeOrder.ts` | `spouseMedicalFlag` input + passthrough to `insertChecklistRows` |
| `portal/src/app/api/confirm-intake-order/route.ts` | `spouseMedicalFlag` body passthrough |
| `portal/src/app/intake/page.tsx` | Spouse-medical question section + localStorage persistence |
| `portal/src/components/SmartIntakeCalculator.tsx` | Spouse flag into confirm body; NON-REFUNDABLE notice before payment |
| `portal/src/lib/bundleCompletion.ts` (NEW) | `matchBundleForCase` + `bundleCompletion` from real `packet_audit_items` + invoices |
| `portal/src/components/portal/BundleCompletionCheck.tsx` (NEW) | Live completion per case + recorded override form |
| `portal/src/components/portal/RealCasesSection.tsx` | `BundleCompletionCheck` mount per case |
| `portal/src/lib/caseReadiness.ts` | `MyCaseSummary.auditItems` |
| `portal/src/app/api/my-cases/route.ts` | Per-case `auditItems` in summaries |
| `portal/src/app/api/cases/[id]/bundle-completion-override/route.ts` (NEW) | GET/POST/PATCH override, preparer/admin only for write |
| `portal/src/app/api/cases/[id]/bundle-selection-email/route.ts` (NEW) | Manual resend, paid-only |
| `portal/src/lib/bundleSelectionEmail.ts` (NEW) | EN/ES/HT builders + `sendBundleSelectionEmail` (paid-only, idempotent, SES) |
| `portal/src/app/api/stripe/webhook/route.ts` | `checkout.session.completed` paid branch sends the selection email (best-effort) |
| `supabase/migrations/0054_itfw_bundle_completion_overrides.sql` (NEW) | `bundle_completion_overrides` table + RLS — NOT yet applied live |

Prices changed: NONE. Stripe prices: 132, unchanged. Static site changes confined to the
bundle/tier section (`bundleHTML()` only).

## 6. Verification

- [x] `npx -y tsx scripts/smoke-tier-bundle.ts` — **PASS 38/38** (Dec 3, 2026 ~20:57 UTC, second run).
  Check 23 ("catalog order covers all priced forms + the 3 combined bundles") now PASSES — the
  previous run's fix (adding `I-821D+I-765` to `SERVICE_CATALOG_ORDER`, `bundles.ts:333`)
  resolved the arrival failure; no further smoke-script fix was needed. New §5 checks 32–38
  (DACA bundle in order, I-765WS checklist, `/forms/[code]` tier section, storefront tier
  meanings + LEVEL_LABEL fix, static I-130A/I-693/I-864A line, static combined-bundles block,
  ServiceCatalog I-864A line) all pass.
  **Re-verified this run (third run, Dec 3 ~21:00 UTC): PASS 38/38 again, same run output
  (checks 26–38 shown above; exit code 0). No smoke-script fix was needed in this run —
  the task brief's "fix check 23" was already resolved by the second run.**
- [x] `npx -y tsx scripts/smoke-tier-bundle.ts` — **PASS 57/57** (Dec 3, 2026 ~22:30 UTC, fifth run):
  §6 (16-bundle cheatsheet), §7 (bundles 11–16, additions (a)–(f), brand rule), §8 (unlock
  rule), §9 (full document checklists + spouse-medical flag), §10 (completion check +
  selection email, paid-only + non-refundable).
- [x] `npx tsc --noEmit` (portal/) — **0 errors** (Dec 3, 2026 ~22:30 UTC). The single
  `PublicCaseStatusChecker.tsx` `rtl` error and the two `supervisor-signoff` Set-iteration
  errors from other streams are gone — fixed by their owners, not here. Stream 4 files clean.
- [x] Regression smokes (Dec 3, 2026 ~22:35 UTC): `smoke-form-chains.ts` **70 checks passed**;
  `smoke-seo-leadgen.ts` **184 checks passed**; `smoke-final-sweep.ts` **9 checks passed**.
- [x] `npm run build` (portal/) — **EXIT 0** (Dec 3, 2026 ~22:55 UTC, second run of this run).
  Compiles + type-checks, **220/220 static pages generated, zero errors in the log**. The 3
  Suspense export errors from the earlier run (`/letter-reader`, `/post-filing`, `/rfe`) are
  GONE — fixed in the tree by the owning builds, confirmed by this clean run. (The first
  build attempt this run, ~22:35 UTC, was killed by SIGTERM after ~109 s — a daemon restart,
  not a build failure; the re-run completed in ~185 s.)
- [ ] Static site: open `#forms` → bundle card shows 7 forms, I-130A free, I-693 free booking,
  I-864A $150, three combined bundles with TO BE CONFIRMED, tier buttons with meanings +
  badges, nothing pre-selected (MANUAL / live check, not done in this run)

## 7. Sources (USCIS verification, Dec 3, 2026)

- I-821 + I-765 concurrent: https://www.uscis.gov/humanitarian/temporary-protected-status
  ("submit Form I-765 at the time of filing Form I-821") and
  https://www.uscis.gov/forms/all-forms/filing-form-i-765-with-other-forms
  (categories (a)(12)/(c)(19) → I-821).
- I-821D + I-765 + I-765WS: https://www.uscis.gov/i-821d ("Individuals filing Form I-821D
  must also file Form I-765, Application for Employment Authorization, and Form I-765WS,
  Worksheet"; renewals processed, initials accepted but not processed per Fifth Circuit
  Jan 17, 2025 order).
- I-130 → NVC: https://www.nolo.com/legal-encyclopedia/what-happens-between-i-130-approval-consular-interview.html
  and https://citizenpath.com/consular-processing-green-card/ (approval → transfer to NVC →
  DS-260 + I-864 + civil docs in CEAC, $120 AOS + $325 IV, embassy interview).

## 8. Live-verification steps (for later — NOT done in this run)

1. Push this branch (manifest: `~/workspace/itfw-tier-bundle-push-manifest.txt`) and confirm
   the Vercel deploy for `immigration-niptei.vercel.app` succeeds.
2. Open the live portal `/portal` → Master Form & Service Bundle Catalog → click
   `I-821D+I-765`: the DACA bundle must appear with the I-765WS checklist item and
   "TO BE CONFIRMED" combined price.
3. Open live `/forms/I-821D+I-765`, `/forms/I-485`, `/forms/I-130+NVC`: tier-meaning section
   visible with both badges, completeness promise, Pay in 3, free-call number.
4. Open a live public storefront `/p/ernaj` → start an order → Step 2: each tier shows its
   meaning and badge; Basic for I-130 shows $299 (not $999).
5. Open the live public site `#forms` → Green Card Bundle card: 7 forms, I-130A free,
   I-693 free booking, I-864A $150, "More bundles" block with the three combined bundles and
   TO BE CONFIRMED combined prices; tier buttons show meanings + badges; nothing pre-selected.
6. Confirm no price changed: Stripe dashboard still shows 132 locked prices; bundle checkout
   still $999/$1,799/$2,799; combined bundles still have no Stripe price (quote only).
7. Open a live case in `/portal` → Bundle completion shows "N of M complete" per form +
   document, with fee-paid state; an incomplete case is NOT marked ready for filing.
8. After a paid checkout, the client receives the bundle selection email (bundle + forms +
   tier + fees + documents + next step + case reference + non-refundable line); an unpaid
   case receives no such email; the manual resend on an unpaid case answers honestly.
9. Migration 0054 (`bundle_completion_overrides`) applied live before the override form is
   used — until then the override POST answers that the table is not live yet.

## 9. The 16-bundle setup (founder Dec 3 ~3:58 PM + Dec 3 ~4:12 PM)

Catalog is now SIXTEEN bundles. Only the family bundle has a locked combined price
($999/$1,799/$2,799). Every other bundle shows per-form locked single-form tier prices
with "combined bundle price not set — needs founder decision" — no combined price was
invented anywhere. Each bundle shows its forms, marks optional vs required, shows the
tier meaning, and offers the single-form alternative ("or file just this form" with its
own tier prices from the locked 132).

| # | Bundle | Forms / stages |
|---|---|---|
| 1 | Family Adjustment (inside U.S.) | I-130 + I-130A (if spouse), I-485, I-864 (+ I-864A or joint sponsor; 08/24/26 edition mandatory), I-693 (sealed, upfront), I-765 optional (c)(9), I-131 optional |
| 2 | Consular Processing Family | Stage 1: I-130 + I-130A. Stage 2: NVC DS-260 + I-864 + civil/police certificates |
| 3 | Fiancé(e) K-1 & Marriage | Stage 1: I-129F. Stage 2: DS-160 + I-134. Stage 3: I-485 + I-864 + I-693 + I-765 + I-131 |
| 4 | Remove Conditions | I-751 (90-day window) + joint bonafide marriage evidence or waiver evidence |
| 5 | Citizenship | N-400 + I-912 (fee waiver at/below 150% FPG) or reduced fee + N-648 if needed; N-600 certificate |
| 6 | Green Card Renewal/Replacement | I-90 + I-912 if eligible |
| 7 | TPS | I-821 + I-765 (a)(12) or (c)(19) + I-131 optional + I-601 only if applicable |
| 8 | Humanitarian | I-589 asylum → I-765 (c)(8) after waiting period; I-918 + Supplement B + I-192 + I-765 (U visa); I-360 + I-485 + I-864W + I-765 + I-131 (VAWA) |
| 9 | DACA Renewal (current/prior recipients only) | I-821D + I-765 (c)(33) + I-765WS |
| 10 | Universal supporting (added to any bundle) | G-1450 or G-1650 (electronic payment — no paper checks/money orders), G-1145, G-639, AR-11 |
| 11 | Extend/Change Nonimmigrant Status | I-539 + I-539A (each co-applicant) + I-134 (if a host/sponsor covers expenses) + I-765 (OPT/CPT or eligible dependent work auth). I-539 is a priced form ($250/$375/$500) |
| 12 | Cuban Adjustment Act (CAA) | I-485 + I-693 + I-765 + I-131; generally exempt from I-864 (shown with a uscis.gov check note). High demand in Florida |
| 13 | Humanitarian Parole & Re-Parole | I-131 (04/22/26 edition — verified: published Nov 19, 2026; ONLY that edition from Dec 21, 2026; 01/20/25 accepted through Dec 20, 2026) + I-134 (required for initial parole) + I-765 once paroled |
| 14 | T Nonimmigrant Status | I-914 + Supplement A + I-765 (Bona Fide Determination EAD) + I-192 if needed. The 09/14/26 edition claim is UNVERIFIED — shown only as "verify the current edition at uscis.gov" |
| 15 | Inadmissibility Waivers | I-601A (provisional, inside the U.S.) + extreme hardship evidence; I-601 (general); I-212 (permission to reapply) |
| 16 | Employment-Based | I-140 + I-485 + I-485 Supplement J + I-693 + I-765 + I-131; I-129 + I-907 optional premium processing. I-140 / I-129 / I-907 are QUOTED, not priced — no locked price exists in the tree despite the paste calling I-140/I-129 "priced forms" (open item) |

Phase 0 verification (Dec 3, 2026): I-942 ELIMINATED — never listed anywhere (the N-400
reduced fee $380 is built into N-400 Part 10; the paste's bundle #5 listing I-942 was
wrong). I-864W discontinued (exemption requested ON Form I-485). TPS active countries:
El Salvador, Lebanon, Sudan, Ukraine ONLY — always shown with "check uscis.gov/TPS before
filing — designations change and litigation is ongoing." Oct 16, 2026 H.R. 1 fees verified
(Federal Register Oct 1, 2026, 91 FR 62540; in addition to regular fees, paid separately,
non-waivable): I-821 initial $520 + $30 biometrics; initial TPS I-765 H.R. 1 fee $570;
annual asylum fee $102→$105; parole $1,020→$1,050. Desk-sheet figures
(`USCIS_2026_Filing_Fee_and_Payment_Desk_Sheet.pdf`) were checked against the verified
fees above; unverified figures were NOT pasted in. The two uploaded trilingual checklist
PDFs were folded in, not rebuilt (I-751/I-129F/I-589; CAA/I-539/Parole). The lockbox
cover-letter template is an office cover-sheet file only — noted, not rebuilt (the tracker
already has the packet assembly order).

## 10. Cheatsheet panel, unlock rule, brand rule, checklists, spouse flag

**Panel:** `BundlesCheatsheet` in ALL FOUR professional back offices (preparer, law-student,
attorney, DOJ nonprofit), same 16 bundles, every form listed, every stage shown (Stage 1/2/3
for Consular and K-1; filing sequence for Family AOS; 90-day window for I-751; waiting
period for I-589 → I-765 (c)(8); optional vs required marks). Each bundle links to its
intake/checkout where one exists. The panel changes no prices and creates no cases —
reference view only. Six additions (a)–(f): (a) USCIS fee column, verified fees only
(I-485 $1,440 paper only; I-751 $750 paper only; N-400 $710 online / $760 paper / $380
reduced / $0 waiver; I-821 initial $520 + $30 biometrics; I-589 $100 + $105/yr; I-360 $0
VAWA/SIJS, $515 other; first TPS I-765 H.R. 1 fee $570 in addition to the regular fee;
I-130 TO BE CONFIRMED; everything else "Confirm at uscis.gov/fees"); (b) "Before you mail
— 4 gates" box (current edition + wet-ink + N-648 180-day check; fees + sponsor income math;
certified translations + sealed I-693 + front-and-back copies; red-flag sign-offs);
(c) online vs paper-only where verified (I-485/I-751 paper only; N-400 online or paper) +
Dec 1, 2026 lockbox change (11 forms incl. I-130, I-485, I-864, I-765, I-131, I-539; grace
period postmarked on/before Jan 4, 2027); (d) red-flags strip (credit freeze lift before
I-864/I-485; 90-day rule B-1/B-2/ESTA; no travel without Advance Parole; single 181+ day
trip presumes a break in continuous residence for N-400; never file G-28 as preparer);
(e) deadlines strip (I-751 90-day window; N-400 90-day early filing; AR-11 within 10 days;
TPS re-registration windows); (f) `proofToGather` line per bundle + Sponsor Qualifier
pointer for every I-864 case. RFE Policy Alert PA-2026-05 (Aug 5, 2026, effective
immediately: officers may deny without RFE/NOID when required initial evidence is missing;
12 weeks max RFE response; no extra 14 days for notices mailed outside the U.S.; any
response even partial = request for decision; challenged in court but in effect) is stated
as the reason the 4-gate check matters.

**Unlock rule (founder Dec 3 ~4:21 PM — REPLACES the earlier "locked forms = Attorney/DOJ
only" presentation for I-601/I-601A/I-212/I-589/complex RFE/NOID):** (1) DIY — ALWAYS
UNLOCKED: the client can always file their own forms, including waivers and asylum; DIY $25
shown with the warning banner and the attorney/DOJ option beside it; no lock on the client,
ever. (2) PREPARER HELP — UNLOCKED FOR CLERICAL HELP ONLY: typing from the client's own
information, translating, assembling; the preparer does NOT choose the form, does NOT advise
whether the client qualifies, does NOT write the legal argument (waivers: hardship statement;
asylum: legal claim); always "Attorney / DOJ recommended — Find Attorney / DOJ" + Review $99 /
Human Review $199 beside the preparer path; asylum gets the 1-year filing deadline warning.
Matches the Live App's existing rule (unlocked with warning banner). (3) G-28 — STAYS
ATTORNEY/DOJ ONLY, no exception: it is the Notice of Entry of Appearance as Attorney or
Accredited Representative; only a licensed attorney or DOJ-accredited representative can file
it; a preparer can never file one and a self-filing client does not file one at all; explained
in one line on the cheatsheet. Applied in the lib (`locked` = G-28 only, 1 row; 7 rows
`clericalOnly: true`) and the component (banner + explainer + boundary + DIY $99/$199 lines).
I-918 (U visa) and I-360 (VAWA) stay attorney/DOJ paths — outside the rule's list, recorded
here, not changed. The printable cheatsheet was corrected in parallel by the artifact builder
— the panel matches it.

**Optional-handoff rule (founder Dec 3 ~4:18 PM):** for every form a preparer is legally
allowed to prepare, the panel shows the preparer path AND "Hand off to an attorney / DOJ if
you prefer" — the handoff is the client's choice, never forced. The locked form (G-28) stays
attorney/DOJ only — that is the law, not a choice.

**Brand rule (founder Dec 3 ~4:15 PM — REPLACES the earlier "use NIPTEI" branding line):**
NO hard-coded brand anywhere on the cheatsheet — not NIPTEI, not NCOGDINC, nothing. Grep of
bundle setup + cheatsheet files for `NCOGDINC` (any case) = **0 occurrences**. The panel
shows the VIEWING professional's own brand + phone from their profile
(`professional_profiles.display_name` / `company_name`, `public_phone`); fallback brand
"Your practice", fallback phone "your preparer". OPEN: the four dashboards pass no props yet
(none loads the signed-in professional's profile row today), so the neutral fallback shows
until the profile wiring lands.

**Full document checklists (founder Dec 3 ~4:18 PM):** all 16 bundles carry `documents: string[]`
in the cheatsheet data (folded in from the two uploaded trilingual PDFs + existing
`formChecklists.ts` templates + in-tree bundle checklists; hard filter: every item traces to
an official USCIS requirement or those files; unverified items are open items, never
published). The panel renders the full checklist in full mode; every bundle link reads
"{hrefLabel} — forms + full document checklist →".

**Spouse medical/disability flag (founder Dec 3 ~4:18 PM):** intake question — "Is your spouse
— or the person you are filing for — in medical care or living with a disability?" Guided
intake asks it (trilingual, Yes/No, answer saved to localStorage) and shows the up-front copy
when YES: ALL medical records for the condition AND a doctor's letter listing the condition,
the diagnosis, the treatment, and how it affects daily life. Those two items are ADDED to
that case's document checklist automatically (`spouseMedicalFlag.ts` → `insertChecklistRows`
`extraItems` → inbox_items + packet_audit_items). N-648 link + 180-day clock when the flag
relates to the citizenship exam (only a U.S.-licensed M.D., D.O., or clinical psychologist
may sign; condition lasted/will last ≥12 months; doctor must sign ≤180 days before N-400
filed; no USCIS fee; filed WITH N-400). Hardship waivers stay attorney/DOJ only — the
preparer gathers the records, the attorney handles the waiver. No medical advice, no
diagnosis, no eligibility decision by the system. ES/HT copy is agent-drafted, UNREVIEWED —
pending native-speaker review. POPUP FOLLOW-UP (not built here — popup coordinator owns the
popup question): the popup flow must ask the same question and pass `spouseMedicalFlag: true`
into `createIntakeOrder` (the shared lib already accepts the field; the confirm route already
passes it through). Exact design: same question + same up-front copy (EN/ES/HT) shown in the
popup before payment; the flag rides the existing popup-onboarding POST body; no second
intake system.

## 11. Addition A — Bundle Completion Check; Addition B — Bundle Selection Email

**Addition A — Bundle Completion Check (founder Dec 3 ~4:27 PM):** when a client selects a
bundle (popup onboarding, guided intake, or an existing case), the system uses the cheatsheet
as the LIVE completion checklist for that bundle. `src/lib/bundleCompletion.ts`:
`matchBundleForCase` (best-overlap bundle for a case's forms) + `bundleCompletion` (per-form
+ per-document states from the REAL `packet_audit_items` rows — intake/schema filled,
signed, documents in vault — plus fee-paid from the case's invoices). Each item shows
complete / in progress / missing, with an overall bundle state ("N of M complete"). The case
is NOT marked ready for filing until every item is complete. A preparer may override with a
recorded note + reason, never silently: table `bundle_completion_overrides` (migration 0054,
NOT yet applied live) + API `GET/POST/PATCH /api/cases/[id]/bundle-completion-override`
(Bearer-verified; assigned preparer/admin only for write; reason required; revocable; client
can read, never write). Wired to the REAL packet audit — NOT the example-only
`/portal/packet-audit` page (it computes from `EXAMPLE_AUDIT_ITEMS`). Shown in: the client
portal case view + the preparer's dashboard for the open case (both via `RealCasesSection`
in `/portal`, which serves both roles) and the cheatsheet panel (`completionByBundle` prop —
"N of M complete" + ready badge per bundle). The "proof to gather" lines are the document
checklist items. Role rules still apply (unlock rule). OPEN FOLLOW-UPS: (1) the four
dashboard mounts pass no case yet — their case lists live in child components or are not
loaded on those pages — so the panel there still shows the reference view until the open case
is threaded through; (2) the popup-onboarding selection point is the popup coordinator's —
hook: `matchBundleForCase` on the popup's selected forms + the same `BundleCompletionCheck`
component on the case view once the case exists; do NOT edit popup files here.

**Addition B — Bundle Selection Email (founder Dec 3 ~4:29 PM, PAID-ONLY correction ~4:31 PM):**
the system emails the client a written record of what they selected + what will be filed, so
they are never lost. **PAID-ONLY (overrides the ~4:29 PM triggers):** the email goes ONLY
after payment confirmed, NEVER before; unpaid visitors get NO filing-information email.
Triggers: (1) popup onboarding after payment; (2) guided intake ONLY after the
invoice/checkout is PAID, never at case creation; (3) manual "email this selection" / resend
ONLY for paid cases (unpaid → no email, honest message explaining it sends after payment).
Wired: `src/lib/bundleSelectionEmail.ts` (`buildBundleSelectionEmail` EN/ES/HT + 
`sendBundleSelectionEmail` — reads case + client + PAID invoices, gates on paid, idempotent
via a stored-copy marker) + webhook `checkout.session.completed` paid branch (best-effort,
never fails the webhook) + manual resend route `POST /api/cases/[id]/bundle-selection-email`
(client / assigned preparer / admin; unpaid → 402). Content: bundle + each form with its
plain-language name + tier; what will be filed (forms in filing order/stages); our fee +
USCIS fee separately, USCIS fee labelled ESTIMATE; documents to gather (proof-to-gather
checklist); what happens next; case reference; office (772) 971-6129. Never SSN/A-Number/
passport; no money in the subject. Follows the scanner-email standard
(`email-consistency-audit-2026-12-03.md` §6: greeting, ESTIMATE label, uscis.gov/fees line,
attorney/DOJ option, "Next step", footer with phone). Sent via SES from
`updates@niptei.com`. A copy is stored with the case (messages + message_sends) so the
office holds the exact same record. Email failure never blocks the case.
**NON-REFUNDABLE (founder decision Dec 3 ~4:31 PM):** "Our service fee is non-refundable"
— shown at the payment step BEFORE payment and restated in the email. This OVERRIDES the
Nov 19 refund-percentage proposal (proposal-only, configurable + draft-labelled). The refund
policy / installment contract still needs attorney review — NO draft label was removed.
Shown now on the guided-intake confirm screen (last screen before the payment link).
FOLLOW-UP: the Stripe hosted payment step itself — add
`custom_text: { submit: { message: "Our service fee is non-refundable." } }` to both
`stripe.checkout.sessions.create` calls in `checkoutSession.ts` (lines 421, 459). NOT edited
here because that file IS in the popup push manifest (collision risk). Popup payment-step
copy is likewise the popup coordinator's.

## 12. Founder-confirmation checklist (Dec 3 ~4:23 PM) — coverage

1. The 16 bundles (1–10 + 11–16), each with forms, stages, options — §9. DONE (built + verified).
2. Cheatsheet panel in ALL FOUR back offices, role-aware, six additions + PA-2026-05 — §10. DONE
   (built + verified; the four mounts are compact reference views).
3. Complete document checklists for all 16 bundles, linked from the panel — §10. DONE.
4. Unlock rule in report AND panel, matching the printable cheatsheet — §10. DONE.
5. Spouse medical/disability flag (question, EN/ES/HT copy, checklist auto-add, N-648 link;
   popup wiring as follow-up) — §10. DONE (guided intake; popup = follow-up design).
6. Optional-handoff rule — §10. DONE.
7. Brand rule (0 NCOGDINC; profile-driven brand + phone; "Your practice" fallback) — §10. DONE.
- Addition A (completion check) — §11. DONE (lib + component + RealCasesSection mount +
  override route + migration 0054; dashboard-panel threading + popup hook = follow-ups).
- Addition B (selection email, paid-only + non-refundable) — §11. DONE (lib + webhook paid
  branch + manual resend route + intake notice; Stripe hosted-step copy = follow-up).

Open items carried forward (NOT facts): combined prep prices (founder to set); I-130 USCIS fee
$675 mismatch (static flat vs portal TO BE CONFIRMED); I-765 / I-821D USCIS fees TO BE
CONFIRMED; I-140/I-129 "priced forms" claim vs no locked price in tree; dashboard profile
wiring for brand/phone (fallback "Your practice" until then); combined-bundle checkout does
not exist (no Stripe price; quote only); N-648 Doctor Prep Packet price + NVC price need
founder decisions; ES/HT spouse-flag + selection-email copy pending native-speaker review;
migration 0054 not yet applied live; Stripe `custom_text` non-refundable notice not yet added;
dashboard-panel completion threading not yet done; popup spouse-flag question + popup
completion hook not yet done (popup coordinator).
