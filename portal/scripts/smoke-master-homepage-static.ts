// Smoke test: Master Homepage — static-site homepage build (Dec 3, 2026).
// Run with:  npx -y tsx scripts/smoke-master-homepage-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and proves:
//   1. Every master-homepage block is present: notice bar, EN/ES/HT
//      switcher, hero CTAs, Featured tools, Services (5 cards),
//      How It Works (3 steps), Official USCIS links, button-based
//      triage widget, sticky mobile bar, footer disclosure, CSS, JS.
//   2. Brand is NIPTEI only — zero "NCOGDINC" anywhere.
//   3. Every data-mh key used in the HTML has an ES + HT entry in
//      MH_I18N, and every MH_I18N key is used in the HTML.
//   4. Every in-page link in the new blocks resolves to a real view
//      (data-go="x" → id="view-x" exists); every portal link is one
//      of the verified routes (/intake, /book, /free-tools); the three
//      USCIS quick links are the exact official URLs.
//   5. No PDF link is published by the new blocks (the named
//      trilingual checklist PDFs do not exist as served files).
//   6. The triage widget is button-based only: no <input> or
//      <textarea> inside it (no chatbot, no free-text input).
//   7. The two statutory disclosure statements appear verbatim
//      (Fla. Stat. § 501.1391 and § 117.05(10)).
//   8. Nothing else was touched: popup markers (5 START / 5 END),
//      qualifier setLang + sticky button, and the locked Family
//      Bundle one-price ($999) is intact.
//      (Dec 12, 2026 cleanup: retired tier prices $1,799 / $2,799
//      replaced by the current flat copy — tiers abolished Dec 10,
//      2026; the data-mh key-integrity regex now also recognises the
//      Dec 12 language build's data-mh-html / data-mh-ph attributes.)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, "..", "..", "static-site", "index.html"), "utf-8");

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const INTAKE_URL = "https://immigration.niptei.com/app/intake";
const BOOK_URL = "https://immigration.niptei.com/app/book";
const FREE_TOOLS_URL = "https://immigration.niptei.com/app/free-tools";
const PORTAL_OK = new Set([INTAKE_URL, BOOK_URL, FREE_TOOLS_URL]);

// The new homepage sections run from id="mh-tools" to the MASTER-HOMEPAGE:END
// marker that closes them.
const mhStart = html.indexOf('id="mh-tools"');
assert.ok(mhStart >= 0, "mh-tools section missing");
const mhEnd = html.indexOf("<!-- MASTER-HOMEPAGE:END -->", mhStart);
assert.ok(mhEnd > mhStart, "MASTER-HOMEPAGE:END marker missing after mh-tools");
const mhSections = html.slice(mhStart, mhEnd);

check("notice bar present with the Fla. Stat. 501.1391 cite", () => {
  assert.ok(html.includes('class="mh-notice"'), "mh-notice div missing");
  assert.ok(html.includes('data-mh="mhNotice"'), "mhNotice key missing");
  assert.ok(html.includes("Fla. Stat. § 501.1391"), "501.1391 cite missing");
});

check("EN/ES/HT switcher present in the hero", () => {
  for (const lang of ["en", "es", "ht"]) {
    assert.ok(html.includes(`data-mhlang="${lang}"`), `data-mhlang="${lang}" missing`);
  }
  assert.ok(html.includes('data-mh="mhLangLabel"'), "mhLangLabel missing");
});

check("hero primary CTA is Start Intake & Secure Upload → portal /intake", () => {
  const m = html.match(/<a [^>]*data-mh="mhHeroCta1"[^>]*>/);
  assert.ok(m, "mhHeroCta1 anchor missing");
  assert.ok(m[0].includes(`href="${INTAKE_URL}"`), `mhHeroCta1 must link ${INTAKE_URL}, got: ${m[0]}`);
  assert.ok(m[0].includes('target="_blank"'), "mhHeroCta1 missing target=_blank");
});

check("hero secondary CTA is Check 2026 Sponsor Income & Assets → #sponsor", () => {
  const m = html.match(/<a [^>]*data-mh="mhHeroCta2"[^>]*>/);
  assert.ok(m, "mhHeroCta2 anchor missing");
  assert.ok(m[0].includes('href="#sponsor"'), "mhHeroCta2 must link #sponsor");
  assert.ok(m[0].includes('data-go="sponsor"'), "mhHeroCta2 missing data-go=sponsor");
});

check("Featured tools section has both new cards (intake + checklists)", () => {
  assert.ok(mhSections.includes('data-mh="mhToolIntakeTitle"'), "intake tool card missing");
  assert.ok(mhSections.includes('data-mh="mhToolCheckTitle"'), "checklists tool card missing");
  assert.ok(mhSections.includes(`href="${INTAKE_URL}"`), "intake card must link /intake");
  assert.ok(mhSections.includes('href="#sponsor-checklists"'), "checklists card must link #sponsor-checklists");
});

check("Services section has all 5 spec cards", () => {
  for (const k of ["mhSvc1T", "mhSvc2T", "mhSvc3T", "mhSvc4T", "mhSvc5T"]) {
    assert.ok(mhSections.includes(`data-mh="${k}"`), `${k} missing`);
  }
  assert.ok(mhSections.includes("I-130 · I-485 · I-864 · I-864A"), "family-based forms line missing");
  assert.ok(mhSections.includes("N-400"), "citizenship N-400 missing");
  assert.ok(mhSections.includes("I-90"), "green card renewal I-90 missing");
  assert.ok(mhSections.includes("I-765 · I-131"), "work permits I-765/I-131 missing");
  assert.ok(mhSections.includes("I-912"), "fee waiver I-912 missing");
  assert.ok(mhSections.includes("Florida Notary Public"), "Florida Notary Public service missing");
});

check("How It Works has exactly the 3 spec steps", () => {
  for (const k of ["mhStep1T", "mhStep2T", "mhStep3T"]) {
    assert.ok(mhSections.includes(`data-mh="${k}"`), `${k} missing`);
  }
});

check("Official USCIS quick links are the exact official URLs", () => {
  assert.ok(
    mhSections.includes('href="https://egov.uscis.gov/casestatus/landing.do"'),
    "Case Status Online URL wrong or missing"
  );
  assert.ok(
    mhSections.includes('href="https://egov.uscis.gov/processing-times/"'),
    "Processing Times URL wrong or missing"
  );
  assert.ok(mhSections.includes('href="https://www.uscis.gov/fees"'), "Fee Schedule URL wrong or missing");
});

check("triage widget is button-based only (no input, no textarea)", () => {
  const t = html.indexOf('id="mh-triage"');
  assert.ok(t >= 0, "mh-triage card missing");
  const triage = html.slice(t, html.indexOf("</div>", html.indexOf("mhTriageNote", t)) + 6);
  assert.ok(!triage.includes("<input"), "triage widget must not contain an input");
  assert.ok(!triage.includes("<textarea"), "triage widget must not contain a textarea");
  for (const k of ["mhTriageB1", "mhTriageB2", "mhTriageB3", "mhTriageB4"]) {
    assert.ok(triage.includes(`data-mh="${k}"`), `${k} missing from triage`);
  }
});

check("sticky mobile bar present with Text / Book / Upload + dismiss", () => {
  assert.ok(html.includes('id="mhStickyBar"'), "mhStickyBar missing");
  assert.ok(html.includes('id="mhStickyDismiss"'), "mhStickyDismiss missing");
  assert.ok(html.includes('href="sms:+17729716129"'), "sticky bar text link missing");
  assert.ok(html.includes(`href="${BOOK_URL}"`), "sticky bar book link missing");
  assert.ok(html.includes(`href="${INTAKE_URL}"`), "sticky bar upload link missing");
});

check("footer disclosure block present with both statutes", () => {
  assert.ok(html.includes('id="mhDisc"'), "mhDisc footer block missing");
  assert.ok(html.includes("Fla. Stat. §§ 501.1391 and 117.05"), "footer disclosure title missing");
  assert.ok(html.includes("§ 117.05(10)"), "117.05(10) cite missing");
  assert.ok(html.includes("§ 117.05(11)"), "117.05(11) cite missing");
  assert.ok(html.includes("notario público"), "notario público prohibition missing");
});

check("statutory statements appear verbatim in English", () => {
  assert.ok(
    html.includes(
      "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE. I AM NOT ACCREDITED TO REPRESENT YOU IN IMMIGRATION MATTERS."
    ),
    "501.1391 statement not verbatim"
  );
  assert.ok(
    html.includes(
      "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW IN THE STATE OF FLORIDA, AND I MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE."
    ),
    "117.05(10) statement not verbatim"
  );
});

check("brand is NIPTEI only — zero NCOGDINC", () => {
  assert.equal(html.toLowerCase().split("ncogdinc").length - 1, 0, "NCOGDINC found in index.html");
});

check("every data-mh key has ES + HT in MH_I18N, and no orphan keys", () => {
  const keys = new Set<string>();
  for (const m of html.matchAll(/data-mh(?:-html|-ph)?="([^"]+)"/g)) keys.add(m[1]);
  assert.ok(keys.size >= 50, `expected at least 50 data-mh keys, found ${keys.size}`);
  const i18nStart = html.indexOf("var MH_I18N = {");
  assert.ok(i18nStart >= 0, "MH_I18N object missing");
  const i18nEnd = html.indexOf(";\nvar MH_EN", i18nStart);
  assert.ok(i18nEnd > i18nStart, "MH_I18N object end missing");
  const objText = html.slice(i18nStart + "var MH_I18N = ".length, i18nEnd);
  const MH_I18N = new Function(`return (${objText})`)() as Record<string, Record<string, string>>;
  // Dec 12, 2026 cleanup (later the same day): the language-residuals
  // build (keys mhx415+) routes dynamic strings through
  // mhDyn("mhxNNN", english, {vars}) calls, the NB_KEYS / PT_KEYS /
  // mhItemName lookup tables, and property reads like d.mhx470 (the
  // Listen pause label) — those keys are used in JS, never in a
  // data-mh attribute. Strip the MH_I18N literal itself, then count
  // every remaining quoted or dotted mhxNNN reference as a use, so a
  // key referenced nowhere in the page still fails as an orphan.
  const htmlSansDict = html.slice(0, i18nStart) + html.slice(i18nEnd);
  for (const m of htmlSansDict.matchAll(/["'.](mhx\d+)/g)) keys.add(m[1]);
  for (const k of keys) {
    assert.ok(MH_I18N.es[k], `MH_I18N.es missing key ${k}`);
    assert.ok(MH_I18N.ht[k], `MH_I18N.ht missing key ${k}`);
  }
  for (const lang of ["es", "ht"] as const) {
    for (const k of Object.keys(MH_I18N[lang])) {
      assert.ok(keys.has(k), `MH_I18N.${lang} has orphan key ${k} (not used in HTML or JS)`);
    }
  }
});

check("every in-page link in the new blocks resolves to a real view", () => {
  const targets = new Set<string>();
  for (const m of mhSections.matchAll(/data-go="([^"]+)"/g)) targets.add(m[1]);
  // The notice bar + hero CTAs live outside mhSections; include them too.
  const heroIdx = html.indexOf('id="view-home"');
  const heroSlice = html.slice(heroIdx, mhStart);
  for (const m of heroSlice.matchAll(/data-go="([^"]+)"/g)) targets.add(m[1]);
  assert.ok(targets.size > 0, "no data-go targets found in the new blocks");
  for (const t of targets) {
    assert.ok(html.includes(`id="view-${t}"`), `data-go="${t}" has no matching view`);
  }
});

check("every portal link in the new blocks is a verified route", () => {
  const region = html.slice(html.indexOf('id="view-home"'), mhEnd);
  for (const m of region.matchAll(/href="(https:\/\/immigration-niptei\.vercel\.app\/[^"]*)"/g)) {
    assert.ok(PORTAL_OK.has(m[1]), `unverified portal URL in master-homepage blocks: ${m[1]}`);
  }
});

check("no PDF link is published by the new blocks", () => {
  const region = html.slice(html.indexOf('id="view-home"'), mhEnd);
  const pdfLinks = [...region.matchAll(/href="[^"]*\.pdf[^"]*"/gi)];
  assert.equal(pdfLinks.length, 0, `PDF link(s) in master-homepage blocks: ${pdfLinks.map((p) => p[0]).join(", ")}`);
});

check("locked bundle price unchanged in the services card (flat $999 one price)", () => {
  assert.ok(mhSections.includes("$999 — one price"), "locked Family Bundle one-price missing from services");
  assert.ok(!mhSections.includes("$1,799") && !mhSections.includes("$2,799"), "retired tier prices must not return");
});

check("master-homepage CSS + JS present", () => {
  assert.ok(html.includes("--mh-navy:#1e3a8a"), "MH navy variable missing");
  assert.ok(html.includes("--mh-amber:#d97706"), "MH amber variable missing");
  assert.ok(html.includes("function mhSetLang"), "mhSetLang missing");
  assert.ok(html.includes("function mhStickyUpdate"), "mhStickyUpdate missing");
  assert.ok(html.includes("function mhWire"), "mhWire missing");
});

check("popup blocks untouched (5 START / 5 END markers)", () => {
  assert.equal(html.split("<!-- POPUP-ONBOARDING:START -->").length - 1, 5, "popup START markers changed");
  assert.equal(html.split("<!-- POPUP-ONBOARDING:END -->").length - 1, 5, "popup END markers changed");
  assert.ok(html.includes('data-po-open'), "popup trigger button missing");
});

check("qualifier build untouched (setLang + sticky button intact)", () => {
  assert.ok(html.includes("function setLang"), "qualifier setLang missing");
  assert.ok(html.includes("SQ_I18N"), "SQ_I18N missing");
  assert.ok(html.includes('id="sqStickyBtn"'), "sqStickyBtn missing");
  assert.ok(html.includes('data-sqlang="en"'), "qualifier language switcher missing");
});

console.log(`\nMASTER-HOMEPAGE SMOKE: ${passed} checks passed`);
