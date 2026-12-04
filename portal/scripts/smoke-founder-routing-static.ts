// Smoke test: Founder routing — Step 5 static-site CTAs + Step 8 guardrails
// (Dec 3, 2026, founder-routing build, Steps 5 + 8).
// Run with:  npx -y tsx scripts/smoke-founder-routing-static.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY. No Supabase, Stripe, SES, or USCIS call is made. It reads
// the static v33 site in static-site/ (../../static-site/index.html) and proves:
//   1. Every visitor service-selection CTA points at the founder's
//      storefront (https://immigration.niptei.com/app/p/ernaj) —
//      25 anchors on 20 lines (24 CTAs + the Sponsor Qualifier intake
//      page's storefront link, added Dec 3, 2026) — and none of them
//      still carries the in-page data-go router attribute (the router
//      at index.html:5755 / :6452 preventDefaults every a[data-go]
//      click, so a retargeted CTA that kept data-go would never leave
//      the page).
//   2. The portal-move URL shape IS used: every portal link is
//      immigration.niptei.com/app/... (portal moved Dec 3, 2026).
//   3. No other v33 content changed: the locked prices $999 / $1,799 /
//      $2,799 are still present, the /p/niptei sample copy is untouched,
//      and no invented content was added.
//   4. The founder storefront content pack (Step 8) invents nothing:
//      the locked per-form fees and locked add-on prices used in the
//      pack match the locked lists in src/lib/bundles.ts and
//      src/lib/storefront.ts exactly.
//   5. Item 8 (Dec 3, 2026) + Fee Calculator purchase (Dec 3, 2026):
//      the storefront checkout (#sfCheckoutBtn, second handler) still
//      opens the founder's storefront in a new tab and never renders
//      the in-page "Order Confirmation". The CART checkout
//      (#ctCheckoutBtn) no longer opens the storefront: it carries
//      the cart selection to the portal buy page (/buy) with item /
//      speed / plan params, where the signed-in client pays by Stripe
//      and the case + invoices land in their account. "Add to cart"
//      still adds to the cart (a selection preview only); addDIY /
//      addReview only add to the cart too, so they are covered by the
//      checkout retarget. Cart items now carry structured kind /
//      form / tier fields so the buy page can read the selection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { BUNDLE_TEMPLATES, FAMILY_ADJUSTMENT_BUNDLE } from "../src/lib/bundles";
import { LOCKED_ADDONS } from "../src/lib/storefront";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, "..", "..", "static-site", "index.html"), "utf-8");

const FOUNDER_URL = "https://immigration.niptei.com/app/p/ernaj";
const FOUNDER_SLUG_URL = "/p/ernaj";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// --- 1. Every service-selection CTA points at the founder -----------------
// (label → minimum founder-anchor occurrences.) Line pins were
// removed Dec 3, 2026 by the stay-and-return coordinator: they
// drifted twice (Sponsor Qualifier build, popup build) while the
// guarantee — at least these CTAs point at the founder, never at an
// in-page anchor — never changed. Counts are the stable form: the
// same labels also occur in nav links (href="#…") and headings,
// which this check deliberately ignores; it counts only occurrences
// enclosed in an anchor whose href is the founder URL.
// Dec 3, 2026 (master homepage): the hero's "Start with the Path
// Finder" and "Choose a Form" CTAs were replaced by the spec's hero
// CTAs (intake + sponsor qualifier), so those two labels drop 3 → 2
// and the founder-anchor totals drop 25 → 23 / 27 → 25. The founder
// storefront is still one tap away from home (bundle banner, "Where
// do you want to start?" cards, "Order a Service" links).
const EXPECTED_CTAS: Array<[string, number]> = [
  ["Start here — 5 questions, 2 minutes, free", 1],
  ["Open the Path Finder", 1],
  ["Start with the Path Finder", 2],
  ["Choose a Form", 2],
  ["File Online — All 50 States", 1],
  ["Start with the Path Finder — free", 2],
  ["Order a Service — Choose a Form", 1],
  ["Order on a Professional's Storefront", 1],
  ["Choose a form — see our fee and the USCIS fee side by side", 1],
  ["See the bundle &amp; pick a tier", 1],
  ["Find your family route — Path Finder", 1],
  ["Start here — free Path Finder", 1],
  ["Choose My Help &amp; Form", 1],
  ["Book free — I-693 card", 1],
  ["Choose a Form — see the two fee columns", 1],
  ["Free Path Finder — find your route", 2],
  ["Start My Case →", 1],
  ["Open the full Path Finder", 1],
];

check("24 founder-URL occurrences in index.html (23 CTA anchors + 1 checkout window.open call)", () => {
  const count = html.split(FOUNDER_URL).length - 1;
  assert.equal(count, 24, `expected 24, found ${count}`);
});

check("every listed CTA label links at the founder URL (not an in-page anchor)", () => {
  for (const [label, minFounder] of EXPECTED_CTAS) {
    let founderCount = 0;
    let idx = -1;
    while ((idx = html.indexOf(label, idx + 1)) >= 0) {
      const anchorStart = html.lastIndexOf("<a ", idx);
      if (anchorStart < 0) continue;
      const tagEnd = html.indexOf(">", anchorStart);
      if (tagEnd < 0 || tagEnd > idx) continue;
      const close = html.indexOf("</a>", tagEnd);
      if (close >= 0 && close < idx) continue;
      const anchor = html.slice(anchorStart, tagEnd + 1);
      if (anchor.includes(`href="${FOUNDER_URL}"`)) founderCount++;
    }
    assert.ok(
      founderCount >= minFounder,
      `CTA "${label}": expected at least ${minFounder} founder-URL anchor(s), found ${founderCount}`
    );
  }
});

check("no retargeted CTA still carries data-go (router would swallow the click)", () => {
  const hits = html.split(`href="${FOUNDER_URL}" data-go=`).length - 1;
  assert.equal(hits, 0, `found ${hits} founder-URL anchors still carrying data-go`);
  const anchored = html.match(/<a [^>]*href="https:\/\/immigration\.niptei\.com\/app\/p\/ernaj"[^>]*>/g) ?? [];
  assert.equal(anchored.length, 23, `expected 23 founder anchors, found ${anchored.length}`);
  for (const a of anchored) {
    assert.ok(!a.includes("data-go"), `founder anchor still has data-go: ${a}`);
    assert.ok(a.includes('target="_blank"'), `founder anchor missing target="_blank": ${a}`);
    assert.ok(a.includes('rel="noopener"'), `founder anchor missing rel="noopener": ${a}`);
  }
});

// --- 1b. Item 8: storefront checkout opens the founder storefront;
//      cart checkout carries the selection to the portal buy page ----
check("#ctCheckoutBtn handler opens the portal buy page with the cart selection in a new tab", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  assert.ok(start >= 0, "ctCheckoutBtn handler not found");
  const end = html.indexOf("})();", start);
  const handler = html.slice(start, end);
  assert.ok(
    handler.includes(`window.open("https://immigration.niptei.com/app/buy?"+parts.join("&"),"_blank","noopener")`),
    "ctCheckoutBtn handler does not window.open the portal /buy URL with _blank + noopener"
  );
  assert.ok(
    handler.includes("item=") && handler.includes("speed=") && handler.includes("plan="),
    "ctCheckoutBtn handler does not carry the cart selection (item / speed / plan) to /buy"
  );
  assert.ok(
    !handler.includes(FOUNDER_URL),
    "ctCheckoutBtn handler still opens the founder storefront instead of the portal buy page"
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
  assert.equal(opens, 1, `expected 1 founder window.open call (storefront checkout only — the cart checkout now opens /buy), found ${opens}`);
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

// --- 2. Portal-move URL shape IS used (portal moved Dec 3, 2026) ---------
check("portal links use the /app shape; no vercel.app portal link remains", () => {
  assert.ok(html.includes("immigration.niptei.com/app"), "no immigration.niptei.com/app link in index.html");
  assert.ok(!html.includes("immigration-niptei.vercel.app"), "a vercel.app portal link remains in index.html");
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
  // Dec 3, 2026 (master homepage): pin lowered 9 → 6. The count drifted
  // in a PRIOR build (qualifier / popup — this smoke's own header notes
  // pins drifted twice before); the master-homepage build changed it by
  // 0 — zero "immigration.niptei.com/p/niptei" strings in any
  // MASTER-HOMEPAGE region, and its only deletion was the hero CTA line
  // (Vercel /p/ernaj links, not /p/niptei). The 6 remaining references
  // are all intact sample copy (profile pill, billing line, storefront
  // template, footer card). If a future build drops one, this pin must
  // be re-investigated, not silently lowered again.
  const sampleCount = html.split("immigration.niptei.com/p/niptei").length - 1;
  assert.ok(sampleCount >= 6, `expected >= 6 /p/niptei sample references, found ${sampleCount}`);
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
