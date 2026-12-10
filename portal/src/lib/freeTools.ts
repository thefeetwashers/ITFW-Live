// Free tools hub — the seven free lead magnets (Nov 28, 2026;
// 2026 Changes Check added Dec 4, 2026).
//
// WHAT THIS IS: one registry of the seven free tools that bring people
// in daily. Each tool already exists — this file only gathers them
// into one public hub (/free-tools) with a one-line description and a
// call-to-action each. No tool is rebuilt here.
//
//   1. Packet Health Check — free audit, src/lib/diyHealthCheck.ts
//      + /api/diy/health-check. Entry: /diy (the check runs on the
//      draft the visitor has already typed; it changes nothing,
//      unlocks nothing, stores nothing).
//   2. Fee calculator — src/lib/diyFees.ts + /api/diy/fee-breakdown,
//      shown in src/components/diy/DiyExtras.tsx. Entry: /diy. Our
//      fee and the USCIS fee are never combined into one total.
//   3. Interview question of the day — src/lib/dailyHome.ts
//      questionOfTheDay(), from the existing question banks.
//      Entry: /today. HONEST LIMIT: the question is free once signed
//      in and interview-prep access is confirmed (see dailyHome.ts /
//      /api/today) — the hub says so instead of promising a free
//      question to a signed-out visitor.
//   4. Sponsor qualifier — the locked 2026 qualifier
//      (src/lib/formChecklists.ts SPONSOR_125_2026 +
//      sponsorShortfallCheck) + the full qualifier in
//      src/lib/sponsorQualifier.ts. The UI is
//      (src/app/free-tools/sponsor-income + SponsorQualifier):
//      it runs entirely in the browser, never stores the income or
//      assets, and never posts them anywhere.
//   5. Visa Bulletin date checker — the matcher
//      (src/lib/visaBulletin.ts matchPriorityDate). The LOGIC existed;
//      no public UI existed, so the UI is new here
//      (src/app/free-tools/visa-bulletin + VisaBulletinChecker): the
//      visitor enters the cutoff from the official bulletin
//      (travel.state.gov) because NO cutoff dates are stored on the
//      platform — none is ever invented.
//   6. USCIS filing guides — the questions from the official USCIS
//      instructions for every form in the catalog (src/lib/
//      uscisFilingGuides.ts, verified against uscis.gov Dec 4, 2026).
//      Entry: /free-tools/filing-guide.
//   7. 2026 Changes Check — PA-2026-05, new editions, H.R. 1 fees
//      (src/lib/changes2026.ts, locked 2026 data only). Entry:
//      /free-tools/2026-changes. Runs in the browser, stores nothing.
//
// FOLLOW-UP NUDGES — after a tool is used, the visitor is OFFERED
// (never forced) a lead capture: name, phone, email + service
// (src/components/leads/ToolLeadCapture.tsx). What happens next is
// stated on the form (TOOL_LEAD_CAPTURE_NOTE): one follow-up email
// or call about their enquiry, never spam, details never sold.
// The capture posts to the EXISTING /api/leads route — with a
// referral/provider it carries them; without either one it goes to
// the FOUNDER (src/lib/founder.ts — slug 'ernaj'), the named default
// for provider-less intake (Dec 3, 2026). toolLeadCaptureTarget() is
// the gate for that rule: it always returns a route now, with the
// founder slug when no slug or code was given. See the report
// portal/docs/founder-routing-leads-intake-2026-12-03.md.
//
// HONEST BOUNDARIES (do not weaken):
//   * SEO / free tools make the platform findable. They do NOT
//     guarantee a ranking, traffic, or clients — see SEO_NO_RANKING_NOTE.
//   * No tracking of individual searchers, no bought lists, no fake
//     reviews or testimonials to boost SEO (LEAD_BOUNDARY_NOTE).
//   * No tool decides relief, eligibility, evidence strength, or
//     safe-to-leave, and none promises an approval (8 CFR 292.1).
//   * No DOB, A-Number, SSN, or passport number is asked for by any
//     tool here, stored, logged, or put in an email subject.
import { SITE_URL } from "./seo";
import { FOUNDER_SLUG } from "./founder";
import { withBase } from "./apiPath";

/** The seven free tools. `arrivalChannel` is the value stored on the
 *  lead (migration 0028 check values): the two tools with their own
 *  channel keep it; the three newer tools record "other" for the
 *  channel and their precise tool id in `tool_used` (migration 0033). */
export interface FreeTool {
  id: string;
  title: string;
  /** One line, shown on the hub. */
  oneLine: string;
  /** Public entry point (existing page, or the new thin UI page). */
  href: string;
  /** The call-to-action label on the hub card. */
  cta: string;
  /** Existing code this tool reuses — never a rebuild. */
  reuses: string;
  /** Honest limit shown under the card, or null. */
  limit: string | null;
  /** preparer_leads.arrival_channel value for leads from this tool. */
  arrivalChannel: string;
}

export const FREE_TOOLS: FreeTool[] = [
  {
    id: "packet_health_check",
    title: "Free Packet Health Check",
    oneLine:
      "See what is missing or wrong in your packet before you file — a free checklist score, not legal advice.",
    href: "/diy",
    cta: "Check my packet free →",
    reuses: "src/lib/diyHealthCheck.ts + /api/diy/health-check (runs on your draft; changes nothing, unlocks nothing, stores nothing)",
    limit: "The free check never unlocks print, save, or email — those stay paid until the server confirms payment.",
    arrivalChannel: "packet_health_check",
  },
  {
    id: "fee_calculator",
    title: "Fee calculator — what will this cost?",
    oneLine:
      "See our preparation fee and the USCIS government fee side by side — never combined into one total.",
    href: "/diy",
    cta: "Calculate my fees →",
    reuses: "src/lib/diyFees.ts + /api/diy/fee-breakdown, shown in src/components/diy/DiyExtras.tsx (locked Stripe prices only)",
    limit: "Government fees change — confirm the current USCIS fee at uscis.gov/fees before you pay.",
    arrivalChannel: "other",
  },
  {
    id: "interview_question",
    title: "Interview question of the day",
    oneLine:
      "One interview question a day — an official USCIS civics question six days out of seven, a practice question on the seventh.",
    href: "/today",
    cta: "See today's question →",
    reuses: "src/lib/dailyHome.ts questionOfTheDay() + /api/today (existing question banks, source labelled)",
    limit: "Free once you are signed in and interview-prep access is confirmed — sign in on the Today screen to see it.",
    arrivalChannel: "interview_question",
  },
  {
    id: "sponsor_income",
    title: "Sponsor qualifier (Form I-864)",
    oneLine:
      "Check income against the locked 2026 Form I-864P table, ask what assets you have (including home-country property and the beneficiary's own assets), and see how to present it to the USCIS officer — 125%, or 100% for active-duty military.",
    href: "/free-tools/sponsor-income",
    cta: "Open the sponsor qualifier →",
    reuses: "src/lib/formChecklists.ts SPONSOR_125_2026 + sponsorShortfallCheck() + FPG_2026 (locked 2026 table; runs in your browser) + src/lib/sponsorQualifier.ts (questionnaire, calculator, examples, checklist)",
    limit: "A checklist check, not legal advice. Your income and assets are never stored or sent anywhere — the check runs entirely in your browser.",
    arrivalChannel: "other",
  },
  {
    id: "visa_bulletin",
    title: "Visa Bulletin date checker",
    oneLine:
      "Check a priority date against a cutoff from the official Visa Bulletin — current, not current, or unavailable.",
    href: "/free-tools/visa-bulletin",
    cta: "Check my priority date →",
    reuses: "src/lib/visaBulletin.ts matchPriorityDate() (strictly-before rule, cross-chargeability, chart labelled)",
    limit: "No cutoff dates are stored here — you enter the cutoff from the official bulletin at travel.state.gov, and the result always tells you to verify it there before filing.",
    arrivalChannel: "other",
  },
  {
    id: "filing_guide",
    title: "USCIS filing guides — every form, in plain English",
    oneLine:
      "The questions from the official USCIS instructions for every form in our catalog — what USCIS asks, where to file, and which edition to use. Free.",
    href: "/free-tools/filing-guide",
    cta: "Open the filing guides →",
    reuses: "src/lib/uscisFilingGuides.ts (verified against uscis.gov Dec 4, 2026; pending forms named, never silently dropped) + src/components/filing-guides/FilingGuideTool.tsx (answers stay on the page — not saved or sent anywhere)",
    limit: "A preparation checklist, not legal advice. Full guides were verified Dec 4, 2026; partial and pending guides say so plainly — always confirm the edition and filing address on uscis.gov before filing.",
    arrivalChannel: "other",
  },
  {
    id: "changes_2026_check",
    title: "2026 Changes Check — is your 2025 packet already out of date?",
    oneLine:
      "2026 changed the rules. Check your form's edition and fee against the locked 2026 data — PA-2026-05, new editions, H.R. 1 fees — plus the 3-step system and six scenario examples.",
    href: "/free-tools/2026-changes",
    cta: "Check my 2025 packet →",
    reuses: "src/lib/changes2026.ts (locked 2026 editions + H.R. 1 fees) + src/lib/bundleSelector.ts EDITION_ALERTS + src/lib/bundleCheatsheet.ts (PA-2026-05, lockbox) + src/lib/formChecklists.ts SPONSOR_125_2026 — runs in your browser, stores nothing",
    limit: "A checklist check, not legal advice. Fees and editions change — confirm the current fee at uscis.gov/fees and the current edition at uscis.gov before you file.",
    arrivalChannel: "other",
  },
];

export function freeToolById(id: string): FreeTool | null {
  return FREE_TOOLS.find((t) => t.id === id) ?? null;
}

/** The tool ids /api/leads accepts as `toolUsed`. The seven hub tools
 *  above, PLUS the public scanner (/scanner) — the scanner posts
 *  leads with toolUsed "scanner" (Dec 3, 2026). The scanner is NOT
 *  a free-tools hub card, so its id lives in EXTRA_TOOL_USED_IDS,
 *  not in FREE_TOOLS. Anything else is rejected by
 *  validateLeadCapture — a made-up tool id never lands on a lead.
 *  NOTE: the database CHECK on preparer_leads.tool_used (migration
 *  0033, widened by 0042 to include 'scanner') lists the accepted
 *  ids. If a future tool id is added here before its migration
 *  runs, /api/leads degrades gracefully (saves without tool_used,
 *  id kept in the notes) instead of losing the lead. */
export const EXTRA_TOOL_USED_IDS: readonly string[] = ["scanner"];

export const TOOL_USED_IDS: readonly string[] = [
  ...FREE_TOOLS.map((t) => t.id),
  ...EXTRA_TOOL_USED_IDS,
];

/** What happens next, shown on every follow-up capture form.
 *  Never softened into a spam promise. */
export const TOOL_LEAD_CAPTURE_NOTE =
  "If you leave your details, we will contact you once by email or phone about this enquiry — to answer your question and, if you want it, send you a written quote. That is all: no daily emails, never spam, and your details are never sold or shared. You can ask us to delete them at any time.";

/**
 * Where a tool follow-up capture goes. Founder default (Dec 3,
 * 2026): with a referral code or provider slug the capture posts to
 * /api/leads with them; without either one it posts to /api/leads
 * with the founder slug — the founder is the named default for
 * provider-less intake, never a guessed preparer. The `postTo: null`
 * branch is kept only as a defensive shape for callers; it is never
 * returned by this function today.
 */
export function toolLeadCaptureTarget(args: {
  referralCode: string | null;
  providerSlug: string | null;
}):
  | { postTo: "/api/leads"; referralCode: string | null; providerSlug: string | null }
  | { postTo: null; reason: string } {
  if (args.referralCode || args.providerSlug) {
    return {
      postTo: "/api/leads",
      referralCode: args.referralCode,
      providerSlug: args.providerSlug,
    };
  }
  return {
    postTo: "/api/leads",
    referralCode: null,
    providerSlug: FOUNDER_SLUG,
  };
}

// ---------------------------------------------------------------------------
// Share — no tracking, no shortener, no analytics parameters.
// ---------------------------------------------------------------------------

export interface ShareLinks {
  /** The plain public URL being shared. */
  url: string;
  /** Copy-to-clipboard target (same URL). */
  copyText: string;
  whatsapp: string;
  email: string;
}

/** Share links for a public page. The URLs carry no tracking
 *  parameters (no utm_, no referrer id): sharing is a plain link
 *  to a public page, and nothing about the sharer is recorded.
 *  Portal pages live under /app (basePath), so the path is prefixed
 *  with /app (idempotently — a path already starting with /app is
 *  left alone): without it the shared link 404s on the static site.
 *  This fixes every ShareButtons call site at once (/free-tools,
 *  /free-tools/sponsor-income, /free-tools/visa-bulletin, /scanner). */
export function shareLinks(path: string, title: string): ShareLinks {
  const url = `${SITE_URL}${withBase(path)}`;
  const text = `${title} — ${url}`;
  return {
    url,
    copyText: url,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
    email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`,
  };
}
