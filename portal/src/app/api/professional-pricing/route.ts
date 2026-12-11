// Professional pricing editor API (Dec 4, 2026).
//
// GET — the caller's own storefront pricing: their profile, every
// form-fee row (own price + offered flag + the locked flat price
// for comparison), and every add-on (locked + own). Professional
// roles only (preparer / attorney / nonprofit); a client, a law
// student, or an admin has no storefront of their own and gets an
// honest 403. The founder's own rows are returned as stored — her
// storefront still charges locked prices (the guard lives in
// lib/professionalPricing, not here).
//
// POST — one action per call (the owner only, never another
// professional's profile):
//   { action: "setPrice", formCode, customFeeCents }
//     customFeeCents 0 clears the own price (locked prices apply);
//     100–1,000,000 cents ($1–$10,000) sets it. The founder's
//     price is REFUSED (her storefront always uses locked prices);
//     a quoted form's price is REFUSED (quoted forms are priced by
//     quote, never with a set price); an unknown form code is
//     REFUSED. The row is upserted on (profile_id, form_code).
//   { action: "setOffered", formCode, isOffered }
//     Offer or withdraw a service on the storefront. Allowed for
//     the founder too (offering a service is not a price change).
//   { action: "addAddon", name, description, priceCents }
//     A NEW own add-on (is_locked_price=false). A locked add-on's
//     name can never be reused (it would confuse a locked price
//     with an own one). Price $1–$10,000.
//   { action: "setAddonActive", addonId, isActive }
//   { action: "deleteAddon", addonId }
//     Own add-ons only. A LOCKED add-on (is_locked_price=true) is
//     never mutable or deletable through this route — 400, plain
//     message, nothing changed.
//
// Auth: Bearer <redacted> (resolveDiyCaller). No token → 401; no account
// → 403. Rate limit: 20 writes/minute per account (same shape as
// the document-review route). No DOB / A-Number / SSN / passport
// number is ever read or logged. No migration: professional_form_fees
// (0001) + professional_addons (0015) already carry every column
// used here.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { flatPriceCentsForForm } from "@/lib/bundleSelector";
import { CATALOG_FORM_CODES } from "@/lib/catalogAudit";
import { WE_FILE_IT_FEE_CENTS } from "@/lib/stripePrices";
import { LOCKED_ADDONS } from "@/lib/storefront";
import {
  OWN_PRICE_MAX_CENTS,
  OWN_PRICE_MIN_CENTS,
} from "@/lib/professionalPricing";
import { isFounderAccountId } from "@/lib/founder";
import {
  checkRateLimit,
  DOCUMENT_REVIEW_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

export const runtime = "nodejs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORM_CODE_RE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

/** The platform's quoted forms — priced by quote, never with a
 *  set price (the 9 codes from the storefront quote build, Dec 4,
 *  2026). A code outside the locked map AND outside this list is
 *  not a form the platform sells. */
const QUOTED_FORM_CODES = [
  "G-1450",
  "I-130A",
  "I-526",
  "I-526E",
  "I-693",
  "I-829",
  "I-907",
  "I-914",
  "I-918",
];

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** The locked flat prep price (cents) for a form, or null when
 *  the form carries no locked price in the FLAT MODEL (Dec 10,
 *  2026). The priced universe is the platform's own form catalogue
 *  (lib/catalogAudit CATALOG_FORM_CODES) minus the forms that are
 *  never sold at a set price: the quoted forms below, the unpriced
 *  forms (lib/quotedForms — I-526 / I-526E / I-829 / I-693 /
 *  I-907), payment forms (G-1450 / G-1650), and representation
 *  forms (G-28 / G-28I — attorney / DOJ only). The price itself is
 *  the standalone catalogue price where one exists (AR-11 $19.70,
 *  I-140G $1,499, every standalone form $250); a catalogue form
 *  that only rides inside a bundle files at the same shared
 *  Prepared With You $250 — one price per form, no exceptions invented. */
function lockedFlatCents(formCode: string): number | null {
  if (!CATALOG_FORM_CODES.includes(formCode)) return null;
  if (QUOTED_FORM_CODES.includes(formCode)) return null;
  if (
    formCode === "G-1450" ||
    formCode === "G-1650" ||
    formCode === "G-28" ||
    formCode === "G-28I"
  ) {
    return null;
  }
  return flatPriceCentsForForm(formCode) ?? WE_FILE_IT_FEE_CENTS;
}

/** True when the form has a locked prep price in the flat model. */
function hasLockedPrice(formCode: string): boolean {
  return lockedFlatCents(formCode) !== null;
}

/** The form's locked prices for the editor. Flat model: there are
 *  no tiers, so basic / standard / premium are always null and
 *  `flat` carries the one locked price (or null for a quoted
 *  form). The response shape is unchanged — the pricing page
 *  renders `flat` first when it is present. */
function lockedTierCents(formCode: string): {
  basic: number | null;
  standard: number | null;
  premium: number | null;
  flat: number | null;
} {
  return {
    basic: null,
    standard: null,
    premium: null,
    flat: lockedFlatCents(formCode),
  };
}

type CallerProfile = {
  accountId: string;
  role: string;
  profileId: string;
  slug: string;
  companyName: string | null;
  isFounder: boolean;
};

/** Resolve the caller to their own professional profile. Returns
 *  a 403-style failure when they have no storefront of their own
 *  (client / student / admin / unpublished). */
async function callerProfile(
  admin: SupabaseClient,
  accountId: string
): Promise<{ ok: true; profile: CallerProfile } | { ok: false; status: number; error: string }> {
  const { data: account } = await admin
    .from("accounts")
    .select("id, role")
    .eq("id", accountId)
    .maybeSingle();
  const role = str((account as { role?: unknown } | null)?.role);
  if (role !== "preparer" && role !== "attorney" && role !== "nonprofit") {
    return {
      ok: false,
      status: 403,
      error:
        "Your prices live on your professional storefront — this page is for preparers, attorneys, and DOJ nonprofits. Clients and law students do not set prices here.",
    };
  }
  const { data: profile } = await admin
    .from("professional_profiles")
    .select("id, slug, company_name")
    .eq("account_id", accountId)
    .maybeSingle();
  if (!profile) {
    return {
      ok: false,
      status: 403,
      error:
        "No professional profile was found for your account — register as a professional first, then set your prices here.",
    };
  }
  const row = profile as { id: string; slug: string; company_name: string | null };
  return {
    ok: true,
    profile: {
      accountId,
      role,
      profileId: row.id,
      slug: row.slug,
      companyName: row.company_name,
      isFounder: isFounderAccountId(accountId),
    },
  };
}

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Pricing is not configured — the office has been notified. Nothing was changed." },
      { status: 501 }
    );
  }
  const resolved = await callerProfile(admin, caller.accountId);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const { profile } = resolved;
  const [{ data: fees }, { data: addons }] = await Promise.all([
    admin
      .from("professional_form_fees")
      .select("form_code, custom_fee_cents, is_offered")
      .eq("profile_id", profile.profileId)
      .order("form_code", { ascending: true }),
    admin
      .from("professional_addons")
      .select("id, name, description, price_cents, is_locked_price, is_active, sort_order")
      .eq("professional_id", profile.accountId)
      .order("sort_order", { ascending: true }),
  ]);
  const formFees = ((Array.isArray(fees) ? fees : []) as {
    form_code?: unknown;
    custom_fee_cents?: unknown;
    is_offered?: unknown;
  }[]).map((r) => {
    const formCode =
      typeof r.form_code === "string" ? r.form_code.trim().toUpperCase() : "";
    return {
      formCode,
      customFeeCents: typeof r.custom_fee_cents === "number" ? r.custom_fee_cents : 0,
      isOffered: r.is_offered !== false,
      isQuoted: !hasLockedPrice(formCode),
      locked: lockedTierCents(formCode),
    };
  });
  const addonRows = ((Array.isArray(addons) ? addons : []) as {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    price_cents?: unknown;
    is_locked_price?: unknown;
    is_active?: unknown;
    sort_order?: unknown;
  }[]).map((r) => ({
    id: str(r.id),
    name: str(r.name),
    description: str(r.description),
    priceCents: typeof r.price_cents === "number" ? r.price_cents : 0,
    isLockedPrice: r.is_locked_price === true,
    isActive: r.is_active !== false,
    sortOrder: typeof r.sort_order === "number" ? r.sort_order : 0,
  }));
  return NextResponse.json({
    ok: true,
    profile: {
      slug: profile.slug,
      companyName: profile.companyName,
      isFounder: profile.isFounder,
    },
    lockedAddons: LOCKED_ADDONS.map((a) => ({ name: a.name, priceCents: a.priceCents })),
    formFees,
    addons: addonRows,
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const limited = checkRateLimit(
    rateLimitKey("professional-pricing", req, caller.accountId),
    DOCUMENT_REVIEW_LIMIT.limit,
    DOCUMENT_REVIEW_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "price changes");
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Pricing is not configured — the office has been notified. Nothing was changed." },
      { status: 501 }
    );
  }
  const resolved = await callerProfile(admin, caller.accountId);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const { profile } = resolved;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON. Nothing was changed." }, { status: 400 });
  }
  const action = str(body.action);

  // --- setPrice ------------------------------------------------------------
  if (action === "setPrice") {
    const formCode = str(body.formCode).trim().toUpperCase();
    const customFeeCents = body.customFeeCents;
    if (!FORM_CODE_RE.test(formCode)) {
      return NextResponse.json({ error: "That form code is not valid. Nothing was changed." }, { status: 400 });
    }
    if (!hasLockedPrice(formCode) && !QUOTED_FORM_CODES.includes(formCode)) {
      return NextResponse.json(
        { error: `Form ${formCode} is not a form this platform sells. Nothing was changed.` },
        { status: 400 }
      );
    }
    if (
      typeof customFeeCents !== "number" ||
      !Number.isInteger(customFeeCents) ||
      (customFeeCents !== 0 &&
        (customFeeCents < OWN_PRICE_MIN_CENTS || customFeeCents > OWN_PRICE_MAX_CENTS))
    ) {
      return NextResponse.json(
        { error: "Your price must be $0 (cleared — the locked price applies) or $1–$10,000. Nothing was changed." },
        { status: 400 }
      );
    }
    if (profile.isFounder) {
      return NextResponse.json(
        {
          error:
            "The founder's storefront always uses the platform's locked prices — an own price cannot be set on it. Nothing was changed.",
        },
        { status: 400 }
      );
    }
    if (customFeeCents > 0 && !hasLockedPrice(formCode)) {
      return NextResponse.json(
        {
          error: `Form ${formCode} has no locked price — it is priced by quote, never with a set price. Use the quote form instead. Nothing was changed.`,
        },
        { status: 400 }
      );
    }
    // Preserve the row's offered flag: setting a price must never
    // silently re-offer a service the professional withdrew.
    const { data: existingRow } = await admin
      .from("professional_form_fees")
      .select("is_offered")
      .eq("profile_id", profile.profileId)
      .eq("form_code", formCode)
      .maybeSingle();
    const keepOffered =
      (existingRow as { is_offered?: unknown } | null)?.is_offered !== false;
    const { error } = await admin.from("professional_form_fees").upsert(
      {
        profile_id: profile.profileId,
        form_code: formCode,
        custom_fee_cents: customFeeCents,
        is_offered: keepOffered,
      },
      { onConflict: "profile_id,form_code" }
    );
    if (error) {
      return NextResponse.json(
        { error: `Your price could not be saved: ${error.message}. Nothing was changed.` },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      formCode,
      customFeeCents,
      note:
        customFeeCents === 0
          ? "Your price was cleared — the locked price applies for this form now."
          : "Your price was saved — your storefront charges it now, and shows it as yours.",
    });
  }

  // --- setOffered ----------------------------------------------------------
  if (action === "setOffered") {
    const formCode = str(body.formCode).trim().toUpperCase();
    const isOffered = body.isOffered === true;
    if (!FORM_CODE_RE.test(formCode)) {
      return NextResponse.json({ error: "That form code is not valid. Nothing was changed." }, { status: 400 });
    }
    if (!hasLockedPrice(formCode) && !QUOTED_FORM_CODES.includes(formCode)) {
      return NextResponse.json(
        { error: `Form ${formCode} is not a form this platform sells. Nothing was changed.` },
        { status: 400 }
      );
    }
    // Preserve the row's own price: withdrawing or re-offering a
    // service must never silently clear the price the professional
    // set on it.
    const { data: existingRow } = await admin
      .from("professional_form_fees")
      .select("custom_fee_cents")
      .eq("profile_id", profile.profileId)
      .eq("form_code", formCode)
      .maybeSingle();
    const keepFee =
      typeof (existingRow as { custom_fee_cents?: unknown } | null)?.custom_fee_cents === "number"
        ? ((existingRow as { custom_fee_cents: number }).custom_fee_cents as number)
        : 0;
    const { error } = await admin.from("professional_form_fees").upsert(
      {
        profile_id: profile.profileId,
        form_code: formCode,
        custom_fee_cents: keepFee,
        is_offered: isOffered,
      },
      { onConflict: "profile_id,form_code" }
    );
    if (error) {
      return NextResponse.json(
        { error: `That service could not be updated: ${error.message}. Nothing was changed.` },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      formCode,
      isOffered,
      note: isOffered
        ? "That service is offered on your storefront now."
        : "That service is withdrawn from your storefront now.",
    });
  }

  // --- addAddon / setAddonActive / deleteAddon -----------------------------
  if (action === "addAddon" || action === "setAddonActive" || action === "deleteAddon") {
    if (action === "addAddon") {
      const name = str(body.name).trim();
      const description = str(body.description).trim();
      const priceCents = body.priceCents;
      if (!name || name.length > 120) {
        return NextResponse.json(
          { error: "Name your service (1–120 characters). Nothing was changed." },
          { status: 400 }
        );
      }
      if (description.length > 500) {
        return NextResponse.json(
          { error: "The description is too long — keep it under 500 characters. Nothing was changed." },
          { status: 400 }
        );
      }
      if (
        typeof priceCents !== "number" ||
        !Number.isInteger(priceCents) ||
        priceCents < OWN_PRICE_MIN_CENTS ||
        priceCents > OWN_PRICE_MAX_CENTS
      ) {
        return NextResponse.json(
          { error: "An add-on's price must be $1–$10,000. Nothing was changed." },
          { status: 400 }
        );
      }
      const lockedName = LOCKED_ADDONS.some(
        (a) => a.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (lockedName) {
        return NextResponse.json(
          {
            error: `"${name}" is a locked platform service — its price cannot be changed, and the name cannot be reused for your own service. Pick a different name. Nothing was changed.`,
          },
          { status: 400 }
        );
      }
      const { data: existing } = await admin
        .from("professional_addons")
        .select("sort_order")
        .eq("professional_id", profile.accountId)
        .order("sort_order", { ascending: false })
        .limit(1);
      const nextSort =
        (Array.isArray(existing) && existing.length > 0
          ? Number((existing[0] as { sort_order?: unknown }).sort_order ?? 0)
          : 0) + 1;
      const { data, error } = await admin
        .from("professional_addons")
        .insert({
          professional_id: profile.accountId,
          name,
          description: description || null,
          price_cents: priceCents,
          is_locked_price: false,
          is_active: true,
          sort_order: nextSort,
        })
        .select("id")
        .single();
      if (error || !data) {
        return NextResponse.json(
          { error: `Your service could not be added: ${error?.message ?? "unknown error"}. Nothing was changed.` },
          { status: 500 }
        );
      }
      return NextResponse.json({
        ok: true,
        addonId: (data as { id: string }).id,
        note: "Your service was added — it shows on your storefront as yours, and is billed separately by you (not in the Stripe payment).",
      });
    }

    const addonId = str(body.addonId);
    if (!UUID_RE.test(addonId)) {
      return NextResponse.json({ error: "That service could not be found. Nothing was changed." }, { status: 400 });
    }
    const { data: row } = await admin
      .from("professional_addons")
      .select("id, professional_id, is_locked_price")
      .eq("id", addonId)
      .maybeSingle();
    const addon = row as { id?: string; professional_id?: string; is_locked_price?: boolean } | null;
    if (!addon || addon.professional_id !== profile.accountId) {
      return NextResponse.json({ error: "That service could not be found. Nothing was changed." }, { status: 404 });
    }
    if (addon.is_locked_price === true) {
      return NextResponse.json(
        {
          error:
            "That is a locked platform service — its price and listing cannot be changed. Nothing was changed.",
        },
        { status: 400 }
      );
    }
    if (action === "setAddonActive") {
      const isActive = body.isActive === true;
      const { error } = await admin
        .from("professional_addons")
        .update({ is_active: isActive })
        .eq("id", addonId);
      if (error) {
        return NextResponse.json(
          { error: `That service could not be updated: ${error.message}. Nothing was changed.` },
          { status: 500 }
        );
      }
      return NextResponse.json({
        ok: true,
        addonId,
        isActive,
        note: isActive ? "That service is active on your storefront now." : "That service is hidden from your storefront now.",
      });
    }
    const { error } = await admin.from("professional_addons").delete().eq("id", addonId);
    if (error) {
      return NextResponse.json(
        { error: `That service could not be removed: ${error.message}. Nothing was changed.` },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true, addonId, note: "Your service was removed from your storefront." });
  }

  return NextResponse.json(
    { error: "Unknown action — use setPrice, setOffered, addAddon, setAddonActive, or deleteAddon. Nothing was changed." },
    { status: 400 }
  );
}
