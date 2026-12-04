# Professional missing pieces — build report (Dec 4, 2026)

The pieces that let a registered professional service their own client,
on the real Immigration with NIPTEI platform. Built in the mirror at
GitHub HEAD f7a9d154 (the Pay-in-3 push landed while this build was
underway — the mirror was fast-forwarded from b514951 to f7a9d154
before any of this build's files were pushed; the Pay-in-3 changes
to RealCasesSection.tsx and the webhook were merged, never overwritten).

## What was built

### A. Branded profile editor + public display
- The storefront page `/p/[slug]` already had a full owner inline
  editor (company, photo via private `vault` + signed URL, contact,
  languages, hours, sections, add-ons). Genuinely missing and now
  added: **amenities** editing (exactly 4 fixed options — Free
  15-minute call, Free Packet Health Check, Virtual appointments,
  In-person appointments; `professional_profiles.amenities`, text[],
  migration 0001, no new column) and **service area** editing
  (saved as `{ label }`, the shape `serviceAreaText()` reads).
- Public display on `/p/[slug]`: "What this office offers: …" after
  the service area; only the 4 fixed amenities are ever shown.
- **PreparerProfileCard is no longer a local-only example**: the dead
  "Save profile (example — local only)" button is gone. The card now
  reads the live profile from GET `/api/me` and links to "Edit my
  storefront" on the owner's own `/p/<slug>` page. The integrations
  page links there too (its "live profile editor is not built yet"
  paragraph is gone).
- Founder: she sets her own logo / photo / contact through the same
  editor; prices stay ALWAYS locked. Years of experience is shown
  exactly as entered, never labelled verified. Logo / photo storage:
  **private `vault` bucket + signed-URL rendering, as the page
  already did** — no public bucket was created, no base64 in the DB.
  No new migration was needed for A.

### B. Case workspace mount links (owed from af8d782)
- "Case workspace →" links on every case card in
  `RealCasesSection.tsx` and on the open assigned case in
  `PreparerDashboard.tsx`, beside the Filing Companion links
  (6b41b22b) and the Pay-in-3 schedule block (63f628cb / f7a9d154)
  — merged, never overwritten.

### C. Preparer countersign on the Service Agreement
- `PATCH /api/service-agreement` (new) + `GET` now returns
  `canCountersign` and the countersign record. `ServiceAgreementCountersign.tsx`
  (new) mounted in the PreparerDashboard open-case area, the
  single-case workspace page, and the countersign state shown on
  the agreement page ("PENDING — the assigned professional
  countersigns in their dashboard" / "Countersigned by … on …").
- Rules, server-side: assigned preparer / attorney / nonprofit or
  admin only; **students NEVER countersign**; non-participants 404
  via the existing gate; client signature must exist first (400);
  already countersigned → 409, never re-countersigned; audit log
  action `service_agreement_countersigned` (added to the union).
- **Migration 0057 (file only, OWED — not applied live)** adds
  `countersigned_by / countersigned_at / countersigner_full_name`
  to `signatures`. Until it runs, PATCH returns 501 naming 0057
  and GET loads the agreement with countersign null. The live
  contract wording is unchanged, no draft label re-added. The vault
  PDF is the client-signed original — the countersign is recorded
  on the signature row + audit log + shown by GET; re-rendering
  the PDF with the countersignature is a follow-up, not done here.

### D. Invoice email (M1) + paid confirmation email (M2)
- `src/lib/emailCopy.ts` (new, built FIRST): the shared platform
  copy module in the scanner-email standard — "Hi {first name},",
  no DOB / A-Number / SSN / passport anywhere, no money in
  subjects, non-attorney footer + "(772) 971-6129". EN / ES / HT
  written out (agent-drafted, needs native-speaker review — marked
  in the file); FR / PT / ZH / AR get the English body +
  `TRANSLATION_PENDING_NOTE`. Numbers / dates / prices inserted
  verbatim in every language.
- **M1**: `sendInvoiceEmailWithLink` (`src/lib/invoiceEmails.ts`,
  new) creates a real Stripe Checkout Session for THIS invoice
  (same `validateInvoiceForCheckout` +
  `createInvoiceCheckoutSession` the checkout route uses) and
  includes its URL — or says honestly to ask the office for a
  payment link when Stripe is not configured / the session could
  not be created. `POST /api/invoices` now sends through it; the
  old bare "Your invoice — {description}" note with NO payment
  link is gone. The email goes ONLY to the client on file for the
  invoice (a payment link is never sent to an arbitrary typed
  address). No money in the subject.
- **M2**: `sendInvoicePaidEmail` — sent from the webhook after an
  invoice is marked paid, listing what was paid + the dashboard
  link + the non-refundable service fee. Idempotent via
  `notification_logs` (migration 0010 real columns:
  `case_id + recipient_account_id + stage_key
  'invoice_paid_email' + status 'sent'`). Hooked in
  `checkout.session.completed` (after `markedInvoicePaid`) and in
  `invoice.paid` (after `markedPaid`, which also sends the
  paid-only bundle-selection email — it never fires on the
  Checkout path). The bundle list itself is never in M2, so a
  storefront order is never double-mailed. Early-payoff sessions
  are NOT hooked (the helper returns no invoice ids; the WhatsApp
  payment receipt already covers that path) — follow-up.
- The webhook's M2 hook is best-effort and never fails Stripe's
  200. M1 failure never fails invoice creation.

### E. Real calendar booking for the free 15-min call
- `src/lib/googleCalendar.ts` (new): creates a real event on the
  professional's connected Google Calendar (tokens via
  `getGoogleAccessToken`, product `calendar`, migration 0040 —
  this file never sees a refresh token). Times validated
  server-side: must parse, be in the future, end after start,
  within 365 days. Free-text `preferred_time` is NEVER parsed
  into an event — only a concrete ISO `startsAt` the professional
  picks. Meet link for video consultations.
- `PATCH /api/bookings` rewritten: **it was UNAUTHENTICATED** —
  anyone could decide any booking. Now the caller is resolved via
  `resolveDiyCaller` and must own the request (or be an admin),
  403 otherwise. Accept / propose WITH a `startsAt` creates the
  real event (Meet link stored via `resolveVideoMeeting` as
  `google_meet`), emails the client in their preferred language
  (only when an event was created — a collected request gets NO
  "booked" email), and returns the event id + link + email state.
  When the calendar is NOT connected (`not_connected` /
  `reconnect_needed`), no event is created and the response says
  so honestly with the exact honest wording. Without a `startsAt`,
  the decision is saved exactly as before.
- **Migration 0058 (file only, OWED — not applied live)** adds
  `google_event_id + calendar_event_created_at` to
  `preparer_appointments`. Until it runs, the event still exists
  in Google Calendar and its id + link are in the response, but
  the row cannot record it — the response says so naming 0058.
- `AppointmentsRenewals`: decide() now sends the Bearer token
  (it did not — PATCH would have 401'd every decision), Accept
  opens a datetime-local picker ("Accept & add to calendar" /
  "Accept (no time yet)"), Propose has a datetime-local next to
  the free-text time, and the result banner shows the calendar
  outcome (created / not connected / reconnect needed / invalid
  time) instead of the hard-coded "No calendar event was created"
  line. The stale `expertTools.ts` note ("this build does not
  create calendar events") is updated. No Vercel env vars touched
  (`GOOGLE_REDIRECT_URI` edit stays blocked on the founder's
  authenticator code).

### F. Client preferred-language follow-through
- `PATCH /api/me` (new): the signed-in caller updates ONLY their
  own `preferred_language` — exactly the 7 codes, anything else
  400. `GET /api/me` now returns `preferredLanguage`.
- `PreferredLanguagePicker.tsx` (new) mounted on the portal home
  (cases view + no-cases view). The M1 / M2 / booking emails in
  this build follow the client's `preferred_language`
  (EN / ES / HT full; FR / PT / ZH / AR → English +
  review-pending note). Original always shown for quotes /
  contracts / prices / deadlines; numbers / dates / prices never
  altered by translation.

## Verification (mirror, before push)
- `tsc --noEmit`: 0 errors. `npm run build`: 0 errors.
- New smoke `scripts/smoke-prof-missing-pieces.ts`: **24/24**
  (email copy EN/ES/HT + no money in subjects; senders fail closed
  with no admin; calendar validation without touching Google;
  editor + card + integrations; workspace mounts; countersign
  rules; M1/M2 wiring; bookings auth + event + 0058 fallback;
  language PATCH + picker; locked prices 132; guards — no $1,199,
  no profiles-table writes, no Twilio platform send, no NCOGDINC,
  no charge cron; migrations 0057/0058 present).
- Regressions: professional-dashboards 104/104,
  storefront-checkout-v2 49/49, fee-calculator-account-purchase
  114/114, filing-companion 12/12, pay-in-3-new-parts 14/14,
  case-workspace 8/8, professional-pricing 13/13,
  case-status-inline 53/53, webhook-fix 44/44, dashboard-email
  195/195, popup-onboarding 35/35, expert-tools 73/73,
  final-sweep 9/9.
- Two real bugs caught while verifying (not by the smoke):
  `notification_logs` has no `recipient` / `payload` columns
  (fixed to the real 0010 columns); `createInvoiceCheckoutSession`
  takes `(stripe, invoiceRow, appUrl)`, not an options object
  (fixed to the route's own call shape). One pre-existing
  unauthenticated route found and fixed: PATCH /api/bookings
  (see E).

## Files changed (mirror)
New: `portal/src/lib/emailCopy.ts`, `portal/src/lib/invoiceEmails.ts`,
`portal/src/lib/googleCalendar.ts`,
`portal/src/components/preparer/ServiceAgreementCountersign.tsx`,
`portal/src/components/portal/PreferredLanguagePicker.tsx`,
`portal/scripts/smoke-prof-missing-pieces.ts`,
`portal/docs/prof-missing-pieces-2026-12-04.md`,
`supabase/migrations/0057_itfw_service_agreement_countersign.sql`,
`supabase/migrations/0058_itfw_booking_calendar_event.sql`.
Changed: `portal/src/app/p/[slug]/page.tsx`,
`portal/src/components/preparer/PreparerProfileCard.tsx`,
`portal/src/app/portal/settings/integrations/page.tsx`,
`portal/src/components/portal/RealCasesSection.tsx`,
`portal/src/components/preparer/PreparerDashboard.tsx`,
`portal/src/app/portal/case/[caseId]/workspace/page.tsx`,
`portal/src/app/portal/page.tsx`,
`portal/src/app/api/me/route.ts`,
`portal/src/app/api/invoices/route.ts`,
`portal/src/app/api/stripe/webhook/route.ts`,
`portal/src/app/api/service-agreement/route.ts`,
`portal/src/app/service-agreement/page.tsx`,
`portal/src/app/api/bookings/route.ts`,
`portal/src/components/preparer/AppointmentsRenewals.tsx`,
`portal/src/lib/expertTools.ts`, `portal/src/lib/auditLog.ts`.

## Owed (not in this push)
- **Migrations 0057 + 0058 are FILES ONLY — not applied live.**
  Run via the SQL Editor with founder approval (same rule as
  0055). Until 0057 runs, countersigning 501s naming 0057;
  until 0058 runs, calendar event ids are not recorded on the
  row (events still exist in Google Calendar).
- Vercel Ready check + signed-in live spot-checks (parent /
  browser — this build cannot drive a browser): editor save +
  reload + non-owner 403 + locked add-ons refuse change +
  founder prices locked; countersign flow end to end; M1/M2
  emails on a real invoice (fake-SES only so far); booking
  connected vs not-connected paths with a real Google connection;
  language picker + a localized invoice email.
- Follow-ups noted, not built: re-render the vault PDF with the
  countersignature; M2 paid email for Pay-in-3 early payoff;
  migration 0055 (still owed for the 48h overdue reminders).
- The free-tools share-link defect (`/free-tools` without `/app`)
  was NOT folded in (not in a file this build owns).
- I-485/I-751 filing-method conflict left as-is (needs founder word).
