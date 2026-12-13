// Smoke — USCIS gap audit build (Dec 12, 2026): the Official
// USCIS Tools hub is the single home for the government's own
// tools; every link lands on a real U.S. government domain; every
// entry names its official source; no fee or price is stated in
// the hub data; the footer, sitemap, meta, free-tools hub, and
// form pages all point at it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ALL_USCIS_TOOL_ENTRIES,
  USCIS_TOOLS_SECTIONS,
} from "../src/lib/uscisTools";
import { PUBLIC_PAGE_META, PUBLIC_SITEMAP_PATHS } from "../src/lib/seo";
import { SITE_FOOTER_COLUMNS } from "../src/components/layout/SiteFooter";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-uscis-tools (USCIS gap audit, Dec 12, 2026)");

const GOV_HOSTS = new Set([
  "www.uscis.gov",
  "uscis.gov",
  "egov.uscis.gov",
  "my.uscis.gov",
  "reportfraud.ftc.gov",
  // Dec 13, 2026: the EOIR free-legal-help entry (below) links to
  // the Department of Justice — a real U.S. government domain, added
  // deliberately with that entry.
  "www.justice.gov",
]);

check("hub data: the audited tools are all present, each with a source", () => {
  const ids = ALL_USCIS_TOOL_ENTRIES.map((e) => e.id);
  for (const id of [
    "explore-my-options",
    "fee-calculator",
    "find-a-doctor",
    "office-locator",
    "find-a-class",
    "processing-times",
    "e-request",
    "appointments",
    "contact-center",
    "asylum-ead-clock",
    "tps-country-pages",
    "welcome-guide",
    "multilingual-center",
    "common-scams",
  ]) {
    assert.ok(ids.includes(id), `missing hub entry: ${id}`);
  }
  assert.equal(new Set(ids).size, ids.length, "entry ids are unique");
  for (const entry of ALL_USCIS_TOOL_ENTRIES) {
    assert.ok(entry.teach.length >= 2, `${entry.id}: teaching present`);
    assert.ok(entry.youllNeed.length >= 1, `${entry.id}: you'll-need present`);
    if (entry.id === "eoir-pro-bono-list") {
      // Dec 13, 2026: the one non-USCIS entry — its source must name
      // its real owner, the Department of Justice (EOIR).
      assert.ok(
        entry.sourceName.includes("Department of Justice"),
        `${entry.id}: source names the Department of Justice`,
      );
    } else {
      assert.ok(entry.sourceName.includes("USCIS"), `${entry.id}: source names USCIS`);
    }
  }
  assert.ok(USCIS_TOOLS_SECTIONS.length >= 5, "hub is organised in sections");
});

check("hub data: every official link lands on a U.S. government domain", () => {
  for (const entry of ALL_USCIS_TOOL_ENTRIES) {
    for (const url of [entry.officialUrl, entry.alsoUrl, entry.sourceUrl]) {
      if (!url) continue;
      const host = new URL(url).hostname;
      assert.ok(GOV_HOSTS.has(host), `${entry.id}: non-government host ${host}`);
    }
    if (entry.internalHref) {
      assert.ok(
        entry.internalHref.startsWith("/"),
        `${entry.id}: internal link is a platform path`,
      );
    }
  }
});

check("hub data: no fee or price figure is stated — fees live on the form pages", () => {
  const src = read("src/lib/uscisTools.ts");
  assert.ok(!/\$\d/.test(src), "the hub data states no dollar figure");
  const scams = ALL_USCIS_TOOL_ENTRIES.find((e) => e.id === "common-scams");
  assert.ok(scams, "scam entry exists");
});

check("hub data: the EOIR free-legal-help door is present and honest (Dec 13, 2026)", () => {
  const eoir = ALL_USCIS_TOOL_ENTRIES.find((e) => e.id === "eoir-pro-bono-list");
  assert.ok(eoir, "EOIR pro bono entry exists");
  assert.equal(
    eoir!.officialUrl,
    "https://www.justice.gov/eoir/file/probonofulllist/dl",
    "primary door is the official EOIR PDF at justice.gov",
  );
  assert.equal(
    eoir!.alsoUrl,
    "https://www.justice.gov/eoir/list-pro-bono-legal-service-providers",
    "secondary door is the EOIR page about the list",
  );
  assert.equal(eoir!.checkedDate, "December 13, 2026", "EOIR entry carries its own checked date");
  const teaching = eoir!.teach.join(" ");
  assert.ok(
    teaching.includes("not USCIS"),
    "teaching states plainly this is a DOJ resource, not USCIS",
  );
  assert.ok(
    teaching.includes("not part of NIPTEI"),
    "teaching states the providers are independent of NIPTEI",
  );
  const page = read("src/app/free-tools/uscis-tools/page.tsx");
  assert.ok(
    page.includes("entry.checkedDate ?? USCIS_TOOLS_VERIFIED_DATE"),
    "page prints each entry's own checked date",
  );
  const hub = read("src/app/free-tools/page.tsx");
  assert.ok(
    hub.includes("Free legal help — the official list"),
    "free-tools hub carries the free legal help card",
  );
  assert.ok(
    hub.includes("https://www.justice.gov/eoir/file/probonofulllist/dl"),
    "free-tools hub card links out to the official PDF",
  );
});

check("hub page: renders the data, states the boundary, is not gated", () => {
  const page = read("src/app/free-tools/uscis-tools/page.tsx");
  assert.ok(page.includes("USCIS_TOOLS_SECTIONS"), "page renders the hub data");
  assert.ok(
    page.includes("is not USCIS and is not affiliated"),
    "the not-affiliated line is on the page",
  );
  assert.ok(page.includes("PageLeadCapture"), "lead capture mounted like the other free pages");
  assert.ok(!page.includes("Paywall"), "education is never gated");
});

check("discovery: meta, sitemap, footer, and the free-tools hub all point at the hub", () => {
  assert.ok(PUBLIC_PAGE_META["/free-tools/uscis-tools"], "page meta exists");
  assert.ok(
    PUBLIC_SITEMAP_PATHS.includes("/free-tools/uscis-tools"),
    "sitemap path exists",
  );
  const freeToolsCol = SITE_FOOTER_COLUMNS.find((c) => c.heading === "Free tools");
  assert.ok(freeToolsCol, "footer Free tools column exists");
  assert.ok(
    freeToolsCol!.links.some((l) => l.href === "/free-tools/uscis-tools"),
    "footer links the hub",
  );
  const hub = read("src/app/free-tools/page.tsx");
  assert.ok(hub.includes("/free-tools/uscis-tools"), "free-tools hub cross-links it");
});

check("form pages: the contextual doors point at real hub anchors", () => {
  const formPage = read("src/app/forms/[code]/page.tsx");
  const anchors = new Set(ALL_USCIS_TOOL_ENTRIES.map((e) => e.id));
  for (const frag of ["find-a-doctor", "asylum-ead-clock", "find-a-class"]) {
    assert.ok(
      formPage.includes(`/free-tools/uscis-tools#${frag}`),
      `form pages link the #${frag} anchor`,
    );
    assert.ok(anchors.has(frag), `#${frag} exists in the hub data`);
  }
});

console.log(`smoke-uscis-tools: ${passed}/7 checks passed`);
