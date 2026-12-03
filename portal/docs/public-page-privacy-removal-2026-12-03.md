# Public-page privacy removal — Immigration with NIPTEI (Dec 3, 2026)

**Founder approval:** Dec 3, 2026 ~4:40 PM — "Yes, remove them all from the public page."
**Source of truth:** `portal/docs/public-page-privacy-audit-2026-12-03.md` (audit complete Dec 3 ~2:25 PM).
**File edited:** `static-site/index.html` only. No portal code touched. No migration.
**Status:** built locally + verified. **NOT PUSHED** — a separate push coordinator handles it after the popup push lands.

## What changed under me while I worked

The file grew from 9,650 lines to 9,952 lines between my first anchor check and my edit (another agent — homepage build / tier-bundle stream — added ~302 lines). My edit script's md5 gate **aborted the first attempt**; I re-verified every anchor in the 9,952-line tree (md5 `6aee8030704a022e6a9272a76785ba0f`) and the edit then applied cleanly. All line ranges below are in that 9,952-line tree. Final file: **9,263 lines**, md5 `d44c15925b2b7bfc03ac15830c5653de` (689 lines removed).

## R1 — #view-admin + gate (504 lines)

- Deleted the whole `#view-admin` section, pre-edit lines **2810–3313** (header, gate form `admGate`/`admGateForm`, `adminOffice` shell, all 28 `adm-p-*` panels).
- Deleted both gate JS handlers: the comment + handler at **7671–7673** (`if(em==="nipteiapp@gmail.com")` → show `adminOffice`) and the second handler at **8705–8706** (sets `itfwLockedRole="admin"`).
- Deleted the now-dead admin tab-switching handler (`[data-admtab]` → `$("adm-p-…")`), the drawer line that also bound `[data-admtab]`, and the `.admpanel` CSS rules — the last three `adm-p-`/`admpanel` traces in the file.
- Deliberately left, per the audit's scope: the admin render functions (`renderAdminQueue`, `renderPros`, `renderOverflow`, `renderAudit`, `renderRecent`, `window.adminLog`) and the `ROLE_VIEW`/`ROLE_NAMES` `admin` entries. They are guarded dead code now — every one returns immediately when its DOM element is missing (`if(!box)return`, `if(!w)return`, `if(!b)return`), registration handlers still call `renderAdminQueue()` which returns at once, and nothing can select the admin role anymore (see R2 rolecard). All 30 inline script blocks pass `node --check` after the edit.

## R2 — links into #admin (7 links + 1 role card)

- Sitemap (line 508): removed 4 `#admin` links ("Portal — Founder / Admin", "Founder & Admin Office — /admin", "Founder & Admin Office — /portal/admin", "Admin — Verification Panel (/admin/verifications)") and 1 `#apidocs` link.
- In-text (lines 2545, 2599): "Admin Verification Panel" links in the attorney and DOJ back-office views — replaced with plain text "the admin verification queue in the live portal".
- Footer Business column (line 5643): removed the "Portal — Founder / Admin" link and the "Database & API Blueprint" link.
- Login view (line 3894): removed the "7 · Founder / Admin — Extra Protection" role card. This was a live path into the removed view — choosing it then logging in called `go(ROLE_VIEW["admin"])`, which would have shown a blank page (all sections inactive). The remaining login role cards are 1–6. There is no admin registration form (no `regform-admin`, no `data-role="admin"`).

## R3 — #view-apidocs (128 lines)

- Deleted the `<!-- DATABASE & API SPEC -->` comment (line 5507) and the whole `#view-apidocs` section (lines **5508–5634**): the full PostgreSQL schema, the RLS policy, and the API endpoint table including the admin-only `POST /api/admin/verifications/:userId`. The blueprint lives in the repo docs (`portal/docs/`), where it belongs.

## R4 — #view-orderconfirm + expanded NO FAKE ORDER (founder, Dec 3 ~4:42 PM)

Core: deleted the `<!-- ORDER CONFIRMATION -->` comment (line 5423) and the whole `#view-orderconfirm` section (lines **5472–5506**): "✓ Order Confirmation" / "Thank you — your order is confirmed", the "What you bought" / fee / speed / upload cards, and the "Send me an invoice" card inside it.

Expanded (founder: "NO FAKE ORDER" — no fake order confirmation anywhere on the public page):

| # | Location (pre-edit) | Change |
|---|---|---|
| 1 | 5467 (student storefront text) | Removed the "Order Confirmation page" link; sentence now reads "The supervising attorney's name and bar number always appear next to the student's name." |
| 2 | 8610 (checklist JS string) | Removed the `#orderconfirm` "order confirmation" link; the sentence now ends at "Back Office. Upload once — everyone works from this list." |
| 3 | 9009–9010 (law-student hire flow) | Removed the whole fake confirmation block: heading "✓ Order confirmation — case started (preview in this tab)" replaced with "Student helper assigned — preview in this tab", the "Order Confirmation Page" button removed, the "Open My Client Portal" button kept. The error path (9009) was also reworded — "your order confirmation must show…" → "the supervising attorney's name and bar number must be shown with the assignment." |
| 4 | 4551 (invoice-request copy) | "in the cart, at checkout, in your Client Portal, and on your Order Confirmation you can enter your email…" → "in the cart, at checkout, and in your Client Portal you can enter your email…" (cart, checkout, portal are real flows and stay). |
| 5 | 8663 (checklist print text) | "Client Portal = professional's Back Office = order confirmation." → "Client Portal = professional's Back Office." |
| 6 | 8084, 8156, 8363, 8441, 8571 (code comments) | "Order Confirmation" / "a fake order confirmation" removed from all five comments (reworded to "a fake confirmation" / "Checklist sync (Client Portal · Back Office — one checklist)" / "Client Portal invoice requests"). |

The portal's popup-success page ("Payment received — thank you") is a REAL confirmation shown only after a real Stripe payment — untouched, as instructed.

## R5 — live-secret input fields in "My Connected Accounts" (10 fields)

Removed the label + input lines in `#view-portalpreparer` → `#prep-connected` (pre-edit lines 2404–2405, 2411–2412, 2428–2430, 2436, 2463, 2472):

- Stripe secret key (`caStripeKey`), webhook signing secret (`caStripeWh`)
- PayPal Client ID (`caPaypalId`), PayPal Secret (`caPaypalSec`)
- Twilio Account SID (`caTwilioSid`), Auth Token (`caTwilioTok`), Twilio phone number (`caTwilioNum`)
- Resend API key / SMTP password (`caEmailKey`)
- DocuSign / HelloSign API key (`caEsign`)
- Google Cloud Translation API key (`caGct`)

Kept, per the audit ("keep, at most, a plain-text description"): the panel now says professionals connect their accounts inside their logged-in Back Office on the live back-end, and nothing is typed or saved on the public page. The Connect buttons stay (demo buttons — their handler only shows a "Design preview — nothing was saved or sent" message and never reads an input). Kept (not secrets): business phone (`caPhone`), WhatsApp number (`caWhats`), video booking link (`caVideo`), sender name/email/domain (`caEmailName`, `caEmailAddr`, `caEmailDom`), calendar/drive connect buttons, and the "How your keys are protected" card (describes the live back-end's encryption/last-4 display). Test-mode note reworded to "on the live back-end, connect a test key first…".

## Verification (after the edit, on the final file)

All greps **0**:

| Pattern | Count |
|---|---|
| `#view-admin`, `#admin`, `#view-apidocs`, `#view-orderconfirm` | 0 each |
| `17,812` | 0 (money-ladder example stays absent) |
| `admGate`, `adminOffice`, `adm-p-`, `data-admtab`, `admpanel` | 0 each |
| `data-go="admin"`, `data-go="apidocs"`, `data-go="orderconfirm"` | 0 each |
| `caStripeKey`, `caStripeWh`, `caPaypalId`, `caPaypalSec`, `caTwilioSid`, `caTwilioTok`, `caTwilioNum`, `caEmailKey`, `caEsign`, `caGct` | 0 each |
| `sk_…`, `whsec_…` (key placeholders) | 0 each |
| `Order Confirmation`, `order is confirmed`, `orderconfirm` (case-insensitive) | 0 each |

Structural checks: `<section>` 124 open / 124 close; `<div>` 1709 / 1709; `<script>` 33 / 33. **All 30 inline script blocks pass `node --check`.** Neighboring views intact: `#view-tools` (follows the deleted admin view), `#view-studentstorefront` (precedes the deleted orderconfirm view), footer (1 `<footer>`), `#view-portalpreparer`, `#view-security`, `#view-portalclient`, `#view-sponsor`, `#view-login`, `#view-register` all present.

KEEP items confirmed untouched: role back-office demo tours, public price list (`$999` appears 39 times — bundle pricing intact), architecture/connected-APIs pages, "No reviews yet" (3×), labelled SAMPLE data, public DIY money ladder, "Every honest way this platform earns" (3×), public contact, registration/login demo forms, security page.

## Still to do (not this build — push + live check)

- Push via the snapshot-push route (manifest below), then live-verify on immigration.niptei.com: `#admin` shows nothing admin; view-source has no `admGate`, no schema, no `17,812`; footer/sitemap have no `#admin` links; `#orderconfirm` renders nothing. This is also the push that carries the money-ladder removal live (it is still live until this deploys).
- The MOVE items (M3–M7, M9–M11) are separate portal builds, not part of this removal.
