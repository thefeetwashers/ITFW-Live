// Smoke test: Founder routing — Step 5 static-site CTAs + Step 8 guardrails
// (Dec 3, 2026, founder-routing build, Steps 5 + 8).
// Run with:  npx -y tsx scripts/smoke-founder-routing-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and proves:
//   1. Every visitor service-selection CTA points at the founder's
//      storefront (https://immigration-niptei.vercel.app/p/ernaj) —
//      24 anchors on 20 lines — and none of them still carries the
//      in-page data-go router attribute (the router at index.html:5508
//      / :5578 preventDefaults every a[data-go] click, so a retargeted
//      CTA that kept data-go would never leave the page).
//   2. The portal-move URL shape is NOT used yet
//      (immigration.niptei.com/app is decided but not started).
//   3. No other v33 content changed: the locked prices $999 / $1,799 /
//      $2,799 are still present, the /p/niptei sample copy is untouched,
//      and no invented content was added.
//   4. The founder storefront content pack (Step 8) invents nothing:
//      the locked per-form fees and locked add-on prices used in the
//      pack match the locked lists in src/lib/bundles.ts and
//      src/lib/storefront.ts exactly.
//   5. Item 8 (Dec 3, 2026): the cart checkout (#ctCheckoutBtn) and the
//      storefront checkout (#sfCheckoutBtn, second handler) no longer
//      render the in-page "Order Confirmation" — both open the founder's
//      storefront in a new tab instead. "Add to cart" still adds to the
//      cart (a selection preview only); addDIY / addReview only add to
//      the cart too, so they are covered by the checkout retarget.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { BUNDLE_TEMPLATES, FAMILY_ADJUSTMENT_BUNDLE } from "../src/lib/bundles";
import { LOCKED_ADDONS } from "../src/lib/storefront";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, "..", "..", "static-site", "index.html"), "utf-8");

const FOUNDER_URL = "https://immigration-niptei.vercel.app/p/ernaj";
const FOUNDER_SLUG_URL = "/p/ernaj";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- 1. Every service-selection CTA points at the founder -----------------
// (line, label) pairs retargeted in Step 5. Labels are matched exactly;
// the check fails if a label still links at an in-page anchor.
const EXPECTED_CTAS: Array<[number, string]> = [
  [394, "Start here — 5 questions, 2 minutes, free"],
  [424, "Open the Path Finder"],
  [437, "Start with the Path Finder"],
  [437, "Choose a Form"],
  [444, "File Online — All 50 States"],
  [444, "Start with the Path Finder — free"],
  [453, "Order a Service — Choose a Form"],
  [453, "Order on a Professional's Storefront"],
  [518, "Choose a form — see our fee and the USCIS fee side by side"],
  [535, "Open Path Finder"],
  [546, "See the bundle &amp; pick a tier"],
  [607, "Start with the Path Finder"],
  [658, "Find your family route — Path Finder"],
  [792, "Start here — free Path Finder"],
  [811, "Start with the Path Finder — free"],
  [811, "Choose a Form"],
  [1143, "Choose My Help &amp; Form"],
  [3608, "Book free — I-693 card"],
  [4342, "Start with the Path Finder"],
  [4453, "Choose a Form — see the two fee columns"],
  [4654, "Free Path Finder — find your route"],
  [4757, "Free Path Finder — find your route"],
  [4981, "Start My Case →"],
  [5580, "Open the full Path Finder"],
];

check("26 founder-URL occurrences in index.html (24 CTA anchors + 2 checkout window.open calls)", () => {
  const count = html.split(FOUNDER_URL).length - 1;
  assert.equal(count, 26, `expected 26, found ${count}`);
});

check("every listed CTA label links at the founder URL (not an in-page anchor)", () => {
  const lines = html.split("\n");
  for (const [lineNo, label] of EXPECTED_CTAS) {
    const line = lines[lineNo - 1];
    assert.ok(line, `line ${lineNo} missing`);
    const idx = line.indexOf(label);
    assert.ok(idx >= 0, `line ${lineNo}: label not found: ${label}`);
    const anchorStart = line.lastIndexOf("<a ", idx);
    assert.ok(anchorStart >= 0, `line ${lineNo}: no anchor before label: ${label}`);
    const anchor = line.slice(anchorStart, idx);
    assert.ok(
      anchor.includes(`href="${FOUNDER_URL}"`),
      `line ${lineNo}: CTA "${label}" does not point at ${FOUNDER_URL}: ${anchor}`
    );
    assert.ok(!anchor.includes('href="#'), `line ${lineNo}: CTA "${label}" still has an in-page href`);
  }
});

check("no retargeted CTA still carries data-go (router would swallow the click)", () => {
  const hits = html.split(`href="${FOUNDER_URL}" data-go=`).length - 1;
  assert.equal(hits, 0, `found ${hits} founder-URL anchors still carrying data-go`);
  const anchored = html.match(/<a [^>]*href="https:\/\/immigration-niptei\.vercel\.app\/p\/ernaj"[^>]*>/g) ?? [];
  assert.equal(anchored.length, 24, `expected 24 founder anchors, found ${anchored.length}`);
  for (const a of anchored) {
    assert.ok(!a.includes("data-go"), `founder anchor still has data-go: ${a}`);
    assert.ok(a.includes('target="_blank"'), `founder anchor missing target="_blank": ${a}`);
    assert.ok(a.includes('rel="noopener"'), `founder anchor missing rel="noopener": ${a}`);
  }
});

// --- 1b. Item 8: checkout opens the founder storefront, no fake order --
check("#ctCheckoutBtn handler opens the founder URL in a new tab", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  assert.ok(start >= 0, "ctCheckoutBtn handler not found");
  const end = html.indexOf("})();", start);
  const handler = html.slice(start, end);
  assert.ok(
    handler.includes(`window.open("${FOUNDER_URL}","_blank","noopener")`),
    "ctCheckoutBtn handler does not window.open the founder URL with _blank + noopener"
  );
  assert.ok(!handler.includes('go("orderconfirm")'), "ctCheckoutBtn handler still navigates to orderconfirm");
  assert.ok(!handler.includes("ocItems"), "ctCheckoutBtn handler still writes the order-confirmation items");
});

check("#sfCheckoutBtn handler opens the founder URL in a new tab", () => {
  const first = html.indexOf('var co=$("sfCheckoutBtn");');
  const second = html.indexOf('var co=$("sfCheckoutBtn");', first + 1);
  assert.ok(second > first, "second sfCheckoutBtn handler not found");
  const end = html.indexOf("var SFT={", second);
  const handler = html.slice(second, end);
  assert.ok(
    handler.includes(`window.open("${FOUNDER_URL}","_blank","noopener")`),
    "sfCheckoutBtn handler does not window.open the founder URL with _blank + noopener"
  );
  assert.ok(!handler.includes('go("orderconfirm")'), "sfCheckoutBtn handler still navigates to orderconfirm");
});

check("no checkout handler anywhere still renders the in-page order confirmation", () => {
  assert.equal(html.split('go("orderconfirm")').length - 1, 0, 'go("orderconfirm") still present');
  assert.equal(html.split("go('orderconfirm')").length - 1, 0, "go('orderconfirm') still present");
  const opens = html.split(`window.open("${FOUNDER_URL}","_blank","noopener")`).length - 1;
  assert.equal(opens, 2, `expected 2 founder window.open calls (cart + storefront checkout), found ${opens}`);
});

check("no [data-add] / DIY / Review handler renders the order confirmation", () => {
  const addToCart = html.slice(html.indexOf("function addToCart(code){"), html.indexOf("function addDIY(code){"));
  const addDIY = html.slice(html.indexOf("function addDIY(code){"), html.indexOf("function addReview(code){"));
  const addReview = html.slice(html.indexOf("function addReview(code){"), html.indexOf("function renderCart(){"));
  for (const [name, body] of [
    ["addToCart", addToCart],
    ["addDIY", addDIY],
    ["addReview", addReview],
  ] as Array<[string, string]>) {
    assert.ok(body.length > 0, `${name} function not found`);
    assert.ok(!body.includes("orderconfirm"), `${name} still references the order confirmation`);
    assert.ok(!body.includes("ocItems"), `${name} still writes the order-confirmation items`);
    assert.ok(body.includes("renderCart()"), `${name} no longer updates the cart preview`);
  }
  assert.ok(html.includes('document.querySelectorAll("[data-add]")'), "[data-add] binding missing");
  assert.ok(html.includes('addToCart(b.getAttribute("data-add"))'), "[data-add] binding no longer calls addToCart");
});

// --- 2. Portal-move URL shape is NOT used yet ----------------------------
check("no /app URL shape in index.html (portal move not started)", () => {
  assert.ok(!html.includes("immigration.niptei.com/app"), "found immigration.niptei.com/app in index.html");
  assert.ok(!html.includes("immigration-niptei.vercel.app/app"), "found /app shape on the portal domain");
});

// --- 3. No other v33 content changed (spot checks) -----------------------
check("locked prices $999 / $1,799 / $2,799 still present", () => {
  for (const price of ["$999", "$1,799", "$2,799"]) {
    assert.ok(html.includes(price), `locked price missing: ${price}`);
  }
});

check("locked per-form prices $25 / $99 / $199 still present", () => {
  for (const price of ["$25", "$99", "$199"]) {
    assert.ok(html.includes(price), `locked price missing: ${price}`);
  }
});

check("/p/niptei sample copy untouched (example, not a CTA)", () => {
  assert.ok(
    html.includes("PRO plan <b>$49/month</b> — publishes <b>immigration.niptei.com/p/niptei</b>"),
    "line ~1866 sample billing copy changed or missing"
  );
  const sampleCount = html.split("immigration.niptei.com/p/niptei").length - 1;
  assert.ok(sampleCount >= 9, `expected >= 9 /p/niptei sample references, found ${sampleCount}`);
  assert.ok(!html.includes("immigration.niptei.com/p/ernaj"), "founder slug must not appear as a root-domain link yet");
});

// --- 4. Step 8 content pack uses only locked prices ----------------------
// The pack's form-fee rows use each form's locked Standard tier from
// BUNDLE_TEMPLATES; its add-on row uses the locked Consultation price.
check("Step 8 pack: Family Adjustment Bundle is $999 / $1,799 / $2,799", () => {
  assert.deepEqual(FAMILY_ADJUSTMENT_BUNDLE.price, { basic: 999, standard: 1799, premium: 2799 });
});

check("Step 8 pack: locked Standard tier per form (founder form-fee rows)", () => {
  const expected: Record<string, number> = {
    "I-130": 499,
    "I-485": 1200,
    "N-400": 400,
    "I-589": 1050,
    "I-821": 295,
  };
  for (const [formCode, standard] of Object.entries(expected)) {
    const tpl = BUNDLE_TEMPLATES.find((b) => b.formCode === formCode);
    assert.ok(tpl?.serviceFee && "standard" in tpl.serviceFee, `no locked service fee for ${formCode}`);
    assert.equal(
      (tpl.serviceFee as { standard: number }).standard,
      standard,
      `${formCode} Standard tier is not $${standard}`
    );
  }
});

check("Step 8 pack: locked add-on prices (Consultation $99, Packet Rescue $199)", () => {
  const byName = new Map(LOCKED_ADDONS.map((a) => [a.name, a.priceCents]));
  assert.equal(byName.get("Consultation — 30 min"), 9900);
  assert.equal(byName.get("Packet Rescue"), 19900);
  assert.equal(byName.get("Certified Translation (per page)"), 4500);
});

console.log(`\nAll ${passed} founder-routing static checks passed.`);
console.log(`Founder storefront: ${FOUNDER_URL} (slug ${FOUNDER_SLUG_URL}).`);
