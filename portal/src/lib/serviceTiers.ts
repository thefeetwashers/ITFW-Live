// Service levels -> features -> permissions mapping (service-linked
// sync). Source of truth for what a client gets when they order a
// service at a level. Wired into the case creator
// (createCaseFromOrder), the client portal (TierSummary), and the
// permissions matrix.
//
// FLAT MODEL (Dec 10, 2026) — the Basic / Standard / Premium tiers
// are GONE. The levels are:
//   DIY $25/form · Guided DIY $75/form (wired, NOT offered at
//   launch — its teaching videos do not exist yet) · Review
//   $150/form (Review Bundle $499; the old $199 Human Review is
//   folded into Review — a human always checks) · Prepared With
//   You $250 FLAT per form (METHOD LADDER, Dec 11, 2026 — this
//   level was "We File It" until Dec 11, 2026: it is now a LIVE
//   SESSION where the client fills the form in their own account
//   while we teach live; the video course is NOT included) ·
//   Prepared For You $450 FLAT per form (Dec 11, 2026 — WE fill
//   the form for the client on Zoom inside their own account;
//   first hour included, overage +$75 per additional half hour,
//   charged manually — no meter automation; Dec 11, 2026 ~3:24 PM
//   founder decision: INCLUDES the Guided DIY video course for
//   that form as an entitlement, delivered at no extra charge the
//   day that form's course opens — no course exists yet, and it
//   does NOT stack a separate Prepared With You session) · Member $10/mo or
//   $100/yr.
//   AR-11 is the one per-form exception: $19.70.
//   Bundles: ONE price = billable forms x $250 minus an approved
//   saving (only the Family Bundle has one: $1,250 -> $999) — see
//   src/lib/bundlePrices.ts. Bundles are PAY IN FULL ONLY.
//   Payment plans for single forms: Pay in Full / Pay in 3.
//   Monthly 6 / 12 are retired from sale.
//   USCIS government fees are ALWAYS separate, never added to the
//   service total.
//
// Level meanings live in ONE place — src/lib/tierDescriptions.ts
// (LEVEL_MEANING / LEVEL_SHORT) — and the public site uses the same
// strings, so the two surfaces never disagree.
import { FORM_CHECKLIST_TEMPLATES, type FormChecklistTemplate } from "./formChecklists";
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { getBundlePrice } from "./bundlePrices";
import { LEVEL_MEANING } from "./tierDescriptions";
import type { PaymentPlanType } from "./order";
import type { LanguageCode } from "./i18n";

export type ServiceLevelId =
  | "diy"
  | "guided_diy"
  | "review"
  | "we_file_it"
  | "for_you"
  | "member";

/** Back-compat alias — new code should say ServiceLevelId. */
export type ServiceTierId = ServiceLevelId;

/** The METHOD a client chooses per form (Dec 11, 2026) — the
 *  client-facing name of a service level on an order. An order
 *  carries the method so the cart line and the created case show
 *  it ("I-765 — Prepared For You — $450"). Unknown method strings
 *  are rejected (createCaseFromOrder throws; /api/checkout answers
 *  400) exactly like unknown payment plans. */
export type OrderMethod = "diy" | "guided_diy" | "review" | "with_you" | "for_you";

export const ORDER_METHODS: OrderMethod[] = [
  "diy",
  "guided_diy",
  "review",
  "with_you",
  "for_you",
];

/** Method -> the service level that prices and staffs it. */
export const METHOD_TO_LEVEL: Record<OrderMethod, ServiceLevelId> = {
  diy: "diy",
  guided_diy: "guided_diy",
  review: "review",
  with_you: "we_file_it",
  for_you: "for_you",
};

/** Method -> client-facing label (no price — prices live on the
 *  level defs / locked Stripe map). */
export const METHOD_LABEL: Record<OrderMethod, string> = {
  diy: "DIY",
  guided_diy: "Guided DIY",
  review: "Review",
  with_you: "Prepared With You",
  for_you: "Prepared For You",
};

export function isOrderMethod(v: unknown): v is OrderMethod {
  return typeof v === "string" && (ORDER_METHODS as string[]).includes(v);
}

/** The method a level was ordered under (the inverse of
 *  METHOD_TO_LEVEL for the levels a method can name). */
export function methodForLevel(level: ServiceLevelId): OrderMethod | null {
  switch (level) {
    case "diy":
      return "diy";
    case "guided_diy":
      return "guided_diy";
    case "review":
      return "review";
    case "we_file_it":
      return "with_you";
    case "for_you":
      return "for_you";
    default:
      return null;
  }
}

export interface TierFeature {
  id: string;
  label: string;
}

export const ALL_FEATURES: TierFeature[] = [
  { id: "self_serve_forms", label: "Self-serve forms and checklists" },
  { id: "document_checklist", label: "Document checklist from lib/formChecklists" },
  { id: "packet_audit", label: "Packet audit (filing ready only at 100%)" },
  { id: "provider_document_review", label: "Provider document review (one review pass)" },
  { id: "human_review", label: "Human review by your assigned professional" },
  { id: "provider_messaging", label: "Message your professional in the unified thread" },
  { id: "assigned_professional", label: "Assigned professional for your case" },
  { id: "interview_prep", label: "Interview preparation checklist" },
  { id: "guided_diy_course_entitlement", label: "Guided DIY video course for this form, included — yours the day it opens, at no extra charge" },
  { id: "esign", label: "E-Sign your packet (after the balance is paid in full)" },
  { id: "payment_plan", label: "Payment plan (Pay in Full / Pay in 3 — bundles are Pay in Full only)" },
  { id: "family_invites", label: "Family member / co-sponsor invites (scoped slots only)" },
  { id: "renewal_reminders", label: "Renewal reminders (EAD / Green Card / N-400 eligibility date)" },
];

export interface ServiceLevelDef {
  id: ServiceLevelId;
  label: string;
  /** Dollars, or null when the price is not a locked service price. */
  priceUsd: number | null;
  priceNote: string;
  /** "self_serve" = DIY / Guided DIY / Review; "single_form" = priced
   *  per form; "bundle" = a bundle composition; "subscription" =
   *  Member. */
  kind: "bundle" | "self_serve" | "single_form" | "subscription";
  features: string[];
  /** What the client does NOT get at this level — plain English. */
  notIncluded: string[];
  /** Plain-English meaning of this level (tierDescriptions.ts). */
  meaning?: string;
  /** Badge shown with the level, if any. */
  badge?: string | null;
  /** False = defined and priced but NOT offered for sale yet. */
  offered: boolean;
  /** Which professional type is assigned for this service/level. */
  professionalType: "none" | "preparer" | "attorney" | "nonprofit";
  professionalTypeNote: string;
}

/** Back-compat alias — new code should say ServiceLevelDef. */
export type ServiceTierDef = ServiceLevelDef;

export const SERVICE_LEVELS: ServiceLevelDef[] = [
  {
    id: "diy", label: "DIY — $25", priceUsd: 25,
    priceNote: "Locked Stripe price (stripePrices.ts — diy_form).",
    kind: "self_serve",
    features: ["self_serve_forms", "document_checklist", "packet_audit"],
    notIncluded: [
      "No assigned professional — the Preparer section stays blank.",
      "No messaging with a professional.",
      "No provider document review and no human review.",
      "No provider E-Sign packet — you sign your own forms yourself.",
    ],
    meaning: LEVEL_MEANING.diy,
    offered: true,
    professionalType: "none",
    professionalTypeNote: "DIY is self-serve. No preparer, attorney, or nonprofit is assigned.",
  },
  {
    id: "guided_diy", label: "Guided DIY — $75", priceUsd: 75,
    priceNote: "Locked Stripe price (stripePrices.ts — guided_diy_form) — sold PER FORM through the gate in stripePrices.ts (GUIDED_DIY_AVAILABLE_FORM_CODES, Dec 12, 2026): a form's Guided DIY opens only when that form's section-by-section teaching video exists. The list is empty today, so nothing sells this level yet; this catalogue's level flag stays false — the gate, not this flag, opens individual forms.",
    kind: "self_serve",
    features: ["self_serve_forms", "document_checklist", "packet_audit"],
    notIncluded: [
      "Not offered yet — the teaching videos are not ready. DIY, Review, Prepared With You and Prepared For You are the launch ladder.",
    ],
    offered: false,
    professionalType: "none",
    professionalTypeNote: "Guided DIY is self-serve with teaching videos. Not offered at launch.",
  },
  {
    id: "review", label: "Review — $150", priceUsd: 150,
    priceNote: "Locked Stripe price (stripePrices.ts — review_form; the whole-case Review Bundle is $499, review_bundle). The old $199 Human Review is folded into Review — a human always checks.",
    kind: "self_serve",
    features: ["self_serve_forms", "document_checklist", "packet_audit", "provider_document_review", "human_review"],
    notIncluded: [
      "One human document-review pass only — the review findings are shown in your portal.",
      "We do not complete the form with you or for you — that is Prepared With You / Prepared For You.",
      "No assigned professional for ongoing case work.",
      "No E-Sign packet from a provider.",
    ],
    meaning: LEVEL_MEANING.review,
    offered: true,
    professionalType: "preparer",
    professionalTypeNote: "A preparer reviews your documents once. No legal advice, no G-28.",
  },
  {
    id: "we_file_it", label: "Prepared With You — $250", priceUsd: 250,
    priceNote: "Locked Stripe price (stripePrices.ts — we_file_it_form, one shared Price for every form; AR-11 is the exception at $19.70). Renamed from We File It on Dec 11, 2026 — a live session: the client fills the form in their own account while we teach live. The video course (Guided DIY) is NOT included.",
    kind: "single_form",
    features: ["self_serve_forms", "document_checklist", "packet_audit", "provider_document_review", "human_review", "provider_messaging", "assigned_professional", "interview_prep", "esign", "payment_plan", "family_invites", "renewal_reminders"],
    notIncluded: [
      "USCIS government fees are separate — never included in the $250.",
      "The Guided DIY video course is not included — it is its own $75 level.",
    ],
    meaning: LEVEL_MEANING.we_file_it,
    offered: true,
    professionalType: "preparer",
    professionalTypeNote: "A preparer is assigned by default (clerical help only). Attorney / nonprofit only if the client chooses that service option.",
  },
  {
    id: "for_you", label: "Prepared For You — $450", priceUsd: 450,
    priceNote: "Locked Stripe price (stripePrices.ts — prepared_for_you_form, one shared Price for every form, created Dec 11, 2026). $450 flat for EVERY form; first hour included; overage +$75 per additional half hour is charged manually — no meter automation. Includes the Guided DIY video course for this form as an entitlement — delivered at no extra charge the day that form's course opens; no course exists yet for any form. It does NOT add a separate Prepared With You session.",
    kind: "single_form",
    features: ["self_serve_forms", "document_checklist", "packet_audit", "provider_document_review", "human_review", "provider_messaging", "assigned_professional", "interview_prep", "esign", "payment_plan", "family_invites", "renewal_reminders", "guided_diy_course_entitlement"],
    notIncluded: [
      "USCIS government fees are separate — never included in the $450.",
      "Time past the first hour is not included: each extra half hour is $75, the same for every form — we tell you at 45 minutes where we stand.",
      "A separate Prepared With You session is not stacked on top — the For You session is itself the live session.",
    ],
    meaning: LEVEL_MEANING.for_you,
    offered: true,
    professionalType: "preparer",
    professionalTypeNote: "A preparer is assigned by default (clerical help only). Attorney / nonprofit only if the client chooses that service option.",
  },
  {
    id: "member", label: "Member — $10/mo or $100/yr", priceUsd: 10,
    priceNote: "Locked Stripe prices (stripePrices.ts — member_monthly / member_yearly).",
    kind: "subscription",
    features: ["self_serve_forms", "document_checklist"],
    notIncluded: [
      "Membership never includes USCIS fees, preparation, or legal advice.",
      "No assigned professional, no review, no E-Sign packet from membership alone — a service level (DIY / Review / Prepared With You / Prepared For You) is what assigns one.",
    ],
    offered: true,
    professionalType: "none",
    professionalTypeNote: "Membership alone assigns no professional.",
  },
];

/** Back-compat alias — new code should say SERVICE_LEVELS. */
export const SERVICE_TIERS = SERVICE_LEVELS;

export function levelDef(id: ServiceLevelId): ServiceLevelDef {
  const found = SERVICE_LEVELS.find((t) => t.id === id);
  if (!found) throw new Error(`Unknown service level: ${id}`);
  return found;
}

/** Back-compat alias — new code should say levelDef. */
export const tierDef = levelDef;

export function featureLabels(ids: string[]): string[] {
  return ids.map((id) => ALL_FEATURES.find((f) => f.id === id)?.label ?? id);
}

/** Form code -> checklist template id (lib/formChecklists). This mapping
 *  is local to this file because templateIdForService() in
 *  formChecklists.ts only covers lead-sheet services (no I-765 / I-90 /
 *  I-864 case) — it is not edited here. */
export const TEMPLATE_ID_FOR_FORM: Record<string, string> = {
  "I-130": "i130-nvc",
  "I-485": "i485",
  "I-821": "i821-i765",
  "I-765": "i765",
  "N-400": "n400",
  "I-589": "i589",
  "I-90": "i90",
  "I-864": "i864",
  "I-131": "i131",
  "I-751": "i751",
  "I-539": "i539",
  "I-129F": "i129f",
  "family-adjustment-bundle": "family-adjustment",
};

/** Locked gov-fee estimate (cents) for a checklist template: locked,
 *  one-off, always-applicable gov fees only. TBC lines are excluded. */
export function lockedGovFeeCentsForTemplate(template: FormChecklistTemplate): number {
  return template.govFees.reduce(
    (sum, line) =>
      line.locked && !line.recurring && !line.appliesOnly && line.amountCents !== null
        ? sum + line.amountCents
        : sum,
    0
  );
}

export interface CaseSyncPlan {
  /** (a) Case created with these ordered forms + level. */
  orderedForms: string[];
  level: ServiceLevelId;
  levelLabel: string;
  /** The METHOD the client chose (Dec 11, 2026) — shown on the
   *  cart line and the created case ("I-765 — Prepared For You —
   *  $450"). Null only for the member level, which has no method. */
  method: OrderMethod | null;
  methodLabel: string | null;
  /** (b) Checklist template loaded from lib/formChecklists. */
  checklistTemplateId: string;
  checklistItemCount: number;
  /** (c) Payment plan + invoice (locked prices only). */
  paymentPlanType: PaymentPlanType;
  totalServiceFeeCents: number;
  estimatedUscisGovFeeCents: number;
  govFeeNote: string;
  /** (d) Dashboard features for this level. */
  features: string[];
  featureLabels: string[];
  notIncluded: string[];
  /** (e) Professional type assigned for this service. */
  professionalType: ServiceLevelDef["professionalType"];
  professionalTypeNote: string;
  /** (f) Plain-English summary for the client, in their language code
   *  (English text here; translated through the translate route when
   *  Google Cloud Translation is connected — never a fake translation). */
  plainEnglish: string;
  clientLanguage: LanguageCode;
}

const FAMILY_SERVICE = "family-adjustment-bundle";

/** Bundle service ids accepted by createCaseFromOrder: the family
 *  service key, or any bundle id from lib/bundlePrices.ts. */
function bundleDefFor(service: string) {
  if (service === FAMILY_SERVICE) return getBundlePrice("family-adjustment");
  return getBundlePrice(service);
}

/**
 * Service-linked sync: given what the client ordered, build the whole
 * case plan in one place. Pure function — no Supabase, no Stripe, no
 * sending. The caller that writes the real case / service_orders rows
 * (once Supabase is live) must use exactly this plan.
 *
 * service: a form code ("I-130", "I-485", …), "family-adjustment-bundle",
 * or a bundle id from lib/bundlePrices.ts. level: the service level
 * ordered (diy / review / we_file_it / for_you). method: the METHOD
 * the client chose (diy / guided_diy / review / with_you / for_you,
 * Dec 11, 2026) — when supplied it decides the level, and an unknown
 * method string throws, exactly like an unknown plan. plan: the
 * payment plan — bundles are PAY IN FULL ONLY (installments_3 on a
 * bundle throws). Bundles are built on the Prepared With You base:
 * a for_you method on a bundle is normalised to Prepared With You
 * (no For You bundle math exists) and the plan says so.
 * serviceOption: the help the client asked for ("diy" | "preparer" |
 * "attorney" | "nonprofit") — attorney/nonprofit override the default
 * preparer assignment for Prepared With You / Prepared For You.
 */
export function createCaseFromOrder(args: {
  service: string;
  level: ServiceLevelId;
  paymentPlanType: PaymentPlanType;
  method?: string;
  serviceOption?: "diy" | "preparer" | "attorney" | "nonprofit";
  clientLanguage?: LanguageCode;
}): CaseSyncPlan {
  const { service, paymentPlanType } = args;
  const serviceOption = args.serviceOption ?? "preparer";
  const clientLanguage = args.clientLanguage ?? "en";
  // METHOD (Dec 11, 2026): an unknown method is rejected, never
  // silently converted — the same fail-closed rule as plans.
  let method: OrderMethod | null = null;
  let level: ServiceLevelId = args.level;
  if (args.method !== undefined) {
    if (!isOrderMethod(args.method)) {
      throw new Error(`Unknown method "${args.method}" — choose DIY, Guided DIY, Review, Prepared With You or Prepared For You. Nothing was created.`);
    }
    method = args.method;
    level = METHOD_TO_LEVEL[method];
  } else {
    method = methodForLevel(level);
  }
  const bundle = bundleDefFor(service);
  const isBundle = bundle !== undefined;
  // Bundles are Prepared With You only (Dec 11, 2026): Prepared For
  // You has no bundle price, so a for_you method on a bundle order
  // defaults to Prepared With You and the plan states it plainly.
  const forYouOnBundle = isBundle && level === "for_you";
  if (forYouOnBundle) {
    level = "we_file_it";
    method = "with_you";
  }
  const def = levelDef(level);
  if (!def.offered) {
    throw new Error(`${def.label} is not offered yet — nothing was created.`);
  }
  const templateId = isBundle
    ? TEMPLATE_ID_FOR_FORM[FAMILY_SERVICE] && service === FAMILY_SERVICE
      ? TEMPLATE_ID_FOR_FORM[FAMILY_SERVICE]
      : TEMPLATE_ID_FOR_FORM[service]
    : TEMPLATE_ID_FOR_FORM[service];
  if (!templateId) throw new Error(`No form checklist template for service: ${service} — TO BE CONFIRMED, never invented.`);
  const template = FORM_CHECKLIST_TEMPLATES.find((t) => t.id === templateId);
  if (!template) throw new Error(`No form checklist template for service: ${service}`);

  if (isBundle && paymentPlanType !== "full_upfront") {
    throw new Error("Bundles are Pay in Full only — no Pay in 3 and no Monthly plan on a bundle. Nothing was created.");
  }

  const orderedForms = isBundle
    ? service === FAMILY_SERVICE
      ? [...FAMILY_ADJUSTMENT_BUNDLE.forms]
      : [...(bundle?.forms ?? [])]
    : [...template.formsIncluded];

  let totalServiceFeeCents: number;
  if (isBundle) {
    if (level === "we_file_it") {
      totalServiceFeeCents = bundle!.priceCents;
    } else if (level === "diy") {
      // DIY Bundle $99 (stripePrices diy_bundle) — the family bundle
      // is the only bundle with a DIY price today.
      if (service !== FAMILY_SERVICE) throw new Error(`No DIY bundle price for ${service} — TO BE CONFIRMED, never invented.`);
      totalServiceFeeCents = 9900;
    } else if (level === "review") {
      // Review Bundle $499 (stripePrices review_bundle).
      if (service !== FAMILY_SERVICE) throw new Error(`No Review bundle price for ${service} — TO BE CONFIRMED, never invented.`);
      totalServiceFeeCents = 49900;
    } else {
      throw new Error(`Level ${level} does not apply to a bundle order.`);
    }
  } else if (level === "we_file_it") {
    // Flat $250 per form; a template with its own locked flat fee
    // (prepFeeUsd) wins — that is how the AR-11 exception ($19.70)
    // and other locked flats are honoured.
    totalServiceFeeCents =
      template.prepFeeUsd !== null ? Math.round(template.prepFeeUsd * 100) : 25000;
  } else if (level === "for_you") {
    // Flat $450 per form — EVERY form, no per-form exception
    // (founder, Dec 11, 2026). First hour included; overage past
    // the hour is charged manually and is never priced here.
    totalServiceFeeCents = 45000;
  } else if (level === "diy") {
    totalServiceFeeCents = 2500;
  } else if (level === "review") {
    totalServiceFeeCents = 15000;
  } else {
    throw new Error(`Level ${level} does not price a single-form order.`);
  }

  let professionalType = def.professionalType;
  let professionalTypeNote = def.professionalTypeNote;
  if (level === "we_file_it" || level === "for_you") {
    if (serviceOption === "attorney") {
      professionalType = "attorney";
      professionalTypeNote = "Client chose attorney help — a verified licensed attorney is assigned. Only an attorney gives legal advice.";
    } else if (serviceOption === "nonprofit") {
      professionalType = "nonprofit";
      professionalTypeNote = "Client chose nonprofit help — a DOJ-accredited representative is assigned, within the accreditation.";
    } else if (serviceOption === "diy") {
      throw new Error("A Prepared With You / Prepared For You order cannot be DIY — DIY has no assigned professional. Use the DIY level instead.");
    }
  }

  const govCents = lockedGovFeeCentsForTemplate(template);
  const meaningLine = def.meaning ? `${def.meaning} ` : "";
  const bundleMethodNote = forYouOnBundle
    ? "Prepared For You is not sold on bundles — this bundle is Prepared With You. "
    : "";
  const plainEnglish =
    `Your ${isBundle ? bundle!.title : template.name} at ${def.label}. ${meaningLine}${bundleMethodNote}It includes: ` +
    `${featureLabels(def.features).join("; ")}. ` +
    `It does not include: ${def.notIncluded.join(" ")} ` +
    `Your service fee is $${(totalServiceFeeCents / 100).toLocaleString("en-US")}. ` +
    `Government (USCIS) fees are separate — estimated locked government fees on this service: $${(govCents / 100).toLocaleString("en-US")}. ` +
    `Any government fee not on the locked list is TO BE CONFIRMED at uscis.gov/fees before you pay it.`;

  return {
    orderedForms,
    level,
    levelLabel: def.label,
    method,
    methodLabel: method ? METHOD_LABEL[method] : null,
    checklistTemplateId: template.id,
    checklistItemCount: template.checklist.length,
    paymentPlanType,
    totalServiceFeeCents,
    estimatedUscisGovFeeCents: govCents,
    govFeeNote: template.govTotalNote,
    features: [...def.features],
    featureLabels: featureLabels(def.features),
    notIncluded: [...def.notIncluded],
    professionalType,
    professionalTypeNote,
    plainEnglish,
    clientLanguage,
  };
}
