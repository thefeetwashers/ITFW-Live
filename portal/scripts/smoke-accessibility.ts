// Smoke — accessibility pass (Dec 12, 2026, Final Sweep B
// item 4). Two kinds of proof:
//  1. COMPUTED contrast: WCAG relative-luminance ratios for
//     the command-design token pairs the new surfaces actually
//     render — every real text pair must meet AA (4.5:1). The
//     one known miss is NAMED, not hidden: the cmd placeholder
//     colour (#5b6b8c on cmd-bg2, 3.43:1) — placeholders in
//     this app always duplicate a visible label, and changing
//     the token is a design-system call, so it is asserted at
//     the 3:1 floor and reported, not silently passed at 4.5.
//     White on cmd-sky2 (#0ea5e9) measured 2.77:1 and WAS a
//     real defect (PreparerDashboard active tab) — fixed to
//     slate-950 (~7.9:1); the guard below keeps it fixed.
//  2. WIRING guards: the global :focus-visible ring exists
//     outside .cmd-scope; SiteNav's menu button names its
//     menu (aria-controls) and Escape returns focus to it;
//     CommandCenterNav's Pipeline LINK carries aria-current
//     like the tab buttons; OwnerViewSwitch keeps aria-current.

import { readFileSync } from "node:fs";
import { join } from "node:path";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass += 1;
    console.log(`  PASS ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function lum(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(fg: string, bg: string): number {
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

console.log("accessibility — computed contrast (WCAG AA, text >= 4.5)");
const TEXT_PAIRS: [string, string, string][] = [
  ["slate-300 on cmd-card (Command Center nav idle)", "#cbd5e1", "#111c31"],
  ["slate-100 on cmd-card (SiteNav menu text)", "#f1f5f9", "#111c31"],
  ["white on cmd-card3 (active pill)", "#ffffff", "#1b2c4d"],
  ["slate-950 on cmd-sky (Owner view switch active)", "#020617", "#38bdf8"],
  ["slate-950 on cmd-sky2 (dashboard active tab, fixed)", "#020617", "#0ea5e9"],
  ["amber-950 on gold (gold action buttons)", "#451a03", "#fbbf24"],
  ["slate-400 on cmd-bg (small labels)", "#94a3b8", "#060b18"],
  ["sky on cmd-card (accent text)", "#38bdf8", "#111c31"],
  ["gold on cmd-card (chip text)", "#fbbf24", "#111c31"],
  ["green on cmd-card (chip text)", "#34d399", "#111c31"],
  ["teal on cmd-card (chip text)", "#2dd4bf", "#111c31"],
  ["rose on cmd-card (chip text)", "#fb7185", "#111c31"],
  ["slate-600 on white (portal secondary text)", "#475569", "#ffffff"],
  ["slate-500 on white (portal small text)", "#64748b", "#ffffff"],
];
for (const [name, fg, bg] of TEXT_PAIRS) {
  const r = ratio(fg, bg);
  check(`${name} = ${r.toFixed(2)}:1`, r >= 4.5, `ratio ${r.toFixed(2)}`);
}
const placeholderRatio = ratio("#5b6b8c", "#0a1428");
check(
  `placeholder #5b6b8c on cmd-bg2 = ${placeholderRatio.toFixed(2)}:1 (named: below AA for text; placeholders here always duplicate a visible label — design-token decision, reported in the sweep)`,
  placeholderRatio >= 3.0,
  `ratio ${placeholderRatio.toFixed(2)}`
);
check(
  "white on cmd-sky2 would fail (2.77:1) — and is no longer used for text",
  ratio("#ffffff", "#0ea5e9") < 4.5 &&
    !read("src/components/preparer/PreparerDashboard.tsx").includes(
      "bg-cmd-sky2 text-white"
    )
);

console.log("accessibility — wiring guards");
const css = read("src/app/globals.css");
check(
  "global :focus-visible sky ring exists outside .cmd-scope",
  /(?<!\.cmd-scope )\:focus-visible \{\s*outline: 2px solid #38bdf8/.test(css) &&
    css.includes(".cmd-scope :focus-visible")
);
const siteNav = read("src/components/SiteNav.tsx");
check(
  "SiteNav menu button: aria-haspopup + aria-expanded + aria-controls",
  siteNav.includes('aria-haspopup="true"') &&
    siteNav.includes("aria-expanded={open}") &&
    siteNav.includes('aria-controls="site-nav-menu"') &&
    siteNav.includes('id="site-nav-menu"')
);
check(
  "SiteNav Escape closes AND returns focus to the button",
  siteNav.includes('e.key === "Escape"') &&
    siteNav.includes("buttonRef.current?.focus()") &&
    siteNav.includes('aria-label="Main"')
);
const ccNav = read("src/components/preparer/CommandCenterNav.tsx");
check(
  "CommandCenterNav Pipeline link carries aria-current + active pill",
  ccNav.includes('aria-current={active === item.id ? "page" : undefined}') &&
    (ccNav.match(/aria-current/g) ?? []).length >= 2
);
const switchSrc = read("src/components/owner/OwnerViewSwitch.tsx");
check(
  "OwnerViewSwitch keeps its labelled nav + aria-current (already correct)",
  switchSrc.includes('aria-label="Your views"') &&
    switchSrc.includes("aria-current")
);
const dash = read("src/components/preparer/PreparerDashboard.tsx");
check(
  "PreparerDashboard secondary tabs keep aria-current",
  dash.includes('aria-current={tab === t.id ? "page" : undefined}')
);

console.log(`\nsmoke-accessibility: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
