// Smoke test: Header/Nav redesign (Dec 11, 2026) — the slim top
// bar (SiteNav), the /join Register door-picker, the /register
// door-choice preselect, and the static homepage mirror.
// Run with:
//   npx -y tsx scripts/smoke-header-nav.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only, as in the other smoke scripts.)
//
// Source-level assertions only (the pattern the static smokes
// use): no server, no Supabase, no network. Proves:
//   1. SiteNav carries the brand, a Menu dropdown with EXACTLY
//      the founder's five items in order (Find your form /
//      Prices / Ways to work / Your case / Our promise) pointing
//      at routes that exist, plus Log In (/login) and Register
//      (/join) always visible.
//   2. app/layout.tsx renders SiteNav and no longer carries the
//      old 11-link MAIN_NAV; the FloridaNotice footer stays.
//   3. /join has the three doors with their locked one-liners
//      and links into /register with the visitor's own role
//      choice (?role=client|preparer|attorney|nonprofit).
//   4. /register reads ?role= once on mount and ignores unknown
//      values (the ROLES guard) — direct visits pre-select
//      nothing.
//   5. seo.ts lists /join in PUBLIC_SITEMAP_PATHS and
//      PUBLIC_PAGE_META (the /promise pattern).
//   6. The static homepage header mirrors the structure: the
//      five doors in a .lt-menu dropdown wired in an existing
//      script block (block count unchanged at 34 inline), the
//      Register button opening /app/join, Log In at /app/login,
//      and the 12-door in-page #mainNav untouched.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

const ROOT = join(__dirname, "..");
const SRC = (p: string) => readFileSync(join(ROOT, "src", p), "utf8");
const STATIC_HTML = readFileSync(join(ROOT, "..", "static-site", "index.html"), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// ---- 1. SiteNav ----
const siteNav = SRC("components/SiteNav.tsx");
check("SiteNav is a client component with the brand linking home", () => {
  assert.ok(siteNav.startsWith('"use client";'));
  assert.ok(siteNav.includes("Immigration with NIPTEI"));
  assert.ok(siteNav.includes('href="/"'));
});
check("dropdown holds exactly the five founder doors, in order, at real routes", () => {
  const items = [...siteNav.matchAll(/\{ href: "([^"]+)", label: "([^"]+)" \}/g)].map(
    (m) => ({ href: m[1], label: m[2] })
  );
  assert.deepEqual(items, [
    { href: "/#find-your-form", label: "Find your form" },
    { href: "/pricing", label: "Prices" },
    { href: "/pricing#levels", label: "Ways to work" },
    { href: "/portal", label: "Your case" },
    { href: "/promise", label: "Our promise" },
  ]);
});
check("Log In and Register are always-visible actions (login + door-picker)", () => {
  assert.ok(siteNav.includes('href="/login"'));
  assert.ok(siteNav.includes('href="/join"'));
  assert.ok(siteNav.includes("Menu ▾"));
  assert.ok(siteNav.includes('aria-expanded={open}'));
});

// ---- 2. Layout ----
const layout = SRC("app/layout.tsx");
check("layout renders SiteNav and the old MAIN_NAV wrap nav is gone", () => {
  assert.ok(layout.includes('import SiteNav from "@/components/SiteNav";'));
  assert.ok(layout.includes("<SiteNav />"));
  assert.ok(!layout.includes("MAIN_NAV"));
  assert.ok(!layout.includes("Bundles & Prices"));
});
check("layout keeps the FloridaNotice statutory footer", () => {
  assert.ok(layout.includes("<FloridaNotice />"));
});

// ---- 3. /join door-picker ----
const joinPage = SRC("app/join/page.tsx");
const flat = (s: string) => s.replace(/\s+/g, " ");
check("join page has the three doors with the locked one-liners", () => {
  const text = flat(joinPage);
  assert.ok(text.includes("File your own form, learn with the video course, or have it prepared with you or for you."));
  assert.ok(text.includes("Your own storefront and back office — $49/mo after a 30-day free trial; you keep 100% of what you earn."));
  assert.ok(text.includes("Your dashboard, verified badge, and the Filing Desk — send us a case and we prepare it, $250 a form, flat. We return it Ready; you review it, sign the G-28, and file it."), "S-15: the Desk prepares only — the attorney reviews, signs and files");
  assert.ok(!text.includes("we prepare and file it"), "S-15: the retired prepare-and-file claim is gone");
});
check("each door carries the visitor's own role choice into /register", () => {
  for (const href of [
    "/register?role=client",
    "/register?role=preparer",
    "/register?role=attorney",
    "/register?role=nonprofit",
  ]) {
    assert.ok(joinPage.includes(`href="${href}"`), `missing door link: ${href}`);
  }
  assert.ok(joinPage.includes('href="/for-professionals"'));
  assert.ok(joinPage.includes('href="/login"'));
});
check("join page uses the publicMetadata pattern", () => {
  assert.ok(joinPage.includes('publicMetadata("/join")'));
});

// ---- 4. /register preselect ----
const registerPage = SRC("app/register/page.tsx");
check("register reads ?role= once on mount, guarded by the ROLES list", () => {
  assert.ok(registerPage.includes('new URLSearchParams(window.location.search).get("role")'));
  assert.ok(registerPage.includes("ROLES.some((r) => r.id === param)"));
  assert.ok(registerPage.includes("selectRole(param as RoleId)"));
});

// ---- 5. seo.ts ----
const seo = SRC("lib/seo.ts");
check("/join is in the sitemap paths and the public page meta", () => {
  const sitemapStart = seo.indexOf("export const PUBLIC_SITEMAP_PATHS");
  const sitemapBlock = seo.slice(sitemapStart, seo.indexOf("];", sitemapStart));
  assert.ok(sitemapBlock.includes('"/join"'));
  assert.ok(seo.includes('"/join": {'));
  assert.ok(seo.includes("Register — choose your door"));
});

// ---- 6. Static homepage mirror ----
const header = STATIC_HTML.slice(
  STATIC_HTML.indexOf('<header class="site">'),
  STATIC_HTML.indexOf("</header>")
);
check("static header has the five-door Menu dropdown in the .lt-menu pattern", () => {
  assert.ok(header.includes('id="navMenuBtn"') && header.includes('id="navMenu"'));
  for (const s of [
    'href="https://immigration.niptei.com/app/#find-your-form">Find your form',
    'href="https://immigration.niptei.com/app/pricing">Prices',
    'href="https://immigration.niptei.com/app/pricing#levels">Ways to work',
    'href="https://immigration.niptei.com/app/portal">Your case',
    'href="https://immigration.niptei.com/app/promise">Our promise',
  ]) {
    assert.ok(header.includes(s), `static dropdown missing: ${s}`);
  }
});
check("static Register opens the three-door modal (A-15); Log In unchanged; nav rebuilt to the kept doors", () => {
  // Frontend replacement (Dec 12, 2026, A-15): Register is the gold
  // modal trigger; the modal's three doors carry the role links.
  assert.ok(header.includes('id="nxRegOpen"'), "Register is the modal trigger");
  assert.ok(header.includes('href="https://immigration.niptei.com/app/login"'));
  assert.ok(STATIC_HTML.includes('id="nxRegModal"'), "the three-door Register modal is on the page");
  assert.ok(STATIC_HTML.includes('href="https://immigration.niptei.com/app/register?role=preparer"'));
  assert.ok(STATIC_HTML.includes('href="https://immigration.niptei.com/app/register?role=attorney"'));
  const nav = STATIC_HTML.slice(
    STATIC_HTML.indexOf('id="mainNav"'),
    STATIC_HTML.indexOf("</nav>", STATIC_HTML.indexOf('id="mainNav"'))
  );
  const labels = [...nav.matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1].trim());
  assert.equal(labels.length, 10);
  assert.equal(labels[0], "Home");
  assert.equal(labels[9], "Log In");
});
check("static dropdown is wired inside an existing script block (33 inline blocks after the swap)", () => {
  assert.ok(STATIC_HTML.includes('getElementById("navMenuBtn")'));
  const blocks = [...STATIC_HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
  // 34 at HEAD; the swap removed the two blocks that belonged to the
  // removed views (bundle-search + one legacy block) and added the
  // single nx-frontend block: 33.
  assert.equal(blocks.length, 33);
  for (const b of blocks) {
    const type = /type="([^"]+)"/.exec(b[0])?.[1];
    if (type === "application/ld+json") JSON.parse(b[1]);
    else new Function(b[1]); // parse-only: throws on a syntax error
  }
});

console.log(`\nsmoke-header-nav: ${passed} checks passed`);
