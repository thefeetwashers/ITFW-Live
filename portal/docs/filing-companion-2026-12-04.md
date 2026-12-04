# Online Filing Companion (Dec 4, 2026)

Founder request (Dec 4 ~6:28–6:38 AM): "since we have to wait until May, can we add
this Case Status Online ... inside the dashboard" — then the bigger ask: make us the
mold for immigration, and link with myaccount.uscis.gov so all forms can be completed
online inside our system. Founder tapped "Yes, build the Filing Companion" Dec 4
~6:38 AM.

## The honest premise (do not soften it)

USCIS does NOT let any outside software file into myaccount.uscis.gov. There is no
link, no API, no filing integration for third parties, and no platform — ours or
anyone's — can file into USCIS from its own system. Filing happens only inside the
applicant's own myUSCIS account, or on paper to a lockbox. The ONLY USCIS integration
that exists is the case-status API (sandbox now, production via the May 2027 demo).

The Filing Companion is therefore a GUIDED WALKTHROUGH, not a filing integration:
our platform prepares everything (the forms, the answers, the documents), then walks
the client through filing in THEIR OWN myUSCIS account, step by step, with the exact
answers and the exact documents in order. The client signs into their own myUSCIS
account themselves, in their own browser. The companion NEVER asks for, stores, or
transmits a myUSCIS password or any USCIS account credential, and NEVER claims we
file into USCIS or submit anything to USCIS. The only contact with USCIS is a plain
link to myaccount.uscis.gov, opened by the client in a new tab.

## What was built (NEW files only — no existing file was edited)

- `portal/src/lib/filingCompanion.ts` (NEW) — pure lib, no I/O:
  - Filing method per form, derived ONLY from the locked cheatsheet data
    (`filing` on each bundle form entry): I-485 and I-751 are paper-only;
    N-400 is online or paper; every other form is "unverified" and the
    companion says so plainly ("We have not verified whether this form can
    be filed online... check at uscis.gov"). Conflicting locked data fails
    closed to unverified.
  - The per-form walkthrough steps. Online (7 steps): sign into your own
    myUSCIS account → open the form by number → copy your prepared answers
    → upload your vault documents → pay the government fee (locked fee line
    + "confirm at uscis.gov/fees") → the four Before-You-Mail gates → after
    you submit (save the receipt number, enter it in Case Status Online).
    Paper (6 steps): print the packet → sign your own form in ink →
    assemble in order (cover letter, signed form, evidence, G-1450/G-1650
    fee — never a paper check) → mail to the lockbox (the [VERIFY BEFORE
    MAILING] placeholder unless a verified address applies) → keep copies →
    after you mail. Unverified (5 steps): the verify-at-uscis.gov warning
    first, then answers, documents, fee, after.
  - G-28 is attorney/DOJ only — no steps, no walkthrough, the note only.
    G-1450 / G-1650 (payment methods) and I-942 (no longer exists) are
    skipped with a reason, never a walkthrough.
  - Prepared answers: labelled in plain English from the Dynamic Intake
    Engine schemas (15 forms); forbidden keys (SSN, A-Number, passport,
    green card) are dropped; dates of birth and identifier-like values are
    masked ("Hidden — copy it from your own records").
  - Role gate: admin/founder (every case), the case's own client, or the
    assigned provider. A family helper is NOT allowed (the companion shows
    the client's own prepared answers); a law student is not the assigned
    professional — their supervisor sees it.
  - Honesty copy in plain English, always shown: the intro, the myUSCIS
    honesty line, the no-filing claim, the no-advice line. The companion
    never chooses a form, never advises on qualification, never writes a
    legal argument.
  - Language: the walkthrough is written in English. Translations do not
    exist for this new feature, so any other language shows the English
    text with TRANSLATION_PENDING_NOTE — never an invented translation.
    ES/HT translation (native-speaker reviewed) is a follow-up, exactly
    like the qualifier and the checker.
- `portal/src/app/api/filing-companion/route.ts` (NEW) — GET
  `?caseId=<id>`. Bearer (resolveDiyCaller); missing case and
  non-participant both get 404 "Case not found"; no Immigration account
  → 403; Supabase unconfigured → 501. Reads the case row, the forms
  (cases.forms, falling back to the latest service order's ordered_forms
  — the generate-packet pattern), questionnaire_responses (filtered +
  masked in the lib), documents (file name + review status only — never
  a storage path or signed URL), and the case's bundle (proof-to-gather
  + full document list from the locked cheatsheet). No DOB / A-Number /
  SSN / passport number is read, logged, or returned anywhere.
- `portal/src/components/filing-companion/FilingCompanionPanel.tsx`
  (NEW) — one form's walkthrough with a per-step tick-off (browser
  localStorage only, per case + form — a checklist for the client, never
  a filing record, never sent anywhere). No credential field exists
  anywhere in it; the myUSCIS link is a plain anchor, new tab.
- `portal/src/app/portal/filing-companion/page.tsx` (NEW) —
  /portal/filing-companion?caseId=<id>. Client page (Suspense wrapper,
  the /book pattern): session token → the API; signed-out / error /
  honest empty states; never example content for a caseId the session
  cannot see. Language selector (7 codes, RTL for Arabic); the honesty
  banner on top, always; the already-filed banner when the case status
  is frozen ("use this walkthrough for your records only — do not file
  these forms again"); the bundle proof line; the vault documents;
  one panel per form; skipped codes listed with their reason.
- `portal/scripts/smoke-filing-companion.ts` (NEW) — 12/12 (see below).

## Reused, not duplicated

- Dynamic Intake Engine schemas (question labels) + questionnaire_responses
  (the prepared answers) + the vault `documents` rows + the cover-letter
  lockbox note (`coverLetterLockboxNote`, N-400 verified addresses;
  everything else the [VERIFY BEFORE MAILING] placeholder) + the
  Before-You-Mail gates + the locked government fee lines + the locked
  Stripe price map (still 132).
- The case-status route and the case-status save flow are NOT touched
  and NOT duplicated: the companion's "after you submit" step points
  the client at Case Status Online in the dashboard.

## Verification

- tsc 0.
- Production build 0 (in the mirror at a93ac3df — rebased from 63f628cb
  after the case-status-inline push landed; the new page
  /portal/filing-companion and the new route /api/filing-companion
  both compile into the build output).
- smoke-filing-companion 12/12: filing method from the locked facts
  (I-485/I-751 paper, N-400 online-or-paper, rest unverified); locked
  label + fee line; online walkthrough (myUSCIS sign-in first, no
  filing claim, 4 gates); paper walkthrough (lockbox placeholder,
  G-1450/G-1650, no paper check, no myUSCIS link); unverified
  walkthrough (verify-at-uscis.gov warning first); G-28 attorney-only
  + skipped codes; role gate; answer filtering + masking; honesty
  copy; source checks (no password input, no USCIS host fetch, plain
  myUSCIS anchor only); route fails closed (no caseId → 400,
  unconfigured Supabase → 501); locked prices still 132.
- Regressions (same mirror, base a93ac3df): case-status-inline 53/53,
  fee-calculator-account-purchase 112/112, storefront-checkout-v2
  48/48, founder-routing-static 14/14, master-homepage-static 21/21,
  sponsor-qualifier-static 30/30, tier-bundle 57/57, dashboard-honesty
  47/47, founder-routing-payments 46/46, security-auth-fixes 51/51.

## Mount — FOLLOW-UP (do not edit these files in this push)

The companion page exists at /portal/filing-companion?caseId=<id>, but
nothing links to it from a case yet. The natural mount points are owned
by the inline case-status coordinator (commit a93ac3df), which landed
while this build was in flight:

- `portal/src/components/portal/RealCasesSection.tsx` — add, on each
  case card, a link "Filing Companion →" to
  `/portal/filing-companion?caseId=<case id>` (via appPath).
- `portal/src/components/preparer/PreparerDashboard.tsx` — add the same
  link for the open assigned case on the Command Center tab.

Both files now carry the inline checker's mounts from a93ac3df; the
link is a two-line addition each, to be done as a small follow-up push
on top of that head — never by overwriting those files from a stale
base.

## Live verification — OWED

- The companion page for a real case, signed in as the client and as
  the assigned professional (the page renders, the walkthrough matches
  the case, the myUSCIS link opens myaccount.uscis.gov in a new tab,
  no credential is ever asked for). Needs a signed-in dummy session —
  a browser task with the founder's code relay, like the Dec 4 signed-in
  live test. The USCIS sandbox is still 503, so a live case-status
  check fails honestly until it recovers; the companion itself does
  not call USCIS and is unaffected.
- Vercel Ready check on the pushed head (both projects) + the live
  spot-check above.

## Not built (deliberately)

- No filing into myUSCIS (USCIS allows none). No myUSCIS credential
  handling of any kind. No ES/HT/FR/PT/ZH/AR translations yet (English
  + translation-pending note, honest). No mount on the case cards yet
  (follow-up above). No change to /buy, the static site, the
  case-status route, or any case detail file owned by another build.
