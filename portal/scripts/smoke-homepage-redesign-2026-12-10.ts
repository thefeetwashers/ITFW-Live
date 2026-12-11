// Smoke test — HOMEPAGE REDESIGN + BUY-TOTAL FIX, Dec 10, 2026
// (built locally, NOT pushed; founder go + approval tap still
// required). Founder approved the redesign example verbatim
// (Dec 10 ~5:29 AM): "Yes — build it exactly like this example."
//
//   REDESIGN — the static homepage's home view is rebuilt to the
//   approved example: ONE slim top bar (brand + "Document
//   preparation · Not a law firm" + Menu + Cart; the top info
//   strip, the gold bar's duplicate Start button, the Path Finder
//   banner row, and the language explainer row are gone), the
//   approved hero (one H1, one primary Start Here button, one
//   quiet free-checks line, the free 15-minute call line), the 16
//   bundles with the working Fee Calculator machinery, a single-
//   form strip with locked from-prices, and a 3-step strip.
//   Everything that crowded the home view moved OFF it — intact —
//   into the new #explore view (second hero, path card, 3-path
//   card, 4-Gate, Translator's Certification, sign-off, featured
//   tools/services/how-it-works, Lawfully comparison, trackers,
//   and the footer's nationwide + email blocks). The menu stays
//   exactly the 12 doors; the FOOTER is the information hub
//   (Services / Help / Company) and every footer link lands on a
//   real view.
//
//   BUY-TOTAL FIX — the live check flagged the /app/buy button
//   showing $1,874 ("5 of 7 forms") for a client who had picked
//   the COMPLETE Family Bundle (Standard, $1,799) on the
//   homepage. Root cause: BuyForm's default bundle selection was
//   FAMILY_BUNDLE_PRIMARY_FORMS (5 forms — I-765/I-131 only
//   joined on a Yes answer), so a complete-bundle arrival was
//   priced as a subset. Fix: the default selection is now
//   FAMILY_BUNDLE_ALL_FORMS (all 7); the questions take a form
//   OUT on No. priceBundleSelection already returned the locked
//   bundle price for all 7 (I-130A and I-693 contribute $0), and
//   resolveBuyItemOrder already kept the single bundle key for a
//   complete selection — so button total AND checkout charge are
//   the bundle price, while a true subset still prices
//   form-by-form.
//
// Run with:  npx -y tsx scripts/smoke-homepage-redesign-2026-12-10.ts
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveBuyItemOrder } from "../src/lib/feeCalculatorPurchase";
import {
  FAMILY_BUNDLE_ALL_FORMS,
  FAMILY_BUNDLE_PICKER_FORMS,
  FAMILY_BUNDLE_PRIMARY_FORMS,
  priceBundleSelection,
} from "../src/lib/intakeCalculator";
import { LOCKED_STRIPE_PRICE_COUNT, LOCKED_STRIPE_PRICES } from "../src/lib/stripePrices";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");
const buyFormSrc = readFileSync(join(ROOT, "src", "app", "buy", "BuyForm.tsx"), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

const homeStart = html.indexOf('id="view-home"');
const homeEnd = html.indexOf('id="view-explore"');
const home = html.slice(homeStart, homeEnd);
const explore = html.slice(homeEnd, html.indexOf('id="view-hub"', homeEnd));

// ---- Redesign: home view shape ----
check("home view has exactly ONE h1 — the approved headline", () => {
  assert.equal([...home.matchAll(/<h1/g)].length, 1);
  assert.ok(home.includes("Tell us your situation. See your price. Start your case."));
  assert.ok(!home.includes("Find your bundle. See your price."), "second hero still on home");
});
check("home order: hero -> 16 bundles -> single forms -> 3 steps", () => {
  const idx = ['id="mh-bundles"', 'id="mh-singleforms"', 'id="mh-steps"'].map((s) => home.indexOf(s));
  assert.ok(idx.every((v) => v > 0));
  assert.ok(idx[0] < idx[1] && idx[1] < idx[2]);
});
check("hero: ladder line + one quiet free-checks line + call line (Start Here button replaced by the question block)", () => {
  assert.ok(home.includes("Start at $25 doing it yourself. Add help only where you need it: Review $75 a form · $398.90 a bundle · or we prepare it for you."));
  assert.ok(!home.includes("Start Here — 5 questions, free"), "the lone Start Here button should be gone from the hero");
  assert.ok(home.includes("2026 Changes Check") && home.includes("Sponsor Qualifier") && home.includes("Packet Health Check"));
  assert.ok(home.includes("free 15-minute call") && home.includes("(772) 971-6129"));
});
check("crowding blocks are OFF the home view (no Lawfully, no featured tools, no second price table)", () => {
  for (const s of ["Lawfully", "Featured tools", "Green Card Bundle — Save on the bundle", "Where do you want to start?"]) {
    assert.ok(!home.includes(s), `still on home: ${s}`);
  }
});
check("moved content is intact in the explore view (nothing deleted)", () => {
  for (const s of [
    "Find your bundle. See your price. Start your case.",
    "Choose your help — 3 ways, your choice",
    "Before You Mail — the 4-Gate Check",
    "Translator's Certification — 8 CFR § 103.2(b)(3)",
    "Why NIPTEI beats Lawfully — 20 reasons",
    'id="mh-tools"',
    "startlink-form",
  ]) {
    assert.ok(explore.includes(s), `missing from explore: ${s}`);
  }
});
check("single-form strip shows the locked from-prices + All 107 forms", () => {
  for (const s of ["I-485 · from $750", "N-400 · from $199", "I-765 · from $129", "I-90 · from $129", "All 107 forms"]) {
    assert.ok(home.includes(s), `missing: ${s}`);
  }
  assert.ok(home.includes("Government fees are always shown separately"));
});
check("5-step strip: the full flow, ending with the post-signing line", () => {
  for (const s of ["Answer 5 questions", "See your forms &amp; price", "Start your case", "Pay in Full or Pay in 3", "Sign the payment agreement", "50% missed-payment rule", "non-refundable service fee"]) {
    assert.ok(home.includes(s), `missing: ${s}`);
  }
  assert.ok(home.includes("After you sign, your case opens in your portal and you see every next step, every document, every deadline."));
});

// ---- Redesign: slim header + 12 doors + footer hub ----
check("slim header: top strip, banner row, explainer row, and duplicate Start button are gone", () => {
  assert.ok(!html.includes('class="topbar"'));
  assert.ok(!html.includes('class="pfbanner"'));
  assert.ok(!html.includes('class="langbar-global"'));
  assert.ok(!html.includes('class="lt-start"'));
  assert.ok(html.includes("Document preparation · Not a law firm"));
  assert.ok(html.includes('id="rd-slim-header"'));
  // the machinery the header still carries
  assert.ok(html.includes('id="cartOpen"') && html.includes('id="cartCount"'));
  assert.ok(html.includes('id="burger"') && html.includes('id="langMenuBtn"') && html.includes('id="listenMenuBtn"'));
});
check("menu is exactly the 12 approved doors, in order", () => {
  const nav = html.slice(html.indexOf('id="mainNav"'), html.indexOf("</nav>", html.indexOf('id="mainNav"')));
  const labels = [...nav.matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1].trim());
  assert.deepEqual(labels, [
    "Home", "Start Here", "Bundles & Prices", "Free Checks", "Forms & Filing", "Track My Case",
    "Interview & After", "Help & Crisis", "Find a Professional", "Learn", "For Professionals", "Log In",
  ]);
});
check("footer is the hub: Services / Help / Company, and every footer data-go lands on a real view", () => {
  const foot = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>"));
  for (const s of ["<b>Services</b>", "<b>Help</b>", "<b>Company</b>", "All 16 Bundles", "All 107 Forms", "Fee Calculator", "Membership", "Case Tracker", "Interview Prep", "VAWA &amp; Safety", "Find an Attorney / DOJ", "How We Are Real", "Privacy", "Terms", "Contact"]) {
    assert.ok(foot.includes(s), `footer missing: ${s}`);
  }
  for (const m of foot.matchAll(/data-go="([^"]+)"/g)) {
    assert.ok(html.includes(`id="view-${m[1]}"`), `footer link target is not a view: ${m[1]}`);
  }
  assert.ok(foot.includes("Government fees change. Confirm the current fee at uscis.gov/fees before you pay."));
  for (const l of ["English", "Español", "Kreyòl Ayisyen", "Français", "Português", "中文", "العربية"]) {
    assert.ok(foot.includes(l), `footer missing language: ${l}`);
  }
});
check("VAWA view is byte-identical except the founder-ordered Review price token ($99 -> $75, Dec 10)", () => {
  const i = html.indexOf('id="view-vawa"');
  const seg = html.slice(i, html.indexOf("</section>", i));
  // The Dec 10 founder price change (Review $99 -> $75, EVERYWHERE)
  // touched exactly one token inside the VAWA view. Normalizing that
  // token back must reproduce the pre-redesign bytes exactly — the
  // teaching content, examples and safety box are untouched.
  const normalized = seg.replace("Review $75 per form", "Review $99 per form");
  assert.equal(
    createHash("sha256").update(normalized, "utf8").digest("hex"),
    "bb2bfa15e9e2f0e44dc8a5956b1e7d46c36a0786c40818a6321dc4730d2d05f5",
  );
});
check("no street address anywhere (JSON-LD stays clean)", () => {
  assert.ok(!html.includes("118 North 9th") && !html.includes("118 N 9th"));
});

// ---- Buy-total fix ----
check("FAMILY_BUNDLE_ALL_FORMS is all 7 picker forms in filing order", () => {
  assert.deepEqual(FAMILY_BUNDLE_ALL_FORMS, ["I-130", "I-485", "I-130A", "I-864", "I-765", "I-131", "I-693"]);
  assert.deepEqual(FAMILY_BUNDLE_ALL_FORMS, FAMILY_BUNDLE_PICKER_FORMS.map((f) => f.code));
});
check("complete bundle selection prices at the LOCKED bundle price on every tier (button total)", () => {
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_ALL_FORMS, "basic").tierTotalCents, 99900);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_ALL_FORMS, "standard").tierTotalCents, 179900);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_ALL_FORMS, "premium").tierTotalCents, 279900);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_ALL_FORMS, "standard").isFullBundle, true);
});
check("complete bundle resolves to ONE bundle tier selection at checkout (never form-by-form)", () => {
  const m = resolveBuyItemOrder({ form: "BUNDLE", tier: "standard", bundleSelectedForms: FAMILY_BUNDLE_ALL_FORMS });
  assert.deepEqual(m.tierSelections, [{ key: "family-adjustment-bundle", tier: "standard" }]);
});
check("a true subset still prices form-by-form (the old $1,874 is a subset price, not the bundle)", () => {
  const subset = priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "standard");
  assert.equal(subset.isFullBundle, false);
  assert.equal(subset.tierTotalCents, 187400);
  const m = resolveBuyItemOrder({ form: "BUNDLE", tier: "standard", bundleSelectedForms: FAMILY_BUNDLE_PRIMARY_FORMS });
  assert.equal(m.tierSelections.length, 5);
  assert.ok(m.tierSelections.every((s) => s.key !== "family-adjustment-bundle"));
});
check("BuyForm defaults to the complete bundle and the questions take a form OUT on No", () => {
  assert.ok(buyFormSrc.includes("bundleForms[item.key] ?? FAMILY_BUNDLE_ALL_FORMS"), "selectedFormsFor fallback is not the complete bundle");
  assert.ok(!buyFormSrc.includes("?? FAMILY_BUNDLE_PRIMARY_FORMS"), "a primary-forms fallback is still live in BuyForm");
  assert.ok(buyFormSrc.includes('workPermitAnswer[item.key] === "no"'), "work-permit No does not remove I-765");
  assert.ok(buyFormSrc.includes('travelAnswer[item.key] === "no"'), "travel No does not remove I-131");
  assert.ok(buyFormSrc.includes("Yes — keep I-765") && buyFormSrc.includes("Yes — keep I-131"), "question labels not updated to keep semantics");
});
check("AR-11 Basic is $20 (founder note Dec 10); Standard / Premium unchanged; DIY stays $25", () => {
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "ar-11_basic")?.amountCents, 2000);
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "ar-11_standard")?.amountCents, 4000);
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "ar-11_premium")?.amountCents, 6000);
  assert.ok(html.includes('[20,40,60],25,"Tell USCIS your new address'), "static AR-11 tiers / DIY field wrong");
});
check("locked Stripe prices still 132", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
});

// ---- Founder additions (Dec 10, ~5:39 AM) + confirmed Review price change ----
check("Register / Sign Up and Log In are visible in the brand bar row (not lost in the slim header)", () => {
  const header = html.slice(html.indexOf('<header class="site">'), html.indexOf("</header>"));
  // Dec 11, 2026 (Header/Nav redesign): the header Register button
  // now opens the /join door-picker (Client / Preparer /
  // Attorney-DOJ); registration itself still lives at /register.
  assert.ok(header.includes('href="https://immigration.niptei.com/app/join"'), "Register link missing from header");
  assert.ok(header.includes("Register / Sign Up"), "Register label missing");
  assert.ok(header.includes('href="https://immigration.niptei.com/app/login"'), "Log In link missing from header");
});
check("footer carries the news/updates links on real targets", () => {
  const foot = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>"));
  assert.ok(foot.includes("USCIS Updates &amp; Changes"), "footer missing USCIS Updates & Changes");
  assert.ok(foot.includes('href="https://immigration.niptei.com/app/free-tools/2026-changes"'), "2026-changes link missing");
  assert.ok(foot.includes("News &amp; Deadlines") && foot.includes('data-go="news"'), "News & Deadlines link missing");
  assert.ok(html.includes('id="view-news"'), "view-news target missing");
});
check("home view carries the DIY self-service message with the RFE truth", () => {
  const home = html.slice(html.indexOf('id="view-home"'), html.indexOf('id="view-explore"'));
  const diy = home.slice(home.indexOf('id="mh-diy"'), home.indexOf('id="mh-singleforms"'));
  assert.ok(diy.includes("You can file it yourself — DIY is $25 per form ($99 for a DIY bundle)"), "DIY wording missing");
  assert.ok(diy.includes("checklist and the filing guide"), "checklist/guide promise missing");
  assert.ok(diy.includes("answering it is <b>NOT</b> included in self-service"), "RFE truth missing");
  assert.ok(diy.includes("Review — $75 per form") && diy.includes("Human Review — $199"), "DIY strip must sit beside Review / Human Review");
});
check("BuyForm Step-2 explanation carries the DIY message with the RFE truth", () => {
  assert.ok(buyFormSrc.includes("we give you the checklist and the filing guide"), "BuyForm DIY checklist/guide line missing");
  assert.ok(buyFormSrc.includes("answering it is NOT included in self-service"), "BuyForm RFE truth missing");
});
check("Review price change: $75 / $398.90 in the ladder data, cart, and storefront card", () => {
  const review = LOCKED_STRIPE_PRICES.find((p) => p.key === "review_form");
  const reviewBundle = LOCKED_STRIPE_PRICES.find((p) => p.key === "review_bundle");
  assert.equal(review?.amountCents, 7500);
  assert.equal(reviewBundle?.amountCents, 39890);
  // Untouched neighbours: DIY $25 / DIY Bundle $99 / Review + Human Review $199.
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "diy_form")?.amountCents, 2500);
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "diy_bundle")?.amountCents, 9900);
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "review_human")?.amountCents, 19900);
  assert.ok(html.includes('price:75,kind:"review"'), "static cart single-review price is not $75");
  assert.ok(html.includes('price:398.90,save:51.10,kind:"review"'), "static cart bundle-review price is not $398.90");
  const storefront = readFileSync(join(ROOT, "src", "app", "p", "[slug]", "page.tsx"), "utf8");
  assert.ok(storefront.includes("Your options on every service"), "storefront options card missing");
  assert.ok(storefront.includes("Review — $75 per form · Review Bundle $398.90 · Human Review — $199"), "storefront ladder line missing");
  assert.ok(storefront.includes("answering\n                it is NOT included in self-service") || storefront.includes("is NOT included in self-service"), "storefront RFE truth missing");
});

// ---- Expert improvements (founder-approved Dec 10, ~5:46 AM) ----
check("question block: What do you need? with the four answers wired to pfGo", () => {
  const need = home.slice(home.indexOf('id="mh-need"'), home.indexOf('id="mh-bundles"'));
  assert.ok(need.includes("What do you need?"));
  for (const s of ["Family Green Card", "Citizenship", "Renewal or TPS", "Not Sure"]) {
    assert.ok(need.includes(s), `question block missing: ${s}`);
  }
  for (const k of ["pfGo('family')", "pfGo('citizenship')", "pfGo('renewal')", "pfGo('none')"]) {
    assert.ok(need.includes(k), `question block not wired: ${k}`);
  }
  assert.ok(html.includes('function pfGo(kind)'), "pfGo is not defined");
  assert.ok(html.includes('goal.value="greencard"') && html.includes('who.value="self-citizen"') && html.includes('goal.value="citizenship"') && html.includes('goal.value="renewal"'), "pfGo preselect mappings missing");
});
check("bundles grouped under the 4 plain headings, every bundle exactly once, in group order", () => {
  const tbl = home.slice(home.indexOf('id="mh-bundles"'), home.indexOf('id="mh-diy"'));
  const groups = [...tbl.matchAll(/<tr class="mh-group"><td colspan="5"[^>]*>([^<]+)<\/td><\/tr>/g)].map((m) => m[1]);
  assert.deepEqual(groups, ["Family", "Citizenship &amp; Renewals", "Protection", "Work &amp; Status"]);
  const nums = [...tbl.matchAll(/<b>(\d+) · /g)].map((m) => Number(m[1]));
  assert.deepEqual(nums, [1, 2, 3, 12, 5, 6, 4, 9, 8, 7, 13, 14, 15, 16, 11, 10]);
});
check("Family Bundle full card sits inside the Family group with the trust line", () => {
  const bundles = home.slice(home.indexOf('id="mh-bundles"'), home.indexOf('id="mh-diy"'));
  const cardAt = bundles.indexOf("Family Bundle — see both fees, always separate");
  assert.ok(cardAt > bundles.indexOf(">Family</h3>"), "card is not under the Family heading");
  assert.ok(cardAt < bundles.indexOf("<table>"), "card is not before the table");
  assert.ok(bundles.includes("Prepared by The Feet Washers, Inc.") && bundles.includes('data-go="checkreal"') && bundles.includes("Check how we are real →"));
  assert.ok(!home.slice(0, home.indexOf('id="mh-need"')).includes("Family Bundle — see both fees"), "card still in the hero");
});
check("top bar carries EN / ES / HT quick language words on the existing gl-langbtn mechanism", () => {
  const header = html.slice(html.indexOf('<header class="site">'), html.indexOf("</header>"));
  for (const g of ["en", "es", "ht"]) {
    assert.ok(header.includes(`data-glang="${g}"`), `top bar missing data-glang=${g}`);
  }
  const authrow = header.slice(header.indexOf('class="authrow"'));
  assert.ok(authrow.includes('data-glang="es"') && authrow.includes('data-glang="ht"'), "quick words are not in the auth row");
});

console.log(`\n${passed} checks passed — smoke-homepage-redesign-2026-12-10`);
