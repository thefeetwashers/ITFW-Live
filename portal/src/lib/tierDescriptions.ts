// Service-level meanings — FLAT MODEL (Dec 10, 2026) + METHOD
// LADDER (Dec 11, 2026).
//
// The Basic / Standard / Premium tiers are GONE. The client chooses
// a METHOD per form — that choice is the platform's signature:
//   DIY $25 (materials only) · Guided DIY $75 (the video course
//   ALONE, self-paced, no live human — defined in
//   lib/serviceTiers.ts, NOT offered per form until that form's
//   videos exist) · Review $150 (you prepared it, a human checks
//   it) · Prepared With You $250 (a LIVE SESSION: the client fills
//   the form in their own account while we teach live — their
//   hands, our voice; the video course is NOT included) ·
//   Prepared For You $450 (WE fill the form for the client on
//   Zoom inside their own account — our hands, start to finish;
//   first hour included, overage +$75 per additional half hour).
//   DECISION (founder, Dec 11, 2026 ~3:24 PM EST, expert reading
//   delegated): Prepared For You INCLUDES the Guided DIY video
//   course for that form — an entitlement delivered at no extra
//   charge the day that form's course opens. No course exists for
//   any form yet, so every surface carries that honest
//   opens-when-published state and never implies a course exists
//   today. It does NOT stack a separate Prepared With You session
//   on top — the For You session is itself the live session
//   (charging for both would double-charge the same step).
//   Prepared With You $250 does NOT include the course (founder's
//   explicit Dec 11 ~1:14 PM lock stands — a client may buy both).
//   The $450 price and its Stripe price are unchanged.
// Until Dec 11, 2026 the $250 level was called "We File It"; the
// founder renamed and redefined it — the Price and the amount did
// not change, the name and the promise did.
//
// The SAME wording is used on the public site and in the portal so
// the two surfaces never disagree about what a level includes.
// Prices are NOT in this file — they live in stripePrices.ts
// (locked Stripe prices) and bundlePrices.ts (bundle prices).

export type ServiceLevelKey = "diy" | "review" | "we_file_it" | "for_you";

/** The founder's exact line for the For You course entitlement —
 *  used verbatim on the form-page buy box (via formPages.ts) and
 *  on the pricing page. */
export const PREPARED_FOR_YOU_COURSE_LINE =
  "Includes the Guided DIY video course for this form — yours the day it opens, at no extra charge.";

/** The same entitlement with the honest state attached: no course
 *  exists for any form yet. */
export const PREPARED_FOR_YOU_COURSE_NOTE =
  PREPARED_FOR_YOU_COURSE_LINE +
  " No course exists for any form yet — courses open form by form, when that form's teaching videos are ready.";

export const LEVEL_MEANING: Record<ServiceLevelKey, string> = {
  diy:
    "You do it yourself with our tools: the exact form, your personal checklist, and the filing instructions — you gather your documents, complete the form from your own answers, and file it yourself.",
  review:
    "You prepare your packet, and a human checks it before the government sees it: every document checked against your checklist, the form edition and blank fields verified, and plain-language findings in your portal. One review pass per form.",
  we_file_it:
    "A live session with your document preparer, on the phone or on Zoom: you fill in the form yourself, in your own USCIS account, while your preparer teaches you live, step by step — your hands, our voice. We give you the complete list of documents first and check each one with you, and nothing is filed until you have read every draft and signed it. The video course is not included — that is Guided DIY, separate.",
  for_you:
    "We fill in the form for you, on Zoom, inside your own USCIS account — you just answer our questions and watch it get done. Our hands, start to finish. The first hour is included in the $450; if we go past it together, each extra half hour is $75 — the same for every form — and we tell you at 45 minutes where we stand. " +
    PREPARED_FOR_YOU_COURSE_NOTE +
    " A separate Prepared With You session is not stacked on top — the For You session is itself the live session.",
};

export const LEVEL_SHORT: Record<ServiceLevelKey, string> = {
  diy: "You file it yourself — we give you the tools.",
  review: "You prepare it — a human checks it before you file.",
  we_file_it: "You fill it in live with us — we teach, you type.",
  for_you: "We fill it in for you on Zoom — you just answer.",
};

export const LEVEL_ORDER: ServiceLevelKey[] = ["diy", "review", "we_file_it", "for_you"];

/** The completeness promise — the same wording as the public site. */
export const COMPLETENESS_PROMISE =
  "Our completeness promise: if USCIS rejects your packet because we used the wrong form edition or the wrong fee, we fix it free. This is a promise about a complete, correct packet — it is not a guarantee of approval.";
