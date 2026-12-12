// Smoke test: Sponsor Qualifier — static site (Dec 3, 2026, Stream 1).
// Run with:  npx -y tsx scripts/smoke-sponsor-qualifier-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and
// proves:
//   1. Income math is the locked 2026 I-864P figures — 125% / 100% /
//      150% — for the 48 contiguous states, Alaska, and Hawaii,
//      including household sizes above 8 (extra-person increment).
//   2. The 3x / 5x multiplier math, the auto-filled shortfall, and the
//      asset calculator's net-value math (gross minus debt, retirement
//      30% ESTIMATE fallback vs. the plan statement's actual net,
//      household-member (I-864A) + beneficiary assets, and the foreign
//      transfer cap applied once across ALL foreign assets).
//   3. The five verified worked examples (Ex5 is the beneficiary
//      example) + the kept household-of-4 example are on the page
//      with the verified numbers.
//   4. Foreign / home-country questions, the 4-rule callout, the
//      transfer-cap rule, and the wiring tip are present.
//   5. Translations: every data-sq / data-sq-html key used in the
//      qualifier views has an ES and an HT entry in SQ_I18N, and every
//      SQ_I18N key is used on the page (no dead or missing keys).
//   6. Dec 2026 notes: lockbox change (link, NO hardcoded address),
//      credit-freeze lift note.
//   7. Corrected 3x label present; the wrong "minor child" 3x label is
//      gone everywhere except the F2A visa-category line (which is
//      correct as-is). No "6 months" pay-stub window and no "1x for
//      spouse-owned assets" claim in the new qualifier content.
//   8. setLang('en'|'es'|'ht') switches the page and restores English.
//   9. Sticky WhatsApp/SMS button exists (wa.me + sms:), shown only on
//      the qualifier + master index views.
//  10. Portal links exist for the fixed paths (/free-tools/sponsor-
//      intake, /free-tools/checklists + i-130 / n-400 / i-90 / i-765 /
//      i-131 / i-485 / beneficiary-assets) and the intake + checklists +
//      hub views exist with the router ids.
//  11. The v33 guardrails still hold: locked flat price $999 present
//      (retired tier prices $1,799 / $2,799 gone — tiers abolished
//      Dec 10, 2026; assertion updated in the Dec 12, 2026 cleanup);
//      portal links use the /app shape (portal moved);
//      the money-ladder example stays absent ("17,812" not present).
//
// The shipped qualifier JS is executed, not copied: the script block
// containing SQ_TABLES is extracted from index.html and run in a
// minimal DOM shim (node:vm), so the income check and the asset
// calculator under test are the exact functions the page ships.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, "..", "..", "static-site", "index.html"), "utf-8");

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- Sponsor views slice (new content only) -------------------------------
// Everything from the SPONSOR marker to the FEE CALC marker, plus the hero
// card and the sticky button. The "no 6 months / no P.O. Box" checks are
// scoped here: older views elsewhere in the file pre-date this build.
const sponsorStart = html.indexOf("<!-- SPONSOR -->");
const feeCalc = html.indexOf("<!-- FEE CALC -->", sponsorStart);
assert.ok(sponsorStart >= 0 && feeCalc > sponsorStart, "sponsor section markers missing");
const sponsorHtml = html.slice(sponsorStart, feeCalc);
const heroIdx = html.indexOf("Can you sponsor? Check in 2 minutes");
assert.ok(heroIdx >= 0, "hero card missing");
const stickyIdx = html.indexOf('id="sqStickyBtn"');
assert.ok(stickyIdx >= 0, "sticky button missing");

// --- 1. Locked 2026 tables (shipped JS, executed) ------------------------
// Extract ONLY the qualifier JS (i18n dict + logic), which sits between
// its own marker comments inside the page's big monolithic <script>
// block — the rest of that block needs the full page DOM, so it is not
// executed here. The extracted code is self-contained (document/window
// only) and is the exact code the page ships.
const sqStart = html.indexOf("/* Sponsor Qualifier — i18n");
const sqEnd = html.indexOf("/* Tracker translator */", sqStart);
assert.ok(sqStart >= 0 && sqEnd > sqStart, "qualifier JS markers not found");
const sqBlock = html.slice(sqStart, sqEnd);
assert.ok(sqBlock.includes("var SQ_TABLES"), "SQ_TABLES not in extracted qualifier JS");

type El = {
  value: string; checked: boolean; style: { display: string };
  className: string; innerHTML: string; textContent: string;
  offsetParent: unknown; attrs: Record<string, string>;
  getAttribute: (k: string) => string | null;
  setAttribute: (k: string, v: string) => void;
  addEventListener: () => void;
  classList: { toggle: () => void };
};
function makeEl(attrs: Record<string, string> = {}): El {
  const el: El = {
    value: "", checked: false, style: { display: "" }, className: "",
    innerHTML: "", textContent: "", offsetParent: null, attrs,
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    setAttribute: (k, v) => { attrs[k] = v; },
    addEventListener: () => undefined,
    classList: { toggle: () => undefined },
  };
  return el;
}
const els = new Map<string, El>();
// data-sq stubs for the setLang test (a sample across views + keys).
const i18nStubs: El[] = [];
for (const key of ["sq.title", "sq.step1Title", "sq.ex1Body", "si.title", "cl.title", "hb.title"]) {
  const el = makeEl({ "data-sq": key });
  el.textContent = `EN:${key}`;
  i18nStubs.push(el);
}
const htmlStubs: El[] = [];
for (const key of ["sq.intro", "sq.ex1Body"]) {
  const el = makeEl({ "data-sq-html": key });
  el.innerHTML = `EN-HTML:${key}`;
  htmlStubs.push(el);
}
const fakeDocument = {
  readyState: "complete",
  getElementById: (id: string): El => {
    if (!els.has(id)) els.set(id, makeEl());
    return els.get(id)!;
  },
  querySelectorAll: (sel: string): El[] => {
    if (sel === "[data-sq]") return i18nStubs;
    if (sel === "[data-sq-html]") return htmlStubs;
    return [];
  },
  addEventListener: () => undefined,
};
const sandbox: Record<string, unknown> = {
  document: fakeDocument,
  window: { addEventListener: () => undefined },
  console,
};
vm.createContext(sandbox);
vm.runInContext(sqBlock, sandbox);
const sq = sandbox as unknown as {
  sqLine: (region: string, pct: number, size: number) => number;
  sq150: (region: string, size: number) => number;
  sqReq: (size: number, region?: string, military?: boolean) => number;
  sqIncomeCheck: () => void;
  sqAssetCalc: () => void;
  setLang: (lang: string) => void;
  sqStickyUpdate: () => void;
};
function setInput(id: string, value: string | boolean): void {
  const el = fakeDocument.getElementById(id);
  if (typeof value === "boolean") el.checked = value;
  else el.value = value;
}

check("125% table: contiguous HH2-HH8 + extra person (locked I-864P)", () => {
  const want: Array<[number, number]> = [[2, 27050], [3, 34150], [4, 41250], [5, 48350], [6, 55450], [7, 62550], [8, 69650]];
  for (const [hh, v] of want) assert.equal(sq.sqLine("contiguous", 125, hh), v, `HH${hh}`);
  assert.equal(sq.sqLine("contiguous", 125, 9), 69650 + 7100);
  assert.equal(sq.sqLine("contiguous", 125, 10), 69650 + 2 * 7100);
  assert.equal(sq.sqReq(4), 41250, "sqReq back-compat: HH4 contiguous 125%");
});

check("125% table: Alaska + Hawaii (locked I-864P)", () => {
  assert.equal(sq.sqLine("alaska", 125, 2), 33813);
  assert.equal(sq.sqLine("alaska", 125, 4), 51563);
  assert.equal(sq.sqLine("alaska", 125, 8), 87063);
  assert.equal(sq.sqLine("alaska", 125, 9), 87063 + 8875);
  assert.equal(sq.sqLine("hawaii", 125, 2), 31113);
  assert.equal(sq.sqLine("hawaii", 125, 4), 47438);
  assert.equal(sq.sqLine("hawaii", 125, 8), 80088);
  assert.equal(sq.sqLine("hawaii", 125, 9), 80088 + 8163);
});

check("100% military table + 150% I-912 table (incl. derived AK/HI)", () => {
  assert.equal(sq.sqLine("contiguous", 100, 2), 21640);
  assert.equal(sq.sqLine("contiguous", 100, 4), 33000);
  assert.equal(sq.sqLine("alaska", 100, 4), 41250);
  assert.equal(sq.sqLine("hawaii", 100, 4), 37950);
  assert.equal(sq.sq150("contiguous", 2), 32460);
  assert.equal(sq.sq150("contiguous", 4), 49500);
  assert.equal(sq.sq150("alaska", 4), 61875, "AK HH4 150% matches USCIS page");
  assert.equal(sq.sq150("hawaii", 4), 56925, "HI HH4 150% matches USCIS page");
  assert.equal(sq.sq150("contiguous", 8), 83580);
});

check("income check: shortfall + 3x/5x auto-fill (HH4 $25,000 kept example)", () => {
  setInput("sqSize", "4"); setInput("sqIncome", "25000"); setInput("sqRel", "3");
  setInput("sqRegion", "contiguous"); setInput("sqMil", false);
  sq.sqIncomeCheck();
  const res = fakeDocument.getElementById("sqResult").innerHTML;
  assert.ok(res.includes("$16,250"), `shortfall $16,250 not in result: ${res}`);
  assert.ok(res.includes("$48,750"), `3x assets $48,750 not in result: ${res}`);
  assert.ok(res.includes("$81,250"), `5x assets $81,250 not in result: ${res}`);
  assert.equal(String(fakeDocument.getElementById("aqShortfall").value), "16250");
  assert.equal(String(fakeDocument.getElementById("aqMult").value), "3");
});

check("income check: qualifies on income (HH2 $27,050) + Alaska/Hawaii", () => {
  setInput("sqSize", "2"); setInput("sqIncome", "27050"); setInput("sqRel", "3");
  setInput("sqRegion", "contiguous"); setInput("sqMil", false);
  sq.sqIncomeCheck();
  assert.ok(fakeDocument.getElementById("sqResult").innerHTML.includes("QUALIFY"), "HH2 $27,050 should qualify");
  setInput("sqSize", "4"); setInput("sqIncome", "40000"); setInput("sqRegion", "alaska");
  sq.sqIncomeCheck();
  assert.ok(fakeDocument.getElementById("sqResult").innerHTML.includes("$11,563"), "AK HH4 $40,000 shortfall is $11,563");
  setInput("sqSize", "2"); setInput("sqIncome", "30000"); setInput("sqRegion", "hawaii");
  sq.sqIncomeCheck();
  assert.ok(fakeDocument.getElementById("sqResult").innerHTML.includes("$1,113"), "HI HH2 $30,000 shortfall is $1,113");
});

check("income check: active-duty military uses the 100% line", () => {
  setInput("sqSize", "4"); setInput("sqIncome", "34000"); setInput("sqRel", "3");
  setInput("sqRegion", "contiguous"); setInput("sqMil", true);
  sq.sqIncomeCheck();
  assert.ok(fakeDocument.getElementById("sqResult").innerHTML.includes("QUALIFY"), "mil HH4 $34,000 >= $33,000 should qualify");
  setInput("sqIncome", "32000");
  sq.sqIncomeCheck();
  assert.ok(fakeDocument.getElementById("sqResult").innerHTML.includes("$1,000"), "mil HH4 $32,000 shortfall is $1,000");
  setInput("sqMil", false);
});

// --- 2. Asset calculator (shipped sqAssetCalc, driven via the shim) -------
function resetAssets(): void {
  for (const id of [...els.keys()]) {
    const el = els.get(id)!;
    el.value = ""; el.checked = false;
  }
  // Step 1 state: HH2, income $20,050, 3x — Ex1's numbers.
  setInput("sqSize", "2"); setInput("sqIncome", "20050"); setInput("sqRel", "3");
  setInput("sqRegion", "contiguous"); setInput("sqMil", false);
  sq.sqIncomeCheck();
}

check("asset calculator: Ex1 numbers qualify ($15,000 savings + $8,000 stocks vs $21,000)", () => {
  resetAssets();
  setInput("aqBankHave", true); setInput("aqBankGross", "15000"); setInput("aqBankDebt", "0");
  setInput("aqStockHave", true); setInput("aqStockGross", "8000"); setInput("aqStockDebt", "0");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("$23,000"), `total $23,000 not in result: ${res}`);
  assert.ok(/QUALIF|Gap Closed/i.test(res), `should qualify: ${res}`);
});

check("asset calculator: net value only + retirement 30% ESTIMATE fallback (Ex4)", () => {
  resetAssets();
  setInput("aqCarHave", true); setInput("aqCarGross", "16000"); setInput("aqCarDebt", "4000");
  setInput("aqRetHave", true); setInput("aqRetGross", "30000"); setInput("aqRetNet", "");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("$33,000"), `Ex4 total $33,000 not in result: ${res}`);
  // Actual net from the plan statement overrides the 30% estimate.
  setInput("aqRetNet", "25000");
  sq.sqAssetCalc();
  assert.ok(fakeDocument.getElementById("aqCalcResult").innerHTML.includes("$37,000"), "ret net $25,000 should give $37,000");
});

check("asset calculator: beneficiary assets combine, no I-864A math (Ex5)", () => {
  resetAssets();
  setInput("sqIncome", "17050");
  sq.sqIncomeCheck(); // shortfall $10,000, need $30,000 at 3x
  setInput("aqBankHave", true); setInput("aqBankGross", "10000"); setInput("aqBankDebt", "0");
  setInput("aqBenBankHave", true); setInput("aqBenBankGross", "25000"); setInput("aqBenBankDebt", "0");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("$35,000"), `Ex5 total $35,000 not in result: ${res}`);
  assert.ok(/QUALIF|Gap Closed/i.test(res), `Ex5 should qualify: ${res}`);
});

check("asset calculator: household-member (I-864A) income + assets reduce the need", () => {
  resetAssets(); // need $21,000 at 3x (shortfall $7,000)
  setInput("aqHmHave", true); setInput("aqHmIncome", "7000");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("No assets needed") || res.includes("$0"), `HM income $7,000 should close the $7,000 shortfall: ${res}`);
  setInput("aqHmIncome", "0");
  setInput("aqHmAssetsGross", "21000"); setInput("aqHmAssetsDebt", "0");
  sq.sqAssetCalc();
  assert.ok(/QUALIF|Gap Closed/i.test(fakeDocument.getElementById("aqCalcResult").innerHTML), "HM assets $21,000 should meet the $21,000 need");
});

check("asset calculator: transfer cap applies ONCE across all foreign assets", () => {
  resetAssets();
  setInput("aqForeignPropHave", true); setInput("aqForeignPropGross", "100000"); setInput("aqForeignPropDebt", "0");
  setInput("aqBenForeignHave", true); setInput("aqBenForeignGross", "50000"); setInput("aqBenForeignDebt", "0");
  setInput("aqCapHave", true); setInput("aqCapAmount", "10000");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("$10,000"), `capped foreign total should be $10,000, not $150,000: ${res}`);
  assert.ok(res.includes("short by $11,000"), `need $21,000 - $10,000 = short $11,000: ${res}`);
  setInput("aqCapHave", false);
  sq.sqAssetCalc();
  assert.ok(/QUALIF|Gap Closed/i.test(fakeDocument.getElementById("aqCalcResult").innerHTML), "uncapped $150,000 foreign should qualify");
});

check("asset calculator: unchecked assets count $0; short result names the next step", () => {
  resetAssets();
  setInput("aqBankHave", true); setInput("aqBankGross", "5000"); setInput("aqBankDebt", "0");
  sq.sqAssetCalc();
  const res = fakeDocument.getElementById("aqCalcResult").innerHTML;
  assert.ok(res.includes("short by $16,000"), `need $21,000 - $5,000 = short $16,000: ${res}`);
  assert.ok(res.toLowerCase().includes("joint sponsor"), "short result must name the joint-sponsor next step");
});

// --- 3. Worked examples on the page (verified numbers) --------------------
check("worked examples 1-5 + kept HH4 example carry the verified numbers", () => {
  const ex = [
    ["$7,000", "$21,000", "$23,000"],
    ["$8,000", "$40,000", "$50,000"],
    ["$27,050", "$81,150", "$87,000"],
    ["$12,000", "$21,000", "$33,000"],
    ["$10,000", "$30,000", "$35,000"],
    ["$16,250", "$48,750", "$81,250"],
  ];
  for (const nums of ex) for (const n of nums) assert.ok(sponsorHtml.includes(n), `example number missing: ${n}`);
  assert.ok(sponsorHtml.includes("ESTIMATE"), "retirement 30% must be labelled ESTIMATE");
});

// --- 4. Foreign / home-country content -------------------------------------
check("foreign questions + 4-rule callout + transfer cap + wiring tip present", () => {
  for (const t of [
    "Do you own a home, land, or property in your home country?",
    "Do you have bank accounts or investments outside the U.S.?",
    "Rule 1 — It must turn into cash within 12 months.",
    "Rule 2 — Only what can actually reach the U.S. counts.",
    "Rule 3 — Prove the value in U.S. dollars.",
    "Rule 4 — Every foreign document needs a certified English translation.",
    "only $10,000 counts",
    "wiring liquid cash into a U.S. bank account before filing",
    "8 CFR § 213a.2(c)(2)(iv)(B)",
    "8 CFR § 103.2(b)(3)",
  ]) assert.ok(sponsorHtml.includes(t), `missing foreign content: ${t}`);
  assert.ok(!sponsorHtml.includes("3rd world"), "client copy must never say '3rd world country'");
});

check("beneficiary section states the spouse-or-same-residence income rule", () => {
  assert.ok(sponsorHtml.includes("Part 7, Items 6–10"), "beneficiary assets go in Part 7, Items 6–10");
  assert.ok(sponsorHtml.includes("No Form I-864A is needed for the beneficiary's own assets"), "assets-only no-I-864A rule missing");
  assert.ok(sponsorHtml.includes("same principal residence"), "spouse-or-same-residence condition missing");
  assert.ok(sponsorHtml.includes("is the sponsor's"), "spouse condition missing");
  assert.ok(sponsorHtml.includes("needed for the income part"), "income + dependents I-864A rule missing");
});

check("gap sweep: joint sponsor + domicile + I-864A household-member rules present", () => {
  for (const t of [
    "need not be a relative",
    "files their <b>own separate Form I-864</b>",
    "Incomes can NEVER be combined",
    "Maximum two joint sponsors per family",
    "joint and several liability",
    "A joint sponsor CANNOT fix a missing domicile",
    "domiciled in the U.S. or a U.S. territory or possession",
    "18 or older",
  ]) assert.ok(sponsorHtml.toLowerCase().includes(t.toLowerCase()), `missing gap-sweep content: ${t}`);
});

check("I-912 screener + scope note present (I-130 not eligible)", () => {
  assert.ok(sponsorHtml.includes("I-130 is NOT eligible"), "I-130 not-eligible note missing");
  assert.ok(sponsorHtml.includes("I-90, I-191, I-751"), "I-912 eligible-forms list missing");
  assert.ok(sponsorHtml.includes("$49,500"), "150% HH4 line $49,500 missing");
  assert.ok(sponsorHtml.includes("proposal"), "June 2026 proposal must be flagged as not final");
});

// --- 5. Translations: every key has ES + HT, no dead keys ------------------
check("every data-sq key on the page has ES + HT in SQ_I18N (and vice versa)", () => {
  const used = new Set<string>();
  for (const m of html.matchAll(/data-sq(?:-html)?="([^"]+)"/g)) used.add(m[1]);
  const dictBlock = sqBlock.slice(sqBlock.indexOf("var SQ_I18N"));
  const dictKeys = new Set<string>();
  for (const m of dictBlock.matchAll(/^"((?:sq|si|cl|hb)\.[A-Za-z0-9]+)":\s*\{/gm)) dictKeys.add(m[1]);
  const missing = [...used].filter((k) => !dictKeys.has(k));
  assert.deepEqual(missing, [], `keys used but not translated: ${missing.join(", ")}`);
  const dead = [...dictKeys].filter((k) => !used.has(k));
  assert.deepEqual(dead, [], `translated keys not used on the page: ${dead.join(", ")}`);
  for (const k of dictKeys) {
    const entry = dictBlock.match(new RegExp(`"${k.replace(".", "\\.")}": \\{es: "((?:[^"\\\\]|\\\\.)*)", ht: "((?:[^"\\\\]|\\\\.)*)"\\}`));
    assert.ok(entry && entry[1].length > 0 && entry[2].length > 0, `key ${k} lacks a non-empty ES or HT string`);
  }
});

check("setLang switches ES/HT and restores English", () => {
  sq.setLang("es");
  assert.ok(i18nStubs[0].textContent?.includes("Calificador"), `ES title not applied: ${i18nStubs[0].textContent}`);
  sq.setLang("ht");
  assert.ok(i18nStubs[0].textContent?.includes("Kalifikatè"), `HT title not applied: ${i18nStubs[0].textContent}`);
  sq.setLang("en");
  assert.equal(i18nStubs[0].textContent, "EN:sq.title", "English not restored exactly");
});

// --- 6. Dec 2026 notes ------------------------------------------------------
check("lockbox change: link present, NO hardcoded address in the new content", () => {
  assert.ok(sponsorHtml.includes("uscis-lockbox-filing-locations-chart"), "USCIS Lockbox Chart link missing");
  assert.ok(sponsorHtml.includes("January 4, 2027"), "grace date Jan 4, 2027 missing");
  assert.ok(!sponsorHtml.includes("P.O. Box"), "no hardcoded lockbox address may appear in the qualifier");
  assert.ok(sponsorHtml.includes("December 1, 2026"), "lockbox change date missing");
});

check("credit-freeze lift note present (all three bureaus)", () => {
  assert.ok(sponsorHtml.includes("Temporarily lift any credit freeze"), "freeze-lift copy missing");
  for (const b of ["Equifax", "Experian", "TransUnion"]) assert.ok(sponsorHtml.includes(b), `${b} missing from freeze note`);
  assert.ok(sponsorHtml.includes("08/24/26"), "I-864 edition 08/24/26 missing");
});

// --- 7. Corrected 3x label; dropped / not-verified items stay off the page --
check("corrected 3x label present; wrong 'minor child' 3x label gone (F2A kept)", () => {
  assert.ok(html.includes("Spouse or child (age 18+) of a U.S. citizen"), "corrected 3x label missing");
  assert.ok(!html.includes("spouse or minor child of a U.S. citizen"), "wrong 3x label still present");
  assert.ok(!html.includes("spouse/minor child of a U.S. citizen"), "wrong 3x label still present");
  assert.ok(!html.includes("spouse or minor child"), "wrong 3x label still present");
  const minorLines = html.split("\n").filter((l) => l.includes("minor child"));
  assert.equal(minorLines.length, 1, `expected only the F2A line to say "minor child", found ${minorLines.length}`);
  assert.ok(minorLines[0].includes("F2A"), "the one remaining 'minor child' line must be the F2A category");
});

check("dropped items stay off the new qualifier content", () => {
  assert.ok(!sponsorHtml.includes("6 months of pay stubs"), "no '6 months' pay-stub window in the qualifier");
  assert.ok(!sponsorHtml.toLowerCase().includes("1× for spouse"), "no '1x for spouse-owned assets' claim");
  assert.ok(!sponsorHtml.includes("1× for spouse-owned"), "no '1x for spouse-owned assets' claim");
});

// --- 8. Views, router ids, sticky button, portal links ----------------------
check("intake + checklists + hub views exist with router ids", () => {
  for (const id of ["view-sponsor-intake", "view-sponsor-checklists", "view-sponsor-hub"]) {
    assert.ok(html.includes(`id="${id}"`), `missing view ${id}`);
  }
  for (const go of ['data-go="sponsor-intake"', 'data-go="sponsor-checklists"', 'data-go="sponsor-hub"']) {
    assert.ok(html.includes(go), `missing router link ${go}`);
  }
});

check("sticky WhatsApp/SMS button: wa.me + sms: + dismiss + scoped by JS", () => {
  assert.ok(html.includes("https://wa.me/17729716129"), "wa.me link missing");
  assert.ok(html.includes("sms:+17729716129"), "sms: fallback missing");
  assert.ok(html.includes('id="sqStickyDismiss"'), "sticky dismiss control missing");
  assert.ok(html.includes("#view-sponsor-hub"), "sticky scope must include the hub view");
  assert.ok(sqBlock.includes("sqStickyUpdate"), "sticky visibility function missing");
  const btn = fakeDocument.getElementById("sqStickyBtn");
  const sponsorView = fakeDocument.getElementById("view-sponsor");
  sponsorView.offsetParent = {};
  sq.sqStickyUpdate();
  assert.equal(btn.style.display, "", "sticky button should show on the qualifier view");
  sponsorView.offsetParent = null;
  fakeDocument.getElementById("view-sponsor-hub").offsetParent = null;
  sq.sqStickyUpdate();
  assert.equal(btn.style.display, "none", "sticky button should hide off the qualifier/hub views");
});

check("portal links use the fixed free-tools paths", () => {
  const base = "https://immigration.niptei.com/app";
  for (const p of [
    "/free-tools/sponsor-income",
    "/free-tools/sponsor-intake",
    "/free-tools/checklists",
    "/free-tools/checklists/i-130",
    "/free-tools/checklists/n-400",
    "/free-tools/checklists/i-90",
    "/free-tools/checklists/i-765",
    "/free-tools/checklists/i-131",
    "/free-tools/checklists/i-485",
    "/free-tools/checklists/beneficiary-assets",
  ]) assert.ok(html.includes(base + p), `missing portal link ${p}`);
  assert.ok(sponsorHtml.includes("/intake"), "intake view must link the live portal /intake");
});

check("I-765 checklist still PENDING; I-131 / I-485 checklists now LIVE in the portal", () => {
  assert.ok(sponsorHtml.includes("I-765") && sponsorHtml.includes("still being verified"), "I-765 must still be labelled pending");
  assert.ok(sponsorHtml.includes("not published yet"), "the pending checklist must be labelled not published yet");
  assert.ok(sponsorHtml.includes("now live in the portal"), "I-131 / I-485 must be labelled live in the portal");
  for (const p of ["/free-tools/checklists/i-131", "/free-tools/checklists/i-485"]) {
    assert.ok(sponsorHtml.includes(p), `live checklist link missing: ${p}`);
  }
  assert.ok(!sponsorHtml.includes("and <b>Form I-485</b> (adjustment of status) are <b>not published yet</b>"), "stale 'I-131 and I-485 not published' wording must be gone");
});

check("hero card + pricing link point at the qualifier", () => {
  assert.ok(html.includes("Can you sponsor? Check in 2 minutes"), "hero card missing");
  assert.ok(html.includes("Before you pay for a family filing, check the sponsor first"), "pricing-view qualifier link missing");
});

// --- 9. v33 guardrails -------------------------------------------------------
check("locked flat price $999 still present (retired tier prices gone); portal links use the /app shape", () => {
  assert.ok(html.includes("$999"), "locked price missing: $999");
  for (const price of ["$1,799", "$2,799"]) assert.ok(!html.includes(price), `retired tier price returned: ${price}`);
  assert.ok(html.includes("immigration.niptei.com/app"), "portal-move /app shape missing from index.html");
  assert.ok(!html.includes("immigration-niptei.vercel.app"), "a vercel.app portal link remains in index.html");
});

check("money-ladder example stays absent from the public site", () => {
  assert.ok(!html.includes("17,812"), "money-ladder example must stay removed");
  assert.ok(!html.includes("laddertable"), "money-ladder table must stay removed");
});

console.log(`\nAll ${passed} sponsor-qualifier static checks passed.`);
