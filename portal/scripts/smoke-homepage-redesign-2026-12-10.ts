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
//   (Historical note, Dec 12, 2026 cleanup: the tier model this
//   header describes was abolished Dec 10, 2026. The bundle now
//   prices on the flat model — complete selection = $999, a true
//   subset prices form-by-form at $250 — and the tier-era checks
//   below were rewritten to pin that model. The redesign-shape
//   checks were likewise updated to the current locked copy: flat
//   ladder line, $250 single-form strip, All 112 forms, the
//   Dec 11 powerful footer, Review $150 / $499 with Human Review
//   retired, AR-11 one flat $19.70, 59 locked Stripe prices.)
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
  assert.ok(home.includes("Start at $25 doing it yourself. Add help only where you need it: Review $150 a form · $499 a bundle · Prepared With You $250 a form · Prepared For You $450 a form."));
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
check("single-form strip shows the locked flat $250 prices + All 112 forms", () => {
  for (const s of ["I-485 · $250", "N-400 · $250", "I-765 · $250", "I-90 · $250", "All 112 forms"]) {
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
check("footer is the hub: the five powerful-footer columns (Dec 11), and every footer data-go lands on a real view", () => {
  // Dec 12, 2026 cleanup: the Dec 11 powerful footer replaced the
  // Services / Help / Company hub this check was written against.
  // The guard now pins the current footer: five columns, the
  // All-112-forms door, the safety column with the DV Hotline, the
  // not-USCIS strip, and resolvable in-page targets.
  const foot = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>"));
  for (const s of ["Find your form", "Bundles", "Free tools", "The three doors", "Help &amp; safety", "All 112 forms A–Z", "Safety information is always free", "National Domestic Violence Hotline", "1-800-799-7233", "Free 15-minute call — (772) 971-6129", "The Feet Washers, Inc. dba NIPTEI", "Fort Pierce, Florida"]) {
    assert.ok(foot.includes(s), `footer missing: ${s}`);
  }
  for (const m of foot.matchAll(/data-go="([^"]+)"/g)) {
    assert.ok(html.includes(`id="view-${m[1]}"`), `footer link target is not a view: ${m[1]}`);
  }
  assert.ok(foot.includes("not USCIS"), "footer not-USCIS line missing");
  assert.ok(!foot.includes("$"), "footer must state no prices (links, not restatements)");
});
check("VAWA view is byte-identical except the founder-ordered Review price token (now $150)", () => {
  const i = html.indexOf('id="view-vawa"');
  const seg = html.slice(i, html.indexOf("</section>", i));
  // The Review price inside the VAWA view moved with the locked
  // ladder ($99 -> $75 on Dec 10, then $150 in the Dec 10/11 flat
  // restructure). Normalizing the current token back to $99 must
  // reproduce the pinned bytes exactly — the teaching content,
  // examples and safety box are untouched. Hash re-pinned in the
  // Dec 12, 2026 cleanup: since the original pin, the only VAWA
  // content change was the verified Dec 11 prima facie sentence
  // (1 year / 180-day renewals, USCIS Policy Manual Vol. 3 Pt. D
  // Ch. 5), which is part of the bytes now pinned.
  // Hash re-pinned again Dec 12, 2026 (Final Sweep B item 2,
  // VAWA guide Phase-2 i18n): the only change since the last pin
  // is data-mh / data-mh-html ATTRIBUTES (keys mhx519–mhx535) on
  // the section's title, safety blocks, headings and help line —
  // verified: stripping exactly those attributes reproduces the
  // previous pin byte-for-byte, so no English content byte moved.
  const normalized = seg.replace("Review $150 per form", "Review $99 per form");
  assert.equal(
    createHash("sha256").update(normalized, "utf8").digest("hex"),
    "098cea086e456ada336c29377b310cf5943d4a4923c11db94eaaf6a0f4cc8f70",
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
check("complete bundle selection prices at the LOCKED $999 on the flat model (button total)", () => {
  // Dec 12, 2026 cleanup: priceBundleSelection now takes a method,
  // not a tier, and returns totalCents — the complete set is the
  // $999 bundle price, not its $1,250 form-by-form sum.
  const full = priceBundleSelection(FAMILY_BUNDLE_ALL_FORMS, "with_you");
  assert.equal(full.isFullBundle, true);
  assert.equal(full.totalCents, 99900);
  assert.equal(full.formByFormCents, 125000);
});
check("complete bundle stays ONE bundle selection at checkout (never priced form-by-form)", () => {
  const m = resolveBuyItemOrder({ form: "BUNDLE", method: "with_you", bundleSelectedForms: FAMILY_BUNDLE_ALL_FORMS });
  assert.deepEqual(m.bundleSelectedForms, FAMILY_BUNDLE_ALL_FORMS);
});
check("a true subset still prices form-by-form (flat $250 a form, no bundle saving)", () => {
  // The tier-era subset total was $1,874 (Standard); on the flat
  // model the same 5-form subset is 3 billable forms x $250 = $750.
  const subset = priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "with_you");
  assert.equal(subset.isFullBundle, false);
  assert.equal(subset.totalCents, 75000);
  const m = resolveBuyItemOrder({ form: "BUNDLE", method: "with_you", bundleSelectedForms: FAMILY_BUNDLE_PRIMARY_FORMS });
  assert.deepEqual(m.bundleSelectedForms, FAMILY_BUNDLE_PRIMARY_FORMS);
});
check("BuyForm defaults to the complete bundle and the questions take a form OUT on No", () => {
  assert.ok(buyFormSrc.includes("bundleForms[item.key] ?? FAMILY_BUNDLE_ALL_FORMS"), "selectedFormsFor fallback is not the complete bundle");
  assert.ok(!buyFormSrc.includes("?? FAMILY_BUNDLE_PRIMARY_FORMS"), "a primary-forms fallback is still live in BuyForm");
  assert.ok(buyFormSrc.includes('workPermitAnswer[item.key] === "no"'), "work-permit No does not remove I-765");
  assert.ok(buyFormSrc.includes('travelAnswer[item.key] === "no"'), "travel No does not remove I-131");
  assert.ok(buyFormSrc.includes("Yes — keep I-765") && buyFormSrc.includes("Yes — keep I-131"), "question labels not updated to keep semantics");
});
check("AR-11 is one flat $19.70 (its tier keys were retired Dec 10, 2026)", () => {
  // The tier-era AR-11 keys (ar-11_basic / _standard / _premium at
  // $20 / $40 / $60) no longer exist; AR-11 is a single locked price.
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "ar11")?.amountCents, 1970);
  assert.ok(!LOCKED_STRIPE_PRICES.some((p) => p.key.startsWith("ar-11_")), "retired AR-11 tier keys must not return");
  assert.ok(html.includes("$19.70"), "static AR-11 flat price missing");
});
check("locked Stripe prices still 59 (flat model + method ladder)", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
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
  assert.ok(diy.includes("Review — $150 per form"), "DIY strip must sit beside Review $150");
  assert.ok(!diy.includes("Human Review"), "retired Human Review must not return");
});
check("BuyForm Step-2 explanation carries the DIY message with the RFE truth", () => {
  assert.ok(buyFormSrc.includes("we give you the checklist and the filing guide"), "BuyForm DIY checklist/guide line missing");
  assert.ok(buyFormSrc.includes("answering it is NOT included in self-service"), "BuyForm RFE truth missing");
});
check("Review price: $150 / $499 in the ladder data, cart, and storefront card (Human Review retired)", () => {
  // Dec 12, 2026 cleanup: Review was re-locked at $150 / $499 in the
  // Dec 10 restructure and Human Review ($199) was retired into it;
  // the $75 / $398.90 figures this check once pinned are gone.
  const review = LOCKED_STRIPE_PRICES.find((p) => p.key === "review_form");
  const reviewBundle = LOCKED_STRIPE_PRICES.find((p) => p.key === "review_bundle");
  assert.equal(review?.amountCents, 15000);
  assert.equal(reviewBundle?.amountCents, 49900);
  // Untouched neighbours: DIY $25 / DIY Bundle $99.
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "diy_form")?.amountCents, 2500);
  assert.equal(LOCKED_STRIPE_PRICES.find((p) => p.key === "diy_bundle")?.amountCents, 9900);
  assert.ok(!LOCKED_STRIPE_PRICES.some((p) => p.key === "review_human"), "retired Human Review price must not return");
  assert.ok(html.includes('price:150,kind:"review"'), "static cart single-review price is not $150");
  assert.ok(html.includes('price:499,save:0,kind:"review"'), "static cart bundle-review price is not $499");
  const storefront = readFileSync(join(ROOT, "src", "app", "p", "[slug]", "page.tsx"), "utf8");
  assert.ok(storefront.includes("Your options on every service"), "storefront options card missing");
  assert.ok(storefront.includes("Review — $150 per form · Review Bundle $499"), "storefront ladder line missing");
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
  // Dec 12, 2026 cleanup: the language build put data-mh keys on the
  // group cells (<td data-mh="mhx…" colspan="5" …>), so the cell
  // pattern no longer pins the attribute order — the headings and
  // their order are what this check guards.
  const groups = [...tbl.matchAll(/<tr class="mh-group"><td[^>]*>([^<]+)<\/td><\/tr>/g)].map((m) => m[1]);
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
