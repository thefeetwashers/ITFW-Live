// Tier meanings — the founder's definitions (Dec 3, 2026).
//
// The SAME wording is used on the public site (static-site/index.html
// TIER_DESC / PREMIUM_BOX / "Our Service Fee" card / storefront tier card)
// and in the portal, so the two surfaces never disagree about what a tier
// includes. Prices are NOT in this file — they live in stripePrices.ts
// (locked Stripe prices) and bundles.ts (bundle prices). Do not invent
// a tier promise here: a tier may only promise what the founder defined.
//
// Founder's definitions, in her words:
//   Basic   = we provide the list of documents and the client gathers
//             them themselves.
//   Standard = we file the form and give the client verbal instructions.
//   Premium = the preparer handles everything — we submit online on the
//             client's behalf, and if the form is a paper/mailing
//             application, we gather and send the entire package to
//             immigration on the client's behalf.
//
// Badges (locked): Standard keeps the Gold "Most Popular" badge (most
// chosen); Premium gets its own distinct "Best option" badge (full
// service). The two badges mean different things and both stay visible.

export type TierKey = "basic" | "standard" | "premium";

export const TIER_MEANING: Record<TierKey, string> = {
  basic:
    "We give you the complete list of documents you need — you gather them yourself. We type the form from your exact answers, check the form edition and blank fields, and give you filing instructions.",
  standard:
    "Everything in Basic — plus we assemble the packet and file the form for you, and give you verbal instructions on what happens next.",
  premium:
    "Everything in Standard — plus Human Review and the Packet Health Check, priority handling, and follow-up help if USCIS sends an RFE or a notice about that form. Best of all, your document preparer handles everything: we submit your application online on your behalf — and if the form must be mailed, we gather the whole package and send it to immigration for you.",
};

export const TIER_BADGE: Record<TierKey, string | null> = {
  basic: null,
  standard: "Most Popular",
  premium: "Best option",
};

export const TIER_SHORT: Record<TierKey, string> = {
  basic: "We list the documents — you gather them.",
  standard: "We file the form and tell you what happens next.",
  premium: "Your preparer handles everything, including sending the application for you.",
};

export const TIER_ORDER: TierKey[] = ["basic", "standard", "premium"];

/** One-line "who does what" for the bundle tier picker on the buy
 *  page — the founder's own words (Dec 4, 2026 ~6:00 AM + ~6:05 AM).
 *  Presentation only: the locked TIER_MEANING above is unchanged.
 *  The Standard line states the RFE exclusion plainly — that is
 *  what sells Premium — and the contrast is shown side by side.
 *  This wording is the ONLINE path only: the Standard-on-paper
 *  question (who mails the paper package) is still open, so the
 *  paper display keeps using PAPER_TIER_MEANING. */
export const TIER_PICKER_LINE: Record<TierKey, string> = {
  basic: "You gather, we guide.",
  standard:
    "We file the form for you online — but if USCIS sends an RFE or anything else after filing, we do NOT handle it. That is what Premium is for.",
  premium: "We handle everything — filing, RFE, even a missing document.",
};

/** Hero label for the tier picker (founder Dec 4, 2026 ~6:00 AM):
 *  Premium is the recommended choice — visually the hero, with this
 *  label. Standard keeps its "Most Popular" badge (TIER_BADGE above);
 *  the two badges mean different things and both stay visible. */
export const TIER_PICKER_HERO_LABEL = "Best — we handle everything";

/** The completeness promise — the same wording as the public site. */
export const COMPLETENESS_PROMISE =
  "Our completeness promise: if USCIS rejects your packet because we used the wrong form edition or the wrong fee, we fix it free. This is a promise about a complete, correct packet — it is not a guarantee of approval.";

/** Paper-filing tier meanings — the founder's own words (Dec 4,
 *  2026 ~4:48 AM), for forms that must be mailed. Shown ONLY when
 *  the client picks paper filing (step 3) and in the step-6 review
 *  for paper orders. The client signs the form ONLINE once the
 *  preparer has completed it, and the preparer mails it as part of
 *  the service (Premium; see below).
 *
 *  OPEN QUESTION (flagged for the founder, NOT settled in code):
 *  Standard on paper — the LOCKED tier meaning says "we assemble
 *  the packet and file the form for you", while the founder's
 *  paper words say the preparer "completes the form and gives
 *  instructions to paper-mail the application" (who puts the
 *  Standard paper package in the mailbox?). The paper display
 *  uses her words verbatim; the locked TIER_MEANING above is
 *  unchanged. Do NOT silently rewrite the locked meaning. */
export const PAPER_TIER_MEANING: Record<TierKey, string> = {
  basic:
    "Basic: the preparer gives you a checklist of the documents needed, and you mail the application yourself. If there is an RFE, it is on you.",
  standard:
    "Standard: the preparer completes the form and gives you instructions to paper-mail the application. If there is an RFE, it is on you.",
  premium:
    "Premium (BEST): the preparer handles everything — completes the forms, files/mails the paper package, and handles anything that comes up afterwards, including an RFE or a missing document, even if it is only one missing document.",
};
