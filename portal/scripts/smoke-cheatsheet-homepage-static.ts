// Smoke test: Cheatsheet-first homepage — static site (Dec 4, 2026).
// Run with:  npx -y tsx scripts/smoke-cheatsheet-homepage-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and proves:
//   1. The hero is a 2-line cheatsheet headline; the 16-bundle table is
//      the first thing after the 4-step strip, with a working search.
//   2. All 4 micro-additions are present verbatim: Translator's
//      Certification (8 CFR 103.2(b)(3)), Bundle 10 I-912 rule,
//      photos/fasteners rules, printable client sign-off line.
//   3. The 3-path choice + 4-Gate Check + PA-2026-05 banner are present;
//      the locked flat prices are intact (Family Bundle $999 full set;
//      ladder DIY $25 · Review $150/$499 · Prepared With You $250 ·
//      Prepared For You $450; Rush +$199, Express +$499) and the pasted
//      wrong prices ($1,199, +$125, +$250) are nowhere on the page.
//      (Dec 12, 2026 cleanup: the retired tier prices $1,799 / $2,799
//      and the $75 / $398.90 Review prices this suite once pinned were
//      replaced by the current locked flat copy — tiers were abolished
//      Dec 10, 2026.)
//   4. The hero language switcher offers exactly the 7 languages and
//      mhSetLang handles all 7 without crashing (FR/PT/ZH/AR fall back
//      to the English master-homepage text; ES/HT translate).
//   5. Civic Trust palette + mobile bundle-card CSS are present; the
//      --mh-navy value the master-homepage smoke pins is untouched.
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

const home = html.slice(html.indexOf('id="mh-bundles"'));
const bundles = home.slice(0, home.indexOf('id="mh-tools"'));

check("hero is the short cheatsheet headline", () => {
  assert.ok(html.includes("<h1>Find your bundle. See your price. Start your case.</h1>"), "new h1 missing");
  assert.ok(!html.includes("Your immigration journey starts here"), "old hero line still present");
  assert.ok(!html.includes("Track, analyze, and get consultation"), "old hero paragraph still present");
});

check("hero language switcher offers exactly the 7 languages", () => {
  for (const lang of ["en", "es", "ht", "fr", "pt", "zh", "ar"]) {
    assert.ok(html.includes(`data-mhlang="${lang}"`), `data-mhlang="${lang}" missing`);
  }
});

check("bundles section has all 16 bundles, 1-16, with the locked family price", () => {
  const rows = [...bundles.matchAll(/<tr><td><b>(\d+) ·/g)].map((m) => m[1]);
  // Founder-approved grouping (Dec 10, 2026): the 16 rows are ordered by
  // group — Family (1,2,3,12), Citizenship & Renewals (5,6,4,9),
  // Protection (8,7,13,14,15), Work & Status (16,11,10) — every bundle
  // exactly once.
  assert.deepEqual(rows, ["1", "2", "3", "12", "5", "6", "4", "9", "8", "7", "13", "14", "15", "16", "11", "10"]);
  assert.ok(bundles.includes("$999"), "locked family bundle price missing");
  assert.ok(bundles.includes("you save $251 vs one by one ($1,250)"), "family bundle saving missing");
  assert.ok(!bundles.includes("$1,799") && !bundles.includes("$2,799"), "retired tier prices must not return");
});

check("Find your bundle search input + no-match message present", () => {
  assert.ok(html.includes('id="bundleSearch"'), "bundleSearch input missing");
  assert.ok(html.includes('id="bundleNoMatch"'), "bundleNoMatch message missing");
  assert.ok(html.includes('for="bundleSearch"'), "search label missing");
});

check("bundle search filters the real table (cuban=1, TPS=1, no-match shows)", () => {
  const src = html.match(/\/\* CHEATSHEET-FIRST \(Dec 4, 2026\) — filter[\s\S]*?<\/script>/)![0].replace(/<\/script>$/, "");
  new vm.Script(src);
  const tableHtml = bundles.match(/<table>[\s\S]*?<\/table>/)![0];
  const rowTexts = [...tableHtml.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) =>
    r[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
  );
  assert.equal(rowTexts.length, 17, "header + 16 bundle rows");
  const rows = rowTexts.slice(1).map((t) => ({ textContent: t, style: { display: "" } }));
  let handler: (() => void) | null = null;
  const searchEl: any = { addEventListener: (_e: string, fn: () => void) => { handler = fn; }, value: "" };
  const noneEl: any = { hidden: true };
  const fakeDoc: any = {
    getElementById: (id: string) => (id === "bundleSearch" ? searchEl : id === "bundleNoMatch" ? noneEl : null),
    querySelectorAll: (sel: string) => (sel === "#mh-bundles table tr" ? [{}, ...rows] : []),
  };
  vm.runInNewContext(src, { document: fakeDoc });
  const type = (q: string) => {
    searchEl.value = q; handler!();
    return rows.filter((r) => r.style.display !== "none").length;
  };
  assert.equal(type(""), 16);
  assert.equal(type("cuban"), 1);
  assert.equal(type("TPS"), 1);
  assert.equal(type("N-565"), 0);
  assert.equal(noneEl.hidden, false);
  assert.equal(type(""), 16);
  assert.equal(noneEl.hidden, true);
});

check("micro-addition 1: Translator's Certification box, verbatim", () => {
  assert.ok(bundles.includes("Translator's Certification — 8 CFR § 103.2(b)(3)"), "cert box heading missing");
  assert.ok(
    bundles.includes("I, [Translator's Full Name], certify that I am fluent (conversant) in the English and [Foreign Language] languages, and that the above/attached document is an accurate translation of the document attached entitled [Document Name]."),
    "cert wording missing or altered"
  );
  assert.ok(bundles.includes("Signature: ______________________ | Date: ___________ | Address &amp; Phone: ______________________"), "cert signature line missing");
});

check("micro-addition 2: Bundle 10 fee-waiver rule, verbatim", () => {
  assert.ok(
    bundles.includes("If filing Form I-912 (Fee Waiver): Place Form I-912 on top instead of G-1450/G-1650, followed immediately by the supporting means-tested benefit letter (SNAP, Medicaid, TANF, SSI) or tax return."),
    "I-912 rule missing or altered"
  );
  assert.ok(bundles.includes("Fee waiver? I-912 goes on top"), "Bundle 10 row does not point at the rule");
});

check("micro-addition 3: photos + fasteners rules, verbatim", () => {
  assert.ok(
    bundles.includes("2 Passport-Style Photos: Write the applicant's full name and A-Number lightly in pencil on the back, place them in a small clear plastic bag, and paperclip the bag to the primary form."),
    "photo rule missing or altered"
  );
  assert.ok(
    bundles.includes("Use ACCO 2-hole top fasteners or binder clips only — never staple forms or checks/payment forms together, and print single-sided only."),
    "fastener rule missing or altered"
  );
});

check("micro-addition 4: printable client sign-off line, verbatim, brand fields blank", () => {
  assert.ok(
    bundles.includes('Client Acknowledgment: "I received this checklist and understand that Document Preparers provide clerical assistance only and do not give legal advice." Signature: _______________ Date: _________'),
    "sign-off line missing or altered"
  );
  assert.ok(bundles.includes('aria-label="Firm or organization name"'), "blank firm field missing");
  assert.ok(bundles.includes('aria-label="Phone number"'), "blank phone field missing");
  assert.ok(!/Firm \/ Organization: <input[^>]*value="[^"]+"/.test(bundles), "firm field must be blank by default");
});

check("3-path choice present with G-28 attorney/DOJ only", () => {
  assert.ok(bundles.includes("Choose your help — 3 ways, your choice"), "3-path card missing");
  assert.ok(bundles.includes("Do it yourself — $25 per form"), "DIY door missing");
  assert.ok(bundles.includes("Preparer clerical help"), "preparer door missing");
  assert.ok(bundles.includes("Licensed attorney or DOJ-accredited nonprofit"), "attorney/DOJ door missing");
  assert.ok(bundles.includes("Form G-28 is for a licensed attorney or DOJ-accredited representative only."), "G-28 line missing");
  assert.ok(bundles.includes("Review is $150 per form — a human checks your packet before you file."), "review ladder missing");
  assert.ok(!bundles.includes("Human Review is $199"), "retired Human Review price must not return");
});

check("4-Gate Check + PA-2026-05 banner present", () => {
  assert.ok(bundles.includes("Before You Mail — the 4-Gate Check"), "4-Gate block missing");
  assert.ok(bundles.includes("Policy Alert PA-2026-05 (August 2026): USCIS may deny an incomplete packet without an RFE or a Notice of Intent to Deny."), "PA-2026-05 banner missing");
  for (const g of ["Gate 1 · Right edition.", "Gate 2 · Right fee.", "Gate 3 · Signed and complete.", "Gate 4 · Translations, photos, and assembly."]) {
    assert.ok(bundles.includes(g), `${g} missing`);
  }
});

check("locked prices intact; pasted wrong prices absent", () => {
  assert.ok(html.includes("$999"), "locked family bundle price missing");
  assert.ok(
    html.includes("Review $150 a form · $499 a bundle · Prepared With You $250 a form · Prepared For You $450 a form"),
    "flat ladder line missing"
  );
  assert.ok(!html.includes("$1,799") && !html.includes("$2,799"), "retired tier prices must not return");
  assert.equal(html.split("1,199").length - 1, 0, "$1,199 must not appear");
  // Dec 12, 2026 cleanup: "+$125" / "+$250" each appear exactly once
  // on the current page — inside the payment agreement's labelled
  // worked example of the 50% missed-payment rule ("$250 → +$125.00
  // → $375.00 · $500 → +$250.00 → …"), which is legitimate current
  // copy, not the pasted add-on prices this check was written
  // against. The guard now pins that single legitimate use: any
  // second occurrence (a wrong add-on price returning) still trips.
  assert.equal(html.split("+$125").length - 1, 1, "+$125 may appear only in the missed-payment example");
  assert.ok(html.includes("$250 → +$125.00 → $375.00"), "missed-payment example (+$125) missing or altered");
  assert.equal(html.split("+$250").length - 1, 1, "+$250 may appear only in the missed-payment example");
  assert.ok(html.includes("$500 → +$250.00"), "missed-payment example (+$250) missing or altered");
  assert.equal(html.toLowerCase().split("ncogdinc").length - 1, 0, "NCOGDINC must not appear");
  assert.equal(html.split("IOE982341209").length - 1, 0, "fake example receipt must not appear");
  assert.equal(html.split("PHP2026841002").length - 1, 0, "fake example NVC case must not appear");
  assert.equal(html.split("Maria Elena").length - 1, 0, "fake example name must not appear");
});

check("method short line intact (Prepared With You, successor of the retired Standard tier line)", () => {
  // The Dec 10 tier abolition removed the Standard tier and its short
  // line ("We file the form and tell you what happens next."); the
  // current method short line that replaced it is pinned instead.
  assert.ok(html.includes("your hands, our voice"), "Prepared With You short line missing");
  assert.ok(!html.includes("We file the form and tell you what happens next."), "retired Standard short line must not return");
});

check("Civic Trust palette + mobile bundle cards present; mh navy untouched", () => {
  assert.ok(html.includes("--navy:#0F172A"), "Civic Trust navy missing from :root");
  assert.ok(html.includes("--bg:#F8FAFC"), "Civic Trust slate background missing from :root");
  assert.ok(html.includes("--emerald:#059669"), "emerald variable missing");
  assert.ok(html.includes("--mh-navy:#1e3a8a"), "--mh-navy must stay #1e3a8a (master-homepage smoke pins it)");
  assert.ok(html.includes(".ct-verified"), "emerald verified badge class missing");
  assert.ok(html.includes(".mono"), "mono class missing");
  assert.ok(html.includes("@media (max-width:640px)"), "mobile bundle-card media query missing");
  assert.ok(html.includes("#mh-bundles table tr:first-child{display:none}"), "mobile header-row hide missing");
});

check("mhSetLang handles all 7 languages without crashing", () => {
  const mhStart = html.indexOf("var MH_I18N = {");
  const mhEnd = html.indexOf("else mhWire();", mhStart) + "else mhWire();".length;
  const mhSrc = html.slice(mhStart, mhEnd);
  const mhEls: any[] = [{ getAttribute: () => "mhNotice", textContent: "NOTICE — test" }];
  const mhBtns: any[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"].map((l) => ({
    getAttribute: (a: string) => (a === "data-mhlang" ? l : null),
    classList: { toggle: () => {} },
    addEventListener: () => {},
  }));
  const ctx: any = {
    document: {
      // Dec 12, 2026 cleanup: the language build's mhSetLang also
      // stamps document.documentElement.lang — the stub carries it.
      documentElement: { setAttribute: () => {} },
      querySelectorAll: (sel: string) => (sel === "[data-mh]" ? mhEls : sel === "[data-mhlang]" ? mhBtns : []),
      getElementById: (id: string) => (id === "view-home" ? { setAttribute: () => {} } : id === "mhStickyBar" ? null : null),
      addEventListener: () => {}, readyState: "complete", body: { classList: { toggle: () => {} } },
    },
    setTimeout: () => {},
    addEventListener: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(mhSrc, ctx);
  for (const lang of ["en", "es", "ht", "fr", "pt", "zh", "ar"]) {
    vm.runInContext(`mhSetLang(${JSON.stringify(lang)})`, ctx);
    assert.equal(ctx.MH_LANG, lang, `MH_LANG should be ${lang}`);
    if (lang === "es") assert.ok(mhEls[0].textContent.startsWith("AVISO"));
    else if (lang === "ht") assert.ok(mhEls[0].textContent.startsWith("AVI"));
    else assert.equal(mhEls[0].textContent, "NOTICE — test");
  }
  vm.runInContext(`mhSetLang('en')`, ctx);
  assert.equal(mhEls[0].textContent, "NOTICE — test");
});

check("divs balanced", () => {
  assert.equal(html.split("<div").length, html.split("</div>").length, "div imbalance");
});

console.log(`\nCHEATSHEET-HOMEPAGE SMOKE: ${passed} checks passed`);
