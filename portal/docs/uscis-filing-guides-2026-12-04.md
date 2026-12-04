# USCIS Filing Guides + Consular Journey — Dec 4, 2026

Founder: "leave it in your hands, surprise me, do not leave anything out"
(Dec 4 ~6:44 AM), scope-expanded Dec 4 ~6:47 AM to ALL forms in the
platform's catalog. This is the build report.

## What was built

### Workstream A — USCIS filing guides (all forms)

**Pattern (the model, for future bundles):**

```
USCIS source page (uscis.gov/<form>) and the form's Filing
Instructions Tool where one exists
  -> plain-English questions (the questions the form's instructions
     actually ask, plus the branching the tool uses)
  -> src/lib/uscisFilingGuides.ts registry
  -> the Filing Guide tool (/free-tools/filing-guide/[form])
  -> the Dynamic Intake Engine (I-589 first — the USCIS-tool section
     is now in the I-589 schema; other forms follow the same pattern)
```

**Files:**

- `portal/src/lib/uscisFilingGuides.ts` — the registry. Every one of
  the 105 catalog codes has an entry (`USCIS_FILING_GUIDES`), with
  `getFilingGuide()` and `guideCoverage()` helpers.
- `portal/src/components/filing-guides/FilingGuideTool.tsx` — the
  generic tool. Renders any guide: questions as a checklist, the
  where-to-file box, the unlock note, warnings, the verified fee note,
  the USCIS link. Answers stay in local component state only — not
  saved, not sent anywhere.
- `portal/src/app/free-tools/filing-guide/page.tsx` — index, grouped
  by status with counts.
- `portal/src/app/free-tools/filing-guide/[form]/page.tsx` — one page
  per form (`generateStaticParams` from all 105 codes).
- `portal/src/lib/freeTools.ts` — the filing guide is now the 6th free
  tool; `portal/src/app/free-tools/page.tsx` says "Six free tools".
- `portal/src/lib/dynamicIntakeSchemas.ts` — new `i589-uscis-tool`
  section in the I-589 schema (proceedings, UAC, Ms. L. class,
  final-action, Nunc Pro Tunc, state → Dallas/Chicago lockbox,
  filed-before, plus the where-to-file routing note).
- `portal/scripts/smoke-uscis-filing-guides.ts` — 422 checks.

**Coverage (exact — nothing silently dropped):**

| Status | Count | Meaning |
|---|---|---|
| Full | 27 | Verified against the form's uscis.gov page on Dec 4, 2026 |
| Partial | 3 | USCIS page could not be loaded (access blocked); built from the platform's verified facts only |
| Pending | 75 | No questions yet — named on the index with a uscis.gov link |
| **Total** | **105** | **Every catalog code** |

Full guides (27): I-589, I-130, I-485, I-765, I-131, N-400, I-90,
I-751, I-821, I-864, I-539, I-601A, I-601, I-212, I-360, I-914, I-821D,
N-600, I-912, AR-11, I-140, I-129, I-864A, I-693, I-134, I-192, N-648.

Partial guides (3): **I-129F, I-918, I-130A** — each fetch returned
HTTP 403 (access denied). Per the brief they were NOT retried. Each
partial guide says so on the page and tells the client to verify the
edition date and filing address at uscis.gov before filing.

Pending guides (75) — the named follow-up. The full list is on the
filing-guides index and in `guideCoverage()`; the largest groups are
the G-forms (G-28, G-28I, G-639, G-325A/R, G-1145, G-1450, G-1650,
G-1651, G-1055, G-845, G-884, G-1041/A, G-1256, G-1566), investor
forms (I-526, I-526E, I-829, I-956 series, I-941, I-945), appeals and
motions (I-290B, I-824, EOIR-29, N-336), family/adoption (I-600/A,
I-800/A, I-730, I-817, I-929, I-864EZ, I-864P, I-865, I-864W, I-539A,
I-134A), and the rest (I-102, N-565, I-907, I-129CW, I-129CWR, I-129S,
I-131A, I-191, I-193, I-356, I-361, I-363, I-407, I-508, I-566, I-602,
I-612, I-687, I-690, I-694, I-698, I-765V, I-765WS, I-854, I-881, I-905,
I-910, N-300, N-426, N-470, N-600K, N-644, I-9, I-140G, I-912P).
DS-260 and DS-160 are Department of State forms, not USCIS forms, and
are not in the catalog — they are covered in the Consular Journey.

**Unlock rule, per form type:** standard (DIY always, preparer
clerical-only, attorney/DOJ recommended) on every guide; the red-flag
warning on I-589, I-601, I-601A, I-212, I-918, I-914, I-360, I-192;
the 1-year asylum deadline warning on I-589; G-28 attorney/DOJ only
on the pending G-28/G-28I entries.

**Where-to-file:** destination only (lockbox / service center / online
account / "filed with Form X") plus the uscis.gov link. NO street
address and NO P.O. Box is written anywhere in the registry — the
smoke asserts this on the rendered guide data. USCIS government fees
are stated ONLY where verified Dec 4, 2026 (I-589 $100 + $105/yr;
N-400 $760/$710/$380/$0; I-90 $415–$465; I-751 $750; I-821 $520+$30;
I-821D $85; I-360 $0 VAWA/SIJ, $515 other; N-648 $0). Everywhere else
the guide says to confirm the fee on the USCIS Fee Schedule.

**Language:** English first. Spanish and Haitian Creole where the
platform has locked translations; other languages show English with a
"translation in progress" note — no translation is ever made up.

### Corrections found while verifying (Dec 4, 2026)

1. **I-914 edition VERIFIED.** The platform previously showed the
   09/14/26 edition as unverified. USCIS now states it plainly: only
   the 09/14/26 edition is accepted from Nov 27, 2026 (the 01/20/25
   edition was also accepted until then). The guide states it.
2. **I-485 and I-751 are online OR by mail — NOT paper-only.** USCIS
   accepts both forms online or by mail. This conflicts with the
   platform's "paper-only" label for these two forms, which the Filing
   Companion (pushed Dec 4 ~6:57 AM, commit 2bdb0761) also carries
   ("I-485/I-751 paper-only" from locked cheatsheet data). The guides
   state online-or-mail with the USCIS link, and say so on the page.
   **Follow-up needed:** reconcile the cheatsheet label and the Filing
   Companion's filing-method data with USCIS — this build did not
   touch those files (collision guard).
3. **I-360 filing location changed Dec 1, 2026.** Mail goes to the
   Direct Filing Addresses for Form I-360 page; forms postmarked on or
   before Jan 4, 2027 to a prior address are still accepted. The guide
   states this.
4. **I-129 $100,000 H-1B payment requirement vacated** (court order
   June 8, 2026, State of California v. Mullin). The guide states the
   vacatur and that DHS says it still plans to collect if the order is
   lifted.

### Workstream B — Consular Journey in the client dashboard

**Files:**

- `portal/src/lib/consularJourney.ts` — builds one case's journey
  from its OWN stored data (forms, status, interview date, entry
  date, immigrant-fee flag, missing items). Reuses `nvc.ts`
  (CEAC steps, $120 AOS + $325 IV, CEAC login, K-1 steps),
  `caseTracking.ts` (NVC page, embassy directory, NVC public contact,
  CEAC password rule), and `lifecycle.ts` (Stage 5B, Stage 6).
- `portal/src/components/consular-journey/ConsularJourney.tsx` —
  the per-case view: current step, "Needed from you now", what is
  next, the 7 steps, interview section, green-card section, CEAC
  section with the password rule and the official links.
- `portal/src/app/portal/consular-journey/page.tsx` — loads the
  client's own cases from GET /api/my-cases, keeps consular-track
  cases, renders the journey for the selected case. No case → the
  honest empty state. Interview date, entry date, and the $235 fee
  flag are not returned by /api/my-cases, so they are honestly "not
  on file" on this page until the portal's case view supplies them.
- `portal/src/app/client-dashboard/page.tsx` — a "Your consular
  journey — NVC to green card" link card after the Journey Map.

**The 7 steps (immigrant-visa track):** USCIS approves → NVC fees
on CEAC ($120 + $325) → DS-260 on CEAC → I-864 + civil documents on
CEAC → Documentarily Qualified, NVC schedules the interview →
embassy interview → travel, entry, green card ($235 USCIS Immigrant
Fee before flying; sealed packet in carry-on, unopened; green card +
SSN mailed 30–90 days after entry — the only timing anywhere).

**K-1 track (I-129F):** USCIS approves → NVC case created → NVC
forwards to the embassy → DS-160 + I-134 (NOT DS-260 / I-864) →
panel-physician medical exam → interview → enter, marry within 90
days, then file Form I-485.

**Honesty rules kept:** NVC schedules the interview — we do not and
cannot move the date. NEVER ask for, store, or transmit a CEAC
password (the client logs in to CEAC themself; the rule is shown on
every render). No invented embassy address, fee, or processing time —
embassy contact details come from the State Department directory
linked on the page. A step is "done" only when the case is provably
past it; otherwise "not_recorded". The interview date is shown only
when stored from the client's own letter.

## Verification

- `npx tsc --noEmit`: **0 errors**.
- Production build: **0 errors** — all 105 filing-guide pages
  prerendered (`.next/server/app/free-tools/filing-guide/*.html` =
  105), consular-journey page built.
- New smoke `scripts/smoke-uscis-filing-guides.ts`: **422/422** —
  coverage 27/3/75/105; no addresses in guide data; no CEAC password
  asked/stored; I-589 schema section present; DQ case lands on step 5;
  K-1 track correct; no dates promised; I-914 edition and the
  I-485/I-751 online-or-mail corrections asserted; filing guide listed
  as a free tool.
- Regressions (all pass): case-tracking 42/42, founder-routing-static
  14/14, master-homepage-static 21/21, sponsor-qualifier-static 30/30,
  case-status-inline 53/53, dashboard-honesty 47/47 (207 checks).

## What was NOT done (named follow-ups)

1. **75 pending guides** — listed above and on the index. Each needs
   its uscis.gov page fetched and verified to the same standard.
2. **I-129F / I-918 / I-130A partial → full** — re-fetch their USCIS
   pages when access works again (both returned 403 on Dec 4, 2026;
   not retried per the brief).
3. **Paper-only label conflict** — reconcile the cheatsheet + Filing
   Companion "I-485/I-751 paper-only" labels with USCIS (online or
   mail). Owned by the cheatsheet/Filing Companion workstreams, not
   this build.
4. **Signed-in live spot-check** of the filing-guide pages and the
   consular-journey page — needs the founder (code relay for dummy
   sign-in). The signed-out live check (pages load, no errors) is owed
   after the push, via the parent's browser route.
5. **Vercel Ready check** on the new HEAD — owed to the parent
   (subagent cannot use the browser).

## Collision guards honored

Did NOT touch: /buy or any purchase route, static-site/index.html,
case-status/route.ts, RealCasesSection.tsx, PreparerDashboard.tsx,
CaseStatusInlineChecker.tsx, nvc.ts, SmartIntakeCalculator.tsx,
intake/page.tsx, confirm-intake-order/route.ts, or any Filing
Companion file. The I-589 schema addition is in
dynamicIntakeSchemas.ts (allowed by the brief); the
client-dashboard mount is a new section in a file no other running
build owns; the free-tools hub edit adds one entry to FREE_TOOLS.
