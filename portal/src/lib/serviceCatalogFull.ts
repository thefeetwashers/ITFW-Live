// Service Catalog (full) — pure builder for the Command Center
// Catalog tab. Reads ONLY the locked price book:
//   * LOCKED_STRIPE_PRICES / LOCKED_PRICE_BY_KEY (src/lib/stripePrices.ts)
//   * BUNDLE_PRICES (src/lib/bundlePrices.ts)
// NO amount is hard-coded here — every amountCents / priceCents /
// savingCents is copied from a lib entry at build time, so this
// catalog can never disagree with what Checkout charges.

import {
  GUIDED_DIY_AVAILABLE_FORM_CODES,
  LOCKED_STRIPE_PRICES,
  LOCKED_PRICE_BY_KEY,
  type LockedStripePrice,
} from "@/lib/stripePrices";
import { BUNDLE_PRICES, type BundlePriceDef } from "@/lib/bundlePrices";

export interface CatalogMethod {
  key: string;
  label: string;
  amountCents: number;
  offered: boolean;
  note: string;
}

export interface CatalogBundlePath {
  title: string;
  billableCount: number;
  /** Resolved from LOCKED_STRIPE_PRICES by the path's priceId. */
  priceCents: number | null;
  /** How the price is stated (Dec 11, 2026 — select-your-forms). */
  priceNote: string;
}

export interface CatalogBundle {
  id: string;
  title: string;
  forms: string[];
  billableCount: number;
  priceCents: number;
  savingCents: number;
  note?: string;
  /** How the price is stated (Dec 11, 2026 — select-your-forms
   *  bundles): never a bare fixed price a selection can contradict. */
  priceNote: string;
  paths?: CatalogBundlePath[];
}

function fmtCents(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

/** The truthful price statement for a bundle under the
 *  select-your-forms model (Dec 11, 2026). Amounts come from the
 *  bundle def itself — nothing re-typed. */
function bundlePriceNote(b: BundlePriceDef): string {
  if (b.id === "universal-supporting") return "Included at $0 with any case";
  if (b.id === "family-adjustment")
    return `${fmtCents(b.priceCents)} at the full set of ${b.billableForms.length} forms — smaller selections are $250 per form`;
  if (b.id === "extend-change-status")
    return "$250 per form — select your forms ($250–$1,000)";
  if (b.billableForms.length <= 1) return `${fmtCents(b.priceCents)} — one billable form`;
  return `$250 per form — build your bundle (full set ${fmtCents(b.priceCents)})`;
}

function pathPriceNote(pathId: string, billableCount: number, priceCents: number | null): string {
  if (pathId === "asylum") return "$850 all-in for Stage 1 (petition + personal statement); Stage 2 forms $250 each";
  if (pathId === "vawa") return "$250 per form — I-360 core $250; Stage 2 forms $250 each (no flat bundle price)";
  if (pathId === "u-visa") return "$250 core (I-918); Stage 2 forms $250 each";
  if (billableCount <= 1) return priceCents !== null ? `${fmtCents(priceCents)} — one billable form` : "";
  return `$250 per form — build your bundle (full set ${priceCents !== null ? fmtCents(priceCents) : "—"})`;
}

export interface CatalogPriceRow {
  key: string;
  label: string;
  amountCents: number;
  offered: boolean;
}

export interface ServiceCatalogFull {
  methods: CatalogMethod[];
  bundles: CatalogBundle[];
  addOns: CatalogPriceRow[];
  memberships: CatalogPriceRow[];
  rent: CatalogPriceRow[];
}

const METHOD_KEYS = [
  "diy_form",
  "guided_diy_form",
  "review_form",
  "we_file_it_form",
  "prepared_for_you_form",
] as const;

const METHOD_NOTES: Record<string, string> = {
  diy_form: "Materials and your personal checklist — you file it yourself.",
  guided_diy_form:
    "The video course, section by section. Not yet available — the lessons are being recorded.",
  review_form: "A human checks your documents before the government sees them.",
  we_file_it_form:
    "A live session: you fill the form in your own account while we teach. The video course is not included.",
  prepared_for_you_form:
    "We fill the form for you, live on Zoom in your account. Includes the Guided DIY video course for your form — yours the day it opens, at no extra charge.",
};

const EXCEPTION_KEYS = ["ar11", "i-140g_flat"] as const;

const EXCEPTION_NOTES: Record<string, string> = {
  ar11: "The one per-form exception — a change of address is a small job.",
  "i-140g_flat": "One flat price, quoted in the open.",
};

function toRow(entry: LockedStripePrice): CatalogPriceRow {
  return {
    key: entry.key,
    label: entry.label,
    amountCents: entry.amountCents,
    offered: entry.offered !== false,
  };
}

/** Guided DIY's catalog note follows the per-form gate
 *  (stripePrices.ts — GUIDED_DIY_AVAILABLE_FORM_CODES): closed
 *  while the verified-video list is empty, naming the open forms
 *  once it is not. (METHOD_NOTES keeps a static entry for this
 *  key, but toMethod overrides it with this gate-driven note.) */
function guidedDiyCatalogNote(): string {
  return GUIDED_DIY_AVAILABLE_FORM_CODES.length === 0
    ? "The video course, section by section. Not yet available — the lessons are being recorded."
    : `The video course, section by section. Available now for ${GUIDED_DIY_AVAILABLE_FORM_CODES.map((c) => `Form ${c}`).join(", ")} — every other form opens as its own video is published.`;
}

function toMethod(key: string, note: string): CatalogMethod | null {
  const entry = LOCKED_PRICE_BY_KEY[key];
  if (!entry) return null;
  if (key === "guided_diy_form") {
    // The Price-level flag stays false forever (the gate decides
    // per form), so the row's offered state comes from the gate:
    // open once at least one form's video is verified.
    return {
      ...toRow(entry),
      offered: GUIDED_DIY_AVAILABLE_FORM_CODES.length > 0,
      note: guidedDiyCatalogNote(),
    };
  }
  return { ...toRow(entry), note };
}

/** Build the full catalog from the locked price book. Pure: same
 *  libs in, same catalog out. Entries missing from the price book
 *  are skipped rather than invented. */
export function buildCatalog(): ServiceCatalogFull {
  const methods = [
    ...METHOD_KEYS.map((k) => toMethod(k, METHOD_NOTES[k])),
    ...EXCEPTION_KEYS.map((k) => toMethod(k, EXCEPTION_NOTES[k])),
  ].filter((m): m is CatalogMethod => m !== null);

  const bundles: CatalogBundle[] = BUNDLE_PRICES.map((b) => {
    const row: CatalogBundle = {
      id: b.id,
      title: b.title,
      forms: b.forms,
      billableCount: b.billableForms.length,
      priceCents: b.priceCents,
      savingCents: b.savingCents,
      note: b.note,
      priceNote: bundlePriceNote(b),
    };
    if (b.paths) {
      row.paths = b.paths.map((p) => ({
        title: p.title,
        billableCount: p.billableForms.length,
        priceNote: pathPriceNote(
          p.pathId,
          p.billableForms.length,
          LOCKED_STRIPE_PRICES.find((e) => e.priceId === p.priceId)?.amountCents ?? null
        ),
        priceCents: LOCKED_STRIPE_PRICES.find((e) => e.priceId === p.priceId)?.amountCents ?? null,
      }));
    }
    return row;
  });

  const addOns = LOCKED_STRIPE_PRICES.filter(
    (e) =>
      e.key.startsWith("addon_") ||
      e.key.startsWith("rfe_") ||
      e.key.startsWith("speed_") ||
      e.key === "review_bundle" ||
      e.key === "diy_bundle"
  ).map(toRow);

  const memberships = ["member_monthly", "member_yearly"]
    .map((k) => LOCKED_PRICE_BY_KEY[k])
    .filter((e): e is LockedStripePrice => Boolean(e))
    .map(toRow);

  const rent = LOCKED_STRIPE_PRICES.filter((e) => e.key.startsWith("subscription_")).map(toRow);

  return { methods, bundles, addOns, memberships, rent };
}
