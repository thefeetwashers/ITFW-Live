// Qualifier-result → human-help handoff (Stream D, Dec 3, 2026).
//
// WHAT THIS IS: the pure logic behind the mountable handoff component
// (src/components/qualifier/QualifierHumanHelpHandoff.tsx). The Sponsor
// Qualifier itself is rebuilt by a SEPARATE coordinator — this file
// touches NO qualifier file. The qualifier page mounts the component
// with one line and passes its result in; everything here is
// qualifier-agnostic (the same shape works for the scanner result,
// the sponsor-income result, or the new qualifier).
//
// ROUTING RULES (founder standing rules, never weakened):
//   * "Get a preparer" goes to the LINKED professional's storefront
//     when the visitor arrived on one (/p/<slug>), otherwise to the
//     FOUNDER default — Erna Julien, /p/ernaj (src/lib/founder.ts).
//     Never a guessed preparer.
//   * "Find an attorney / DOJ nonprofit" is ALWAYS shown, on every
//     result — the founder's standing rule is that the attorney
//     option is always given.
//   * RED FLAGS — deportation / arrest / unlawful entry — route to a
//     VERIFIED attorney / DOJ listing INSTEAD of a preparer. The
//     preparer option is hidden, not merely deprioritised, and the
//     server route (/api/qualifier-handoff) refuses to write a
//     preparer lead for a red-flag visitor (fail closed). The
//     scanner's own 6 questions never ask about deportation, arrest
//     or unlawful entry, so this routing did NOT exist before this
//     build in any result path — the handoff adds it, and the
//     qualifier coordinator can also pass flags in as props.
//   * Immigration-only network: preparers, attorneys and DOJ
//     nonprofits only. NEVER tax preparers, notaries, or real-estate
//     partners — none are referenced anywhere in this file.
//   * Result context reaches the professional through the EXISTING
//     leads pipeline (preparer_leads, via /api/qualifier-handoff,
//     same table + same insert shape as /api/leads). No new pipeline
//     is invented. Context is categories only: forms, shortfall
//     category, flag ids — NEVER a dollar income figure, DOB,
//     A-Number, SSN or passport number.
//
// PRICES (locked Stripe Prices, src/lib/stripePrices.ts — never
// changed here): Review $75 (review_form), Human Review $199
// (review_human). Both are one-time, per-form reviews bought through
// the existing /api/checkout via CheckoutButton.

import { getLockedPriceByKey } from "./stripePrices";
import {
  FOUNDER_PREPARER_NAME,
  FOUNDER_PROFILE_PATH,
  FOUNDER_SLUG,
} from "./founder";

/** Red-flag ids: a visitor who flags any of these is routed to a
 *  verified attorney / DOJ listing instead of a preparer. */
export const QUALIFIER_RED_FLAG_IDS = [
  "deportation",
  "arrest",
  "unlawful_entry",
] as const;

export type QualifierRedFlagId = (typeof QUALIFIER_RED_FLAG_IDS)[number];

export const QUALIFIER_RED_FLAG_LABELS: Record<QualifierRedFlagId, string> = {
  deportation: "Deportation / removal proceedings (or a removal order)",
  arrest: "An arrest or criminal charge",
  unlawful_entry: "Entered the U.S. without inspection / unlawful entry",
};

/** The result context the qualifier passes to the handoff. Every
 *  field is optional except the tool id — the handoff must still
 *  render with nothing but a tool name. Amounts are CATEGORIES
 *  (e.g. "below_400_fpg"), never dollar figures. */
export interface QualifierHandoffContext {
  /** Which tool produced the result: "sponsor_qualifier" | "scanner" | "sponsor_income" | ... */
  tool: string;
  /** Form codes the result is about, e.g. ["I-864", "N-400"]. */
  forms?: string[];
  /** Application type label, e.g. "N-400" / "I-130 + I-485". */
  applicationType?: string;
  /** Shortfall as a category, e.g. "below_150_fpg", "below_400_fpg",
   *  "income_not_confirmed". Never a dollar amount. */
  shortfallCategory?: string;
  /** Asset / household notes as categories, e.g. "assets_may_help". */
  assetCategories?: string[];
  /** Red-flag ids the visitor already flagged in the qualifier. */
  redFlags?: QualifierRedFlagId[];
  /** Non-red-flag ids from the qualifier (e.g. "trip_181_plus"). */
  otherFlagIds?: string[];
}

export function isQualifierRedFlagId(v: string): v is QualifierRedFlagId {
  return (QUALIFIER_RED_FLAG_IDS as readonly string[]).includes(v);
}

/** True when any red flag is present — the visitor must go to an
 *  attorney / DOJ listing, never to a preparer. */
export function hasRedFlag(flags: readonly string[] | undefined | null): boolean {
  if (!flags) return false;
  return flags.some((f) => isQualifierRedFlagId(f));
}

/** Where "Get a preparer" goes. */
export type HandoffPreparerTarget =
  | { kind: "founder"; slug: typeof FOUNDER_SLUG; name: string; path: string }
  | { kind: "linked"; slug: string; name: string | null; path: string };

/** Resolve the handoff targets for a result. The attorney / DOJ
 *  option is ALWAYS present; the preparer target is null when a
 *  red flag is present (attorney-only mode). */
export function resolveHandoffTargets(args: {
  linkedProviderSlug?: string | null;
  linkedProviderName?: string | null;
  redFlags?: readonly string[] | null;
}): {
  attorneyOnly: boolean;
  preparer: HandoffPreparerTarget | null;
  /** Verified-directory links. ?role=attorney / ?role=nonprofit are
   *  the filters /professionals already supports. */
  attorneyDirectoryPath: string;
  dojDirectoryPath: string;
} {
  const attorneyOnly = hasRedFlag(args.redFlags);
  const slug = args.linkedProviderSlug?.trim() || "";
  const preparer: HandoffPreparerTarget | null = attorneyOnly
    ? null
    : slug
      ? {
          kind: "linked",
          slug,
          name: args.linkedProviderName?.trim() || null,
          path: `/p/${slug}`,
        }
      : {
          kind: "founder",
          slug: FOUNDER_SLUG,
          name: FOUNDER_PREPARER_NAME,
          path: FOUNDER_PROFILE_PATH,
        };
  return {
    attorneyOnly,
    preparer,
    attorneyDirectoryPath: "/professionals?role=attorney",
    dojDirectoryPath: "/professionals?role=nonprofit",
  };
}

/** Review options, from the LOCKED Stripe prices only. */
export function handoffReviewOptions(): Array<{
  key: "review_form" | "review_human";
  label: string;
  amountCents: number;
  priceId: string;
}> {
  const out: Array<{
    key: "review_form" | "review_human";
    label: string;
    amountCents: number;
    priceId: string;
  }> = [];
  for (const key of ["review_form", "review_human"] as const) {
    const price = getLockedPriceByKey(key);
    if (!price) continue;
    out.push({
      key,
      label: key === "review_form" ? "Review — $75" : "Human Review — $199",
      amountCents: price.amountCents,
      priceId: price.priceId,
    });
  }
  return out;
}

/** Plain-text context for the professional, stored in
 *  preparer_leads.notes by /api/qualifier-handoff. Categories only:
 *  forms, shortfall category, flag ids — never a dollar income
 *  figure, DOB, A-Number, SSN or passport number. */
export function buildHandoffLeadNotes(ctx: QualifierHandoffContext): string {
  const parts: string[] = [`Arrived via qualifier handoff (${ctx.tool}).`];
  if (ctx.applicationType) parts.push(`Result for: ${ctx.applicationType}.`);
  if (ctx.forms && ctx.forms.length > 0) {
    parts.push(`Forms: ${ctx.forms.join(", ")}.`);
  }
  if (ctx.shortfallCategory) {
    parts.push(`Shortfall (category only, no income figure): ${ctx.shortfallCategory}.`);
  }
  if (ctx.assetCategories && ctx.assetCategories.length > 0) {
    parts.push(`Assets (categories only): ${ctx.assetCategories.join(", ")}.`);
  }
  if (ctx.otherFlagIds && ctx.otherFlagIds.length > 0) {
    parts.push(`Other flags from the result: ${ctx.otherFlagIds.join(", ")}.`);
  }
  if (ctx.redFlags && ctx.redFlags.length > 0) {
    // A red-flag visitor must never reach a preparer lead — the
    // server route refuses it. This line is belt-and-braces so a
    // lead that somehow carries a red flag is visible as one.
    parts.push(
      `RED FLAG — ${ctx.redFlags.map((f) => QUALIFIER_RED_FLAG_LABELS[f]).join("; ")} — attorney / DOJ only, not a preparer.`
    );
  }
  return parts.join(" ");
}

/** Reject a lead context that smuggles an identifier or a dollar
 *  income figure into the handoff (defence in depth — the component
 *  never sends them, and the route re-checks). */
export function handoffNotesContainSensitiveIdentifier(notes: string): boolean {
  // Dollar amounts ("$12,000", "$12000") and 9-digit runs (SSN-shaped)
  // must never travel in handoff notes.
  if (/\$\s?\d/.test(notes)) return true;
  if (/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/.test(notes)) return true;
  if (/a[-\s]?number/i.test(notes)) return true;
  if (/passport/i.test(notes)) return true;
  return false;
}
