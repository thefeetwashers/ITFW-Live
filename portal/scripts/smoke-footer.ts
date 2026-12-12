// Smoke — Part 9, the powerful footer (Dec 11, 2026): one
// content plan on the portal layout footer AND the static
// homepage footer; every link resolves to a real route; no price
// is restated (links, not restatements — the no-duplicate rule);
// the Florida § 501.1391 blocks are untouched in both.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { allFormPageCodes } from "../src/lib/formPages";
import { BUNDLE_PAGES } from "../src/lib/bundlePages";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-footer (Part 9)");

const APP = "https://immigration.niptei.com/app";

function routeExists(pathname: string): boolean {
  const clean = pathname.split("#")[0];
  if (clean === "" || clean === "/") return true;
  // Dynamic segments resolve against their data sources.
  const formMatch = clean.match(/^\/forms\/([^/]+)$/);
  if (formMatch) return allFormPageCodes().includes(formMatch[1]);
  const bundleMatch = clean.match(/^\/bundles\/([^/]+)$/);
  if (bundleMatch) return BUNDLE_PAGES.some((b) => b.slug === bundleMatch[1]);
  if (clean.startsWith("/forms/") || clean.startsWith("/bundles/")) return false;
  // Static routes: a page.tsx at the path (route groups stripped).
  return existsSync(join(root, "src/app", clean, "page.tsx"));
}

function assertLinksResolve(links: string[], surface: string) {
  assert.ok(links.length >= 20, `${surface}: the footer carries the full link plan (${links.length})`);
  for (const href of links) {
    if (href.startsWith("tel:")) {
      assert.ok(
        href === "tel:+17729716129" || href === "tel:+18007997233",
        `${surface}: unexpected phone link ${href}`,
      );
      continue;
    }
    const pathname = (href.startsWith(APP) ? href.slice(APP.length) : href).split("?")[0];
    assert.ok(
      routeExists(pathname),
      `${surface}: footer link ${href} must resolve to a real route`,
    );
  }
}

// --- Portal footer -----------------------------------------------------------
const footerSrc = read("src/components/layout/SiteFooter.tsx");
const portalLinks = [...footerSrc.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);

check("portal footer: five columns, every link resolves", () => {
  for (const heading of ["Find your form", "Bundles", "Free tools", "The three doors", "Help & safety"]) {
    assert.ok(footerSrc.includes(heading), `missing column: ${heading}`);
  }
  assertLinksResolve(portalLinks, "portal footer");
});
check("portal footer: the required doors, tools and safety links", () => {
  for (const href of [
    "/forms", "/forms/I-130", "/forms/I-485", "/forms/I-765", "/forms/N-400", "/forms/I-90",
    "/bundles", "/bundles/family-adjustment", "/bundles/k1-fiance", "/bundles/citizenship",
    "/bundles/humanitarian-asylum",
    "/free-tools/sponsor-income", "/free-tools/2026-changes", "/diy",
    "/free-tools/visa-bulletin", "/news",
    "/join#door-client", "/join#door-preparer", "/join#door-attorney",
    "/promise", "/professionals", "/safety",
    "tel:+17729716129", "tel:+18007997233",
  ]) {
    assert.ok(portalLinks.includes(href), `portal footer is missing ${href}`);
  }
  assert.ok(footerSrc.includes("Safety information is always free"));
  assert.ok(footerSrc.includes("Free 15-minute call — (772) 971-6129"));
  assert.ok(footerSrc.includes("National Domestic Violence Hotline — 1-800-799-7233"));
});
check("portal footer: bottom strip + no price restated anywhere in it", () => {
  assert.ok(footerSrc.includes("Immigration with NIPTEI is not USCIS and is not affiliated with the U.S. government."));
  assert.ok(footerSrc.includes("The Feet Washers, Inc. dba NIPTEI · Fort Pierce, Florida"));
  assert.ok(!footerSrc.includes("$"), "the footer links to prices — it never restates one");
});
check("layout: footer mounted once, the § 501.1391 notice block unchanged beside it", () => {
  const layout = read("src/app/layout.tsx");
  assert.ok(layout.includes("<SiteFooter />"));
  assert.ok(layout.includes("<FloridaNotice />"), "the statutory notice still renders in the footer");
  const notice = read("src/lib/floridaNotice.ts");
  assert.ok(notice.includes("I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW"), "the statutory text is intact");
});

// --- Static homepage footer ----------------------------------------------------
const home = read("../static-site/index.html");
// Frontend replacement (Dec 12, 2026): the static footer now carries the
// artifact's five-column grid (nx-foot-grid). Per the approved design
// (A-16) the only prices in the footer are the three anchors — Family
// $999, Asylum $850, preparer $49/mo.
const blockStart = home.indexOf('<div class="nx-foot-grid">');
assert.ok(blockStart > -1, "the static footer carries the platform columns");
const blockEnd = home.indexOf('<!-- MASTER-HOMEPAGE:FOOTER-DISCLOSURE -->', blockStart);
assert.ok(blockEnd > blockStart, "the static footer columns end where the disclosure block begins");
const block = home.slice(blockStart, blockEnd);
const staticLinks = [...block.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

check("static footer: the same five columns, every link resolves", () => {
  for (const heading of ["Find Your Form", "Bundles", "Free Tools", "The Three Doors", "Help &amp; Safety"]) {
    assert.ok(block.includes(heading), `static footer missing column: ${heading}`);
  }
  assertLinksResolve(staticLinks, "static footer");
  const prices = [...new Set([...block.matchAll(/\$\d[\d,]*/g)].map((m) => m[0]))].sort();
  assert.deepEqual(prices, ["$49", "$850", "$999"], "the footer carries only the three anchor prices");
});
check("static footer: bottom strip added; the § 501.1391 disclosure block untouched", () => {
  assert.ok(home.includes("Immigration with NIPTEI is not USCIS and is not affiliated with the U.S. government. · The Feet Washers, Inc. dba NIPTEI · Fort Pierce, Florida"));
  assert.ok(home.includes("Florida Non-Attorney Disclosure — Fla. Stat. §§ 501.1391 and 117.05"));
  assert.ok(home.includes("I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE. I AM NOT ACCREDITED TO REPRESENT YOU IN IMMIGRATION MATTERS."));
});

console.log(`\nsmoke-footer: ${passed} checks passed`);
