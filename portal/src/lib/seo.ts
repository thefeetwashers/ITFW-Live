// SEO foundation — Immigration with NIPTEI portal
// (ELEVENTH ADDITION, Nov 28, 2026).
//
// WHAT THIS IS: the findability foundation — a sitemap of PUBLIC pages
// only, per-form landing content from the locked form catalog, meta
// titles/descriptions, and JSON-LD (Organization + FAQ) built from
// content that already exists in this codebase.
//
// HONESTY RULES (do not weaken):
//   * SEO makes the platform FINDABLE. It does NOT guarantee a ranking,
//     a number-one spot, or any position on Google, Yahoo, Bing, or
//     any other search engine — and no one can promise that. That is
//     stated in SEO_NO_RANKING_NOTE, shown on the public landing
//     pages, and asserted by the smoke test.
//   * The sitemap contains ONLY public pages. Private/dashboard URLs
//     are NEVER in it — isPublicSitemapUrl() is the guard, and the
//     smoke test asserts every sitemap URL passes it and no private
//     path appears. Storefront URLs (/p/<slug>) are NOT listed until
//     a profile is actually published — no slug is ever invented.
//   * Per-form landing content comes ONLY from the locked catalog
//     (src/lib/bundles.ts BUNDLE_TEMPLATES + lifecycle): form name,
//     locked service-fee range or "TO BE CONFIRMED", the locked USCIS
//     fee note, and the checklist length. No invented claims, no
//     invented reviews, no invented processing times.
//   * FAQ answers come from the lifecycle stage definitions
//     (src/lib/lifecycle.ts) — the platform's own locked wording —
//     with the source named on every entry. Nothing here claims
//     USCIS or any government body adopted or endorsed the platform.
import type { Metadata } from "next";
import { BUNDLE_TEMPLATES, type BundleTemplate } from "./bundles";
import { BUNDLE_PAGES, bundlePageDef } from "./bundlePages";
import { LIFECYCLE_STAGES } from "./lifecycle";
import { LANGUAGES, type LanguageCode } from "./i18n";
import { CHEATSHEET_ROLES, getCheatsheet } from "./cheatsheets";
import { SPOKEN_LABEL } from "./storefront";
import { leadLoopSteps } from "./leadLoop";
import { CATALOG_FORM_CODES } from "./catalogAudit";
import { allFilingGuideCodes, getFilingGuide } from "./uscisFilingGuides";

export const SITE_URL = "https://immigration.niptei.com";
export const SITE_NAME = "Immigration with NIPTEI";

/** The one real unsubscribe address (Dec 12, 2026): the public,
 *  no-login /unsubscribe page in the portal (basePath /app), backed
 *  by the email_opt_outs table (migration 0063). Every nurture draft
 *  prints this URL and the static site's bulk-message preview prints
 *  it too — one home for the opt-out, never a placeholder and never
 *  a second address (no-duplicate rule). */
export const UNSUBSCRIBE_URL = `${SITE_URL}/app/unsubscribe`;

/** Service area (Dec 9, 2026 redesign): the service is remote and
 *  serves the whole United States — NOT Florida-only. Used as
 *  `areaServed` in JSON-LD. No street address is ever published in
 *  structured data — city/state only if already present without one. */
export const LOCAL_BUSINESS_AREA_SERVED = "United States";

/** Shown wherever SEO is mentioned in the product. Never soften it. */
export const SEO_NO_RANKING_NOTE =
  "Search engines list this platform so people can find it. That does not guarantee a ranking, a number-one spot, or any position on Google, Yahoo, Bing, or any other search engine — no one can promise that. What we promise is honest, findable pages about the help we actually offer.";

export const SEO_DISCLAIMER =
  "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS or the Department of State. We do not guarantee approval. Only a licensed attorney or a DOJ-Accredited Representative gives legal advice or represents you (8 CFR 292.1).";

// ---------------------------------------------------------------------------
// Public pages — the ONLY pages the sitemap may list.
// ---------------------------------------------------------------------------

/** Static public paths (no login, no private case data). Defined
 *  below, after TOPIC_PAGES / LANGUAGE_PAGES, so the spreads below
 *  never read a table before it exists. See PUBLIC_SITEMAP_PATHS. */

// ---------------------------------------------------------------------------
// Per-topic landing pages — from existing content only.
// ---------------------------------------------------------------------------

export interface SeoTopic {
  slug: string;
  title: string;
  description: string;
  /** Form codes in the locked catalog — every one must resolve via
   *  formLanding(), asserted by the smoke test. Never invent a form. */
  formCodes: string[];
  related: { href: string; label: string }[];
  /** Locked source in this codebase. */
  source: string;
}

/** Topics are groupings of pages that already exist — a topic page
 *  links to real form landings, the glossary, and the free tools.
 *  It adds no new claim: each description restates what the linked
 *  pages already say, and the source is named. */
export const TOPIC_PAGES: SeoTopic[] = [
  {
    slug: "getting-started",
    title: "Getting started — how to get immigration help",
    description:
      "How getting help works here, step by step: arrive, tell us what you need, get a written quote, then documents and drafting. Document-preparation help only — not a law firm, no approval is guaranteed.",
    formCodes: [],
    related: [
      { href: "/leads", label: "Get immigration help — tell us what you need" },
      { href: "/free-tools", label: "Free tools — check your packet, fees, and dates first" },
      { href: "/journey", label: "Your journey — first question to green card in hand" },
    ],
    source: "Locked: src/lib/lifecycle.ts (lifecycle stages) + src/lib/leadLoop.ts (lead loop steps)",
  },
  {
    slug: "family",
    title: "Family petitions — bring a relative to the United States",
    description:
      "Petitions for a spouse or relative (Form I-130), adjusting status inside the United States (Form I-485), and the Affidavit of Support (Form I-864). Preparation fees are shown separately from government fees on every form page.",
    formCodes: ["I-130", "I-485", "I-864"],
    related: [
      { href: "/forms/I-130", label: "Form I-130 — Petition for Alien Relative" },
      { href: "/forms/I-485", label: "Form I-485 — Adjust Status" },
      { href: "/forms/I-864", label: "Form I-864 — Affidavit of Support" },
      { href: "/free-tools/sponsor-income", label: "Free sponsor qualifier (Form I-864)" },
    ],
    source: "Locked: src/lib/bundles.ts (form catalog) + src/lib/formChecklists.ts (I-864 qualifier)",
  },
  {
    slug: "citizenship",
    title: "Citizenship — naturalization (Form N-400)",
    description:
      "Application for Naturalization (Form N-400), with interview preparation from the official civics questions. A practice question a day is free on the Today screen once signed in.",
    formCodes: ["N-400"],
    related: [
      { href: "/forms/N-400", label: "Form N-400 — Application for Naturalization" },
      { href: "/free-tools", label: "Free tools — interview question of the day" },
    ],
    source: "Locked: src/lib/bundles.ts (form catalog) + src/lib/interviewPrep.ts (question banks)",
  },
  {
    slug: "asylum",
    title: "Asylum — Form I-589 (clerical preparation only)",
    description:
      "Application for Asylum and for Withholding of Removal (Form I-589), prepared as a document-preparation service. Only a licensed attorney or a DOJ-Accredited Representative gives legal advice or represents you.",
    formCodes: ["I-589"],
    related: [{ href: "/forms/I-589", label: "Form I-589 — Application for Asylum" }],
    source: "Locked: src/lib/bundles.ts (form catalog)",
  },
  {
    slug: "tps",
    title: "Temporary Protected Status — TPS (Forms I-821 and I-765)",
    description:
      "Application for Temporary Protected Status (Form I-821), with employment authorization (Form I-765) where it applies. The checklist on each form page says exactly which documents we ask for.",
    formCodes: ["I-821", "I-821+I-765"],
    related: [
      { href: "/forms/I-821", label: "Form I-821 — Temporary Protected Status" },
      { href: "/forms/I-821+I-765", label: "Form I-821 + I-765 — TPS + Employment Authorization" },
    ],
    source: "Locked: src/lib/bundles.ts (form catalog)",
  },
  {
    slug: "travel",
    title: "Travel documents — Form I-131",
    description:
      "Application for Travel Document (Form I-131). Nothing here decides whether it is safe to travel — only a licensed attorney or a DOJ-Accredited Representative advises on travel.",
    formCodes: ["I-131"],
    related: [{ href: "/forms/I-131", label: "Form I-131 — Application for Travel Document" }],
    source: "Locked: src/lib/bundles.ts (form catalog)",
  },
  {
    slug: "green-card-replacement",
    title: "Replace a Green Card — Form I-90",
    description:
      "Application to Replace Permanent Resident Card (Form I-90). The form page shows the locked preparation fee, the government fee note, and the document checklist.",
    formCodes: ["I-90"],
    related: [{ href: "/forms/I-90", label: "Form I-90 — Replace Permanent Resident Card" }],
    source: "Locked: src/lib/bundles.ts (form catalog)",
  },
  {
    slug: "affidavit-of-support",
    title: "Affidavit of Support — sponsor income (Form I-864)",
    description:
      "The Affidavit of Support (Form I-864) and the 2026 sponsor qualifier: 125% of the Federal Poverty Guidelines (100% for active-duty military). Check your household income and assets against the locked 2026 table with the free sponsor qualifier.",
    formCodes: ["I-864"],
    related: [
      { href: "/forms/I-864", label: "Form I-864 — Affidavit of Support" },
      { href: "/free-tools/sponsor-income", label: "Free sponsor qualifier" },
    ],
    source: "Locked: src/lib/formChecklists.ts (SPONSOR_125_2026, 2026 Form I-864P)",
  },
  {
    slug: "fee-waiver",
    title: "Fee waiver — Form I-912 checklist, not a decision",
    description:
      "The Form I-912 fee-waiver checklist: the questions USCIS asks, and the 150% income figure derived from the locked 2026 table. Answering yes lets you ask for a waiver — only USCIS decides whether you get one.",
    formCodes: [],
    related: [
      { href: "/fee-waiver", label: "Fee waiver (Form I-912) — checklist" },
      { href: "/free-tools", label: "Free tools" },
    ],
    source: "Locked: src/lib/feeWaiverChecklist.ts + src/lib/feeWaiverChecker.ts (150% derived from the locked 2026 I-864P 100% column)",
  },
];

export function topicLanding(slug: string): SeoTopic | null {
  return TOPIC_PAGES.find((t) => t.slug === slug) ?? null;
}

// ---------------------------------------------------------------------------
// Per-language landing pages — honest about translation status.
// ---------------------------------------------------------------------------

export interface SeoLanguagePage {
  code: LanguageCode;
  label: string;
  native: string;
  /** Locked "I speak …" line from the storefront strings. */
  spokenLine: string;
  title: string;
  description: string;
}

/** One page per supported language. The page states plainly that
 *  help is offered in that language, shows the locked "I speak …"
 *  line, and links to the intake form and the free tools. It does
 *  NOT present machine-translated copy as verified: where no locked
 *  translation exists for a string, the page shows English with the
 *  note "Translation pending — shown in English"
 *  (src/lib/lockedTranslations.ts). No hreflang is emitted until a
 *  real translated version of a page exists — claiming one now
 *  would be inventing it. */
export const LANGUAGE_PAGES: SeoLanguagePage[] = LANGUAGES.map((l) => ({
  code: l.code,
  label: l.label,
  native: l.native,
  spokenLine: SPOKEN_LABEL[l.code],
  title: `Immigration help in ${l.label} (${l.native}) | Immigration with NIPTEI`,
  description:
    `Immigration with NIPTEI offers document-preparation help in ${l.label}. ` +
    `Tell us what you need in your preferred language — nothing is filed and no fee is due at the enquiry stage. ` +
    `Not a law firm, not affiliated with USCIS, no approval is guaranteed.`,
}));

export function languageLanding(code: string): SeoLanguagePage | null {
  return LANGUAGE_PAGES.find((l) => l.code === code) ?? null;
}

/** Every form code with a real /forms/<code> page: the 105 catalog
 *  codes plus the BUNDLE_TEMPLATES codes (combo pages included),
 *  deduplicated. Before Dec 11, 2026 the sitemap listed only the 25
 *  template forms — the other form pages existed but were not in the
 *  sitemap. */
export const FORM_SITEMAP_CODES: string[] = Array.from(
  new Set([...CATALOG_FORM_CODES, ...BUNDLE_TEMPLATES.map((t) => t.formCode)])
);

/** Static public paths (no login, no private case data). */
export const PUBLIC_SITEMAP_PATHS: string[] = [
  "/",
  "/leads",
  "/book",
  "/news",
  "/forms",
  "/free-tools",
  "/free-tools/filing-guide",
  ...allFilingGuideCodes().map((c) => `/free-tools/filing-guide/${c}`),
  "/free-tools/sponsor-income",
  "/free-tools/sponsor-intake",
  "/free-tools/checklists",
  "/free-tools/checklists/i-130",
  "/free-tools/checklists/n-400",
  "/free-tools/checklists/i-90",
  "/free-tools/checklists/i-765",
  "/free-tools/checklists/i-131",
  "/free-tools/checklists/i-485",
  "/free-tools/checklists/beneficiary-assets",
  "/free-tools/visa-bulletin",
  "/free-tools/2026-changes",
  "/free-tools/uscis-tools",
  "/practice-studio",
  "/practice-studio/lesson-0-account-setup",
  "/practice-studio/i-90-online",
  "/practice-studio/i-90-paper",
  "/practice-studio/i-765-online",
  "/practice-studio/i-765-paper",
  "/do-it-yourself",
  "/scanner",
  "/case-status",
  "/professionals",
  "/for-professionals",
  "/for-attorneys",
  "/glossary",
  "/journey",
  "/your-rights",
  "/cheatsheets",
  ...CHEATSHEET_ROLES.map((r) => `/cheatsheets/${r.role}`),
  "/fee-waiver",
  "/packet-rescue",
  "/pricing",
  "/promise",
  "/join",
  "/intake",
  "/onboarding",
  "/diy",
  "/interview-prep",
  "/backbone",
  "/safety",
  "/safety/privacy",
  "/safety/scam-guide",
  "/safety/printable-guide",
  "/reviews/new",
  ...TOPIC_PAGES.map((t) => `/topics/${t.slug}`),
  ...BUNDLE_PAGES.map((p) => `/bundles/${p.slug}`),
  ...LANGUAGE_PAGES.map((l) => `/lang/${l.code}`),
  ...FORM_SITEMAP_CODES.map((c) => `/forms/${c}`),
];

/** Path prefixes that are private and must NEVER appear in a sitemap,
 *  robots allow-list, or any public index. */
export const PRIVATE_PATH_PREFIXES: string[] = [
  "/portal",
  "/today",
  "/client-dashboard",
  "/preparer-dashboard",
  "/attorney-dashboard",
  "/doj-dashboard",
  "/student-dashboard",
  "/staff-dashboard",
  "/staff/",
  "/back-office",
  "/legal-back-office",
  "/company-back-office",
  "/admin/",
  "/family-case",
  "/family-portal/",
  "/api/",
  "/login",
  "/register",
  "/auth/",
];

/** Guard: true only for a public sitemap URL. A dashboard, portal,
 *  family, auth, or API path returns false. */
export function isPublicSitemapUrl(path: string): boolean {
  if (!path.startsWith("/")) return false;
  if (PRIVATE_PATH_PREFIXES.some((p) => path === p || path.startsWith(p))) {
    return false;
  }
  // Dynamic referral / storefront routes are public in principle, but
  // their URLs need a real code/slug — never listed without one.
  if (path.startsWith("/r/") || path.startsWith("/p/")) return false;
  return true;
}

export interface SitemapEntry {
  url: string;
  lastModified: string;
}

/** The sitemap entries. lastModified is the date this SEO foundation
 *  was built — it is a build date, not a claim that every page changed
 *  that day. */
export function sitemapEntries(): SitemapEntry[] {
  return PUBLIC_SITEMAP_PATHS.filter(isPublicSitemapUrl).map((path) => ({
    url: `${SITE_URL}/app${path}`,
    lastModified: "2026-11-28",
  }));
}

// ---------------------------------------------------------------------------
// Per-form landing content — from the locked catalog only.
// ---------------------------------------------------------------------------

export interface FormLanding {
  formCode: string;
  name: string;
  title: string;
  description: string;
  /** Locked service-fee text, or "TO BE CONFIRMED". */
  serviceFeeText: string;
  /** Locked USCIS/government fee note (separate, never combined). */
  governmentFeeNote: string;
  checklistCount: number;
  checklistLabels: string[];
  /** True only when the catalog locks a service fee for this form. */
  feeLocked: boolean;
}

function serviceFeeTextFor(t: BundleTemplate): {
  text: string;
  locked: boolean;
} {
  if (!t.serviceFee) {
    return { text: "TO BE CONFIRMED", locked: false };
  }
  return { text: `$${t.serviceFee.flat}`, locked: true };
}

/** Landing content for one form code, or null when the code is not in
 *  the locked catalog. Never invents a form page. */
export function formLanding(formCode: string): FormLanding | null {
  const t = BUNDLE_TEMPLATES.find((b) => b.formCode === formCode);
  if (!t) return null;
  const fee = serviceFeeTextFor(t);
  return {
    formCode: t.formCode,
    name: t.name,
    title: `Form ${t.formCode} — ${t.name}: documents needed, fees & help | Immigration with NIPTEI`,
    description:
      `Documents needed for Form ${t.formCode} (${t.name})` +
      (t.checklist.length > 0
        ? `: ${t.checklist.slice(0, 3).map((c) => c.label).join("; ")}${t.checklist.length > 3 ? `; and ${t.checklist.length - 3} more on the checklist` : ""}. `
        : ". ") +
      `Our preparation fee: ${fee.text}. Government fee on its own line: ${t.uscisFeeNote} ` +
      `Document-preparation help only — not a law firm, not affiliated with USCIS. ${SEO_DISCLAIMER}`,
    serviceFeeText: fee.text,
    governmentFeeNote: t.uscisFeeNote,
    checklistCount: t.checklist.length,
    checklistLabels: t.checklist.map((c) => c.label),
    feeLocked: fee.locked,
  };
}

export function allFormLandings(): FormLanding[] {
  return BUNDLE_TEMPLATES.map((t) => formLanding(t.formCode)).filter(
    (f): f is FormLanding => f !== null
  );
}

// ---------------------------------------------------------------------------
// Structured data (JSON-LD) — Organization + FAQ, from existing content.
// ---------------------------------------------------------------------------

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    areaServed: LOCAL_BUSINESS_AREA_SERVED,
    description:
      "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS or the Department of State. Clerical and educational help with immigration forms, in 7 languages.",
    contactPoint: {
      "@type": "ContactPoint",
      email: "nipteiapp@gmail.com",
      telephone: "+1-772-971-6129",
      contactType: "customer service",
    },
  };
}

export interface SeoFaq {
  question: string;
  answer: string;
  /** Locked source in this codebase. */
  source: string;
}

/** FAQs — answers are the platform's own locked lifecycle wording.
 *  No answer promises an outcome, a timeline, or legal advice. */
export const SEO_FAQS: SeoFaq[] = [
  {
    question: "Is Immigration with NIPTEI a law firm?",
    answer:
      "No. Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS or the Department of State. We do not guarantee approval. Only a licensed attorney or a DOJ-Accredited Representative gives legal advice or represents you (8 CFR 292.1).",
    source: "Locked: src/app/page.tsx + src/lib/lifecycle.ts — platform disclaimer",
  },
  {
    question: "What happens after I ask for immigration help?",
    answer:
      LIFECYCLE_STAGES[0].clientWhere +
      " " +
      LIFECYCLE_STAGES[0].clientNext[0],
    source: "Locked: src/lib/lifecycle.ts Stage 1 — New Lead (Inquiry)",
  },
  {
    question: "What does a written quote show?",
    answer:
      "The quote shows two separate amounts: (1) our preparation service fee, and (2) the USCIS government filing fee, which is paid separately to the U.S. Department of Homeland Security. No case has been filed yet at the quote stage.",
    source: "Locked: src/lib/lifecycle.ts Stage 2 — Consultation / Quote Sent",
  },
  {
    question: "When is my packet filed with USCIS?",
    answer:
      "Your packet must pass a full audit (100%) before it can be signed and filed, and the final balance must be paid before you can e-sign the finished packet. Nothing is sent to USCIS before you have read every draft and signed it.",
    source: "Locked: src/lib/lifecycle.ts Stage 4 — Active Client (Docs & Drafting)",
  },
  {
    question: "How long does it take to get a Green Card after entering the United States?",
    answer:
      "After you enter the United States, your Green Card and your Social Security Number (SSN) are mailed to your U.S. address, usually 30–90 days after entry. That 30–90 day range is the only timing the platform states — no exact date is ever promised.",
    source: "Locked: src/lib/lifecycle.ts Stage 6 — Visa Approved, Travel & Flight Prep / Closed",
  },
];

export function buildFaqJsonLd(
  faqs: SeoFaq[] = SEO_FAQS
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export interface BreadcrumbItem {
  name: string;
  /** Path under /app, e.g. "/forms/I-130". */
  path: string;
}

/** BreadcrumbList JSON-LD from real page hierarchy only. */
export function buildBreadcrumbJsonLd(
  items: BreadcrumbItem[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}/app${item.path}`,
    })),
  };
}

export interface ServiceOffer {
  name: string;
  /** Real locked price in cents. */
  priceCents: number;
}

/** Service JSON-LD with ONLY real locked prices. No AggregateRating
 *  is ever emitted — the platform has no verified review aggregate
 *  to publish, and inventing one would break the trust rule. */
export function buildServiceJsonLd(input: {
  name: string;
  description: string;
  path: string;
  offers: ServiceOffer[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: input.name,
    description: input.description,
    url: `${SITE_URL}/app${input.path}`,
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    areaServed: LOCAL_BUSINESS_AREA_SERVED,
    offers: input.offers.map((o) => ({
      "@type": "Offer",
      name: o.name,
      price: (o.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
    })),
  };
}

// ---------------------------------------------------------------------------
// HowTo JSON-LD — only where the steps already exist honestly.
// ---------------------------------------------------------------------------

/** HowTo structured data for "how to get immigration help", built
 *  from the existing lead-loop steps (src/lib/leadLoop.ts) — the
 *  platform's own labelled flow. No step promises an outcome, a
 *  timeline, or an approval, and no totalTime is given because no
 *  time is ever promised. Used on /free-tools and /topics/getting-started. */
export function buildHowToJsonLd(): Record<string, unknown> {
  const steps = leadLoopSteps();
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to get immigration help with Immigration with NIPTEI",
    description:
      "Arrive, tell us what you need, get a written quote, then documents and drafting. Document-preparation help only — not a law firm, not affiliated with USCIS, no approval is guaranteed.",
    step: steps.map((s) => ({
      "@type": "HowToStep",
      name: s.title,
      text: `${s.detail} (${s.reuses})`,
    })),
  };
}

// ---------------------------------------------------------------------------
// Page metadata — one title + description per public page.
// ---------------------------------------------------------------------------

export interface PublicPageMeta {
  title: string;
  description: string;
}

/** Static public pages. Every description states the not-a-law-firm
 *  boundary or the free/paid boundary where it applies, and none
 *  promises a ranking, traffic, or clients. */
export const PUBLIC_PAGE_META: Record<string, PublicPageMeta> = {
  "/": {
    title: "Immigration with NIPTEI — Document-preparation help with immigration forms",
    description:
      "Immigration with NIPTEI prepares immigration forms as a document-preparation service, in 7 languages. Not a law firm, not affiliated with USCIS. No approval is guaranteed.",
  },
  "/forms": {
    title: "All immigration forms — documents needed, fees & preparation help | Immigration with NIPTEI",
    description:
      "Every immigration form Immigration with NIPTEI prepares, in catalog order. Open any form to see the documents you need, the USCIS fee on its own line, and the preparation methods with real locked prices.",
  },
  "/book": {
    title: "Book a free 15-minute call — Immigration with NIPTEI",
    description:
      "Request a free 15-minute choosing call, or a 30-minute consultation for $99. The booking calendar is not connected — this form collects your request and the professional confirms the time with you directly.",
  },
  "/news": {
    title: "Immigration news & deadlines — Immigration with NIPTEI",
    description:
      "Dated immigration news posts from official sources only. No live feed is connected yet — every item shows its date and its official source, and nothing is invented.",
  },
  "/free-tools/filing-guide": {
    title: "USCIS filing guides — every form in plain English | Immigration with NIPTEI",
    description:
      "Free plain-English filing guides from the official USCIS instructions: what each form asks, where to file, and which edition to use. Full, partial and pending guides are labelled honestly.",
  },
  "/leads": {
    title: "Get immigration help — Immigration with NIPTEI",
    description:
      "Tell us what immigration help you need. We reply in your preferred language. Nothing is filed and no fee is due at this stage.",
  },
  "/free-tools": {
    title: "Free immigration tools — packet check, fee calculator, Visa Bulletin | Immigration with NIPTEI",
    description:
      "Seven free tools: Packet Health Check, fee calculator, interview question of the day, sponsor qualifier, Visa Bulletin date checker, USCIS filing guides, and the 2026 Changes Check. Free to use — nothing is filed and no fee is due to try them.",
  },
  "/free-tools/sponsor-income": {
    title: "Free sponsor qualifier (Form I-864) — income, assets & fee waiver | Immigration with NIPTEI",
    description:
      "Check a sponsor's household income and assets against the locked 2026 Form I-864P table (125%, 100% for active-duty military), with the 3×/5× asset calculator, home-country asset rules, the beneficiary's own income and assets, and the I-912 fee-waiver check. A checklist check, not legal advice — your income is never stored.",
  },
  "/free-tools/sponsor-intake": {
    title: "Start intake & upload documents — Sponsor Qualifier | Immigration with NIPTEI",
    description:
      "You checked the sponsor qualifier. Next: the guided intake (free steps first), your document checklist, and uploading to the Document Vault. Text or call (772) 971-6129.",
  },
  "/free-tools/checklists": {
    title: "Sponsor qualifier, intake & checklists — Immigration with NIPTEI",
    description:
      "One place to start: the free Sponsor Qualifier (Form I-864), intake & document upload, and trilingual checklists for I-130, N-400, I-90, I-485, I-131 and the beneficiary's own assets.",
  },
  "/free-tools/checklists/i-130": {
    title: "I-130 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description:
      "Trilingual document checklist for Form I-130, Petition for Alien Relative (+ NVC consular). Print or save as PDF.",
  },
  "/free-tools/checklists/n-400": {
    title: "N-400 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description:
      "Trilingual document checklist for Form N-400, Application for Naturalization. Print or save as PDF.",
  },
  "/free-tools/checklists/i-90": {
    title: "I-90 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description:
      "Trilingual document checklist for Form I-90, Green Card renewal / replacement. Print or save as PDF.",
  },
  "/free-tools/checklists/i-765": {
    title: "I-765 checklist — pending | Immigration with NIPTEI",
    description:
      "The standalone I-765 checklist is pending — no standalone I-765 checklist exists in this codebase yet, so none was invented.",
  },
  "/free-tools/checklists/i-131": {
    title: "I-131 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description:
      "Trilingual document checklist for Form I-131, Travel Document / Advance Parole. Print or save as PDF.",
  },
  "/free-tools/checklists/i-485": {
    title: "I-485 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description:
      "Trilingual document checklist for Form I-485, Adjustment of Status. Print or save as PDF.",
  },
  "/free-tools/checklists/beneficiary-assets": {
    title: "Beneficiary checklist — your income & assets for the I-864 (EN/ES/HT) | Immigration with NIPTEI",
    description:
      "Trilingual 1-page checklist: the beneficiary's own income and assets for Form I-864. Print or save as PDF.",
  },
  "/free-tools/visa-bulletin": {
    title: "Free Visa Bulletin date checker | Immigration with NIPTEI",
    description:
      "Check a priority date against a cutoff from the official Visa Bulletin. No cutoff dates are stored here — you enter the cutoff from travel.state.gov and the matcher checks it.",
  },
  "/free-tools/2026-changes": {
    title: "2026 changed the rules. Your 2025 packet will be rejected. | Immigration with NIPTEI",
    description:
      "Check your form's edition and fee against the locked 2026 data — PA-2026-05, new I-131 / I-485 / I-864 editions, H.R. 1 fees — with the 3-step system and six scenario examples. Educational information, not legal advice.",
  },
  "/free-tools/uscis-tools": {
    title: "Official USCIS tools — doctor, class & office locators, e-Request, processing times | Immigration with NIPTEI",
    description:
      "The U.S. government's own free tools, taught in plain language: Find a Doctor (civil surgeon), Find a Class, office locator, processing times and how to read them, the six e-Request types, appointment rescheduling, the 180-day asylum EAD clock, the new-immigrant guide (M-618), USCIS in your language, and the scams USCIS warns about. Every fact sourced to the official USCIS page it was checked against.",
  },
  "/practice-studio": {
    title: "Practice Filing Studio — rehearse your USCIS filing step by step, free | Immigration with NIPTEI",
    description:
      "NIPTEI's training copy of the filing flow — not USCIS. Walk Form I-90 and Form I-765 online and on paper, screen by screen and Part by Part, with a fictional example person: where every answer goes, what to upload, where you sign, where the payment step stops, and how your receipt number comes home to your tracker. Lesson 0 teaches you to create your OWN USCIS account safely — we never create one for you and never ask for your password.",
  },
  "/practice-studio/lesson-0-account-setup": {
    title: "Lesson 0 — Create your OWN USCIS account, safely | Practice Filing Studio — Immigration with NIPTEI",
    description:
      "Guided setup, the safe way: you create your USCIS account yourself, on your own phone, with your own email and password — NIPTEI never creates it, never logs in, and never sees your password. A PRACTICE lesson on NIPTEI's training screens, not USCIS.",
  },
  "/practice-studio/i-90-online": {
    title: "Form I-90 online, rehearsed step by step | Practice Filing Studio — Immigration with NIPTEI",
    description:
      "Walk the whole I-90 online filing on NIPTEI training screens (not USCIS) with a fictional example person: name and A-Number, the replacement reason, evidence uploads, review, signature, the payment stop point, and bringing your IOE receipt number home to your tracker. Conditional residents: you need Form I-751, not I-90.",
  },
  "/practice-studio/i-90-paper": {
    title: "Form I-90 on paper, Part by Part | Practice Filing Studio — Immigration with NIPTEI",
    description:
      "Fill a training copy of Form I-90 Part by Part (not USCIS) with a fictional example person: Parts 1–7 including where additional information goes, the 4-Gate packet check, G-1450/G-1650 payment, mailing to the verified lockbox, and entering your I-797C receipt number in NIPTEI.",
  },
  "/practice-studio/i-765-online": {
    title: "Form I-765 online, rehearsed step by step | Practice Filing Studio — Immigration with NIPTEI",
    description:
      "Walk the whole I-765 work-permit filing online on NIPTEI training screens (not USCIS) with a fictional example person: choosing your eligibility category ((c)(9), (c)(8), (a)(12), (c)(3)), evidence uploads, the Social Security card question, the payment stop point, and your receipt number. Each person files their own I-765 — no children or spouse on yours.",
  },
  "/practice-studio/i-765-paper": {
    title: "Form I-765 on paper, Part by Part — Item 27 taught | Practice Filing Studio — Immigration with NIPTEI",
    description:
      "Fill a training copy of Form I-765 Part by Part (not USCIS) with a fictional example person: Part 1 reasons, Item 27 — the eligibility category box that routes the case — Parts 3–6 including Additional Information, photos, the 4-Gate check, your category's mailing address, and your I-797C receipt number.",
  },
  "/scanner": {
    title: "Free USCIS Eligibility & Savings Scanner | Immigration with NIPTEI",
    description:
      "Six quick questions: estimate your N-400 USCIS fee ($0 waiver, $380 reduced, or $710 online / $760 paper), your earliest filing date, and the traps to check before you file. Free, no account — every result is an ESTIMATE, not legal advice.",
  },
  "/case-status": {
    title: "Free case status checker — check your USCIS receipt number | Immigration with NIPTEI",
    description:
      "Check your USCIS case status free with your 13-character receipt number, in English, Español, Kreyòl, Français, Português, 中文 or العربية. No account, no sign-in, nothing stored. Sandbox — mock data from the USCIS test system. Not a live lookup.",
  },
  "/professionals": {
    title: "Find a verified immigration professional — Immigration with NIPTEI",
    description:
      "Verified document preparers, attorneys, DOJ-accredited nonprofits, and law students. Only verified and published profiles are listed.",
  },
  "/for-professionals": {
    title: "For professionals — bring your own clients | Immigration with NIPTEI",
    description:
      "Document preparers, attorneys, and DOJ-accredited nonprofits: invite your own clients, publish a storefront, and follow up every lead. Clerical help only — not a law firm.",
  },
  "/for-attorneys": {
    title: "For attorneys — the Filing Desk, $250 a form flat | Immigration with NIPTEI",
    description:
      "Immigration attorneys and law firms: send a case to the Filing Desk and we prepare the complete packet clerically for $250 a form, flat — you review, sign, and file it, and the G-28 stays yours. Flat $99/mo dashboard rent after a 30-day free trial; you keep 100% of your fees and the platform never holds your client money. Verified badge after bar verification; supervised law-student work cannot be exported until you approve it.",
  },
  "/glossary": {
    title: "Immigration glossary — plain-language definitions | Immigration with NIPTEI",
    description:
      "Immigration words explained in plain language, with the official source for each term. Educational information only, not legal advice.",
  },
  "/journey": {
    title: "Your journey — first question to green card in hand | Immigration with NIPTEI",
    description:
      "One case, whole journey: from your first question to the interview, to the green card in hand. Every step names its locked source. No USCIS timeline is invented.",
  },
  "/your-rights": {
    title: "Your rights at the interview / at the border | Immigration with NIPTEI",
    description:
      "What to know at the immigration interview and at the border. Educational information only, not legal advice. Only a licensed attorney or DOJ-Accredited Representative gives legal advice.",
  },
  "/cheatsheets": {
    title: "Start here cheatsheets — Immigration with NIPTEI",
    description:
      "Short, task-ordered Start here guides for every role on Immigration with NIPTEI: client, document preparer, attorney, DOJ-accredited nonprofit, law student, and teacher.",
  },
  "/fee-waiver": {
    title: "Fee waiver (Form I-912) — checklist, not a decision | Immigration with NIPTEI",
    description:
      "The Form I-912 fee-waiver checklist. Answering yes lets you ask for a waiver — only USCIS decides whether you get one.",
  },
  "/packet-rescue": {
    title: "Packet Rescue — free check of a packet prepared elsewhere | Immigration with NIPTEI",
    description:
      "Upload a packet prepared elsewhere. We audit it free and show exactly what is missing or wrong before you file. A checklist calculation, not a legal determination.",
  },
  "/pricing": {
    title: "Pricing — every price on one page | Immigration with NIPTEI",
    description:
      "All Immigration with NIPTEI service fees on one page, locked December 10, 2026 (method ladder December 11, 2026): DIY $25 a form, Review $150 a form ($499 bundle), Prepared With You $250 a form, Prepared For You $450 a form, bundles from $250 to the $999 Family Bundle, membership $10/month, professional rent $49/$99 a month. USCIS government fees are always separate. Not a law firm, not affiliated with USCIS.",
  },
  "/promise": {
    title: "Our Promise — Immigration with NIPTEI",
    description:
      "The promises Immigration with NIPTEI works by, in plain words: one flat price per service, our fee and the USCIS fee always separate, a human checks your documents before the government sees them, we never ask for your USCIS password, and your file is yours to download free anytime. Not a law firm, not affiliated with USCIS.",
  },
  "/join": {
    title: "Register — choose your door | Immigration with NIPTEI",
    description:
      "Join Immigration with NIPTEI through your door: clients register free; document preparers get their own storefront and back office for $49/mo after a 30-day free trial and keep 100% of what they earn; attorneys and DOJ nonprofits get a dashboard, a verified badge, and the Filing Desk at $250 a form, flat. Not a law firm, not affiliated with USCIS.",
  },
  "/intake": {
    title: "Intake — start your immigration case | Immigration with NIPTEI",
    description:
      "Start your intake: tell us about your case and what help you need. Nothing is filed at this stage. Document-preparation help only — not a law firm.",
  },
  "/onboarding": {
    title: "Choose your role — Immigration with NIPTEI",
    description:
      "Choose your role to join Immigration with NIPTEI: client, document preparer, attorney, DOJ-accredited nonprofit, law student, or teacher.",
  },
  "/diy": {
    title: "Do it yourself — guided filing, questions free | Immigration with NIPTEI",
    description:
      "Guided do-it-yourself filing, one form at a time. The questions are free; print, save, and email unlock only after the server confirms payment.",
  },
  "/do-it-yourself": {
    title: "Can you file it yourself? The Honest Difficulty Grader — free | Immigration with NIPTEI",
    description:
      "Most people can file their own immigration form. Pick your form, answer a few plain questions about your situation, and get one of three honest grades — green, yellow, or red — with the trap or danger named. Difficulty only, never an eligibility decision, and no answer is saved. Then practice free in the Practice Filing Studio: Lesson 0 and the I-90 and I-765 lessons, no account, no email.",
  },
  "/interview-prep": {
    title: "Interview preparation — Immigration with NIPTEI",
    description:
      "Interview preparation from the official civics questions and practice banks. One question a day is free on the Today screen once signed in. No outcome is guaranteed.",
  },
  "/backbone": {
    title: "The Backbone — USCIS · NVC · Embassy | Immigration with NIPTEI",
    description:
      "How USCIS, the National Visa Center, and the embassy fit together in your case. Educational information from the platform's own case tracking.",
  },
  "/safety": {
    title: "Safety — scams, privacy, and emergency help | Immigration with NIPTEI",
    description:
      "How to spot immigration scams, how your information is kept private, and where to get emergency help. Educational information only.",
  },
  "/safety/privacy": {
    title: "Privacy — how your information is handled | Immigration with NIPTEI",
    description:
      "How Immigration with NIPTEI handles your information. Sensitive numbers are masked, never logged, and never put in email subjects.",
  },
  "/safety/scam-guide": {
    title: "Scam guide — spot immigration fraud | Immigration with NIPTEI",
    description:
      "How to spot immigration scams and what to do if someone asks you to pay in a way that does not feel right. Educational information only.",
  },
  "/safety/printable-guide": {
    title: "Printable safety guide | Immigration with NIPTEI",
    description:
      "A printable safety guide: your rights, scam warnings, and emergency contacts. Educational information only, not legal advice.",
  },
  "/reviews/new": {
    title: "Leave a review — Immigration with NIPTEI",
    description:
      "Leave a review of Immigration with NIPTEI. Only real reviews from real clients are published — no review is ever invented.",
  },
};

/**
 * Title + description for any public path, or null when the path is
 * not a public page. Dynamic routes resolve from their own locked
 * source: /forms/<code> from the form catalog, /topics/<slug> from
 * TOPIC_PAGES, /lang/<code> from LANGUAGE_PAGES,
 * /cheatsheets/<role> from the cheatsheet library. Storefront
 * (/p/<slug>) and referral (/r/<code>) pages get generic metadata —
 * never a name, claim, or review invented for an unknown slug/code.
 * Private paths return null.
 */
/** Generic metadata for dynamic segments. Layouts import these directly —
    never via metaForPublicPath() with a made-up slug/code, because the
    sitemap guard rightly rejects /p/ and /r/ paths without a real one. */
export const STOREFRONT_META: PublicPageMeta = {
  title: "Professional storefront — Immigration with NIPTEI",
  description:
    "A verified professional's storefront on Immigration with NIPTEI. Only verified and published profiles are listed.",
};

export const REFERRAL_META: PublicPageMeta = {
  title: "Referral link — Immigration with NIPTEI",
  description:
    "You arrived through a referral link. Tell us what immigration help you need — nothing is filed and no fee is due at this stage.",
};

export function metaForPublicPath(path: string): PublicPageMeta | null {
  if (!isPublicSitemapUrl(path)) return null;
  const direct = PUBLIC_PAGE_META[path];
  if (direct) return direct;
  if (path.startsWith("/forms/")) {
    const code = path.slice("/forms/".length);
    const landing = formLanding(code);
    if (landing) return { title: landing.title, description: landing.description };
    if (!FORM_SITEMAP_CODES.includes(code)) return null;
    const guide = getFilingGuide(code);
    const name = guide?.title ?? code;
    return {
      title: `Form ${code} — ${name}: documents needed, fees & help | Immigration with NIPTEI`,
      description:
        `Documents needed for Form ${code} (${name}), the government fee on its own line, and the preparation methods with real locked prices. ` +
        `Document-preparation help only — not a law firm, not affiliated with USCIS. ${SEO_DISCLAIMER}`,
    };
  }
  if (path.startsWith("/free-tools/filing-guide/")) {
    const code = path.slice("/free-tools/filing-guide/".length);
    const guide = getFilingGuide(code);
    if (!guide) return null;
    return {
      title: `Form ${code} filing guide — documents, edition & where to file | Immigration with NIPTEI`,
      description:
        `Plain-English filing guide for Form ${code} (${guide.title}) from the official USCIS instructions — what USCIS asks, where to file, and the edition to use. Free.`,
    };
  }
  if (path.startsWith("/topics/")) {
    const topic = topicLanding(path.slice("/topics/".length));
    if (!topic) return null;
    return { title: `${topic.title} | Immigration with NIPTEI`, description: topic.description };
  }
  if (path.startsWith("/bundles/")) {
    const bundle = bundlePageDef(path.slice("/bundles/".length));
    if (!bundle) return null;
    return {
      title: `${bundle.title} bundle | Immigration with NIPTEI`,
      description: bundle.metaDescription,
    };
  }
  if (path.startsWith("/lang/")) {
    const lang = languageLanding(path.slice("/lang/".length));
    if (!lang) return null;
    return { title: lang.title, description: lang.description };
  }
  if (path.startsWith("/cheatsheets/")) {
    const role = path.slice("/cheatsheets/".length);
    try {
      const sheet = getCheatsheet(role as Parameters<typeof getCheatsheet>[0]);
      return {
        title: `${sheet.title} | Immigration with NIPTEI`,
        description: sheet.intro,
      };
    } catch {
      return null;
    }
  }
  if (path.startsWith("/p/")) {
    return STOREFRONT_META;
  }
  if (path.startsWith("/r/")) {
    return REFERRAL_META;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Full page metadata — title + description + canonical + Open Graph
// (Dec 3, 2026, SEO findability expansion).
// ---------------------------------------------------------------------------

/** Complete Next.js metadata for a public path: title + description
 *  from the locked PUBLIC_PAGE_META / dynamic resolvers, plus a
 *  canonical URL and Open Graph + Twitter cards built from the same
 *  locked strings — so the title, description, canonical, and social
 *  preview can never drift apart. Returns null for private paths
 *  and for paths with no locked metadata (never invent metadata for
 *  an unknown page). No ranking promise appears anywhere in it. */
export function publicMetadata(path: string): Metadata | null {
  let meta = metaForPublicPath(path);
  if (!meta) {
    // Storefront / referral pages are deliberately NOT sitemap URLs
    // (isPublicSitemapUrl rejects /p/ and /r/ — no slug/code may be
    // listed without a real one), but a real /p/<slug> or /r/<code>
    // page still gets generic metadata with its own canonical.
    if (path.startsWith("/p/") && path.length > 3) meta = STOREFRONT_META;
    else if (path.startsWith("/r/") && path.length > 3) meta = REFERRAL_META;
    else return null;
  }
  const canonical = `${SITE_URL}/app${path}`;
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical },
    openGraph: {
      title: meta.title,
      description: meta.description,
      url: canonical,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary",
      title: meta.title,
      description: meta.description,
    },
  };
}
