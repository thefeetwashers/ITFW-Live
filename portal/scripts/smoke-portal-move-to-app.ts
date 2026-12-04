// Smoke test: Portal move to immigration.niptei.com/app (Dec 3, 2026).
// Run with:  npx -y tsx scripts/smoke-portal-move-to-app.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-final-sweep.ts.)
//
// FILE-ONLY + pure library functions. No Supabase, Stripe, SES, or
// USCIS call is made. It reads the static v33 site in static-site/
// (../../static-site/index.html), next.config.js, static-site/vercel.json
// and portal/src, and proves the portal move:
//
//   1. basePath "/app" is set in next.config.js.
//   2. The static site rewrites /app and /app/:path* to the portal's
//      own deployment (immigration-niptei.vercel.app/app/...).
//   3. The apiPath helpers prefix idempotently (no double /app).
//   4. No bare fetch("/api...") or fetch(`/api...`) remains in
//      portal/src (every client fetch goes through apiUrl()).
//   5. No raw <a href="/..."> remains in portal/src (every raw
//      anchor goes through appPath(); <Link> is prefixed by Next.js).
//   6. No window.location.assign("/...") with a bare portal path
//      remains (destinations go through appPath() or the prefixed
//      safeReturnTo / redirectAfterLogin).
//   7. The static site has ZERO immigration-niptei.vercel.app links
//      left and every portal link is immigration.niptei.com/app/...;
//      the "move not started" note is gone.
//   8. PORTAL_URL, the sitemap/canonical builders, robots.txt, the
//      public case-status path, the DIY resume URL, the referral /
//      storefront links and the popup success/cancel URLs all carry /app.
//   9. safeReturnTo (both copies), redirectAfterLogin and
//      roleDestination all return /app-prefixed destinations.
//  10. Locked Stripe prices are unchanged (132) and the founder
//      exemption is intact.
//
// What this smoke does NOT prove (live checks, see the report):
// the Vercel deployments, the rewrite serving a real page, the Stripe
// webhook endpoints, the Supabase redirect URLs or the Google OAuth
// redirect URI — those are dashboard steps, verified live after the push.

import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  APP_BASE_PATH,
  PORTAL_PUBLIC_URL,
  apiUrl,
  appPath,
  originApiUrl,
  withBase,
} from "../src/lib/apiPath";
import { safeReturnTo as qualifierSafeReturnTo } from "../src/lib/qualifierResults";
import { safeReturnTo as googleSafeReturnTo } from "../src/lib/googleOAuth";
import { redirectAfterLogin } from "../src/lib/loginCodes";
import { roleDestination } from "../src/lib/googleAuth";
import { PORTAL_URL } from "../src/lib/notificationTemplates";
import { PUBLIC_CASE_STATUS_API_PATH } from "../src/lib/publicCaseStatus";
import { sitemapEntries, publicMetadata } from "../src/lib/seo";
import { diyDraftResumeUrl } from "../src/lib/diyDrafts";
import { referralLink, storefrontLink } from "../src/lib/referrals";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "../src/lib/founder";
import { isFounderExempt } from "../src/lib/founderExemption";
import * as google from "../src/lib/googleOAuth";

let passed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok — ${name}`);
  } catch (err) {
    console.error(`  FAIL — ${name}`);
    throw err;
  }
}
function ok(name: string, cond: boolean): void {
  check(name, () => assert.ok(cond, name));
}

// Portal files live under process.cwd() (the smoke runs from portal/);
// repo-root files (static-site/, next.config.js is portal/) live one level up.
function readPortal(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}
function readRepo(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf8");
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (entry !== "node_modules" && entry !== ".next") walkTs(p, out);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(p);
    }
  }
  return out;
}

// --- 1. basePath ------------------------------------------------------------
check('next.config.js sets basePath "/app"', () => {
  const cfg = readPortal("next.config.js");
  assert.ok(cfg.includes('basePath: "/app"'), "basePath not found in next.config.js");
});

// --- 2. Static-site rewrite -------------------------------------------------
check("static vercel.json rewrites /app to the portal deployment", () => {
  const v = JSON.parse(readRepo("static-site/vercel.json")) as {
    rewrites?: { source: string; destination: string }[];
  };
  assert.ok(Array.isArray(v.rewrites), "no rewrites array in static-site/vercel.json");
  const bySource = new Map(v.rewrites!.map((r) => [r.source, r.destination]));
  assert.equal(
    bySource.get("/app"),
    "https://immigration-niptei.vercel.app/app",
    "/app rewrite missing or wrong"
  );
  assert.equal(
    bySource.get("/app/:path*"),
    "https://immigration-niptei.vercel.app/app/:path*",
    "/app/:path* rewrite missing or wrong"
  );
});

// --- 3. apiPath helpers ------------------------------------------------------
check("apiPath helpers prefix idempotently", () => {
  assert.equal(APP_BASE_PATH, "/app");
  assert.equal(PORTAL_PUBLIC_URL, "https://immigration.niptei.com/app");
  assert.equal(apiUrl("/api/my-cases"), "/app/api/my-cases");
  assert.equal(apiUrl("/api/diy/drafts?caseId=x"), "/app/api/diy/drafts?caseId=x");
  assert.equal(appPath("/login"), "/app/login");
  assert.equal(appPath("/portal?checkout=success"), "/app/portal?checkout=success");
  assert.equal(withBase("/app/portal"), "/app/portal");
  assert.equal(withBase("/portal"), "/app/portal");
  assert.equal(withBase("/app"), "/app");
  assert.equal(originApiUrl("", "/api/notify-stage"), "/app/api/notify-stage");
  assert.equal(
    originApiUrl("https://immigration.niptei.com", "/api/notify-stage"),
    "https://immigration.niptei.com/app/api/notify-stage"
  );
  assert.equal(
    originApiUrl("https://immigration.niptei.com/app", "/api/notify-stage"),
    "https://immigration.niptei.com/app/api/notify-stage"
  );
});

// --- 4. No bare fetch("/api...") ----------------------------------------------
check("no bare fetch(\"/api...\") remains in portal/src", () => {
  let bare = 0;
  let wrapped = 0;
  for (const f of walkTs(join(process.cwd(), "src"))) {
    if (f.endsWith("src/lib/apiPath.ts")) continue; // its doc comment names the pattern in prose
    const t = readFileSync(f, "utf8");
    if (/fetch\(\s*["'`]\/api/.test(t)) bare += 1;
    wrapped += (t.match(/fetch\(apiUrl\(/g) || []).length;
  }
  assert.equal(bare, 0, `${bare} file(s) still fetch a bare /api path`);
  assert.ok(wrapped >= 100, `expected 100+ apiUrl fetches, found ${wrapped}`);
});

// --- 5. No raw <a href="/..."> ------------------------------------------------
check('no raw <a href="/..."> remains in portal/src', () => {
  const bad: string[] = [];
  for (const f of walkTs(join(process.cwd(), "src"))) {
    if (f.endsWith("src/lib/apiPath.ts")) continue; // its doc comment names the pattern in prose
    const t = readFileSync(f, "utf8");
    if (/<a [^>]*href="\//.test(t)) bad.push(f);
  }
  assert.equal(bad.length, 0, `raw anchors remain in: ${bad.join(", ")}`);
});

// --- 6. No bare window.location.assign("/...") ---------------------------------
check('no window.location.assign("/...") with a bare portal path remains', () => {
  const bad: string[] = [];
  for (const f of walkTs(join(process.cwd(), "src"))) {
    const t = readFileSync(f, "utf8");
    if (/window\.location\.(assign|replace)\(\s*["'`]\//.test(t)) bad.push(f);
  }
  assert.equal(bad.length, 0, `bare window.location navigation remains in: ${bad.join(", ")}`);
});

// --- 7. Static site ------------------------------------------------------------
check("static site: zero vercel.app links, all portal links are /app", () => {
  const html = readRepo("static-site/index.html");
  assert.ok(!html.includes("immigration-niptei.vercel.app"), "a vercel.app link remains in index.html");
  assert.ok(html.includes("immigration.niptei.com/app/p/ernaj"), "founder storefront link is not /app");
  assert.ok(html.includes("immigration.niptei.com/app/intake"), "intake link is not /app");
  assert.ok(html.includes("immigration.niptei.com/app/api/popup-onboarding"), "popup action is not /app");
  assert.ok(html.includes("Live links open the portal at immigration.niptei.com/app."), "the new goNote sentence is missing");
  assert.ok(!html.includes("is decided but not started"), "the old EN goNote sentence is still in index.html");
  assert.ok(!html.includes("still use the vercel.app address"), "the old goNote sentence is still in index.html");
  assert.ok(!html.includes("no empezado"), "the old ES goNote sentence is still in index.html");
  assert.ok(!html.includes("Deplasman pòtal la"), "the old HT goNote sentence is still in index.html");
});

// --- 8. PORTAL_URL + sitemap/canonical + robots + paths ------------------------
check('PORTAL_URL is the /app address', () => {
  assert.equal(PORTAL_URL, "https://immigration.niptei.com/app");
});

check("sitemap entries and canonical URLs carry /app", () => {
  const entries = sitemapEntries();
  assert.ok(entries.length > 0, "sitemap is empty");
  for (const e of entries) {
    assert.ok(
      e.url.startsWith("https://immigration.niptei.com/app/"),
      `sitemap entry not under /app: ${e.url}`
    );
  }
  const meta = publicMetadata("/free-tools/sponsor-income") as {
    alternates?: { canonical?: string };
  } | null;
  assert.ok(meta, "publicMetadata returned null for a public page");
  assert.ok(
    meta!.alternates?.canonical?.startsWith("https://immigration.niptei.com/app/"),
    `canonical not under /app: ${meta!.alternates?.canonical}`
  );
});

check("robots.txt sitemap + disallow are /app-prefixed (source)", () => {
  const robots = readPortal("src/app/robots.ts");
  assert.ok(robots.includes("`${SITE_URL}/app/sitemap.xml`"), "robots sitemap is not /app");
  assert.ok(
    robots.includes("PRIVATE_PATH_PREFIXES.map((p) => `/app${p}`)"),
    "robots disallow is not /app-mapped"
  );
});

check("public case-status path, DIY resume URL, referral/storefront links carry /app", () => {
  assert.equal(PUBLIC_CASE_STATUS_API_PATH, "/app/api/public/case-status");
  assert.ok(
    diyDraftResumeUrl("case-1", "N-400").startsWith("/app/diy?"),
    `resume URL not under /app: ${diyDraftResumeUrl("case-1", "N-400")}`
  );
  assert.equal(referralLink("abc123"), "https://immigration.niptei.com/app/r/abc123");
  assert.equal(storefrontLink("ernaj"), "https://immigration.niptei.com/app/p/ernaj");
});

check("popup success/cancel URLs carry /app (source)", () => {
  const route = readPortal("src/app/api/popup-onboarding/route.ts");
  assert.ok(
    route.includes("`${origin}${APP_BASE_PATH}/onboarding/popup-success"),
    "popup successUrl does not carry /app"
  );
  assert.ok(
    route.includes("`${origin}${APP_BASE_PATH}/onboarding/popup-cancelled"),
    "popup cancelUrl does not carry /app"
  );
});

// --- 9. Return-to + role destinations -------------------------------------------
check("safeReturnTo / redirectAfterLogin / roleDestination return /app paths", () => {
  assert.equal(qualifierSafeReturnTo("/portal"), "/app/portal");
  assert.equal(qualifierSafeReturnTo("/app/portal"), "/app/portal");
  assert.equal(qualifierSafeReturnTo("/login"), null);
  assert.equal(qualifierSafeReturnTo("/api/my-cases"), null);
  assert.equal(googleSafeReturnTo("/portal"), "/app/portal");
  assert.equal(googleSafeReturnTo("/app/preparer-dashboard"), "/app/preparer-dashboard");
  assert.equal(googleSafeReturnTo(null), "/app/preparer-dashboard");
  assert.equal(redirectAfterLogin("client"), "/app/portal");
  assert.equal(redirectAfterLogin("preparer"), "/app/preparer-dashboard");
  assert.equal(redirectAfterLogin("admin"), "/app/admin/verifications");
  assert.equal(roleDestination("client"), "/app/portal");
  assert.equal(roleDestination("teacher"), "/app/teacher-dashboard");
});

// --- 10. Google OAuth default redirect URI ---------------------------------------
check("Google OAuth redirect URI defaults to the /app callback", () => {
  const key = randomBytes(32).toString("base64");
  process.env.MSG_ENCRYPTION_KEY = key;
  process.env.GOOGLE_CLIENT_ID = "fake-client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "fake-secret";
  process.env.NEXT_PUBLIC_APP_URL = "https://immigration.niptei.com/app";
  const cfg = google.googleOAuthConfig();
  assert.ok(cfg, "googleOAuthConfig returned null");
  assert.equal(
    cfg!.redirectUri,
    "https://immigration.niptei.com/app/api/google-connections/callback"
  );
});

// --- 11. Prices + founder exemption ----------------------------------------------
ok("locked Stripe price count is still 132", LOCKED_STRIPE_PRICE_COUNT === 132);
check("founder exemption intact", () => {
  assert.equal(isFounderExempt(FOUNDER_ACCOUNT_ID, null), true);
  assert.equal(isFounderExempt(null, FOUNDER_EMAIL), true);
  assert.equal(isFounderExempt("someone-else", "other@example.com"), false);
});

console.log(`\nAll ${passed} checks passed.`);
