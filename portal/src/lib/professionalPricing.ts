// Professional pricing — own prices per service (Dec 4, 2026).
//
// A professional's storefront is the cheatsheet filled with their
// services. The platform's locked prices are the default. A
// professional may set their OWN price per service, stored in the
// existing professional_form_fees.custom_fee_cents column (one
// value per form, NOT per tier), and add their own services as new
// professional_addons rows with is_locked_price=false.
//
// Rules (founder, Dec 4, 2026):
//   * THE FOUNDER'S OWN STOREFRONT (account 925d6855, slug ernaj)
//     ALWAYS uses locked prices, never changes. Her rows carry
//     custom_fee_cents = the locked Basic price (from the Part C
//     SQL) — that value is NEVER read as an own price. The guard
//     lives here, in loadOwnFormPrices, so every caller gets it.
//   * The 9 LOCKED_ADDONS stay locked and unchangeable.
//   * A professional's own price is shown as THEIRS, never as the
//     platform's locked price.
//   * The whole Family Adjustment Bundle keeps the locked bundle
//     price ($999 / $1,799 / $2,799) — an own price never replaces
//     it. Bundle SUBSETS price form-by-form at the resolved price
//     (own when set, locked otherwise).
//   * DIY ($25), Review ($99), Human Review ($199) and the speed
//     fees (Rush +$199, Express +$399) stay locked — never
//     overridden by an own price.
//
// Own prices are keyed by prep-item key — the uppercase form code
// (e.g. "I-130") — the same key tierSelections and the intake
// determination use. The whole-bundle prep item key
// ("family-adjustment-bundle") never appears in the map, so the
// bundle price stands by construction.
//
// SERVER ONLY for the loader (it reads with a service-role
// client). The pure helpers (range check, lookup) are safe
// anywhere — the checkout validation re-derives everything
// server-side and never trusts a browser-supplied price.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFounderAccountId } from "./founder";

/** Own price per form, in integer cents. Key = uppercase form code. */
export type OwnPriceMap = Record<string, number>;

/** An own price must be a whole-dollar amount between $1 and
 *  $10,000. $0 means "not set" (the placeholder a quoted form
 *  carries, and the value a cleared price is stored as) — it is
 *  never a price. Above $10,000 is refused so a typo can never
 *  become a $100,000 charge; a professional who needs more calls
 *  the office. */
export const OWN_PRICE_MIN_CENTS = 100;
export const OWN_PRICE_MAX_CENTS = 1_000_000;

export function isValidOwnPriceCents(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= OWN_PRICE_MIN_CENTS &&
    value <= OWN_PRICE_MAX_CENTS
  );
}

/** The own price for one prep-item key, or null when none is set
 *  (or the stored value is out of range — fail-closed to the
 *  locked price, never a silent wrong amount). */
export function ownPriceCentsForKey(
  ownPrices: OwnPriceMap | null | undefined,
  key: string
): number | null {
  if (!ownPrices) return null;
  const value = ownPrices[key];
  return isValidOwnPriceCents(value) ? value : null;
}

/** Drop every entry that is not a valid own price (unknown keys
 *  are kept — the map is loaded from the professional's whole fee
 *  table, which includes forms not in this cart — but an invalid
 *  amount never survives into a charge). */
export function sanitizeOwnPrices(
  input: OwnPriceMap | null | undefined
): OwnPriceMap {
  const out: OwnPriceMap = {};
  if (!input || typeof input !== "object") return out;
  for (const [key, value] of Object.entries(input)) {
    if (typeof key !== "string" || !key.trim()) continue;
    if (isValidOwnPriceCents(value)) out[key.trim().toUpperCase()] = value;
  }
  return out;
}

type AnyClient = SupabaseClient;

/**
 * Load a professional's own per-form prices. Returns {} when the
 * professional set no prices — and ALWAYS {} for the founder
 * (her storefront uses locked prices, never her rows' values).
 * Reads professional_form_fees for the profile that belongs to
 * the account; only offered rows with a valid own price count.
 * A read failure returns {} too (fail-closed to locked prices) —
 * never a throw that would block a checkout.
 */
export async function loadOwnFormPrices(
  admin: AnyClient,
  accountId: string
): Promise<OwnPriceMap> {
  if (!accountId || isFounderAccountId(accountId)) return {};
  try {
    const { data: profile } = await admin
      .from("professional_profiles")
      .select("id")
      .eq("account_id", accountId)
      .maybeSingle();
    const profileId = (profile as { id?: string } | null)?.id;
    if (!profileId) return {};
    const { data: fees } = await admin
      .from("professional_form_fees")
      .select("form_code, custom_fee_cents")
      .eq("profile_id", profileId)
      .eq("is_offered", true);
    const out: OwnPriceMap = {};
    for (const row of (Array.isArray(fees) ? fees : []) as {
      form_code?: unknown;
      custom_fee_cents?: unknown;
    }[]) {
      const code =
        typeof row.form_code === "string" ? row.form_code.trim().toUpperCase() : "";
      if (!code) continue;
      if (isValidOwnPriceCents(row.custom_fee_cents)) {
        out[code] = row.custom_fee_cents as number;
      }
    }
    return out;
  } catch {
    return {};
  }
}
