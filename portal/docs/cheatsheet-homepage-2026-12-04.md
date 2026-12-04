# Cheatsheet-first homepage — Dec 4, 2026

Founder approved "Yes, make the cheatsheet the homepage" Dec 4 ~7:40 AM EST.
Goal: the first thing a client sees at https://immigration.niptei.com is the
cheatsheet — simple, easy, all 16 bundles up front. Not a big hero story first.

## What changed (static-site/index.html only)

1. **Hero shrunk to a 2-line headline.** The old hero ("Your immigration
   journey starts here" + "Track, analyze, and get consultation..." + the
   "A computer does NOT..." paragraph) is gone. New headline:
   "Find your bundle. See your price. Start your case." + one short subline
   (all 16 bundles, one locked price, register free, Pay in Full or Pay in 3).
   Hero CTAs unchanged (Start Intake → /app/intake, Sponsor Qualifier →
   #sponsor, free 15-minute call), popup trigger kept, notice bar (§ 501.1391)
   and thin header (phone (772) 971-6129, Log In/Register) untouched.
   The "Your path — 4 steps, one place" strip still sits right under the hero.
2. **Find your bundle search.** An input above the 16-bundle table filters
   rows live by form number or word (I-130, I-485, N-565, Cuban, TPS…),
   with a "No bundle matches" message. Small inline script, no dependency.
3. **Civic Trust palette.** `:root` navy is now #0F172A, background #F8FAFC,
   new `--emerald:#059669` and `--amber:#D97706`. Emerald "✓ Locked prices"
   badge on the bundles heading and "✓ Locked to 2026" on the Sponsor
   Qualifier teaser. `.mono` class for receipt numbers (format line in the
   USCIS links card: "IOE + 10 digits" — labelled as the format only, not a
   real receipt number). `--mh-navy:#1e3a8a` DELIBERATELY UNTOUCHED — the
   master-homepage smoke pins that exact value.
4. **Mobile bundle cards.** Below 640px the bundle table collapses to
   readable stacked cards (header row hidden, each bundle its own bordered
   card, bundle name on a slate strip).
5. **Hero language switcher is now all 7 languages** (EN, ES, HT, FR, PT,
   ZH, AR). FR/PT/ZH/AR buttons carry both `data-mhlang` and the site-wide
   `gl-langbtn`/`data-glang` hook, so they translate the rest of the page
   through the existing 7-language mechanism. `mhSetLang` now accepts all
   7 codes and guards the MH_I18N lookup — FR/PT/ZH/AR keep the English
   master-homepage text (that text is only translated EN/ES/HT), ES/HT
   translate as before.
6. **3-path choice card** right after the tier meanings + DIY $25 line:
   DIY $25/form (waivers I-601/I-601A/I-212 and asylum I-589 unlocked),
   Preparer clerical help (never chooses the form or writes the argument),
   Licensed attorney / DOJ nonprofit. G-28 attorney/DOJ only, stated
   plainly. Review $99 / Human Review $199.
7. **Before You Mail — the 4-Gate Check** with the PA-2026-05 amber banner
   (August 2026: USCIS may deny an incomplete packet without an RFE or
   NOID). Gate 1 right edition (I-485 09/18/26, I-864 08/24/26), Gate 2
   right fee (G-1055; G-1450/G-1650, no paper checks), Gate 3 signed and
   complete, Gate 4 translations/photos/assembly.
8. **The 4 micro-additions, verbatim, all inside the cheatsheet section:**
   (1) Translator's Certification box (8 CFR § 103.2(b)(3)) under Gate 4;
   (2) Bundle 10 fee-waiver rule (I-912 on top instead of G-1450/G-1650,
   benefit letter or tax return right behind it) under the table, with the
   Bundle 10 row pointing at it; (3) passport-photo + fastener rules
   (name/A-Number in pencil, clear bag, paperclip; ACCO 2-hole fasteners
   or binder clips only, never staple, single-sided only) under Gate 4;
   (4) printable Client Sign-Off line at the bottom of the cheatsheet,
   with blank Firm/Organization + Phone inputs (blank by default — no
   hard-coded brand, per the brand rule).

## What was NOT changed (deliberate)

- **I-485/I-751 filing-method conflict is OPEN and untouched.** uscis.gov
  (Dec 4) says I-485 and I-751 are online OR by mail; the locked cheatsheet
  and Filing Companion say paper-only. No filing-method data was changed;
  needs the founder's word.
- **Free-tools share-link defect NOT folded in.** The /app/free-tools
  "Share this page" link missing the /app prefix is a separate one-line fix
  in a file this push does not own.
- **The pasted code was NOT pasted in.** The Dec 4 paste's PublicProfileShell
  / MobileClientPortalShell / PrintablePacketCoverAndTranslation /
  middleware.ts / login page were used as ideas only. Their prices are wrong
  (Bundle 1 $1,199, Rush +$125, Express +$250 — locked prices are
  $999/$1,799/$2,799, +$199/+$399), their example data is fake (Maria Elena
  Gonzalez, IOE982341209, PHP2026841002), and their middleware/login use a
  `profiles` table while the real schema is accounts-based. This build is on
  the real static-site/index.html only.
- Tier meanings, DIY $25, locked single-form prices, savings, and the
  Standard short line ("We file the form and tell you what happens next.")
  are all unchanged. No portal/ file touched.

## Verification (mirror at af8d782, before push)

- New smoke-cheatsheet-homepage-static: 16/16 (hero, 7 languages, 16
  bundles, search behaviour incl. no-match, all 4 micro-additions verbatim,
  3-path + G-28, 4-Gate + PA-2026-05, locked prices, forbidden prices 0,
  tier short line, palette + mobile CSS, mhSetLang all 7, div balance).
- smoke-master-homepage-static 21/21, smoke-sponsor-qualifier-static 30/30,
  smoke-founder-routing-static 14/14, smoke-tier-bundle 57/57,
  smoke-fee-calculator-account-purchase 114/114, smoke-expert-additions
  21/21, smoke-audio-intake 119/119, smoke-founder-routing-admin 75/75.
- Locked Stripe prices: 132 unique price IDs (LOCKED_STRIPE_PRICE_COUNT).
- Guards: $1,199 / +$125 / +$250 as prices = 0; NCOGDINC = 0; fake example
  data (Maria Elena, IOE982341209, PHP2026841002) = 0; divs 1711/1711.
- NOT run: smoke-stay-return-seo-findability — that file is not on GitHub
  main at af8d782 (stay-and-return coordinator's local-only file); not a
  regression from this change.

## Owed (needs the parent/browser — this coordinator has no live browser)

- Vercel Ready check on the new commit for both projects (itfw-live +
  immigration-niptei), and a live check that immigration.niptei.com opens
  on the short headline + search + 16 bundles, and that the search filters
  on a phone-width screen. Do not claim live until that check runs.
