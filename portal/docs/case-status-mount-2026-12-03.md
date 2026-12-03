# CaseStatusSync mount — Dec 3, 2026

## The problem

`portal/src/components/preparer/CaseStatusSync.tsx` exists with the
"Check live (sandbox)" button (calls `GET /api/uscis/case-status`) and
"Save this sandbox status", but NOTHING imported or rendered it — no
page, tab, or dashboard mounted it. A live browser test on the
cf69b037 deployment searched the preparer dashboard (Command Center
tab), the client portal, and /today and found no such button anywhere.
The USCIS sandbox build had wired the button into an unmounted
component.

## The fix (2 files)

### 1. `portal/src/components/preparer/PreparerDashboard.tsx`

- Import added (line ~28):
  `import CaseStatusSync from "@/components/preparer/CaseStatusSync";`
- Mounted on the **Command Center tab (the default tab)**, directly
  after `<OneClickActions />`, for the open assigned case — the same
  open-case state the email composer uses (fetched once on mount from
  `GET /api/my-cases`; first assigned case by default, or the one
  picked in the selector on the Communication Hub tab):

```tsx
{openCaseId ? (
  <CaseStatusSync
    caseId={openCaseId}
    clientFullName={openCase?.client?.fullName}
    formLabel={openCase?.forms[0]}
  />
) : (
  <p role="status" className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600">
    No open case yet — case status and the USCIS Sandbox check
    appear here once a case is assigned to you. Nothing here
    is example data.
  </p>
)}
```

- Props: only the real `caseId` of the open assigned case, plus the
  client's full name and first form code for the panel's labels.
  **No `professionalId` is passed** — the panel derives the
  professional from the session Bearer token (it already
  Bearer-hardens every POST; the draft-email route ignores any body
  value). The component's `professionalId` prop is accepted for
  backward compatibility but ignored; nothing passes it.
- With no assigned case (signed out, guest, or no cases) the panel
  is not rendered at all — an honest note shows instead, never
  example content.
- The client portal does NOT get the panel (checking is a preparer
  action; the client sees the saved status).
- Unchanged: manual entry (Save & Sync + One-Click Drafted Email),
  the sandbox labelling (`source: uscis_sandbox`, `mock: true`, the
  "Sandbox — mock data from the USCIS test system" banner), and all
  API routes (`/api/case-status`, `/api/case-status/draft-email`,
  `/api/uscis/case-status` untouched).

### 2. `portal/scripts/smoke-status-sync.ts` — new §7 (9 checks)

- Dashboard imports CaseStatusSync; panel mounted with
  `caseId={openCaseId}` (real id, not an example id); mount passes
  client name + first form; mount passes NO `professionalId`;
  no-case state shows the honest note instead of the panel; open
  case stays null without a session token (no case can load for a
  guest); panel still offers the sandbox check with its mock label;
  panel still saves with the `uscis_sandbox` label only; panel
  still keeps manual entry (Save & Sync + draft-email).

## Verification (built locally, NOT pushed)

- Base: working tree as found (GitHub main HEAD cf69b037 per the
  task brief; local git has only commit 0bac70d with portal/
  untracked — the long-standing state, so no local diff against
  cf69b037 was possible).
- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **0 errors**. Route table: `ƒ /api/uscis/case-status`
  (dynamic) and `○ /preparer-dashboard` (48.5 kB first load) both
  present; `.next/server/app/preparer-dashboard/page.js` and
  `.next/server/app/api/uscis/case-status/route.js` both emitted.
- `smoke-status-sync.ts`: **71/71** (was 62/62; +9 new §7 mount checks).
- All 40 smoke scripts: **40/40 pass, 0 failures**.
- Locked prices unchanged: **132 unique Stripe price IDs** in
  `portal/src/lib/stripePrices.ts`.
- Founder exemption intact: `portal/src/lib/founder.ts`,
  `founderExemption.ts`, webhook route untouched in this run;
  `smoke-founder-routing-payments.ts` passes among the 40.
- No email-template changes, no chatbot, no tax-preparer referral.

## Live verification steps (re-test, after push + deploy)

Dummy rows still exist live (do NOT delete before the re-test):

- Preparer: Sandbox Test Prep — nipteiapp+sbxtest1@gmail.com
  (accounts id dad2829d-6401-40f9-8ad5-919844d289a9)
- Client: Sandbox Test Client — nipteiapp+sbxtest2@gmail.com
- Case: 8459dcf1-a1a4-462f-9d2e-1005d703a2a7 (I-130, intake,
  client → preparer dad2829d…, assigned_provider_role "preparer")
- Dummy password for both accounts (agent-created, throwaway):
  SandboxT1!Test — type credentials MANUALLY; the credential
  service auto-fills a stale saved login (nipteiapp+gmailsend2).
  Login codes go to the nipteiapp@gmail.com inbox; the founder
  relays the plain 6 digits in chat (the protected-reference
  route has failed repeatedly for this portal).

Steps:

1. Confirm the deployment on the new HEAD is Ready / Latest /
   Current Production on Vercel project immigration-niptei.
2. Sign in as the preparer (sbxtest1) in the default browser
   profile; land on /preparer-dashboard (Command Center tab).
3. EXPECT: the "Case Status — Enter Once, Send Automatically"
   panel is visible on the Command Center tab, above the
   notification inbox, with the "Check live (sandbox)" box and
   the "Save & Sync — send to client" button. No example case
   content; the panel is for the real case 8459dcf1….
4. In the panel's receipt field type EAC9999103402 (the documented
   USCIS sandbox receipt) and click "Check live (sandbox)".
   EXPECT: a mock I-130 result labelled "Sandbox — mock data from
   the USCIS test system. Not a live lookup." — the documented
   receipt's "Case Approval Was Affirmed" maps to known: false
   with the "cannot explain" note.
5. Click "Save this sandbox status — send to client". EXPECT: the
   save succeeds; `case_watch.uscis_status_source =
   'uscis_sandbox'` and `uscis_checked_at` set on the case_watch
   row for 8459dcf1….
6. Sign in as the client (sbxtest2, separate profile) and check
   the client portal: EXPECT the saved status shown, labelled
   sandbox/mock. Check the nipteiapp@gmail.com inbox for the SES
   notification email naming the sandbox source.
7. Negative checks: signed out → GET /api/uscis/case-status
   returns 401; receipt on a case the caller does not participate
   in → "Case not found"; invalid receipt → 400 with no USCIS call.
8. Also confirm the no-case state: a signed-in preparer with no
   assigned cases sees "No open case yet…" and no status panel.

## Push manifest

`~/workspace/itfw-case-status-mount-push-manifest.txt` — 3 paths
(2 code + this report). No migration. Deploy + the live re-test
above are the remaining steps; nothing in this run was pushed.
