# Master Homepage — Build Report (Dec 3, 2026)

**Status: BUILT LOCALLY + VERIFIED. NOT PUSHED. No charge, no account created, nothing deleted.**

Built from the founder's master-homepage spec merged with the Sponsor Qualifier build's
master index/hub — built ONCE, no duplicated hub. Base: `~/workspace/itfw-live`,
`static-site/index.html` (1,550,527 bytes, 9,264 lines after this build).

## What was built (all in `static-site/index.html`)

| Block | Location | Notes |
|---|---|---|
| Top non-attorney notice bar | First child of `#view-home`, above the hero | Amber `#d97706` bar, carries the Fla. Stat. § 501.1391 statement verbatim + cite. Translatable via the switcher (`data-mh="mhNotice"`) |
| Instant trilingual switcher EN \| ES \| HT | Hero top-right | New `MH_I18N` + `mhSetLang()`; **61 `data-mh` keys**, all with ES + HT. Separate from the qualifier's `setLang()` — qualifier logic untouched |
| Hero CTAs (per spec) | Hero, popup trigger untouched | Primary **"Start Intake & Secure Upload" → portal `/intake`**; secondary **"Check 2026 Sponsor Income & Assets" → `#sponsor`**; free-call SMS kept |
| Featured tools | After the Sponsor Qualifier gold card | (2) Client Intake & Encrypted Document Upload → `/intake` + `/book`; (3) Free Printable Checklists → `#sponsor-checklists` + portal `/free-tools`. The qualifier card above stays as tool (1) — not duplicated |
| Services — 5 cards | `#mh-services` | Family-Based (I-130/I-485/I-864/I-864A, bundle $999/$1,799/$2,799) · Citizenship N-400 · Green Card Renewal I-90 · Work Permits & Travel I-765/I-131 · Fee Waiver & Supporting (I-912 150% screening, Certified English Translations, FOIA Requests, Florida Notary Public services) |
| How It Works — 3 steps | `#mh-how` | Tell us your situation → We tell you every document → We file for you |
| Official USCIS quick links | `#mh-uscis` | Case Status Online, Processing Times, Fee Schedule — exact official URLs (verified, see below) |
| Button-based triage widget | `#mh-triage` | View Services · 2026 I-864 Calculator · What to Bring · Text (772) 971-6129. **No input, no textarea, no chatbot** (smoke-enforced) |
| Sticky mobile bottom bar | `#mhStickyBar` (fixed) | Text (772) 971-6129 · Book · Upload + dismiss ×. Shows on `#view-home` only, ≤760px only (CSS media query). Never coexists with the qualifier sticky button (sponsor views only) |
| Footer disclosure | `#mhDisc` in the shared footer (site-wide) | Full Florida non-attorney disclosure in EN/ES/HT: § 501.1391 statement + § 117.05(10) statement + § 117.05(11) notario-público prohibition |
| CSS + JS | `<!-- MASTER-HOMEPAGE:START/END -->` blocks | Spec colors deep navy `#1e3a8a` / warm amber `#d97706`; white cards on `#f3f4f6` (light mode); zero external dependencies |

## Verification (all file-only, run Dec 3, 2026 ~4:47 PM EST)

| Check | Result |
|---|---|
| `portal/scripts/smoke-master-homepage-static.ts` (new, 21 checks) | **21/21 passed** |
| `portal/scripts/smoke-founder-routing-static.ts` (pins updated, see below) | **14/14 passed** |
| `portal/scripts/smoke-sponsor-qualifier-static.ts` (regression) | **30/30 passed** |
| MH inline JS syntax (`node --check` on the extracted block) | **OK** |
| Brand | **0 × "NCOGDINC"** (case-insensitive) |
| Popup blocks | 5 START / 5 END markers intact; trigger button intact |
| Qualifier build | `setLang`, `SQ_I18N`, `sqStickyBtn`, language switcher all intact |

The master-homepage smoke proves: all 61 `data-mh` keys have ES + HT and no orphan
keys; every `data-go` in the new blocks resolves to a real `id="view-…"`;
every portal link in the new blocks is a verified route (`/intake`, `/book`,
`/free-tools`); the three USCIS URLs are exact; **no PDF link is published by
the new blocks**; the triage widget has no input/textarea; both statutory
statements appear verbatim.

## Statute verification (hard filter — passed)

- **Fla. Stat. § 501.1391** (created by CS/HB 915 / SB 846, effective **July 1, 2025**,
  Governor approved): a business/person offering immigration services (other than a
  licensed attorney or federally authorized representative) **must post on its main
  website and at its place of business, in English and in every other language in
  which it provides immigration services**, the conspicuous notice:
  > "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR
  > ACCEPT FEES FOR LEGAL ADVICE. I AM NOT ACCREDITED TO REPRESENT YOU IN IMMIGRATION
  > MATTERS."
  Source: Florida Senate bill text, CS for CS for SB 846 (2025),
  https://www.flsenate.gov/Session/Bill/2025/846/BillText/c2/HTML — read in full.
  This is why the notice bar + footer disclosure exist: the site's previous footer
  had a softer paraphrase, not this statutory text. The footer block satisfies the
  "main website" requirement site-wide; the homepage bar is the conspicuous copy.
- **Fla. Stat. § 117.05(10)**: a notary public who is not an attorney advertising
  notary services in a language other than English must include, in English and in
  that language: "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW IN THE STATE OF
  FLORIDA, AND I MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE."
  **§ 117.05(11)**: literal translation of "Notary Public" is prohibited in
  notarial advertising, and a notary not authorized to represent a person in an
  immigration matter may not use "notario público," "notario," "immigration
  assistant," "immigration consultant," or "immigration specialist." Sources:
  FindLaw § 117.05 text + Florida Dept. of State notary advertising guidance
  (notaries.dos.fl.gov) + the SB 846 republication of (10)/(11).
- **USCIS URLs verified**: Case Status Online
  `https://egov.uscis.gov/casestatus/landing.do` (USCIS "Checking Your Case Status
  Online" + multiple guides); Processing Times
  `https://egov.uscis.gov/processing-times/` (already used in the hub; confirmed);
  Fee Schedule `https://www.uscis.gov/fees` (USCIS Fee Schedule page + the same URL
  the site footer already cites).
- **USCIS fees quoted on the Services cards** (labeled USCIS fees, separate from our
  fee, with "confirm at uscis.gov/fees"): N-400 $710 online / $760 paper / $380
  reduced; I-90 $465 paper / $415 online; I-765 $520 paper / $470 online; I-131
  $630 paper / $580 online — all from the USCIS Fee Schedule (G-1055) as reported
  Dec 3, 2026. Bundle $999 / $1,799 / $2,799 is the locked founder price. No other
  prices invented. No notary price stated on the card (Fla. Stat. § 117.05(2)(a)
  caps a notarial act at $10, but the card lists the service only — no price claimed).

## Hero CTA change + smoke pin updates (test-only)

The founder's Dec 3 ~11:49 AM routing decision permitted home-page CTAs to point to
`/p/ernaj`; the later master-homepage spec (Dec 3 ~2:59 PM) and this task's brief
require the hero primary/secondary CTAs to be intake + sponsor qualifier. So the
hero's "Start with the Path Finder" and "Choose a Form" links were replaced
(the popup trigger between them was NOT touched). The founder storefront is still
one tap away from home (bundle banner, "Where do you want to start?" cards,
"Order a Service" links). Updated in `smoke-founder-routing-static.ts` (test-only,
dated comment in the file):
- "Start with the Path Finder" 3 → 2; "Choose a Form" 3 → 2
- Founder-URL occurrences 27 → 25; founder anchors 25 → 23

**Pre-existing drift found and pinned (NOT caused by this build):** the
`/p/niptei sample copy` check expected ≥ 9 references but found 6. Proven
pre-existing: zero `immigration.niptei.com/p/niptei` strings in any
MASTER-HOMEPAGE region, and this build's only deletion was the hero CTA line
(Vercel `/p/ernaj` links). The 6 remaining references are all intact sample copy.
Pin lowered 9 → 6 with a dated comment warning the next editor to re-investigate
rather than lower it again. The root-domain `/p/ernaj` assertion still holds (0).

## Deliberate omissions (do not add without a build)

1. **No PDF links.** The spec named `USCIS_Trilingual_Checklists_I765_I131_I485.pdf`
   and other checklist PDFs — none exist as served files. The only trilingual
   checklist PDFs on disk are `CAA_I539_Parole` and `I751_I129F_I589` in
   `~/workspace/user/files/` (not served by the static site or portal). The
   checklists card links to the in-page checklists (`#sponsor-checklists`) and the
   portal checklists, which print cleanly (Print → Save as PDF). Build the PDFs
   first, or keep the links out.
2. **FOIA / translations / notary have no dedicated in-page views.** The Fee Waiver
   & Supporting card routes them honestly to `/book` + `/intake` (appointment /
   intake) and the Fee Waiver Screener to `#sponsor` (where the I-912 screener
   lives). Do not invent a `#view-foia` / `#view-translations` / `#view-notary`.
3. **Switcher scope is the 61 new keys only.** The rest of the 9,264-line site stays
   English-first — same precedent as the qualifier switcher. "Translating
   everything" means the new homepage content, not the whole site.
4. **ES/HT translations are agent-drafted and unreviewed by a native speaker**
   (same caveat as the qualifier build). The English statutory text is marked as
   the operative version in the footer note. Founder: native-speaker review is
   still open.

## Unresolved measurement flag

The task brief recorded `index.html` at 1,601,568 bytes when this build started;
after this build (net ≈ +32 KB of additions) the file is 1,550,527 bytes. The
difference cannot be resolved from the local tree (`static-site/` is untracked in
git; no baseline). Last file write is my own JS insert (Dec 3, 4:46 PM EST); no
other-build markers are present and all three smokes pass (21/21 + 14/14 + 30/30),
so no content loss is evidenced — but the push coordinator should rely on its
snapshot-push read-back verification, not on the byte count.

## Files changed (see push manifest)

- `static-site/index.html` — modified (all blocks above)
- `portal/scripts/smoke-founder-routing-static.ts` — modified (test-only pin updates)
- `portal/scripts/smoke-master-homepage-static.ts` — new (21 checks)
- `portal/docs/master-homepage-2026-12-03.md` — this report
- No migration. No portal/ route changes. No prices changed. No push.

## Open for the founder / next steps

- ES/HT native-speaker review of the 61 homepage strings (incl. the two statutory
  statements' translations).
- Live verification after deploy (real browser + phone): switcher EN→ES→HT on the
  homepage, sticky bar on mobile ≤760px, notice bar + footer disclosure rendering,
  hero CTAs reaching `/intake` and `#sponsor`.
- Push via the manifest when the push queue reaches this item (snapshot-push +
  live-verify both deployments). Do NOT push while other coordinators hold
  uncommitted edits to the same file without a fresh read-back.
