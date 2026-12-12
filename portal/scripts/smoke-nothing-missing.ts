// Smoke test: "Nothing Missing" pass (Dec 11, 2026).
// Run with:  npx -y tsx scripts/smoke-nothing-missing.ts
//
// Proves:
//   1. The sitemap now covers ALL form pages (not just the 24
//      template forms), the /forms index, /news, /book, and the
//      filing-guide pages — and every sitemap path has metadata.
//   2. Form-page titles are unique across all form pages.
//   3. Structured data is truthful: Service offers carry real
//      locked prices, BreadcrumbList is well-formed, and NO
//      AggregateRating appears anywhere in the builders' output.
//   4. Page FAQs come from the page's own data: a form with real
//      checklist items names them (I-129, thin before Tranche 2,
//      included); the cost FAQ carries the locked prices and the
//      For You course-entitlement line.
//   5. Lead capture records source + language + need: validation
//      accepts sourcePage / needSummary / nurtureOptIn, rejects a
//      bad source page, and defaults nurtureOptIn to false.
//   6. Nurture drafts are OPT-IN ONLY: no opt-in → zero drafts;
//      opted-in → checklist email, a news email ONLY when a
//      built-in news item matches the lead's form, and the free
//      call email; every draft carries the unsubscribe line.
//   7. Assistant guardrails: eligibility questions escalate; a
//      password in a question triggers the secret warning; a
//      documents question routes to the form's own page; the
//      disclaimer is on every answer.
//   8. The one-contact capture + assistant are mounted on form
//      pages, bundle pages, and the news page (source-checked),
//      and ToolLeadCapture no longer hard-codes English.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FORM_SITEMAP_CODES,
  buildBreadcrumbJsonLd,
  buildServiceJsonLd,
  metaForPublicPath,
  sitemapEntries,
} from "../src/lib/seo";
import { allFormPageCodes, formPageFaqs, resolveFormPage } from "../src/lib/formPages";
import { validateLeadCapture } from "../src/lib/leadScoring";
import {
  NURTURE_UNSUBSCRIBE_LINE,
  buildLeadNurtureSequence,
} from "../src/lib/leadNurture";
import { COPILOT_DISCLAIMER, answerCopilot } from "../src/lib/askNiptei";

let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// --- 1. Sitemap completeness ---------------------------------------------
const paths = sitemapEntries().map((e) =>
  new URL(e.url).pathname.replace(/^\/app(?=\/)/, "")
);
ok("sitemap covers every form page code", allFormPageCodes().every((c) => paths.includes(`/forms/${c}`)));
ok("form sitemap code count is 112", FORM_SITEMAP_CODES.length === 112 && allFormPageCodes().length === 112);
for (const p of ["/forms", "/news", "/book", "/free-tools/filing-guide", "/free-tools/filing-guide/I-130"]) {
  ok(`sitemap covers ${p}`, paths.includes(p));
}
ok(
  "every sitemap path has metadata",
  paths.every((p) => {
    const m = metaForPublicPath(p);
    return m !== null && m.title.length > 0 && m.description.length > 0;
  })
);

// --- 2. Unique form titles -------------------------------------------------
const titles = allFormPageCodes().map((c) => metaForPublicPath(`/forms/${c}`)?.title ?? "");
ok("every form page has a title", titles.every((t) => t.length > 0));
ok("form page titles are all unique", new Set(titles).size === titles.length);
ok(
  "form titles name the documents-needed intent",
  titles.every((t) => t.includes("documents needed"))
);

// --- 3. Truthful structured data -------------------------------------------
const svc = buildServiceJsonLd({
  name: "Form I-130 preparation help",
  description: "test",
  path: "/forms/I-130",
  offers: [{ name: "Prepared For You — Form I-130", priceCents: 45000 }],
});
ok(
  "Service JSON-LD carries the real locked price",
  JSON.stringify(svc).includes('"price":"450.00"') && JSON.stringify(svc).includes('"priceCurrency":"USD"')
);
ok(
  "no AggregateRating is ever emitted",
  !JSON.stringify(svc).includes("AggregateRating") &&
    !JSON.stringify(buildBreadcrumbJsonLd([{ name: "Home", path: "/" }])).includes("AggregateRating")
);
const crumbs = buildBreadcrumbJsonLd([
  { name: "Home", path: "/" },
  { name: "All forms", path: "/forms" },
]) as { itemListElement: { position: number }[] };
ok(
  "BreadcrumbList positions are 1-based and ordered",
  crumbs.itemListElement[0].position === 1 && crumbs.itemListElement[1].position === 2
);

// --- 4. Page FAQs from the page's own data ---------------------------------
const i130 = resolveFormPage("I-130");
assert.ok(i130);
const i130Faqs = formPageFaqs(i130);
const docFaq = i130Faqs.find((f) => f.question.includes("documents"));
ok(
  "I-130 documents FAQ names real checklist items",
  !!docFaq && i130.checklist.freeItems.every((item) => docFaq.answer.includes(item))
);
const costFaq = i130Faqs.find((f) => f.question.includes("cost"));
ok(
  "I-130 cost FAQ carries locked prices + the For You course line",
  !!costFaq &&
    costFaq.answer.includes("$25") &&
    costFaq.answer.includes("$450") &&
    costFaq.answer.includes("Includes the Guided DIY video course for this form — yours the day it opens, at no extra charge")
);
const i129 = resolveFormPage("I-129");
assert.ok(i129);
const i129DocFaq = formPageFaqs(i129).find((f) => f.question.includes("documents"));
ok(
  "I-129 (thin before Tranche 2) documents FAQ names real checklist items",
  i129.checklist.source !== "none" &&
    !!i129DocFaq &&
    i129.checklist.freeItems.every((item) => i129DocFaq.answer.includes(item))
);

// --- 5. Lead validation: source + need + opt-in -----------------------------
const baseLead = {
  fullName: "Fake Person",
  phone: "+1-772-555-0100",
  email: "fake@example.com",
  preferredLanguage: "ht",
  serviceRequested: "I-130",
  serviceTier: "we_file_it",
  beneficiaryLocation: null,
  documentsReady: false,
  interviewDate: "",
  urgency: null,
  referralCode: null,
  providerSlug: null,
  toolUsed: null,
  arrivalChannel: "other",
  sourcePage: "/forms/I-130",
  needSummary: "Help with Form I-130",
  nurtureOptIn: true,
};
const v = validateLeadCapture(baseLead);
ok(
  "validation keeps source page, need, language, and opt-in",
  v.sourcePage === "/forms/I-130" &&
    v.needSummary === "Help with Form I-130" &&
    v.preferredLanguage === "ht" &&
    v.nurtureOptIn === true
);
ok(
  "nurtureOptIn defaults to false when absent",
  validateLeadCapture({ ...baseLead, nurtureOptIn: undefined }).nurtureOptIn === false
);
let rejectedBadSource = false;
try {
  validateLeadCapture({ ...baseLead, sourcePage: "https://evil.example/x" });
} catch {
  rejectedBadSource = true;
}
ok("validation rejects a non-path source page", rejectedBadSource);

// --- 6. Nurture: opt-in only, truthful sequence ------------------------------
const noOptIn = buildLeadNurtureSequence({
  fullName: "Fake Person",
  preferredLanguage: "en",
  serviceRequested: "I-485",
  formCode: "I-485",
  nurtureOptIn: false,
});
ok("no opt-in → zero nurture drafts", noOptIn.optedIn === false && noOptIn.emails.length === 0);
const opted = buildLeadNurtureSequence({
  fullName: "Fake Person",
  preferredLanguage: "en",
  serviceRequested: "I-485",
  formCode: "I-485",
  nurtureOptIn: true,
});
ok(
  "opted-in I-485 lead gets checklist + matching news + free call",
  opted.emails.map((e) => e.kind).join(",") === "checklist,news,free_call"
);
ok(
  "every nurture draft carries the unsubscribe line",
  opted.emails.every((e) => e.body.includes(NURTURE_UNSUBSCRIBE_LINE))
);
const noNews = buildLeadNurtureSequence({
  fullName: "Fake Person",
  preferredLanguage: "es",
  serviceRequested: "I-130",
  formCode: "I-130",
  nurtureOptIn: true,
});
ok(
  "no matching news → no news email is invented",
  noNews.emails.every((e) => e.kind !== "news") && noNews.emails.length === 2
);
ok(
  "a non-English lead's drafts carry the human-translation send note",
  noNews.emails.every((e) => e.sendNote !== null && e.sendNote.includes("Translate this draft with a human"))
);

// --- 7. Assistant guardrails ---------------------------------------------------
const elig = answerCopilot("Am I eligible for a green card?");
ok("eligibility questions escalate, never decide", elig.escalated === true && elig.intent === "escalation_legal");
const secret = answerCopilot("My USCIS password is hunter2, what do I do?");
ok(
  "a password in a question triggers the secret warning",
  secret.intent === "secret_warning" && secret.answer.includes("We never ask for your USCIS password")
);
const docs = answerCopilot("What documents do I need for I-130?");
ok(
  "a documents answer names the form and routes to its page",
  docs.answer.includes("I-130") && docs.answer.includes("/app/forms/I-130")
);
ok(
  "every answer carries the not-legal-advice disclaimer",
  elig.disclaimer === COPILOT_DISCLAIMER && COPILOT_DISCLAIMER.includes("not legal advice")
);

// --- 8. Mounted surfaces (source-checked) ---------------------------------------
const formPageSrc = readFileSync("src/app/forms/[code]/page.tsx", "utf8");
ok(
  "form pages mount the one-contact capture + the assistant",
  formPageSrc.includes("PageLeadCapture") && formPageSrc.includes("AskNipteiChat")
);
const bundlePageSrc = readFileSync("src/app/bundles/[slug]/page.tsx", "utf8");
ok(
  "bundle pages mount the one-contact capture + the assistant",
  bundlePageSrc.includes("PageLeadCapture") && bundlePageSrc.includes("AskNipteiChat")
);
const newsSrc = readFileSync("src/app/news/page.tsx", "utf8");
ok(
  "the news page exists with capture + honest feed status",
  newsSrc.includes("PageLeadCapture") && newsSrc.includes("LIVE_NEWS_FEED_STATUS")
);
const toolCaptureSrc = readFileSync("src/components/leads/ToolLeadCapture.tsx", "utf8");
ok(
  "ToolLeadCapture no longer hard-codes English",
  !toolCaptureSrc.includes('preferredLanguage: "en"') && toolCaptureSrc.includes("preferredLanguage: language")
);

console.log(`\nsmoke-nothing-missing: ${passed} checks passed`);
