# Case Status Online — Inline in the Dashboard (Dec 4, 2026)

Founder request (Dec 4 ~6:28 AM): "since we have to wait until May, can we
add this Case Status Online — Check Case Status — Use this tool to track the
status of an immigration application, petition, or request — inside the
dashboard so that they can click on the case inside the dashboard without
linking it and give them the case status from there."

## What was built

One shared component, mounted per case in both dashboards:

- `portal/src/components/case-status/CaseStatusInlineChecker.tsx` (NEW) —
  "Case Status Online" panel: the exact USCIS framing ("Use this tool to
  track the status of an immigration application, petition, or request."),
  an "Enter a Receipt Number" field, the official receipt rules verbatim
  (13-character identifier, 3 letters + 10 numbers; omit dashes;
  asterisks allowed if listed on the notice), and a "Check Status" button
  that is disabled until a receipt number is entered and enabled once one
  is. Checking shows the status INLINE in the dashboard — no external
  link is rendered anywhere, the case never leaves the dashboard — and
  the professional can save the checked status to the case + case_watch
  through the existing save flow.
- `portal/src/components/portal/RealCasesSection.tsx` — mounts the panel
  on every case card (client dashboard /portal, and a professional
  landing on /portal with assigned cases), with
  `canSave={isProfessional}`.
- `portal/src/components/preparer/PreparerDashboard.tsx` — mounts the
  panel on the Command Center tab for the open assigned case, with
  `canSave` (professional).

## Reused, not duplicated

- `GET /api/uscis/case-status` — the existing authenticated route
  (Bearer + participation/consent, sandbox mock, masked receipt, rate
  guard). No new route was created.
- `POST /api/case-status` with `statusSource: "uscis_sandbox"` — the
  existing save flow (case + case_lifecycle + case_watch + in-app
  message + email log). The route accepts only the assigned provider
  or an admin/founder, so the save button renders for professionals
  only; the client sees the check inline with no save button that
  would 403.
- Receipt rules — `parseUscisReceipt` (`lib/nvc.ts`), now implementing
  the official wording exactly: dashes (and spaces) are stripped
  before validation, and asterisks are allowed in the 10-character
  tail. A letter in the tail, an unknown prefix, and a wrong length
  are still rejected. This flows through the public checker and both
  API routes, which share the same validator.
- Save payload — `buildSandboxSavePayload` (NEW in
  `lib/caseStatusSync.ts`): the exact POST body (caseId, the API's
  status text, the normalised receipt, formCode when given,
  statusSource `"uscis_sandbox"`). No stage is sent.

## Kept

- Sandbox + mock label on the panel AND on every result. Production
  USCIS access is not granted until May 2027 — every status is sandbox
  mock data, clearly labelled, never presented as a live lookup.
- Consent: the route returns 404 "Case not found" for a caller who
  does not participate in the case — the professional check requires
  the client's consent-by-assignment.
- Rate limiting: the existing guards (per-IP on the public route, the
  5 TPS / 1,000-per-day guard in `lib/uscis.ts`) are untouched.
- Honest errors: the sandbox is returning 503 on every attempt
  (verified Dec 4 ~6:25 AM). A failed check shows the API's message
  verbatim ("USCIS returned status 503 for receipt EAC••••••3402. No
  error message was included — check the receipt and try again.") and
  never a fake status. A failed save never renders the "Saved" box.
- Masking: the receipt is masked in every display (prefix + last 4);
  the full receipt is never logged and never appears in a subject.
- No prices, no unlock/DIY rules, no /buy or purchase route, no
  static-site file touched. `case-status/route.ts` (the save route,
  owned by stay-and-return) was NOT edited.

## Verification

- `tsc` 0; full production build 0 — verified twice: first on the
  438fcf66 base, then again after merging onto the new HEAD 63f628cb
  (see Merge note below).
- NEW smoke `portal/scripts/smoke-case-status-inline.ts` — 53/53:
  receipt validation (dashes stripped, asterisks allowed, letters/
  prefix/length still rejected), masking, save-payload shape, sandbox
  503 honest error via stubbed fetch (never a fake status), component
  framing/rules/button/routes/labels by text, both mounts, route
  consent by text, no new route file.
- Regressions on the merged tree: smoke-uscis 56/56,
  smoke-status-sync 107/107, smoke-public-case-status 11/11,
  smoke-case-tracking 42/42, smoke-backbone 113/113,
  smoke-founder-routing-uscis 57/57, founder-routing-static 14/14,
  master-homepage-static 21/21, sponsor-qualifier-static 30/30,
  fee-calculator-account-purchase 112/112 (Buy-fixes version),
  tier-bundle 57/57, dashboard-honesty 47/47,
  founder-routing-payments 46/46, security-auth-fixes 51/51,
  smoke-storefront-checkout-v2 48/48 (Buy-fixes version).

## Merge note

While this build was verifying, two pushes landed: the
first-impression homepage (6f77182) and the Buy page fixes
(63f628cb, new HEAD). The Buy fixes touched one of this build's
files — `RealCasesSection.tsx` — with a pure addition (the Pay-in-3
payment-schedule block after the invoices list). This build was
rebased onto 63f628cb: the mount edit re-applied onto the Buy
version (zero overlap — different blocks), and the full
verification (tsc, build, new smoke, all regressions) re-run on
the merged tree. Nothing of the Buy fixes or the first-impression
round was overwritten.

## Still owed (live)

- Signed-in live check with a dummy account: client checks a receipt
  on their case card and sees the sandbox status inline; professional
  checks the open case and saves it (case + case_watch rows verified);
  a non-participant gets "Case not found". Needs a browser task —
  the sandbox is still 503, so a live check will fail honestly until
  it recovers.
- Vercel Ready check on the new HEAD (browser task).
