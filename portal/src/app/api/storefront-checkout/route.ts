// POST /api/storefront-checkout — Storefront checkout v2 (Dec 4, 2026).
//
// The storefront (portal/src/app/p/[slug]/page.tsx) and the /buy
// cart post a whole cart here. The account must already exist
// BEFORE this call (the founder's step 5, Dec 4, 2026 ~4:42 AM):
// the browser creates it with Supabase Auth signUp (the client
// chooses their own password, which never touches this API) or
// signs the client in, then passes the Auth user id
// (authUserId) or a Bearer token. This route resolves (or, for a
// browser signUp, creates) the accounts row, validates + prices
// the cart against the LOCKED tables, creates a LEAD in the
// professional's Lead Sheet, and creates ONE Stripe Checkout
// Session. NO case is created here — a case is created only on
// payment, by fulfillStorefrontCheckout (webhook or the success
// page's session API). An order that is never paid stays a lead.
//
// PAYMENT PLANS (founder, Dec 4, 2026 ~4:55 AM — overrides the
// earlier plan list): ONLY Pay in Full or Pay in 3. NO Monthly 6,
// NO Monthly 12. A monthly plan value (including one from a stale
// cart link) is rejected fail-closed here with 400, before
// anything is created. The monthly Stripe Prices are NOT deleted
// or archived — they simply stop being offered.
//
// Contract (JSON):
//   POST /api/storefront-checkout
//   Authorization: Bearer <Supabase access token> (optional —
//     when present, the caller's account is resolved from it)
//   {
//     "providerSlug": "" | "<slug>",   // empty = founder default
//     "items": [{ "kind": "form"|"bundle", "form": "I-485"|"BUNDLE",
//                 "tier": "basic"|"standard"|"premium"|"diy"|"review"|"human_review",
//                 "companionTier": "basic"|"standard"|"premium" | null }],  // TPS only
//     "addons": [{ "id": "<uuid>", "name": "...", "priceCents": 4500 }],  // optional, lead-only
//     "speed": "standard"|"rush"|"express",
//     "paymentPlan": "full_upfront"|"installments_3",
//     "filingMethod": "online"|"paper",
//     "clientName": "...", "clientEmail": "...", "clientPhone": "...",
//     "mailingAddress": { "street": "...", "city": "...", "state": "...", "zip": "..." } | null,
//     "preferredLanguage": "en"|"es"|"ht"|"fr"|"pt"|"zh"|"ar",
//     "userDirection": "yes",           // required
//     "spouseMedicalFlag": false,       // optional
//     "referralCode": "..." | null,     // optional — recorded in the lead notes
//     "referrerAccountId": "..." | null,// optional — recorded in the lead notes
//     "authUserId": "<uuid>"            // from the browser signUp response (data.user.id)
//   }
//
// Returns 201 { ok, checkoutUrl, leadId, payableTotalCents,
// chargedNowCents, plan } — or { checkoutUrl: null } for a
// lead-only cart (no payable item). Errors are 400 (client must
// fix; nothing created) or 500/501 (not configured; nothing
// charged). Stripe invoices come from the PRODUCTION (live)
// Stripe account — no test mode anywhere in this flow.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  StorefrontCheckoutError,
  validateStorefrontCart,
  type MailingAddress,
  type StorefrontCartMeta,
} from "@/lib/storefrontCheckout";
import { createCheckoutSession } from "@/lib/checkoutSession";
import { writeAuditLog } from "@/lib/auditLog";
import { resolveDiyCaller } from "@/lib/diy";
import { APP_BASE_PATH } from "@/lib/apiPath";
import { FOUNDER_SLUG } from "@/lib/founder";
import { isFounderExempt } from "@/lib/founderExemption";
import { listingTierForStatus } from "@/lib/trial";
import {
  loadOwnFormPrices,
  sanitizeOwnPrices,
  type OwnPriceMap,
} from "@/lib/professionalPricing";

export const runtime = "nodejs";

const LANGUAGE_CODES: readonly string[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];
const OFFICE_PHONE = "(772) 971-6129";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Field names that must never arrive here: the checkout collects
 *  no SSN, A-Number or passport number, and this route never
 *  stores them. Any such field is rejected outright. */
const FORBIDDEN_FIELD_RE = /(ssn|social.?security|a[-_ ]?number|alien.?number|passport)/i;

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asMailingAddress(v: unknown): MailingAddress | null {
  if (!v || typeof v !== "object") return null;
  const row = v as Record<string, unknown>;
  const street = asString(row.street);
  const city = asString(row.city);
  const state = asString(row.state);
  const zip = asString(row.zip);
  if (!street && !city && !state && !zip) return null;
  return { street, city, state, zip };
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON. Nothing was created and nothing was charged." },
      { status: 400 }
    );
  }

  // The Bearer token (when present) is parsed up front: the
  // clientName check below allows it to be filled from the
  // caller's accounts row (the /buy cart mode posts with a token
  // and no name — the name comes from the account).
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  // (a) Forbidden fields: SSN / A-Number / passport are never
  // collected by the checkout and never stored here.
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_FIELD_RE.test(key)) {
      return NextResponse.json(
        {
          error:
            "This checkout does not ask for that information — do not send an SSN, A-Number or passport number here. Nothing was created and nothing was charged.",
        },
        { status: 400 }
      );
    }
  }

  // (b) User Direction is mandatory and comes FIRST: missing (or
  // anything but "yes") → 400, plain message, nothing created.
  if (asString(body.userDirection) !== "yes") {
    return NextResponse.json(
      {
        error:
          "To continue, confirm your direction: check the box that says you direct us to prepare your forms. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }

  // (c) Monthly is NOT offered (founder, Dec 4, 2026 ~4:55 AM):
  // Pay in Full or Pay in 3 only. A monthly value — including one
  // from a stale cart link — is rejected fail-closed here, before
  // anything is created. validateStorefrontCart enforces the same.
  const planRaw = asString(body.paymentPlan);
  if (planRaw === "monthly_6" || planRaw === "monthly_12") {
    return NextResponse.json(
      {
        error:
          "Monthly payment plans are not offered — choose Pay in Full or Pay in 3. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }

  // (d) Field checks (nothing pre-selected, nothing defaulted).
  const providerSlug = asString(body.providerSlug);
  let clientName = asString(body.clientName);
  const clientEmail = asString(body.clientEmail).toLowerCase();
  const clientPhone = asString(body.clientPhone);
  const preferredLanguage = LANGUAGE_CODES.includes(asString(body.preferredLanguage))
    ? asString(body.preferredLanguage)
    : "en";
  const mailingAddress = asMailingAddress(body.mailingAddress);
  const spouseMedicalFlag = body.spouseMedicalFlag === true;
  const referralCode = asString(body.referralCode) || null;
  const referrerAccountId = asString(body.referrerAccountId) || null;
  const authUserId = asString(body.authUserId) || null;
  // Buy-page picker (Dec 4, 2026): the days the client picked for
  // Pay-in-3 instalments 2 and 3. Re-validated by the shared
  // validateIntakeOrder (via validateStorefrontCart) — a bad value
  // is a 400 there, before anything is created.
  const installmentDueDatesRaw = Array.isArray(body.installmentDueDates)
    ? (body.installmentDueDates as unknown[]).map((v) => asString(v))
    : null;
  const installmentDueDates =
    installmentDueDatesRaw && installmentDueDatesRaw.length === 2
      ? (installmentDueDatesRaw as [string, string])
      : null;
  if (!clientName && !bearer) {
    return NextResponse.json(
      { error: "Enter your name before paying. Nothing was created and nothing was charged." },
      { status: 400 }
    );
  }
  if (!clientEmail || !EMAIL_RE.test(clientEmail)) {
    return NextResponse.json(
      { error: "Enter a valid email address before paying. Nothing was created and nothing was charged." },
      { status: 400 }
    );
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json(
      { error: "Choose at least one service before paying. Nothing was created and nothing was charged." },
      { status: 400 }
    );
  }
  const addons = Array.isArray(body.addons)
    ? (body.addons as Record<string, unknown>[])
        .filter((a) => a && typeof a === "object")
        .map((a) => ({
          id: asString(a.id),
          name: asString(a.name),
          priceCents:
            typeof a.priceCents === "number" && Number.isFinite(a.priceCents)
              ? Math.round(a.priceCents)
              : 0,
        }))
        .filter((a) => a.id && a.name)
    : [];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Checkout is not configured yet — the office has been notified. Nothing was created and nothing was charged." },
      { status: 501 }
    );
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // (e) Provider profile: a non-empty slug must match a published
  // profile (fail closed — never silently route to the founder);
  // an empty slug IS the founder default.
  const slug = providerSlug || FOUNDER_SLUG;
  const { data: profile, error: profileError } = await admin
    .from("professional_profiles")
    .select("id, account_id, slug, is_published, subscription_status")
    .eq("slug", slug)
    .maybeSingle();
  if (profileError || !profile) {
    return NextResponse.json(
      {
        error: providerSlug
          ? "That professional could not be found — pick the service again from the professional's page. Nothing was created and nothing was charged."
          : "The platform owner could not be found — call or text the office. Nothing was created and nothing was charged.",
      },
      { status: profileError ? 500 : 404 }
    );
  }
  const providerAccountId = (profile as { account_id: string }).account_id;
  // FREE LISTING (Dec 4, 2026, founder approved): a free-listed
  // professional sells nothing — no checkout session, no lead —
  // until they subscribe again. Refused BEFORE any session or
  // payment is created. The founder is exempt (active by
  // exemption, never a free listing).
  if (!isFounderExempt(providerAccountId)) {
    const prof = profile as {
      subscription_status?: unknown;
      is_published?: unknown;
    };
    const tier = listingTierForStatus({
      isPublished: prof.is_published === true,
      subscriptionStatus:
        typeof prof.subscription_status === "string"
          ? prof.subscription_status
          : "none",
      isVerifiedOrPreparer: true,
    });
    if (tier !== "full") {
      return NextResponse.json(
        {
          error:
            "This professional is on the free listing and is not taking new orders until they subscribe again. Nothing was created and nothing was charged.",
        },
        { status: 400 }
      );
    }
  }

  // (e2) Professional pricing (Dec 4, 2026): the provider's own
  // per-form prices, loaded server-side from
  // professional_form_fees. The founder's map is always empty —
  // her storefront uses locked prices, never her rows' values.
  // The map is validated + priced by validateStorefrontCart
  // below, and STORED in the cart marker so fulfillment
  // re-validates from the checkout-time prices (a price changed
  // after checkout never rewrites an order already paid for).
  const ownPrices: OwnPriceMap = await loadOwnFormPrices(admin, providerAccountId);

  // (f) Account resolution — the account must exist BEFORE the
  // Stripe session is created (founder step 5), so the payment is
  // tied to it. In order:
  //   (1) Bearer token → the signed-in caller's account (the body
  //       email must match the resolved email, or 400);
  //   (2) authUserId from the browser signUp response → verify the
  //       Auth user + email, then find-or-create the accounts row;
  //   (3) accounts lookup by email → use it when found;
  //   (4) otherwise 400 — create an account or sign in first
  //       (fail closed; no account is invented here).
  // The password is the client's own — chosen by them at checkout
  // in the browser (Supabase Auth signUp, direct to Supabase) or
  // by signing in — and is never sent to this API, never stored,
  // never logged.
  let accountId: string | null = null;
  if (bearer) {
    // resolveDiyCaller reads the Authorization header from the
    // request itself (never an account id from the body).
    const caller = await resolveDiyCaller(req);
    if (!caller.ok || !caller.email) {
      return NextResponse.json(
        { error: "Your sign-in could not be verified — sign in again and try once more. Nothing was created and nothing was charged." },
        { status: 401 }
      );
    }
    if (caller.email.toLowerCase() !== clientEmail) {
      return NextResponse.json(
        { error: "The email on this order does not match the account you are signed in with — sign in with that email, or change the order email. Nothing was created and nothing was charged." },
        { status: 400 }
      );
    }
    accountId = caller.accountId;
    if (!clientName) {
      const { data: row } = await admin
        .from("accounts")
        .select("full_name")
        .eq("id", accountId)
        .maybeSingle();
      clientName = asString((row as { full_name?: string | null } | null)?.full_name);
      if (!clientName) {
        return NextResponse.json(
          { error: "Enter your name before paying. Nothing was created and nothing was charged." },
          { status: 400 }
        );
      }
    }
  } else if (authUserId) {
    const { data: user, error: userError } = await admin.auth.admin.getUserById(authUserId);
    if (userError || !user?.user || (user.user.email ?? "").toLowerCase() !== clientEmail) {
      return NextResponse.json(
        { error: "Your new account could not be verified — confirm your email first, then sign in and try again. Nothing was created and nothing was charged." },
        { status: 400 }
      );
    }
    const { data: existing, error: lookupError } = await admin
      .from("accounts")
      .select("id, auth_user_id, mailing_address")
      .eq("email", clientEmail)
      .maybeSingle();
    if (lookupError) {
      return NextResponse.json(
        { error: "Your account could not be looked up — try again. Nothing was created and nothing was charged." },
        { status: 500 }
      );
    }
    if (existing) {
      accountId = (existing as { id: string }).id;
      if (mailingAddress && !(existing as { mailing_address?: unknown }).mailing_address) {
        try {
          await admin
            .from("accounts")
            .update({ mailing_address: mailingAddress, address_updated_at: new Date().toISOString() })
            .eq("id", accountId)
            .is("mailing_address", null);
        } catch {
          // Best-effort only — the address still travels with the order.
        }
      }
    } else {
      const { data: account, error: accountError } = await admin
        .from("accounts")
        .insert({
          auth_user_id: authUserId,
          role: "client",
          full_name: clientName,
          email: clientEmail,
          phone: clientPhone || null,
          preferred_language: preferredLanguage,
          mailing_address: mailingAddress,
          is_verified: false,
          verification_status: "not_required",
          onboarding_status: "active",
        })
        .select("id")
        .single();
      if (accountError || !account) {
        return NextResponse.json(
          { error: "Your account could not be created — sign in and try again, or call the office. Nothing was created and nothing was charged." },
          { status: 500 }
        );
      }
      accountId = (account as { id: string }).id;
    }
  } else {
    const { data: existing, error: lookupError } = await admin
      .from("accounts")
      .select("id")
      .eq("email", clientEmail)
      .maybeSingle();
    if (lookupError) {
      return NextResponse.json(
        { error: "Your account could not be looked up — try again. Nothing was created and nothing was charged." },
        { status: 500 }
      );
    }
    if (!existing) {
      return NextResponse.json(
        { error: "Create an account or sign in first — the account must exist before payment so the payment is tied to it. Nothing was created and nothing was charged." },
        { status: 400 }
      );
    }
    accountId = (existing as { id: string }).id;
  }

  // (g) Validate + price the cart against the LOCKED tables
  // (monthly, quoted, unbuyable and missing-tier/plan/speed/
  // method all fail closed here, before anything is created) —
  // or, on a professional storefront, against the provider's own
  // prices where they set one (the map loaded above; the
  // founder's map is empty, so her cart is always locked).
  let resolution;
  try {
    resolution = validateStorefrontCart({
      items: body.items,
      paymentPlan: planRaw,
      speed: asString(body.speed),
      filingMethod: asString(body.filingMethod),
      providerSlug,
      clientName,
      clientEmail,
      clientPhone: clientPhone || null,
      preferredLanguage,
      installmentDueDates,
      ownPrices,
    });
  } catch (e) {
    if (e instanceof StorefrontCheckoutError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: "The order could not be prepared. Nothing was created and nothing was charged." },
      { status: 500 }
    );
  }

  // (h) Lead in the professional's Lead Sheet. The cart rides in
  // the notes as a STOREFRONT_CART marker (the fulfillment lib
  // reads it back); add-ons are lead-only (billed separately by
  // the professional — they are NOT in the Stripe payment).
  const itemLabels = resolution.payable
    .map((p) => `${p.forms[0] ?? p.item.form} — ${p.item.tier}`)
    .concat(resolution.leadOnly.map((l) => `${l.item.form} — ${l.item.tier}`));
  const cartMeta: StorefrontCartMeta = {
    version: 1,
    providerSlug: slug,
    speed: asString(body.speed) as StorefrontCartMeta["speed"],
    paymentPlan: planRaw as StorefrontCartMeta["paymentPlan"],
    filingMethod: asString(body.filingMethod) as StorefrontCartMeta["filingMethod"],
    preferredLanguage,
    mailingAddress,
    spouseMedicalFlag,
    userDirectionAt: new Date().toISOString(),
    items: (body.items as StorefrontCartMeta["items"]).map((it) => ({
      kind: (it as { kind: string }).kind === "bundle" ? "bundle" : "form",
      form: asString((it as { form?: unknown }).form).toUpperCase(),
      tier: (it as { tier: string }).tier as StorefrontCartMeta["items"][number]["tier"],
      companionTier:
        typeof (it as { companionTier?: unknown }).companionTier === "string"
          ? ((it as { companionTier: string }).companionTier as "basic" | "standard" | "premium")
          : null,
      // Bundle picker (Dec 4, 2026): the forms the client checked
      // off — re-validated at fulfillment, never trusted here.
      bundleSelectedForms:
        (it as { kind: string }).kind === "bundle" &&
        Array.isArray((it as { bundleSelectedForms?: unknown }).bundleSelectedForms)
          ? ((it as { bundleSelectedForms: unknown[] }).bundleSelectedForms as unknown[])
              .map((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""))
              .filter(Boolean)
          : undefined,
    })),
    addons,
    referralCode,
    referrerAccountId,
    installmentDueDates,
    // Professional pricing (Dec 4, 2026): the checkout-time own
    // prices, so fulfillment re-validates from this map and the
    // invoice is built at the price that was charged. Sanitized
    // (only valid entries survive); an empty map is omitted.
    ...(Object.keys(sanitizeOwnPrices(ownPrices)).length > 0
      ? { ownPrices: sanitizeOwnPrices(ownPrices) }
      : {}),
  };
  const leadNotesLines = [
    `STOREFRONT_CART ${JSON.stringify(cartMeta)}`,
    mailingAddress
      ? `Mailing address: ${mailingAddress.street}, ${mailingAddress.city}, ${mailingAddress.state} ${mailingAddress.zip}`
      : null,
    addons.length > 0
      ? `Add-ons requested (billed separately by the professional, not in the Stripe payment): ${addons.map((a) => `${a.name} (${a.priceCents / 100} USD)`).join(", ")}`
      : null,
    resolution.leadOnly.length > 0
      ? `Lead-only items (not charged at checkout): ${resolution.leadOnly.map((l) => `${l.item.form} — ${l.item.tier}`).join(", ")}`
      : null,
  ].filter(Boolean) as string[];
  const { data: lead, error: leadError } = await admin
    .from("preparer_leads")
    .insert({
      preparer_id: providerAccountId,
      full_name: clientName,
      email: clientEmail,
      phone: clientPhone || null,
      preferred_language: preferredLanguage,
      lead_source: `storefront checkout /p/${slug}`,
      service_interested: itemLabels.join("; "),
      quoted_fee_cents: resolution.payableTotalCents,
      payment_plan_offered: planRaw,
      pipeline_stage: "new_lead",
      notes: leadNotesLines.join("\n"),
    })
    .select("id")
    .single();
  if (leadError || !lead) {
    return NextResponse.json(
      { error: `Your order could not be recorded: ${leadError?.message ?? "unknown error"}. Nothing was charged.` },
      { status: 500 }
    );
  }
  const leadId = (lead as { id: string }).id;

  // (i) Lead-only cart: nothing to charge. The lead is the whole
  // order — the professional confirms it.
  if (resolution.payable.length === 0) {
    await writeAuditLog(admin, {
      actorId: accountId,
      action: "storefront_checkout_user_direction",
      entityType: "lead",
      entityId: leadId,
      detail: { source: "storefront_checkout", providerSlug: slug, plan: planRaw, language: preferredLanguage },
    });
    return NextResponse.json(
      {
        ok: true,
        checkoutUrl: null,
        leadId,
        payableTotalCents: 0,
        chargedNowCents: 0,
        plan: resolution.checkoutPlan,
      },
      { status: 201 }
    );
  }

  // (j) Stripe Checkout Session via the shared lib. No case exists
  // yet, so no case_id / invoice_id in the metadata — fulfillment
  // creates the cases on payment and marks each case's first
  // invoice paid. skipPaymentPlanInsert: true — no payment_plans
  // row exists yet; fulfillment creates one per case through the
  // shared createIntakeOrder. Success/cancel URLs come from the
  // REQUEST ORIGIN plus the /app base path.
  const origin = new URL(req.url).origin;
  // priceKey (single Price, quantity 1) only when the whole cart
  // resolves to exactly one locked Price; otherwise the aggregated
  // items list (which carries quantities — two of the same form
  // must charge twice, never once). NEVER the fast path when the
  // cart carries a professional's own price: the single locked
  // Price would be the speed fee alone, and the own-priced form
  // would never be charged.
  const singlePriceKey =
    resolution.stripeCustomItems.length === 0 &&
    resolution.stripeItems.length === 1 &&
    resolution.stripeItems[0].quantity === 1 &&
    resolution.payable.length === 1 &&
    resolution.payable[0].prices.length === 1
      ? resolution.payable[0].prices[0].key
      : undefined;
  const checkout = await createCheckoutSession({
    email: clientEmail,
    accountId,
    // State geo-gate (Dec 12, 2026): the client's stated state —
    // an explicit clientState in the body (the /buy page asks it
    // once) wins; otherwise the mailing address this cart
    // collects carries it (lib/stateGate.ts).
    clientState: asString(body.clientState) || mailingAddress?.state || "",
    items:
      singlePriceKey || resolution.stripeItems.length === 0
        ? undefined
        : resolution.stripeItems.map((s) => ({ priceId: s.priceId, quantity: s.quantity })),
    customItems:
      resolution.stripeCustomItems.length > 0 ? resolution.stripeCustomItems : undefined,
    priceKey: singlePriceKey,
    plan: resolution.checkoutPlan,
    metadataExtra: {
      source: "storefront_checkout",
      lead_id: leadId,
      user_direction_at: cartMeta.userDirectionAt,
      ...(resolution.hasOwnPrices
        ? {
            professional_pricing: "own",
            own_total_cents: String(
              resolution.stripeCustomItems.reduce((s, c) => s + c.amountCents, 0)
            ),
          }
        : {}),
    },
    skipPaymentPlanInsert: true,
    installmentBaseCents:
      resolution.checkoutPlan === "installments_3" ? resolution.installmentBaseCents : undefined,
    successUrl: `${origin}${APP_BASE_PATH}/onboarding/storefront-success?session_id={CHECKOUT_SESSION_ID}&leadId=${leadId}`,
    cancelUrl: `${origin}${APP_BASE_PATH}/onboarding/storefront-cancelled?leadId=${leadId}`,
  });
  if (!checkout.ok) {
    // The lead is deliberately KEPT: the order is real, and the
    // founder can send a payment link. Say so plainly.
    return NextResponse.json(
      {
        error: `${checkout.error} Your order was still recorded — the office will send you a payment link, or call/text ${OFFICE_PHONE} and we will help you pay.`,
        leadId,
      },
      { status: checkout.status }
    );
  }
  if (!checkout.url) {
    return NextResponse.json(
      {
        error: `Stripe created a checkout session but returned no payment page — nothing was charged. Your order was still recorded — the office will send you a payment link, or call/text ${OFFICE_PHONE} and we will help you pay.`,
        leadId,
      },
      { status: 502 }
    );
  }

  // (k) Log the User Direction to audit_log — ids/codes only,
  // NEVER PII, NEVER money. A failed audit insert never fails
  // the checkout.
  await writeAuditLog(admin, {
    actorId: accountId,
    action: "storefront_checkout_user_direction",
    entityType: "lead",
    entityId: leadId,
    detail: { source: "storefront_checkout", providerSlug: slug, plan: planRaw, language: preferredLanguage },
  });

  return NextResponse.json(
    {
      ok: true,
      checkoutUrl: checkout.url,
      leadId,
      payableTotalCents: resolution.payableTotalCents,
      chargedNowCents: resolution.chargedNowCents,
      plan: resolution.checkoutPlan,
    },
    { status: 201 }
  );
}
