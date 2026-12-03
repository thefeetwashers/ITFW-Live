# Online signable Service Agreement — build report (2026-12-03)

## Status

**Built locally + verified as far as the environment allowed. NOT pushed. NOT deployed. NO live send happened in this run.**

How it got built: three build agents were dispatched in sequence and ALL THREE died in daemon restarts ("subagent was active before daemon restart but has no live runtime handle or restart checkpoint") before reporting. Their partial files were found on disk, audited file-by-file against the brief by the coordinator directly, and verified (tsc + smoke + build attempt). No report or manifest existed — this file is the report.

## Founder correction — applied

Dec 3, 2026: **REMOVE the 'Draft — for a licensed attorney to review before live use' label entirely.** This is the live contract for the office, not a draft. There is no draft banner, label, or draft wording anywhere on the page, in the stored copy, or in the office email. (The installment contract's separate draft label was NOT touched — out of scope.)

**Service-area coverage added in all three languages**, up front under the office header:
- EN: "Serving all 67 Florida counties and nationwide — Fort Pierce / Treasure Coast & South Florida and nationwide, in person and virtual."
- ES: "Servicios en los 67 condados de Florida y en todo el país — Fort Pierce / Treasure Coast y el sur de Florida y a nivel nacional, en persona y virtual."
- HT: "Sèvis nan tout 67 konte Florid yo ak nan tout peyi a — Fort Pierce / Treasure Coast ak Sid Florid epi nan tout peyi a, an pèsòn ak sou entènèt."

## What was built

A signed-in client with a real account + case can complete the Service Agreement online, sign it online, and the signed copy is stored in the case vault and emailed to the office.

| File | What it is |
|---|---|
| `portal/src/lib/serviceAgreement.ts` (new) | Trilingual agreement text (EN/ES/HT, exact PDF wording), fee resolver, validation, canonical text + SHA-256 hash, office-email builder. No server imports — the page may import it. |
| `portal/src/lib/serviceAgreementPdf.ts` (new) | Server-only PDF renderer (pdf-lib, US Letter). Renders the canonical text to the signed copy. |
| `portal/src/app/api/service-agreement/route.ts` (new) | GET (load case + fee + signed copy) + POST (validate, sign, render, store, file, email). |
| `portal/src/app/service-agreement/page.tsx` (new) | The online form at `/service-agreement?caseId=…` — language switcher, all sections, masked DOB, signature block. |
| `portal/scripts/smoke-service-agreement.ts` (new) | 48 code-level smoke checks (see Verification). |
| `portal/src/app/portal/page.tsx` (modified) | The placeholder "Download Signed Service Agreement (PDF)" alert button is REPLACED with a real link: `/service-agreement?caseId=<first real case>` (or `/service-agreement` when no real case — the page then lists the caller's cases). |
| `portal/src/app/intake/page.tsx` (modified) | New "Service Agreement — sign it online" section linking to `/service-agreement`. |
| `supabase/migrations/0047_itfw_service_agreement_vault_category.sql` (new) | Adds `'Service Agreement'` to the `vault_category` enum. **Written, NOT yet run live — see below.** |

### The form (same as the PDF, all three languages)

Section 1 — full legal name; DOB (MM/DD/YYYY, masked auto-format input); phone/WhatsApp; preferred language; client email (primary); alternative email (optional); mailing address; beneficiary/family member name + relationship; alternate contact person (name & relationship) + phone/email; best way to reach you (Text / WhatsApp / Call / Email); checkbox "send copies to BOTH emails"; checkbox "share my case status with my alternate contact". Privacy guardrail shown: never write SSN, full A-Number, or passport number.
Section 2 — services checklist: I-130, I-485, I-864/I-864A, N-400, I-90, I-765, I-131, I-912, certified English translation, FOIA, Florida notary, Other (write-in).
Section 3 — what we will / will not do (PDF text). Section 4 — fee table (see Fee mechanism). Sections 5–8 — responsibilities, no guarantee, privacy/communication, cancellation (PDF text). Section 9 — 4 acknowledgment lines, each its own checkbox tick. Signatures — typed signature + auto timestamp + printed name; second client/spouse name (optional); interpreter name/language (optional, only if used); office representative signature is NOT auto-signed.

### Signature (reuses the existing flow, never reinvented)

Typed name must match the client full name + intent checkbox ("I intend to sign this document electronically") + review checkbox ("I reviewed the agreement") — via `completeSignature()` (`src/lib/expertTools.ts`) and the `signatures` table (`form_code SERVICE_AGREEMENT`, `packetRef service-agreement/<caseId>`, `packetVersion` = SHA-256 of the canonical text). An UNSIGNED request row is created first (`buildSignatureRequest`); a prior unsigned row for the same case+client is reused. Never auto-signed; a signed record is never re-signed (POST returns 409 when one already exists). Every signing is audit-logged (`service_agreement_signed`, ids only — no names, no money, no DOB).

### Fee mechanism (fail closed, client never invents a fee)

The office sets the agreed fee by issuing an invoice on the case (`invoices` table). An invoice counts as AGREED only when status is `open` / `pending` / `paid` / `past_due` — `draft` invoices are not agreed, `void` / `refunded` never count. The server re-derives every amount from the invoice rows and ignores any fee the client sends: preparation fee = agreed non-translation invoices, translation fee = agreed invoices whose description mentions translation, deposit = paid invoices (date = latest `paid_at`), balance = prep + translation − deposit. **When no agreed invoice exists, every amount is null, `agreed=false`, and submit is BLOCKED** — the page shows blank "—" amounts and the honest message that the office must set the agreed fee first. Locked Stripe prices are unchanged (still 132); the agreement fee is the office's per-case invoice, never a Stripe price the client picks.

### Storage (signed copy in the vault)

On submit the signed copy is rendered as a **PDF** (not HTML — the `documents` CHECK allows only jpeg/png/pdf) and uploaded to the private `vault` bucket at `packets/<caseId>/service-agreement-<stamp>.pdf` (same `packetStoragePath` helper as generate-packet), then filed as a `documents` row (`vault_category "Service Agreement"`, migration 0047) so the preparer sees it in the case vault. The `signatures` row is linked to that document (`document_id`). DOB appears ONLY inside the signed PDF itself — never in a log, an email, or any other column. Any SSN / A-Number / passport-shaped value anywhere in the submission is rejected with 400.

**Migration 0047 is REQUIRED and NOT yet run live.** Until it runs, the documents insert fails and the route says so honestly ("migration 0047 has not run — run 0047, then the client can sign again; the vault copy is already stored") instead of filing the copy under a wrong category. Run 0047 at push time, before the first client signs.

### Email to the office (SES, summary only)

`sendEmail()` (`src/lib/email.ts`, sender `updates@niptei.com`) to `nipteiapp@gmail.com`. SES has **no attachment support**, so the email is a SUMMARY only — client name, case id, services checked, language signed in, signed timestamp, vault path + 24-hour signed download link, and the note that the office-representative countersign is still pending. Subject is exactly "Signed service agreement received" — no PII, no money. Body has no DOB and no money amounts. **Email failure is NOT core**: a signed + stored agreement with a failed email still returns `ok:true` and reports the email status honestly (`sent` / `failed` / `not_configured` with the SES detail). No live send to a real client happened in this run; `isEmailConfigured()` + the SES env names are verified in code and by the smoke test.

### Auth (same pattern as POST /api/case-status)

Bearer-verified FIRST (`resolveDiyCaller`); participation enforced in code (`myCasesScope`): a client may sign only their OWN case, a provider only a case assigned to them, admin/founder any case. A stranger gets the same "Case not found" as a missing case. All reads/writes run through the service-role client AFTER verification — never the anon client for writes. Only the case's own client can sign (403 otherwise); a provider/admin opening the page can read it.

## How it connects

- **Intake:** the intake page has a "Service Agreement — sign it online" section linking to `/service-agreement`. The agreement does NOT create a second intake system — it opens after the case exists; without a `caseId` the page lists the caller's real cases, or directs to guided intake when none exist.
- **Client portal:** the portal's Service Agreement button now links to the real page (see table above); when already signed, the page shows the signed copy + 24-hour download link + office-email status.
- **Onboarding popup (separate build, in flight — NOT rebuilt here):** the popup should deep-link to `/service-agreement?caseId=<new case id>` once the case is created, so the client signs right after paying. The popup must NOT duplicate this form — this page is the one signable agreement.

## Pre-account signing path — NOT built (follow-up design)

No pre-account path exists: the page needs a signed-in client with a case. If the founder wants visitors to sign BEFORE an account/case exists, the design is: a pending-signature flow in the popup — the visitor completes + signs before account creation; the signed copy is held against a lead id (`preparer_leads`) and attached to the case when the account is created. That needs a leads-linked signature path (nullable `lead_id` on `signatures` + a migration), the popup passing the lead id, and an attach-on-registration step. Report only — do not build it without a go-ahead.

## Verification

- **tsc --noEmit: 0 errors** (run Dec 3, 2026 ~21:13 UTC, after removing a stale `.next` — the earlier TS6053 errors were stale `.next/types` artifacts only, not source errors).
- **Smoke: 48/48 PASS** (`npx -y tsx scripts/smoke-service-agreement.ts`) — no draft label in any language / canonical text / email / page / route; 67-county service area in EN/ES/HT; fee resolver math (agreed vs draft/void, translation split, deposit + balance); validation (DOB, SSN/A-Number/passport rejection, all 4 ack lines, intent, service required); signature reuse (mismatch/intent/already-signed refused); canonical text determinism + hash; office-email hygiene (no PII/money in subject, no DOB/money in body); locked Stripe prices still 132; PDF renders with a `%PDF` header; portal placeholder copy gone + real link; intake link present.
- **Full `next build`: NOT completed — blocked by a sibling build, not by this code.** The build run failed at webpack compile on a syntax error in `src/lib/bundles.ts` (line ~440: the array closes with `];` and a bundle object dangles outside it) — that file belongs to the in-flight tier-bundle build and was being actively edited by its agent at the time (mtime 21:17 UTC). The build log mentions `bundles.ts` 9 times and **no service-agreement file at all**. An earlier build run of the same tree reached "✓ Compiled successfully" (including these files), and tsc passes. **Re-run `next build` once the tier-bundle agent finishes its edit; do not push until it passes.**
- No live verification yet (build + verify only, no push). Migration 0047 must run live at push time.

## Open items / gaps (not hidden)

1. **Preparer countersign UI is not built.** The signed copy records "Office representative signature: PENDING" and the office email says so. A preparer still needs a countersign action in their dashboard — separate small follow-up.
2. **Second signer / interpreter are names only** (no second typed signature) — matches the PDF's paper flow loosely; if the founder wants a second typed signature, that is a follow-up.
3. **PDF text fidelity:** the renderer sanitizes to WinAnsi (em/en dashes → `-`, curly quotes → straight, bullets → `-`, non-Latin-1 chars dropped). ES/HT accented characters inside Latin-1 survive; anything outside it does not. The signed copy is faithful in substance; the PDF is a rendering of the canonical text, whose SHA-256 is what the signature pins.
4. **Fee source is invoices only.** If a case's agreed fee lives anywhere other than the `invoices` table, the page will block signing until an invoice is issued — by design (fail closed), but the office must issue the invoice first.
5. **Pre-account path** — see the follow-up design above.

## Live-verification steps (for the push-time run)

1. Run migration 0047 live; confirm `'Service Agreement'` is in the `vault_category` enum.
2. Deploy; confirm `/service-agreement` is in the route table.
3. Dummy client with a real case + an agreed invoice (open status): open `/service-agreement?caseId=<id>` — fee shows read-only, language switcher renders EN/ES/HT, no draft label anywhere.
4. Submit with a mismatched typed name → 400; without one ack line → 400; without an agreed invoice (second dummy case, draft-only invoice) → 400 "office has not set your agreed fee yet".
5. Submit correctly → 200 `signed:true`; Supabase: `signatures` row (`form_code SERVICE_AGREEMENT`, `signed_at` set, `packet_version_hash` set), `documents` row (`vault_category Service Agreement`), vault object at `packets/<caseId>/service-agreement-*.pdf`; office email arrives at `nipteiapp@gmail.com` from `updates@niptei.com` with the summary + 24-hour link (no DOB, no money in it).
6. Re-submit the same case → 409 (never re-signed).
7. Client portal button opens the signed view with the download link; intake link works; signed-out GET → 401; stranger's case → 404 "Case not found".
