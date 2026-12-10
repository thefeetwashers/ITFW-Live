// Service-level meanings — FLAT MODEL (Dec 10, 2026).
//
// The Basic / Standard / Premium tiers are GONE. There is ONE
// full-service level — We File It — and it carries what used to be
// the top tier's promise, for every client, at one flat price:
// the preparer handles everything (submits online on the client's
// behalf; for a paper form, gathers and mails the whole package).
// DIY and Review are the self-serve levels beside it. Guided DIY
// ($75) is defined in lib/serviceTiers.ts but NOT offered at launch
// (its teaching videos do not exist yet).
//
// The SAME wording is used on the public site and in the portal so
// the two surfaces never disagree about what a level includes.
// Prices are NOT in this file — they live in stripePrices.ts
// (locked Stripe prices) and bundlePrices.ts (bundle prices).

export type ServiceLevelKey = "diy" | "review" | "we_file_it";

export const LEVEL_MEANING: Record<ServiceLevelKey, string> = {
  diy:
    "You do it yourself with our tools: the exact form, your personal checklist, and the filing instructions — you gather your documents, complete the form from your own answers, and file it yourself.",
  review:
    "You prepare your packet, and a human checks it before the government sees it: every document checked against your checklist, the form edition and blank fields verified, and plain-language findings in your portal. One review pass per form.",
  we_file_it:
    "Your document preparer handles everything: we give you the complete list of documents and check each one with you, complete the forms from your exact answers, run the 4-Gate pre-filing check, and file for you — submitted online on your behalf, and if the form must be mailed, we gather the whole package and send it to immigration for you at no extra cost.",
};

export const LEVEL_SHORT: Record<ServiceLevelKey, string> = {
  diy: "You file it yourself — we give you the tools.",
  review: "You prepare it — a human checks it before you file.",
  we_file_it: "We file it for you — your preparer handles everything.",
};

export const LEVEL_ORDER: ServiceLevelKey[] = ["diy", "review", "we_file_it"];

/** The completeness promise — the same wording as the public site. */
export const COMPLETENESS_PROMISE =
  "Our completeness promise: if USCIS rejects your packet because we used the wrong form edition or the wrong fee, we fix it free. This is a promise about a complete, correct packet — it is not a guarantee of approval.";
