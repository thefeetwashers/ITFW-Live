# Audio read-aloud + one-question-per-screen intake — build report

**Date:** 2026-12-03 (resume + completion run)
**Repo:** `~/workspace/itfw-live` — build locally + verify only, **NO push**.
**Design:** `/tmp/audio-intake-design.md` (1,015 lines) — read in full before building.
**Manifest:** `~/workspace/itfw-audio-intake-push-manifest.txt` (every file created/changed).

## What this layer is

A **layer on the existing intake**, inside the one canonical engine
`portal/src/components/DynamicFormIntakeEngine.tsx`. One question per
screen + browser read-aloud + large print. No second intake, no second
storage, no second submit path, **no new migration**.

- Same `answers` state, same `setAnswer`, same `saveAnswers()` →
  `questionnaire_responses`, same `handleGeneratePacket()` gates.
  Switching between "All questions" and "One question at a time" is
  render-only; toggling mid-form loses nothing.
- Entry points (no per-caller wiring): the engine header, so both live
  callers get the controls free — `/diy` step 2 (`DiyGuidedFlow`) and
  `/portal/smart-forms`. `/intake/page.tsx` is untouched in v1 (it has
  no question UI to switch).

## Plain honesty statements (read first)

- **Questions are English-only.** Intake questions are English-only in
  the schemas (`RegistryField` has no translations field;
  `translate.ts` always returns `not_configured`). **Read-aloud reads
  the English question.** The `speechSynthesis` `lang` tag changes
  pronunciation, never wording. No machine-translated question is ever
  presented as verified. The UI shows "Translation pending — shown in
  English" next to the controls and next to the read-aloud button
  whenever the answer language is not English.
- **Kreyòl has no device voice.** There is no standard
  `speechSynthesis` voice for Haitian Creole (`ht`) on ordinary
  devices, and the `ht-HT` tag is not a voice. This build **never
  claims a Kreyòl voice exists**. When Kreyòl is selected and the
  device exposes no `ht*` voice, the UI shows: "No Kreyòl voice on
  this device — reading in English. The question is shown below in
  English. Translation pending — shown in English." The question text
  is always shown on screen. If a device does expose an `ht*` voice
  (user-installed), it is used. The same honest fallback applies to
  any language with no installed voice on a given device.
- **Never speaks sensitive values.** `buildSpeakText` takes the field
  only — no answer value is ever passed in, so an SSN / A-Number /
  passport / green-card number cannot be spoken by construction.
  Sensitive fields speak label + help only.
- **Spanish voice tag is an unverified choice.** `es-ES` follows the
  static-site `LANGLOCALE` precedent; `es-US` may pronounce
  Latin-American Spanish more familiarly. Neither is claimed "correct".

## What was resumed from the interrupted first attempt (verified, not rewritten)

The first build agent died in a daemon restart mid-build. These files
were verified complete by reading them in full and kept as written:

- `portal/src/lib/readAloud.ts` (9,829 bytes) — `SPEECH_LANG_TAG`,
  `readAloudSupported`, `INTAKE_READ_ALOUD_NOTE`,
  `NO_KREYOL_VOICE_NOTE`, `READ_ALOUD_UNSUPPORTED_NOTE`,
  `resolveVoice`, `hasKreyolVoice`, `buildSpeakText`, `speakText`
  (waits once for `voiceschanged`, up to 1 s, before speaking),
  `stopSpeaking`, view-preference types + `intakeViewKey` /
  `parseIntakeViewPreference`.
- `portal/src/lib/steppedIntake.ts` (base) — `flattenSteppedQuestions`,
  `stepIndexForFieldName`, `stepAnswerPresent`,
  `currentStepIsComplete` (see Repairs below for the two bugs fixed).
- `DynamicFormIntakeEngine.tsx` (partial) — imports, optional props
  (`initialSteppedMode` / `initialReadAloud` / `initialAutoReadAloud` /
  `initialLargePrint`), stepped/read-aloud/large-print state,
  `steppedQuestions` memo + clamp effect + resume-step effect,
  `localStorage` persistence effect, voice-list loading +
  stop-on-step-change/unmount effects, auto-read effect.

## What was completed in this run

- **Stepped render branch** (`renderSteppedCard`, engine): "Question N
  of M — Form X — Section", `<progress>` bar, count of required
  questions still unfilled overall, Back / Next (Next becomes
  "Review my answers" on the last step → back to full view, scrolled
  to Save & generate via `id="intake-save-generate"`), "Exit
  one-at-a-time". Per-question validation reuses the engine's own
  `unfilledRequired` predicate via `currentStepIsComplete`: required +
  blank blocks Next with an inline message; optional + blank advances
  (Next *is* skip — no separate Skip button). Timeline steps block
  advancing while gaps block submission. `note` fields are unnumbered
  info cards, never numbered steps. The question heading is focused on
  navigation; the stepped card renders `dir="rtl" lang="ar"` when the
  answer language is Arabic.
- **Read-aloud UI:** "Hear this question" / "Hear it again" (one
  button, label changes after the first play) + "Stop" while speaking.
  Speech stops on step change, mode switch, view switch, and unmount.
  Auto-read ("Read each question aloud automatically") is **off by
  default** — surprise audio is a worse failure than one extra tap.
  When speech is unsupported, the controls are disabled and the honest
  copy is shown instead of a hidden failure.
- **Header control group** (engine, above the form selector):
  segmented "All questions / One question at a time", "Read aloud"
  checkbox, auto-read checkbox, "Large print" checkbox, plus the
  read-aloud note and the Kreyòl fallback note.
- **Mode persistence:** `localStorage` key
  `niptei-intake-view-${caseId}-${formCode}` (JSON: stepped /
  readAloud / autoReadAloud / largePrint), best-effort, per device.
  Cross-device view sync is NOT promised: another device gets the
  default full view, while answers + resume question still restore
  from the server-side draft. No migration, no `diy_drafts` change.
- **Large print:** one scoped `.intake-large-print` block appended to
  `portal/src/app/globals.css` (design §4.6 verbatim); the class is
  applied on the engine root only. Portal only; the static site is
  untouched.
- **Timeline Builder:** extracted verbatim into
  `renderTimelineSection()` so the timeline step embeds the SAME
  builder inline (one builder, one `entries` state). The standalone
  section is suppressed in stepped mode.
- **Resume fix:** the mount scroll effect skipped stepped mode (the
  target input does not exist until its step renders); a second effect
  scrolls/focuses the resume question once its step has rendered.
  Resume step index is derived from `diy_drafts.current_field_name`
  via `stepIndexForFieldName` (unknown/null → step 0, never past the end).

## Repairs found by the new smoke test (first attempt's code, fixed here)

1. **A note was silently dropped.** I-589's opening section ("Before
   you start — read this") contains ONLY the "Clerical prep only"
   note field. `flattenSteppedQuestions` dropped it because no
   question had been emitted yet. Pending notes now carry across
   sections until a question exists. That warning now appears as an
   info card above the first I-589 question.
2. **Section `note:` strings were dropped in stepped mode.** Seven
   sections carry a `RegistrySection.note` (e.g. I-130A free with
   I-130, I-864 income guidelines, I-589 one-year deadline) and none
   of them appeared in stepped mode. They now ride on
   `SteppedQuestion.sectionNote`, shown once on the first question of
   their section. The two note-only sections (I-485 admissibility,
   I-589 warning) carry their section note inside their note field, as
   before.

## Flattened counts (recomputed by the smoke test, not hardcoded)

Per-form stepped questions (fields minus `note` fields): I-130: 18,
I-130A: 8, I-485: 16, DS-260: 10, I-864: 13, I-864A: 8, N-400: 14,
I-821: 13, I-765: 10, I-589: 17, I-90: 9, I-131: 13, I-751: 12,
I-539: 17, I-129F: 19. **Total: 197 stepped questions** across the 15
registry forms (the design's ≈202 was the approximate all-fields
count including notes).

## Decisions implemented (founder may flip; mechanism is built)

- Timeline step: advancing requires no gaps (the design's
  recommendation — the submit gate blocks on gaps anyway, and a client
  who advances past an incomplete timeline hits the same wall later
  with no context).
- Required sensitive field (only passport in the registry): advances
  once answered **in this session**; the draft save strips it, so on
  resume the question is blank again and the submit gate
  (`unfilledRequired`, unchanged) still enforces it. The submit gate
  was NOT weakened.
- Auto-read default: OFF. Spanish speech tag: `es-ES` (unverified
  choice, see above).

## Verification (all run from `portal/` unless noted)

- **New smoke test** `npx -y tsx scripts/smoke-audio-intake.ts`:
  **119 checks PASSED** (exit 0). Covers: flatten order/counts per
  form, no note dropped, section notes shown once, timeline steps
  exactly once, timeline validators imply a timeline step, resume
  mapping, `resumePositionFor` regression, speech lang map (7 keys),
  Kreyòl fallback on a stock voice list, `readAloudSupported()` false
  in Node, speak-text never contains a value, `sanitizeDraftAnswers`
  strips a sensitive key, large-print class presence + scoping, price
  count 132, view-key round-trip, per-question validation, scope
  guards (`/intake` mounts no engine; old 4-form portal copy untouched).
- **Existing smoke scripts, all still green:**
  `smoke-diy-flow.ts` — 201 checks PASSED;
  `smoke-diy-save-resume.ts` — 67 checks PASSED;
  `smoke-final-sweep.ts` — 9 checks PASSED.
- **Locked price count:** `LOCKED_STRIPE_PRICE_COUNT === 132` —
  re-asserted in the new smoke test, unchanged.
- **Typecheck (scoped, clean):** a targeted
  `tsc -p` over `DynamicFormIntakeEngine.tsx` + `readAloud.ts` +
  `steppedIntake.ts` (project tsconfig, strict) exits **0, 0 errors**,
  including their full import closure. (Temporary
  `tsconfig.audio-intake.json` used for the check, removed afterwards.)
- **Full `tsc --noEmit`: BLOCKED environmentally, not by this code.**
  The tree's `tsconfig.json` includes `.next/types/**/*.ts`, and
  `.next/types` does not exist in this checkout because the production
  build below fails before regenerating it — so a bare `tsc --noEmit`
  reports ~190 `TS6053` "file not found" errors for the missing
  generated directory. Those are stale-include artifacts, not code
  errors. A full `tsc --noEmit` must be re-run after the build blocker
  below is fixed and a build succeeds.
- **`npm run build`: COMPILES but does NOT finish — blocked by a file
  outside this layer.** Webpack: "✓ Compiled successfully" (this
  layer's code compiles). The type-check stage then fails with
  `BUILD_EXIT: 1` on exactly one file:
  `src/app/api/documents/upload/route.ts` — `Type error: Route
  "src/app/api/documents/upload/route.ts" does not match the required
  types of a Next.js Route. "sanitizeFileName" is not a valid Route
  export field.` (a top-level helper function exported from a route
  file, line 77). That file is owned by the documents/vault area, was
  NOT touched by this build, and is outside this task's scope, so it
  was NOT fixed here. **Nothing can deploy until it is fixed** (by
  whoever owns documents upload — move `sanitizeFileName` out of the
  route file or stop exporting it). After that fix, re-run the full
  `npm run build` + full `tsc --noEmit`, because the type check stops
  at the first failing file and further latent errors could be hiding
  behind it.
- **Environment notes during verification:** three concurrent
  in-flight `next build` processes (qualifier + others) were racing
  over the same `.next` directory, and the daemon restarted several
  times mid-verification (killing one `tsc` run, one smoke run, and
  one `npm run build` run; all were re-run to completion). `/tmp`
  filled to 100% during the window (other agents' build logs) and was
  cleared by a restart; verification outputs were moved to
  `~/workspace/` instead. The 7 `tsc` errors seen at the start of this
  run in WhatsApp/family-helper files were fixed in the meantime by
  their own coordinator build — not by this build.

## NOT verified (needs a live browser + the founder)

- No live `speechSynthesis` voice inventory is asserted (voices are
  device-dependent). In a real browser (Chrome + Safari at minimum):
  Hear button speaks label+help+options in the selected language's
  voice where one exists; "Hear it again" re-speaks; Stop works;
  speech stops on step change, mode switch, and page leave; with no
  built-in speech the controls are disabled with the honest copy.
- **Kreyòl check (stock device):** selecting Kreyòl shows the "No
  Kreyòl voice on this device" copy and reads in the default voice —
  verify the copy appears; do NOT verify a Kreyòl voice, because none
  is claimed.
- Stepped navigation end to end (I-130, then N-400); Back from step 0
  disabled; last step "Review my answers" → full view at Save &
  generate; toggle stepped on/off mid-form loses no answer.
- Save-and-resume in stepped mode: answer 3 questions stepped, close,
  reopen `/diy` — answers restored, resume lands on the same question.
- Required-sensitive (passport) resume round-trip: answer, save,
  reload — the question is blank again and the draft did not store it.
- Large print at 320 px width (no horizontal overflow; timeline grid
  and Save & generate usable); toggle off restores exactly.
- Preparer mode: fields locked until Mandatory User Direction is
  checked; direction log still records.
- Submit gates unchanged: a packet generated from stepped answers is
  identical to one from full-view answers (same `mappedAnswers`).

## Exact live-verification steps (after push + deploy)

1. Fix `src/app/api/documents/upload/route.ts` (see above), then
   `npm run build` must exit 0 and full `tsc --noEmit` must exit 0.
2. Push the portal tree; confirm the deploy is live at
   `immigration-niptei.vercel.app` and `immigration.niptei.com`.
3. Sign in as a real client, open `/diy?caseId=<real-UUID>&form=N-400`.
4. Step 2 shows "How you want to answer" with "All questions /
   One question at a time", "Read aloud", "Read each question aloud
   automatically", "Large print".
5. Switch to "One question at a time": "Question 1 of 14 — Form N-400"
   appears; answer it, press Next; a required blank question blocks
   Next with the inline message; an optional blank question advances.
6. Turn on "Read aloud", press "Hear this question": the English
   question is read aloud; press "Hear it again"; press "Stop".
7. Switch the answer language to Kreyòl: the "No Kreyòl voice on this
   device" copy appears and the question still reads in the default
   voice, with the English text on screen.
8. Turn on "Large print": text, inputs and buttons scale; reload the
   page — the preference persists (same device).
9. On the last step press "Review my answers": the full view returns,
   scrolled to Save & generate; "Save answers" and "Generate DRAFT
   packet" work unchanged.
10. Confirm `/portal/smart-forms` shows the same controls, and the
    static public site is visually unchanged.

## Files (see the manifest for the full list)

- Created this run: `portal/scripts/smoke-audio-intake.ts`,
  `portal/docs/audio-intake-2026-12-03.md` (this file),
  `~/workspace/itfw-audio-intake-push-manifest.txt`.
- Changed this run: `portal/src/components/DynamicFormIntakeEngine.tsx`,
  `portal/src/app/globals.css`,
  `portal/src/lib/steppedIntake.ts` (two repairs).
- Resumed untouched: `portal/src/lib/readAloud.ts`.
- Not touched: `/intake/page.tsx`, the old 4-form portal engine copy,
  schemas, Stripe prices, DIY draft/transfer files, every file owned
  by the other in-flight Dec 3 builds.
