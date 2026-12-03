# Founder Routing — USCIS Scanner + N-648 Build Report (Dec 3, 2026)

Phase 0 verification + Phase 1 scanner + N-648/oath-waiver pieces + FPG
extension + packet-audit N-648 clock + cover-letter lockbox notes.
Built locally only. **NOT pushed, NOT deployed, NO Supabase writes, NO
`npm run build`** (the coordinator runs the one final build).

## Files changed

### New
- `portal/src/lib/scanner.ts` — pure scanner logic: fee-tier estimate
  (verified figures only), earliest-filing-date math (5-year + 3-year
  marriage trap), risk flags, ESTIMATE labelling, attorney option,
  result-email text builder.
- `portal/src/lib/n648.ts` — N-648 Doctor Guide data (who may/may not
  sign, what the doctor must document, 180-day clock), oath-waiver check,
  N-400 Part 3 accommodation builder.
- `portal/src/components/scanner/Scanner.tsx` — public scanner UI (6
  questions + optional date fields, result panel, N-648 guide unlock,
  lead capture posting to /api/leads with providerSlug `ernaj`,
  email-me-this-result button).
- `portal/src/app/scanner/page.tsx` — public route `/scanner`.
- `portal/src/app/api/scanner/email-result/route.ts` — POST: recomputes
  the result server-side from the answers, sends it via SES to the
  address given. Rate-limited; 501 when SES is not configured.
- `portal/scripts/smoke-founder-routing-uscis.ts` — 57 checks, all passing.
- `portal/docs/uscis-phase0-verification-2026-12-03.md` — Phase 0 report.
- `portal/docs/founder-routing-uscis-scanner-2026-12-03.md` — this report.

### Edited
- `portal/src/lib/formChecklists.ts` — added `FPG_2026` (100% / 125% /
  150% / 400%, HH1–8 + per-extra, all three regions) + `fpgThreshold()`.
  The locked `SPONSOR_125_2026` table is untouched; the 125% column
  reuses its exact HH2–8 values. Also updated the N-400 gov-fee note
  from "UNVERIFIED — TO BE CONFIRMED" to VERIFIED Dec 3, 2026
  ($710/$760/$380/$0, uscis.gov/n-400) — amountCents stays null because
  the fee varies by filing method.
- `portal/src/lib/audit.ts` — added `n648_clock` rule + `makeN648ClockAuditItem()`
  (warning non-blocking, red/expired blocking fail). `computePacketReadiness`
  itself is unchanged. No other audit gate added.
- `portal/src/lib/coverLetters.ts` — added verified N-400 lockbox routing
  (`n400LockboxForState`, `coverLetterLockboxNote`) and an optional
  `mailingState` on `renderCoverLetter`. I-130+I-485 concurrent filings
  get the `[VERIFY BEFORE MAILING]` placeholder, never a guessed address.
- `portal/src/lib/seo.ts` — added `/scanner` to `PUBLIC_PAGE_META` and
  `PUBLIC_SITEMAP_PATHS` only.

### NOT touched (per task constraints)
Leads route, `freeTools.ts`, `SmartIntakeCalculator.tsx`,
`intakeCalculator.ts`, confirm-intake-order, bookings, quote-requests,
my-cases, caseReadiness, admin/verifications, `webhookRecords.ts`,
`paywall.ts`, invoices, BillingPipeline, stripeConnect, index.html,
`stripePrices.ts` (LOCKED_STRIPE_PRICE_COUNT still 132 — verified by
`grep`, file untouched). No chatbot built. No portal move.

## Verification results

- `npx tsc --noEmit` — **exit 0, no errors**. (One error in my own
  `scanner.ts` was fixed during the build. An earlier tsc run also showed
  3 errors in `src/app/api/auth/change-password/route.ts` — that file
  belongs to the parallel password-change stream, not this build; by the
  final run those errors were gone, apparently fixed by that stream.
  I did not touch the file.)
- `npx -y tsx scripts/smoke-founder-routing-uscis.ts` — **all 57 checks
  passed** (fake data only; no network, no Supabase, no email sent).
  Covers: fee tiers ($0/$380/$710/$760, no pasted prices), early-filing
  math incl. the 3-year trap, all four risk flags + attorney routing,
  ESTIMATE labelling + attorney option, N-648 clock at 100/155/170/200
  days + audit mapping, FPG figures vs the verification report, and
  lockbox routing (FL → Elgin; concurrent → placeholder).

## Phase 0 verdicts (full detail in the verification report)

1. N-400 fees $710/$760/$380/$0, I-942 gone, Part 10 — VERIFIED.
2. I-693 no-expiry — CORRECTED: valid only while that I-485 is pending
   (June 11, 2025 change).
3. DHS June 2026 fee rule — VERIFIED as a real proposal (NPRM June 23,
   2026; N-400 → $1,330/$1,280, reduced fee + waivers ended); not final.
4. Lockbox — CORRECTED: N-400 has FOUR lockboxes; Florida → Elgin.
   I-130+I-485 addresses UNVERIFIED → placeholder only.
5. Credit freeze — VERIFIED, narrowed to the sponsor's freeze on the
   08/24/26 I-864.
6. 90-day entry rule — CORRECTED: State Dept consular guidance, rebuttable
   presumption, USCIS not bound.
7. N-648 — VERIFIED (M.D./D.O./Clinical Psychologist; ≥12 months;
   ≤180 days; $0; with N-400; Part 3 accommodations); oath waiver
   CORRECTED (guardian/surrogate/designated representative, incl.
   U.S.-citizen spouse/parent/adult son-daughter/adult brother-sister as
   primary custodial caregiver).
8. Age exemptions 50/20, 55/15, 65/20 + 1-of-3 reading/writing — VERIFIED.
9. 90-day early filing + 3-year marriage trap — VERIFIED.
10. Continuous residence 181+ days — VERIFIED (rebuttable presumption).
11. Selective Service 31/29 + Status Information Letter — VERIFIED
    (not asked in the scanner; recorded for intake).
12. 2026 FPG 100%/150%/400% + Alaska/Hawaii — VERIFIED (all cells match;
    the USCIS page's first table is a stale prior-year table — not used).

## Design decisions worth knowing

- **N-648 clock thresholds.** The task says "165-day warning, 150-day
  red alert" and the paste's Gate 1 uses 165 days elapsed as the audit
  cutoff. Implemented as elapsed days since the doctor signed: ≤150 ok,
  151–165 warning, >165 red/blocking, >180 expired. Documented in
  `src/lib/n648.ts` and mirrored in the audit item and the smoke test,
  so all three agree. If the founder meant the numbers the other way
  round, it is a one-line change in `n648ClockStatus`.
- **Scanner lead attribution.** The lead posts to `/api/leads` with
  `providerSlug: "ernaj"` and `toolUsed: null`, `arrivalChannel: "other"`.
  Reason: `validateLeadCapture` rejects any `toolUsed` outside the five
  free-tool ids, and that list mirrors `freeTools.ts` (which I was told
  not to edit, and which has its own smoke asserting the two lists are
  identical). To attribute scanner leads as `tool_used: "scanner"`, the
  owner of those two files needs to add the id to both lists.
- **Scanner is NOT in the free-tools hub.** `freeTools.ts` was not to be
  edited, so the hub still lists five tools. `/scanner` links back to
  `/free-tools` and is in the sitemap + SEO meta. Adding it to the hub
  needs a `freeTools.ts` edit by its owner.
- **48-hour reminder NOT built.** The instant result email is live
  (SES, recomputed server-side). The 48h reminder needs a small
  scheduled job — flagged as a follow-up, not built here.
- **Advance Parole trap NOT surfaced.** The paste's version is broadly
  right, but the Aug 13, 2026 BIA decision (Matter of Delcarmen-Lara)
  changed the consequences of travelling even with advance parole. It
  needs its own verification pass before any UI mentions it.
- **Selective Service NOT asked in the scanner.** It was not one of the
  6 scanner questions; the verified fact is recorded in the Phase 0
  report for the intake flow.

## What still needs the founder

1. **Push/deploy decision** — coordinator's call; this build is local-only.
2. **N-648 Doctor Prep Packet price** — the guide is built, but the
   paid add-on service has no founder-set price, so no price is shown.
3. **48-hour reminder job** — needs a scheduled-job decision (SES email;
   SMS only if a BYO SMS path exists).
4. **Scanner hub listing + `tool_used: "scanner"` attribution** — needs
   the `freeTools.ts` / `leadScoring.ts` owner to add the id to both lists.
5. **I-130+I-485 lockbox addresses** — need the official family-based
   chart confirmed before the placeholder can be replaced.
6. **Live check** — `/scanner` has never been visited in a browser and
   the SES email has never been sent for real (SES config was not
   exercised here; the route returns an honest 501 when unconfigured).
