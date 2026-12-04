# Free Public Case-Status Checker — Build Report (Dec 3, 2026)

**Status: BUILT LOCALLY + VERIFIED (smoke 11/11, tsc clean on my files). NOT PUSHED.**
**Base:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`.
**Push manifest:** `~/workspace/itfw-public-case-status-checker-push-manifest.txt` (7 paths, no migration, no env var).

## What it is

A free public page, **`/case-status`**, where a visitor types a 13-character
USCIS receipt number and gets the case status in their language — no
sign-in, no account, no payment. This is the free tool that brings people
to the site who are not clients yet, and makes them come back. One tap from
a check into a case: the result links to the popup onboarding
("Want us to watch this case for you? Start your case", opens
immigration.niptei.com) and to the guided intake (`/intake`).

It uses the EXISTING sandbox API (`portal/src/lib/uscis.ts` +
`GET /api/uscis/case-status`) through a NEW PUBLIC endpoint
(`GET /api/public/case-status`) that calls the sandbox with the platform's
SERVER-SIDE credentials. The sandbox is mock data only, so a public checker
is safe — and every result is labelled as such.

## Files (7 — nothing owned by another build touched)

| Path | What |
|---|---|
| `portal/src/lib/publicCaseStatus.ts` | Strings in all 7 languages; translated explanations for all 12 USCIS public statuses in all 7 languages; per-IP rate-limit + public daily-budget helpers (pure functions) |
| `portal/src/app/api/public/case-status/route.ts` | Public GET route — no auth, no Supabase, no storage; rate limit → validate → budget → sandbox |
| `portal/src/app/case-status/page.tsx` | Thin server wrapper: metadata + checker UI + honesty copy |
| `portal/src/components/case-status/PublicCaseStatusChecker.tsx` | Client UI: language selector, receipt input, result, watch-this-case links |
| `portal/src/lib/seo.ts` | ONE added entry: `PUBLIC_PAGE_META["/case-status"]` (additive only) |
| `portal/scripts/smoke-public-case-status.ts` | New smoke script (11 checks) |
| `portal/docs/public-case-status-checker-2026-12-03.md` | This report |

## Honesty — what is labelled, what is never claimed

- **Every result carries the sandbox label in the visitor's language:**
  "Sandbox — mock data from the USCIS test system. Not a live lookup."
  (EN verbatim; ES/HT/FR/PT/ZH/AR equivalents, each containing the literal
  word "Sandbox" — fixed Dec 3 ~4:40 PM after the smoke caught FR/ZH/AR
  missing it, and ES missing it earlier.)
- **Honesty note on every result:** "We show your case status from USCIS
  public status and from your own file with us. We cannot see inside the
  officer's file."
- **The USCIS status text itself is NEVER translated** — returned exactly as
  USCIS returns it (English). Only the plain-English explanation is shown in
  the visitor's language (`translatedExplanation`). EN is an exact passthrough
  of the platform's own `explainPublicStatus` (proven in the smoke by direct
  comparison, not by eyeballing).
- **Unknown status is never guessed:** any status text outside the 12-key
  map returns `known: false` with "not recognised" copy. This matters in
  practice: the sandbox's own mock status for EAC9999103402,
  "Case Approval Was Affirmed", is NOT one of the 12 — it comes back
  unknown, honestly, never guessed. (Smoke asserts this explicitly.)
- **NO USCIS production claims anywhere.** Production keys do not exist;
  the label flips only when `USCIS_ENV` is "production" with production
  credentials. Demo slots are booked through April 2027, earliest May 2027.
- **No chatbot. Prices unchanged (132). Founder exemption intact.**
  No price, brand, or email change in this build.

## Security / privacy

- **No sign-in, no Bearer token, no account.** The route never calls
  `resolveDiyCaller`, never reads the `Authorization` header (a bogus
  `Bearer` header is ignored, not accepted — smoke-proven), and never
  touches Supabase. There is no account to check against and nothing to
  store the receipt in.
- **The secret never leaves the server.** `lib/uscis.ts` runs server-side
  only. The client component calls ONLY `/api/public/case-status` — no
  `api-int.uscis.gov`, no `USCIS_CLIENT_*`, no `Authorization` in any
  client file (smoke source-checks this).
- **Receipt masking:** the full receipt travels only in the HTTPS request
  to USCIS. Every response shows the masked form only (`EAC••••••3402`).
  The input box holds the visitor's own receipt in their own browser;
  nothing is stored — no `localStorage`, no cookie, no database write.
- **Invalid receipt rejected client-side** (`parseUscisReceipt` from
  `lib/nvc.ts` — same validator the portal already uses): too short /
  too long / wrong format / unknown prefix all get a plain-language
  message before anything reaches the server. The server re-validates
  (400) — client validation is never trusted alone.
- **Abuse protection (two layers):** per-IP rate limit, 10 checks/minute
  (reuses `lib/rateLimit.ts`, same helper as the other public routes), plus
  a public daily budget of 500/day (in-process) so the public checker
  cannot burn the shared USCIS sandbox cap (1,000/day, enforced in
  `lib/uscis.ts`) and starve the signed-in path. Both fail closed with
  honest messages. The rate limit is checked BEFORE any USCIS call.
- **API errors surface verbatim** from the USCIS RFC-9457 problem details
  (same status the API returned) — the USCIS demo requirement that
  `error.message` be displayed.
- **DOB / A-Number / SSN / passport:** never asked for, never accepted,
  never logged. The route takes only `receipt` + `lang`.

## Design decisions (worth knowing later)

- **Not added to `FREE_TOOLS`.** The free-tools index would pull the
  checker into the leads/migration-0033 `tool_used` surface. The scanner
  isn't listed there either. The page links back to `/free-tools` instead.
- **Route reuses, never rewrites:** `parseUscisReceipt` + `validateReceiptNumber`
  (`lib/nvc.ts` / `lib/caseTracking.ts`), `checkRateLimit` / `rateLimitKey`
  (`lib/rateLimit.ts`), `getCaseStatus` / `sanitizeUscisText` /
  `extractUscisGovLinks` (`lib/uscis.ts`), `explainPublicStatus`
  (`lib/caseTracking.ts`). The public route mirrors the authenticated
  route's sanitised response shape + `translatedExplanation`.
- **ZH/AR translations are best-effort** (agent-drafted, no native-speaker
  review yet) — flagged here, as with the other builds' FR/PT/ZH/AR copy.
  They need native-speaker review before being relied on for a quote,
  contract, price, or deadline. (The checker itself makes no promise, so
  this is a quality flag, not a blocker.)
- **Two EN sentences were adapted for a public visitor** (vs the signed-in
  explanations): the RFE "See the RFE decoder below" and the interview
  "Use the interview preparation in your portal" lines were dropped — a
  visitor has no portal. Nothing else was reworded.
- **No `for...of` over iterables anywhere in the new files** (tsconfig
  targets ES5 without `downlevelIteration` — the same rule that bit the
  letter-reader stream). Index loops / `forEach` only.

## Verification

### Smoke — `npx -y tsx scripts/smoke-public-case-status.ts` — 11/11 PASS

1. `checkerStrings`: every key present in all 7 languages; sandbox label
   contains "Sandbox" in all 7; honesty note present in all 7.
2. `translatePublicExplanation`: all 12 statuses × 7 languages known,
   non-empty; EN passthrough proven equal to `explainPublicStatus`;
   unknown status → `known: false`; sandbox status "Case Approval Was
   Affirmed" → honestly unknown.
3. Rate-limit helper: 10 allowed, 11th blocked, other key unaffected.
4. Public daily budget: 500 allowed, 501st blocked; next day resets.
5. `parseUscisReceipt` rejects bad receipts (empty, 6/12/14 chars,
   unknown prefix, letter in digits), accepts lower-case + the sandbox
   receipt.
6. Route: no receipt → 400; bad receipt → 400; never 401.
7. Route: valid receipt with USCIS env vars removed → 501 fail-closed
   (no network call).
8. Route: bogus Bearer header ignored, not accepted.
9. Route: 11 rapid calls → last is 429 (rate limit trips honestly).
10. Source checks: no USCIS key / `api-int` / auth-header use / storage
    call in the component, lib, or route; route never calls
    `resolveDiyCaller` or Supabase. (Three iterations: the first version
    of this check failed on the words "Authorization", "resolveDiyCaller",
    "localStorage" appearing in the files' own security comments —
    the check now looks for actual usage patterns, e.g. `Authorization:`,
    `resolveDiyCaller(`, `localStorage.`.)
11. Prices unchanged: locked Stripe price map still 132.

**LIVE sandbox call (step 9 in the smoke): SKIPPED, honestly.** No USCIS
env vars exist in this process (keys live in Vercel, not on this machine),
so the smoke deletes the vars and proves fail-closed instead. The live
mock call itself was already proven end-to-end by the browser re-test #2
(Dec 3 ~3:16 PM): EAC9999103402 → mock "Case Approval Was Affirmed",
labelled sandbox/mock, saved. The public route's live 200 still needs
proving after deploy — see "Live verification (after push)".

### Type-check — `npx tsc --noEmit`

- **Dec 3 ~4:39 PM (urgent fix):** the popup push's `npm run build`
  failed type-check on exactly one error, in this build's file:
  `PublicCaseStatusChecker.tsx:71:58 — Property 'rtl' does not exist`.
  Cause: line 71 did `LANGUAGES.some((l) => l.code === lang && l.rtl === true)`,
  but in `lib/i18n.ts` only the Arabic entry carries an `rtl` property, so
  the union type has none. **Fix (my file only, no shared file touched):**
  `const rtl = lang === "ar";` — Arabic is the only RTL language of the 7,
  exactly equivalent. `i18n.ts` was NOT edited.
- **After the fix:** `npx tsc --noEmit` exit 0, zero errors (verified
  twice — once immediately after the fix, once after the smoke fixes).
- **Later the same evening the tree gained 2 NEW errors in another
  build's file:** `src/app/api/supervisor-signoff/route.ts` (lines
  376–377, TS2802 `Set<string>` iteration without `downlevelIteration`) —
  the stay-and-return coordinator's student supervisor sign-off file.
  **Zero errors in any case-status-checker file. I did NOT touch
  supervisor-signoff** (another build's file); its owner must fix it.
  The popup push retry will hit those 2 errors next — this is now the
  blocking item, not the checker.

### Full build — `npm run build`

- Started Dec 3 ~4:50 PM in the background while this report was written;
  stopped after ~8 min (still in type-check/compile on the busy shared
  machine) to free the machine — see "Full build outcome" at the end of
  this file. The verdict is already set by `tsc` (exit 2, supervisor-signoff
  only), so no information was lost by stopping it.

### Regressions

- Only one pre-existing file was edited: `portal/src/lib/seo.ts` (one
  additive `PUBLIC_PAGE_META` entry). No existing entry changed; `tsc`
  0 covers its types and the full build covers every page that reads it.
- No other existing file was modified. No migration, no env var, no
  price, no route, no component touched outside the 5 new files + the
  seo.ts entry + the new smoke script.

## Live verification (after push — for the push coordinator / founder)

1. Open `https://immigration-niptei.vercel.app/case-status` signed out —
   page loads, language selector shows 7 languages, no sign-in prompt.
2. Type `EAC9999103402` → mock status returned with the sandbox label in
   the chosen language; receipt shown masked (`EAC••••••3402`); USCIS
   status text in English, explanation translated.
3. Type a bad receipt (`IOE123`) → plain-language rejection, no server call.
4. Switch language to Kreyòl → explanation + labels in Kreyòl, status
   text still English.
5. Click "Start your case" → popup onboarding (immigration.niptei.com);
   click the intake link → `/intake`.
6. 11 rapid checks → 429 with an honest message.
7. Confirm no USCIS key in the served client JS (search the built bundle
   for `api-int.uscis.gov` — must be absent).
8. Confirm nothing is stored: no new rows in any table after a public
   check; no cookie set by the page.

## Open items / flags

- **BLOCKER (not mine):** `supervisor-signoff/route.ts` TS2802 ×2 —
  stay-and-return coordinator must fix before ANY push can pass
  type-check. Do not work around it from this build.
- **ZH/AR (and FR/PT) translations:** best-effort, need native-speaker
  review. Flagged, not blocking (no promise is made by the checker).
- **Live 200 through the public route:** not yet proven (needs deploy +
  the sandbox key in Vercel, which is already there). Steps 1–8 above.
- **`/case-status` is not linked from the public static site yet.**
  The static site's free-tools section links to the scanner; adding a
  checker link there is a one-line static edit for the founder's next
  static round — NOT done here (frontend frozen; static file belongs to
  the in-flight tier-bundle/static work right now).

## Full build outcome

**`npm run build` did NOT complete in this session — and the reason is
already established, so this is not an open question.** The build was
started Dec 3 ~4:50 PM in the background and was still in type-check /
compile after ~8 minutes on the shared 1.5-CPU machine (with several
other coordinators' builds and wait loops running). It was stopped
(SIGTERM, log exit 143) to free the machine for the push retry
coordinator. That is fine, because the build's verdict is already
determined by `npx tsc --noEmit` (exit 2): `next build` runs the same
type-check, and it will fail on the 2 `supervisor-signoff` TS2802
errors until the stay-and-return coordinator fixes them. Zero of those
errors are in a case-status-checker file.

What the build DID prove before it was stopped: the popup push's earlier
run (Dec 3 ~4:37 PM) compiled the tree OK and failed type-check on
exactly one error — the checker's `rtl` error, now fixed — so the
checker itself compiles. The push coordinator must re-run the full
build on a quiet machine after the supervisor-signoff fix and record
the pass there; that run is the authoritative full-build check for
this push, not this session's stopped run.
