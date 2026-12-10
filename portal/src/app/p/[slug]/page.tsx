"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import SmartIntakeCalculator from "@/components/SmartIntakeCalculator";
import EoirRosterLinks from "@/components/EoirRosterLinks";
import { NO_REVIEWS_YET, visibleReviews, type ReviewRow } from "@/lib/reviews";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";
import { BUNDLE_TEMPLATES } from "@/lib/bundles";
import {
  TIER_MEANING,
  TIER_SHORT,
  TIER_BADGE,
  PAPER_TIER_MEANING,
  COMPLETENESS_PROMISE,
  type TierKey,
} from "@/lib/tierDescriptions";
import { splitInvoices } from "@/lib/stripe";
import { formTierPriceKey, getLockedPriceByKey, LOCKED_STRIPE_PRICES } from "@/lib/stripePrices";
import { isFounderAccountId } from "@/lib/founder";
import { FREE_LISTING_NOTICE } from "@/lib/trial";
import type { PaymentPlanType } from "@/lib/order";
import type { SpeedId } from "@/lib/intakeCalculator";
import { apiUrl, appPath } from "@/lib/apiPath";
import {
  BUNDLE_TIER_CENTS,
  DIY_PER_FORM_CENTS,
  REVIEW_PER_FORM_CENTS,
  HUMAN_REVIEW_CENTS,
  CONSULTATION_30MIN_CENTS,
  LOCKED_ADDONS,
  SECTION_TYPE_LABEL,
  SECTION_TYPES,
  SPOKEN_LABEL,
  USCIS_FEES_URL,
  formatCents,
  govFeeNoteFor,
  t,
  type SectionType,
  type ServiceLevel,
} from "@/lib/storefront";

// ---------------------------------------------------------------------------
// Public storefront — /p/<slug> — immigration.niptei.com/app/p/<slug>.
// Each VERIFIED professional gets their OWN storefront. A client opening
// the link can order that professional's service right there.
// Listing rule (migration 0013's public_profiles VIEW): is_published
// AND subscription active AND (preparer OR verified account). The view
// is the ONLY public projection of professional_profiles — the page
// never reads the base table as a visitor (that would expose
// stripe_customer_id / bar_number). Extra public storefront columns
// come from migration 0015's listed_profile_storefront RPC (SECURITY
// DEFINER, listed profiles only). Anything else shows "Pending
// verification — booking disabled" (owner view) or "No verified
// professional at this address" (visitor view) and NO order, quote,
// or booking form. UNVERIFIED profiles are NOT listed publicly and
// never show a fake verified badge.
//
// Ordering (checkout v2, Dec 4, 2026): the 6-step cart checkout
// (service → payment plan → filing method → details → account →
// buy now) posts the whole cart to POST /api/storefront-checkout,
// which creates a Lead Sheet lead and ONE Stripe Checkout Session.
// A case is created only ON PAYMENT (webhook / success-page
// fulfillment, one case per payable service); an order that is
// never paid stays a lead. "Record my order without paying yet"
// inserts the cart as a lead (today's behaviour) and takes no
// payment. The old step-5 CheckoutButton (which charged with no
// case) is REMOVED. Payment plans: Pay in Full or Pay in 3 ONLY
// (founder Dec 4, 2026 ~4:55 AM — Monthly is not offered).
// Quote requests go to the same Lead Sheet the same way.
// Free-call / consultation requests do NOT: they POST to
// /api/bookings and land in preparer_appointments (the booking
// queue, with Accept / Propose / Decline) — one canonical write,
// never a lead as well. The free call is NEVER a required step
// before ordering (founder Dec 4, 2026 ~4:25 AM).
//   * Stripe checkout: the locked form prep fee is paid through
//     POST /api/storefront-checkout (never /api/checkout from
//     this page). Add-ons are the professional's own prices and
//     are billed separately by the professional. Stripe is live
//     (keys set Nov 28, 2026) — if STRIPE_SECRET_KEY were unset,
//     checkout would return 501 and no payment taken.
//   * The booking calendar is NOT connected — call requests are
//     collected, not booked; no calendar event is created.
//   * E-Sign is NOT connected.
// Photo/logo: uploaded by the owner to the private 'vault' bucket
// (photo_storage_path); the page mints a short-lived signed URL.
// No photo is ever invented — blank means no photo shown.
// Sections (storefront_sections) and add-ons (professional_addons) are
// migration 0015. If 0015 has not run yet, those queries fail and the
// page shows honest empty states instead of breaking.
// Edit mode: the signed-in owner of THIS slug (auth user -> accounts
// -> profile.account_id) can edit, save, preview, and publish their
// own storefront. Nobody can edit another slug — the panel only renders
// for the owner, and RLS enforces it server-side. Nothing publishes
// without the owner saving it.
// Isolation: every query on this page is scoped by slug -> profile ->
// account_id. A storefront shows ONLY this professional's services,
// sections, add-ons, reviews, and contact.
// No AHCA home-care licence anywhere on this page — it is not relevant
// to an immigration storefront.
// EXAMPLE DATA ONLY until a real verified row is read from Supabase.
// ---------------------------------------------------------------------------

interface ProfileRow {
  id: string;
  account_id: string;
  role: "preparer" | "attorney" | "nonprofit";
  company_name: string | null;
  slug: string;
  bio: string | null;
  languages_spoken: string[];
  is_published: boolean;
  subscription_plan: string;
  /** Base-table fallback only (the public view row does not carry
   *  it): used to compute the listing tier for the owner preview. */
  subscription_status?: string;
  bar_number: string | null;
  bar_states: string[];
  eoir_number: string | null;
  accreditation_level: string | null;
  years_experience: number | null;
  service_area: unknown;
  // Optional: the base-table fallback select does not fetch it (the
  // public view row does). Readers must tolerate undefined.
  amenities?: string[];
  updated_at: string | null;
}

interface ProfileStorefrontRow {
  display_name: string | null;
  photo_storage_path: string | null;
  public_phone: string | null;
  public_email: string | null;
  whatsapp_number: string | null;
  public_address_text: string | null;
  show_address: boolean;
  office_hours: string | null;
  is_law_student: boolean;
  supervising_attorney_name: string | null;
}

// One row of migration 0013's public_profiles VIEW (safe columns only).
interface ViewRow {
  id: string;
  slug: string;
  account_id: string;
  full_name: string;
  company_name: string | null;
  role: "preparer" | "attorney" | "nonprofit";
  bio: string | null;
  languages_spoken: string[];
  service_area: unknown;
  amenities: string[];
  accepting_new_clients: boolean;
  practice_areas: string[];
  accreditation_level: string | null;
}

interface AccountRow {
  full_name: string;
  verification_status: string;
  is_verified: boolean;
}

interface FormFeeRow {
  form_code: string;
  custom_fee_cents: number;
  is_offered: boolean;
}

interface SectionRow {
  id: string;
  professional_id: string;
  section_type: SectionType;
  title: string;
  body: string;
  sort_order: number;
  is_published: boolean;
}

interface AddonRow {
  id: string;
  professional_id: string;
  name: string;
  description: string;
  price_cents: number;
  is_locked_price: boolean;
  is_active: boolean;
  sort_order: number;
}

const PLAN_PRICE: Record<string, string> = {
  preparer_pro_49: "$49/mo",
  attorney_pro_99: "$99/mo",
  nonprofit_standard_24_50: "$24.50/mo",
  nonprofit_full_49_50: "$49.50/mo",
};

const PLAN_LABEL: Record<"full_upfront" | "installments_3", string> = {
  full_upfront: "Pay in Full",
  installments_3: "Pay in 3",
};

/** One entry in the storefront cart (checkout v2). A bundle entry
 *  is kind "bundle" with form "BUNDLE"; a single service is kind
 *  "form". Each entry carries its own tier — nothing is ever
 *  pre-selected. companionTier is the TPS (I-821) companion I-765
 *  tier, required when a payable I-821 is in the cart. */
interface CartItem {
  kind: "form" | "bundle";
  form: string;
  tier: ServiceLevel | null;
  companionTier: "basic" | "standard" | "premium" | null;
}

function languageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

function roleBadge(profile: ProfileRow, sf: ProfileStorefrontRow | null): string {
  if (profile.role === "attorney") return "Licensed Immigration Attorney — Bar Verified";
  if (profile.role === "nonprofit")
    return profile.accreditation_level === "full_uscis_and_court"
      ? "DOJ-Accredited Nonprofit — Full"
      : "DOJ-Accredited Nonprofit — Partial";
  if (sf?.is_law_student) return "Law Student — Supervised Only";
  return "Document Preparer — Clerical Only";
}

function serviceAreaText(area: unknown): string | null {
  if (!area) return null;
  if (Array.isArray(area)) {
    const parts = area.filter((x): x is string => typeof x === "string" && x.trim() !== "");
    return parts.length > 0 ? parts.join(", ") : null;
  }
  if (typeof area === "object") {
    const obj = area as Record<string, unknown>;
    const states = obj.states ?? obj.service_states ?? obj.areas;
    if (Array.isArray(states)) {
      const parts = states.filter((x): x is string => typeof x === "string" && x.trim() !== "");
      if (parts.length > 0) return parts.join(", ");
    }
    if (typeof obj.label === "string" && obj.label.trim() !== "") return obj.label;
    if (typeof obj.description === "string" && obj.description.trim() !== "") return obj.description;
  }
  if (typeof area === "string" && area.trim() !== "") return area;
  return null;
}

// Amenities a professional may offer (Dec 4, 2026, prof-missing-pieces
// build, part A). Stored in professional_profiles.amenities (text[],
// migration 0001 — no new column). Only these four exist — never
// invented, never a free-text claim. The free call keeps its exact
// honest wording everywhere: a booking form only, never a required
// step, no calendar event created unless the professional accepts
// with a date and time on a connected calendar.
const AMENITY_OPTIONS = [
  "Free 15-minute call",
  "Free Packet Health Check",
  "Virtual appointments",
  "In-person appointments",
] as const;

/** Price (cents) of a service level for a form, or null when not offered. */
function levelPriceCents(formCode: string, level: ServiceLevel): number | null {
  if (level === "diy") return DIY_PER_FORM_CENTS;
  if (level === "review") return REVIEW_PER_FORM_CENTS;
  if (level === "human_review") return HUMAN_REVIEW_CENTS;
  // Locked per-form price from Stripe — the same source the checkout
  // charges from. Flat forms (I-140G, I-730) have one flat price for
  // every tier. A form with no locked price returns null: never show
  // a tier price for it, and never fall back to the family bundle
  // prices ($999 / $1,799 / $2,799).
  const tierPrice = getLockedPriceByKey(formTierPriceKey(formCode, level));
  if (tierPrice) return tierPrice.amountCents;
  const flatPrice = getLockedPriceByKey(`${formCode.toLowerCase()}_flat`);
  if (flatPrice) return flatPrice.amountCents;
  return null;
}

/** True when a form has NO locked prep price: no Basic/Standard/Premium
 *  Stripe price and no flat price. Such a form is sold as "Request a
 *  quote" — never with a zero fee and never through Stripe checkout.
 *  Quotability derives from the locked price table, NOT from the fee
 *  value (a quoted formFee row carries custom_fee_cents = 0 as a
 *  placeholder that must never be displayed). */
function isQuotedForm(formCode: string): boolean {
  if (getLockedPriceByKey(formTierPriceKey(formCode, "basic"))) return false;
  if (getLockedPriceByKey(formTierPriceKey(formCode, "standard"))) return false;
  if (getLockedPriceByKey(formTierPriceKey(formCode, "premium"))) return false;
  if (getLockedPriceByKey(`${formCode.toLowerCase()}_flat`)) return false;
  return true;
}

const LEVEL_LABEL: Record<ServiceLevel, string> = {
  diy: "DIY — $25 per form",
  review: "Review — $150 per form",
  human_review: "Human Review — retired Dec 10, 2026 (included in Review)",
  // Bare tier names on purpose: this checkout prices PER FORM (the
  // form's own locked tier price, shown next to the label). The bundle
  // prices ($999 / $1,799 / $2,799) do NOT apply here — printing them
  // next to a $299 form price was wrong. Tier meanings come from
  // tierDescriptions.ts and are shown under each option in Step 2.
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

// Human Review was retired Dec 10, 2026 (folded into Review $150) —
// it is NOT offered as a level here anymore. The "human_review"
// branches below stay only so a saved cart naming it still renders.
const LEVELS: ServiceLevel[] = ["diy", "review", "basic", "standard", "premium"];

const inputCls = "mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm";

export default function PublicProfilePage({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [status, setStatus] = useState<"loading" | "not_configured" | "not_found" | "pending" | "listed">(
    "loading"
  );
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  // Listing tier (migration 0059): 'full' while the subscription is
  // active/trialing, 'free' otherwise. A free listing shows name,
  // role, languages and service area (+ verified badge) ONLY — no
  // services, no booking, no quote/message, no intake, no reviews.
  // Default 'full': before 0059 runs, every view row is a full
  // listing, so the default is correct for the old view.
  const [listingTier, setListingTier] = useState<"full" | "free">("full");
  const [storefront, setStorefront] = useState<ProfileStorefrontRow | null>(null);
  const [account, setAccount] = useState<AccountRow | null>(null);
  const [formFees, setFormFees] = useState<FormFeeRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [addons, setAddons] = useState<AddonRow[]>([]);
  // True when the listed_profile_addons RPC (migration 0056) has
  // not run yet — the add-ons exist but cannot load. The empty
  // state must only show when the RPC ran and returned none.
  const [addonsRpcMissing, setAddonsRpcMissing] = useState(false);
  // Real reviews (migration 0017, reviews table) — visible + consented
  // rows only. Empty until a real client leaves one after a real case.
  const [realReviews, setRealReviews] = useState<ReviewRow[]>([]);
  const [storefrontTablesMissing, setStorefrontTablesMissing] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);

  // Storefront language picker (whole storefront translates).
  const [lang, setLang] = useState<LanguageCode>("en");

  // --- Edit mode (owner only) -------------------------------------------
  const [editOpen, setEditOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [editMsg, setEditMsg] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [eDisplayName, setEDisplayName] = useState("");
  const [eCompany, setECompany] = useState("");
  const [eBio, setEBio] = useState("");
  const [eLanguages, setELanguages] = useState<string[]>([]);
  const [eYears, setEYears] = useState("");
  const [ePhone, setEPhone] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [eWhatsapp, setEWhatsapp] = useState("");
  const [eAddress, setEAddress] = useState("");
  const [eShowAddress, setEShowAddress] = useState(false);
  const [eOfficeHours, setEOfficeHours] = useState("");
  const [eAmenities, setEAmenities] = useState<string[]>([]);
  const [eServiceArea, setEServiceArea] = useState("");
  const [eLawStudent, setELawStudent] = useState(false);
  const [eSupervisor, setESupervisor] = useState("");
  const [editSections, setEditSections] = useState<SectionRow[]>([]);
  const [editAddons, setEditAddons] = useState<AddonRow[]>([]);
  // Per-form fee editor (Dec 10, 2026): one row per priced form.
  // fee is the dollar amount as typed; existed marks a row already
  // in professional_form_fees (rows are upserted, never deleted —
  // there is no DELETE policy; un-offering is the off switch).
  const [editFormFees, setEditFormFees] = useState<
    { form_code: string; fee: string; is_offered: boolean; existed: boolean }[]
  >([]);
  const [newSectionType, setNewSectionType] = useState<SectionType>("how_i_work");
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionBody, setNewSectionBody] = useState("");
  const [lockedAddonPick, setLockedAddonPick] = useState(LOCKED_ADDONS[0].name);
  const [customAddonName, setCustomAddonName] = useState("");
  const [customAddonPrice, setCustomAddonPrice] = useState("");
  const [customAddonDesc, setCustomAddonDesc] = useState("");

  // --- Quote request ------------------------------------------------------
  const [qName, setQName] = useState("");
  const [qEmail, setQEmail] = useState("");
  const [qPhone, setQPhone] = useState("");
  const [qLang, setQLang] = useState<LanguageCode>("en");
  const [qMessage, setQMessage] = useState("");
  const [quoteResult, setQuoteResult] = useState<string | null>(null);
  const [quoteSending, setQuoteSending] = useState(false);

  // --- Consultation request (collect only — calendar NOT connected) ---
  // Phone / video / in-person; free 15-min or 30-min $99 (not legal
  // advice unless from a licensed attorney). Price is shown up front.
  const [bName, setBName] = useState("");
  const [bEmail, setBEmail] = useState("");
  const [bPhone, setBPhone] = useState("");
  const [bType, setBType] = useState<"phone" | "video" | "in_person">("video");
  const [bLength, setBLength] = useState<15 | 30>(15);
  const [bTimePref, setBTimePref] = useState<"weekday" | "evening" | "weekend" | "any">("any");
  const [bLang, setBLang] = useState<LanguageCode>("en");
  const [bTz, setBTz] = useState("America/New_York");
  const [bWhen, setBWhen] = useState("");
  const [bookingResult, setBookingResult] = useState<string | null>(null);
  const [bookingSending, setBookingSending] = useState(false);
  // Referral landing: /r/<code> redirects here with ?ref=<code>.
  const [referralCode, setReferralCode] = useState<string | null>(null);
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) setReferralCode(ref);
  }, []);
  // Resolve the code to the referrer's account so the lead row records
  // who referred them (referrer_account_id), not just the code. If the
  // lookup fails (Supabase not connected / 0017 not run), the lead is
  // still recorded with referral_source 'Referral' + the code, and the
  // referrer stays null rather than invented.
  const [referrerAccountId, setReferrerAccountId] = useState<string | null>(null);
  useEffect(() => {
    if (!referralCode) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl(`/api/referrals?code=${encodeURIComponent(referralCode)}`));
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && data.referrerAccountId) {
          setReferrerAccountId(data.referrerAccountId as string);
        }
      } catch {
        // Unresolved — the code is still recorded on the lead row.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [referralCode]);

  // --- 6-step cart checkout (v2) ----------------------------------------
  // Step 1 service (+ tier per cart item) · Step 2 plan (Pay in Full
  // or Pay in 3 only) + speed · Step 3 filing method (online/paper) ·
  // Step 4 details + mailing address + add-ons + User Direction ·
  // Step 5 account (create or sign in — BEFORE payment) · Step 6
  // review + "Buy now — secure checkout" (or record without paying).
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [coStep, setCoStep] = useState(1);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [coSpeed, setCoSpeed] = useState<"" | SpeedId>("");
  const [coPlan, setCoPlan] = useState<"" | "full_upfront" | "installments_3">("");
  const [coMethod, setCoMethod] = useState<"" | "online" | "paper">("");
  const [coName, setCoName] = useState("");
  const [coEmail, setCoEmail] = useState("");
  const [coPhone, setCoPhone] = useState("");
  const [coLang, setCoLang] = useState<LanguageCode>("en");
  const [coStreet, setCoStreet] = useState("");
  const [coCity, setCoCity] = useState("");
  const [coState, setCoState] = useState("");
  const [coZip, setCoZip] = useState("");
  const [coAddonIds, setCoAddonIds] = useState<string[]>([]);
  const [coUserDirection, setCoUserDirection] = useState(false);
  // Step 5 — account. The account must exist BEFORE payment, so the
  // payment is tied to it. A signed-in visitor sees their account;
  // a new client creates one here (email + a password they choose —
  // the password is never sent to our API, never stored, never
  // logged); a returning client signs in. The password is cleared
  // from state after sign-up / sign-in.
  const [coAccountMode, setCoAccountMode] = useState<"create" | "signin">("create");
  const [coAccountEmail, setCoAccountEmail] = useState<string | null>(null);
  const [coAccountUserId, setCoAccountUserId] = useState<string | null>(null);
  const [coAccountPassword, setCoAccountPassword] = useState("");
  const [coAccountConfirm, setCoAccountConfirm] = useState("");
  const [coAccountBusy, setCoAccountBusy] = useState(false);
  const [coAccountError, setCoAccountError] = useState<string | null>(null);
  const [coAccountChecked, setCoAccountChecked] = useState(false);
  const [coResult, setCoResult] = useState<string | null>(null);
  const [coSending, setCoSending] = useState(false);
  const [coPayError, setCoPayError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setStatus("not_configured");
      return;
    }
    void (async () => {
      // Public path (migration 0013): the public_profiles VIEW is the
      // only anon-readable projection. A view row means LISTED.
      let row: ProfileRow | null = null;
      let listed = false;
      const { data: viewData } = await supabase
        .from("public_profiles")
        .select(
          "id, slug, account_id, full_name, company_name, role, bio, languages_spoken, service_area, amenities, accepting_new_clients, practice_areas, accreditation_level"
        )
        .eq("slug", slug)
        .maybeSingle();
      const viewRow = (viewData as unknown as ViewRow | null) ?? null;
      if (viewRow) {
        listed = true;
        row = {
          id: viewRow.id,
          account_id: viewRow.account_id,
          role: viewRow.role,
          company_name: viewRow.company_name,
          slug: viewRow.slug,
          bio: viewRow.bio,
          languages_spoken: viewRow.languages_spoken ?? [],
          is_published: true,
          subscription_plan: "",
          bar_number: null,
          bar_states: [],
          eoir_number: null,
          accreditation_level: viewRow.accreditation_level,
          years_experience: null,
          service_area: viewRow.service_area,
          amenities: viewRow.amenities ?? [],
          updated_at: null,
        };
        setAccount({
          full_name: viewRow.full_name,
          verification_status: "verified",
          is_verified: true,
        });
      } else {
        // No public row: try the base table (works only for the signed-in
        // owner/admin) so the owner still sees their pending state.
        const { data, error } = await supabase
          .from("professional_profiles")
          .select(
            "id, account_id, role, company_name, slug, bio, languages_spoken, is_published, subscription_plan, subscription_status, bar_number, bar_states, eoir_number, accreditation_level, years_experience, service_area, amenities, updated_at"
          )
          .eq("slug", slug)
          .maybeSingle();
        if (error) {
          setLoadError(`Could not read the directory: ${error.message}`);
          setStatus("not_found");
          return;
        }
        row = (data as unknown as ProfileRow | null) ?? null;
        if (!row) {
          setStatus("not_found");
          return;
        }
        const { data: acct } = await supabase
          .from("accounts")
          .select("full_name, verification_status, is_verified")
          .eq("id", row.account_id)
          .maybeSingle();
        setAccount((acct as unknown as AccountRow | null) ?? null);
      }
      setProfile(row);

      // Listing tier (migration 0059, Dec 4, 2026): 'full' while the
      // subscription is active/trialing, 'free' otherwise. The view
      // path reads the view's listing_tier column in a best-effort
      // query — before 0059 runs the column does not exist and the
      // tier stays 'full' (correct: the old view only ever held
      // active subscriptions). The owner path reads
      // subscription_status from its own base row instead.
      if (listed) {
        try {
          const { data: tierData } = await supabase
            .from("public_profiles")
            .select("listing_tier")
            .eq("slug", slug)
            .maybeSingle();
          const tier = (
            tierData as unknown as { listing_tier?: unknown } | null
          )?.listing_tier;
          if (tier === "free" || tier === "full") setListingTier(tier);
        } catch {
          // 0059 not live yet — tier stays 'full'.
        }
      } else {
        const st = (row.subscription_status ?? "none").toLowerCase();
        setListingTier(st === "active" || st === "trialing" ? "full" : "free");
      }

      // Public storefront columns (migration 0015 RPC — SECURITY DEFINER,
      // listed profiles only). Tolerate failure: if 0015 has not run yet,
      // the page still renders the view fields.
      type SfRpcRow = ProfileStorefrontRow & {
        years_experience: number | null;
        bar_states: string[];
        updated_at: string | null;
      };
      const { data: sfData, error: sfError } = await supabase.rpc("listed_profile_storefront", {
        p_profile_id: row.id,
      });
      const sfRow =
        !sfError && Array.isArray(sfData) && sfData.length > 0
          ? (sfData[0] as unknown as SfRpcRow)
          : null;
      if (sfRow) {
        setStorefront(sfRow);
        setProfile({
          ...row,
          years_experience: sfRow.years_experience,
          bar_states: sfRow.bar_states ?? [],
          updated_at: sfRow.updated_at,
        });
        if (sfRow.photo_storage_path) {
          const { data: signed } = await supabase.storage
            .from("vault")
            .createSignedUrl(sfRow.photo_storage_path, 3600);
          if (signed?.signedUrl) setPhotoUrl(signed.signedUrl);
        }
      }

      const { data: fees } = await supabase
        .from("professional_form_fees")
        .select("form_code, custom_fee_cents, is_offered")
        .eq("profile_id", row.id)
        .eq("is_offered", true);
      setFormFees(((fees as unknown as FormFeeRow[]) ?? []).filter((f) => f.is_offered));

      // Sections + add-ons (migration 0015). Missing table = honest
      // empty state, not a crash.
      const { data: sec, error: secError } = await supabase
        .from("storefront_sections")
        .select("id, professional_id, section_type, title, body, sort_order, is_published")
        .eq("professional_id", row.account_id)
        .order("sort_order", { ascending: true });
      if (secError) {
        setStorefrontTablesMissing(true);
        setSections([]);
      } else {
        setSections((sec as unknown as SectionRow[]) ?? []);
      }
      // Add-ons via the SECURITY DEFINER RPC listed_profile_addons
      // (migration 0056, Dec 4, 2026) — the direct table read
      // returns 0 rows for signed-out visitors even though the 9
      // rows exist and are active, because the public-listed SELECT
      // policy on professional_addons (migration 0015) never landed
      // live. The RPC mirrors listed_profile_storefront: it returns
      // the professional's active add-ons for listed profiles only
      // and inlines the listing gate, so it does not depend on the
      // 0015 policy at all. Until 0056 runs (SQL Editor, founder
      // approval), the RPC is missing and the honest empty state
      // shows — never an invented add-on.
      const { data: ad, error: adError } = await supabase.rpc(
        "listed_profile_addons",
        { p_profile_id: row.id }
      );
      if (adError) {
        // The RPC is missing (0056 not run yet) — fall through to
        // the owner fallback below; for visitors the "not loaded
        // yet" state shows honestly (never the empty state).
        setAddonsRpcMissing(true);
        setAddons([]);
      } else {
        setAddonsRpcMissing(false);
        setAddons((ad as unknown as AddonRow[]) ?? []);
      }
      // Owner fallback: the owner reads their own add-ons straight
      // from the table (their RLS policy allows it), so the owner
      // edit panel keeps working for unlisted profiles and before
      // 0056 runs. A visitor never takes this path.
      try {
        const { data: userData } = await supabase.auth.getUser();
        const authUserId = userData?.user?.id;
        if (authUserId) {
          const { data: ownAcct } = await supabase
            .from("accounts")
            .select("id")
            .eq("auth_user_id", authUserId)
            .maybeSingle();
          const ownId = (ownAcct as unknown as { id: string } | null)?.id;
          if (ownId && ownId === row.account_id) {
            const { data: ownAd } = await supabase
              .from("professional_addons")
              .select("id, professional_id, name, description, price_cents, is_locked_price, is_active, sort_order")
              .eq("professional_id", row.account_id)
              .eq("is_active", true)
              .order("sort_order", { ascending: true });
            if (ownAd) setAddons((ownAd as unknown as AddonRow[]) ?? []);
          }
        }
      } catch {
        // Owner fallback is best-effort; the RPC result stands.
      }

      // Real reviews (migration 0017). Missing table (0017 not run
      // yet) = honest empty state, not a crash and never an invented
      // review. Only visible rows the client consented to show.
      const { data: rev, error: revError } = await supabase
        .from("reviews")
        .select(
          "id, case_id, professional_account_id, client_account_id, service_form_code, service_name, rating, body, consent_given, display_name_choice, display_name, reply_text, replied_at, replied_by, visible, hidden_by, hidden_reason, hidden_at, created_at"
        )
        .eq("professional_account_id", row.account_id)
        .eq("visible", true)
        .eq("consent_given", true)
        .order("created_at", { ascending: false });
      setRealReviews(
        revError ? [] : visibleReviews((rev as unknown as ReviewRow[]) ?? [])
      );

      // Owner check: signed-in user whose accounts row is this profile.
      try {
        const { data: userData } = await supabase.auth.getUser();
        const authUserId = userData?.user?.id;
        if (authUserId) {
          const { data: ownAcct } = await supabase
            .from("accounts")
            .select("id")
            .eq("auth_user_id", authUserId)
            .maybeSingle();
          const ownId = (ownAcct as unknown as { id: string } | null)?.id;
          if (ownId && ownId === row.account_id) {
            setIsOwner(true);
            setEditSections((sec as unknown as SectionRow[]) ?? []);
            setEditAddons((ad as unknown as AddonRow[]) ?? []);
            // Form-fee editor init: ALL of this profile's rows
            // (the public load above only fetched offered ones;
            // the owner's RLS policy lets them read every row),
            // merged over the priced-form list from the locked
            // Stripe price map, plus any existing row whose form
            // is no longer in that list.
            try {
              const { data: allFees } = await supabase
                .from("professional_form_fees")
                .select("form_code, custom_fee_cents, is_offered")
                .eq("profile_id", row.id);
              const feeRows = (allFees as unknown as FormFeeRow[]) ?? [];
              const byCode = new Map(feeRows.map((f) => [f.form_code, f]));
              const codes = Array.from(
                new Set([
                  ...LOCKED_STRIPE_PRICES.map((p) => p.formCode).filter(
                    (c): c is string => typeof c === "string" && c !== ""
                  ),
                  ...feeRows.map((f) => f.form_code),
                ])
              ).sort();
              setEditFormFees(
                codes.map((code) => {
                  const r = byCode.get(code);
                  return {
                    form_code: code,
                    fee: r ? String(r.custom_fee_cents / 100) : "",
                    is_offered: r ? r.is_offered : false,
                    existed: !!r,
                  };
                })
              );
            } catch {
              // Editor stays empty; the owner can still use the
              // rest of the panel. Never invent a fee row.
            }
            setEDisplayName(sfRow?.display_name ?? "");
            setECompany(row.company_name ?? "");
            setEBio(row.bio ?? "");
            setELanguages(row.languages_spoken ?? []);
            setEYears(row.years_experience != null ? String(row.years_experience) : "");
            setEPhone(sfRow?.public_phone ?? "");
            setEEmail(sfRow?.public_email ?? "");
            setEWhatsapp(sfRow?.whatsapp_number ?? "");
            setEAddress(sfRow?.public_address_text ?? "");
            setEShowAddress(sfRow?.show_address ?? false);
            setEOfficeHours(sfRow?.office_hours ?? "");
            setEAmenities(
              Array.isArray(row.amenities)
                ? row.amenities.filter((a): a is string => typeof a === "string")
                : []
            );
            setEServiceArea(serviceAreaText(row.service_area) ?? "");
            setELawStudent(sfRow?.is_law_student ?? false);
            setESupervisor(
              sfRow?.supervising_attorney_name ?? ""
            );
          }
        }
      } catch {
        // Not signed in (or auth unavailable) — visitor view only.
      }

      // The 0013 view row IS the listing gate: present = listed.
      setStatus(listed ? "listed" : "pending");
    })();
  }, [slug]);

  const displayName =
    storefront?.display_name?.trim()
      ? storefront.display_name
      : profile?.role === "nonprofit"
        ? (profile?.company_name ?? account?.full_name ?? "Example Organization")
        : (account?.full_name ?? profile?.company_name ?? "Example Professional");

  // FREE LISTING (Dec 4, 2026, founder approved): name, role,
  // languages and service area (+ verified badge) ONLY. Every
  // other public block on this page — photo, company, bio, years,
  // amenities, office hours, platform plan, contact details,
  // intake, services, cart, add-ons, sections, reviews, quote and
  // booking forms — is hidden while isFreeListing is true, and the
  // server routes refuse the same actions. The owner edit UI is
  // unaffected (the owner must still be able to subscribe again).
  const isFreeListing = listingTier === "free";

  const publishedSections = sections.filter((s) => s.is_published);
  const visibleSections = previewMode ? sections : publishedSections;
  const reviewSections = visibleSections.filter((s) => s.section_type === "reviews");
  const otherSections = visibleSections.filter((s) => s.section_type !== "reviews");
  const selectedAddons = addons.filter((a) => coAddonIds.includes(a.id));
  const coAddonsTotal = selectedAddons.reduce((s, a) => s + a.price_cents, 0);
  // Price of one cart item's tier (locked). The bundle uses the
  // locked bundle prices; a single form uses its locked tier price
  // (flat forms one flat price). A quoted form has no price and
  // never enters the cart.
  // Professional pricing (Dec 4, 2026): this professional's OWN
  // price for a form, in cents — their custom_fee_cents when it
  // is set (> 0) on an offered, priced form. The founder's rows
  // carry the locked Basic price and are NEVER read as an own
  // price (her storefront always uses locked prices); a quoted
  // form's 0 placeholder is never a price either. The tier still
  // picks the SERVICE LEVEL; the own price is the AMOUNT charged
  // at any tier.
  const ownPriceCents = (formCode: string): number | null => {
    if (!profile || isFounderAccountId(profile.account_id)) return null;
    if (isQuotedForm(formCode)) return null;
    const row = formFees.find((f) => f.form_code === formCode);
    if (!row || row.custom_fee_cents <= 0) return null;
    return row.custom_fee_cents;
  };
  const cartItemTierCents = (item: CartItem): number | null => {
    if (!item.tier) return null;
    if (item.tier === "diy") return DIY_PER_FORM_CENTS;
    if (item.tier === "review") return REVIEW_PER_FORM_CENTS;
    if (item.tier === "human_review") return HUMAN_REVIEW_CENTS;
    if (item.kind === "bundle")
      return BUNDLE_TIER_CENTS[item.tier as "basic" | "standard" | "premium"];
    const own = ownPriceCents(item.form);
    if (own !== null) return own;
    return levelPriceCents(item.form, item.tier);
  };
  // One speed for the whole cart (chosen in step 2); the speed fee
  // is charged once per case (each cart item is its own case).
  const coSpeedFeeCents = coSpeed === "rush" ? 19900 : coSpeed === "express" ? 39900 : 0;
  // Payable cart items (basic/standard/premium with a locked price);
  // DIY / Review / Human Review are lead-only — never charged here,
  // never a case (they are paid from the case page after a case
  // exists).
  const cartPayable = cart.filter(
    (it) =>
      it.tier &&
      (it.tier === "basic" || it.tier === "standard" || it.tier === "premium") &&
      cartItemTierCents(it) != null
  );
  const cartLeadOnly = cart.filter(
    (it) => it.tier === "diy" || it.tier === "review" || it.tier === "human_review"
  );
  // Full prep total for one cart item (tier + speed, once per case).
  // TPS (I-821) carries a companion I-765 whose tier price joins
  // the same case; its speed fee is charged once for the case.
  const cartItemPrepCents = (item: CartItem): number | null => {
    const tier = cartItemTierCents(item);
    if (tier == null) return null;
    let total = tier + coSpeedFeeCents;
    if (
      item.form === "I-821" &&
      item.tier !== "diy" &&
      item.tier !== "review" &&
      item.tier !== "human_review"
    ) {
      if (!item.companionTier) return null;
      const comp = ownPriceCents("I-765") ?? levelPriceCents("I-765", item.companionTier);
      if (comp == null) return null;
      total += comp;
    }
    return total;
  };
  const coPayableTotal = cartPayable.reduce((s, it) => s + (cartItemPrepCents(it) ?? 0), 0);
  const coTotal = coPayableTotal + coAddonsTotal;
  // Instalment 1 for Pay in 3 — the only amount charged at checkout
  // on a Pay in 3 order. Instalments 2–3 are charged automatically
  // on their contract dates to the card the client pays with
  // (founder, Dec 9, 2026 — auto-charge wins everywhere).
  const coChargedNow =
    coPlan === "installments_3"
      ? (splitInvoices(coPayableTotal, "installments_3")[0]?.amountCents ?? coPayableTotal)
      : coPayableTotal;
  const cartHasTps = cartPayable.some((it) => it.form === "I-821");
  const cartHasAsylum = cart.some((it) => it.form === "I-589");
  // Professional pricing (Dec 4, 2026): the cart carries an
  // own-priced form — the checkout note below says so plainly
  // instead of claiming the locked tier price.
  const cartHasOwnPrice = cart.some(
    (it) => it.kind === "form" && ownPriceCents(it.form) !== null
  );
  const cartNeedsCompanion = cartPayable.some((it) => it.form === "I-821" && !it.companionTier);
  const cartAllTiersPicked = cart.length > 0 && cart.every((it) => it.tier !== null);

  /** Insert one row into this professional's Lead Sheet (preparer_leads).
   *  When referral is given, the row is recorded with
   *  referral_source = 'Referral' + the referrer (migration 0017). */
  const insertLead = async (lead: {
    fullName: string;
    email: string;
    phone: string;
    preferredLanguage: LanguageCode;
    serviceInterested: string;
    quotedFeeCents: number | null;
    paymentPlan: PaymentPlanType | null;
    notes: string;
    referral?: { code: string; referrerAccountId: string | null };
  }): Promise<{ ok: boolean; message: string }> => {
    const supabase = getSupabase();
    if (!supabase || !profile) {
      return {
        ok: false,
        message:
          "Not stored — Supabase is not connected, so this request was NOT sent. It is queued on this screen only. Please email the professional directly instead.",
      };
    }
    const insert: Record<string, unknown> = {
      preparer_id: profile.account_id,
      full_name: lead.fullName.trim(),
      email: lead.email.trim(),
      phone: lead.phone.trim() || null,
      preferred_language: lead.preferredLanguage,
      lead_source: `storefront /p/${slug}`,
      service_interested: lead.serviceInterested,
      quoted_fee_cents: lead.quotedFeeCents,
      pipeline_stage: "new_lead",
      notes: lead.notes,
    };
    if (lead.paymentPlan) insert.payment_plan_offered = lead.paymentPlan;
    if (lead.referral) {
      // Migration 0017 columns. If 0017 has not run yet the insert
      // fails with a column error and the message below says so.
      insert.referral_source = "Referral";
      insert.referral_code = lead.referral.code;
      if (lead.referral.referrerAccountId)
        insert.referrer_account_id = lead.referral.referrerAccountId;
    }
    const { error } = await supabase.from("preparer_leads").insert(insert);
    if (error) {
      return {
        ok: false,
        message: `Could NOT be stored: ${error.message}. Nothing was sent to the professional — please contact them directly (see Contact above). If this keeps happening, the storefront database update (migration 0015) may not have run yet.`,
      };
    }
    return { ok: true, message: "Recorded in this professional's Lead Sheet." };
  };

  const submitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteResult(null);
    if (!qName.trim() || !qEmail.trim() || !qMessage.trim() || !profile) return;
    setQuoteSending(true);
    const res = await insertLead({
      fullName: qName,
      email: qEmail,
      phone: qPhone,
      preferredLanguage: qLang,
      serviceInterested: "Quote request",
      quotedFeeCents: null,
      paymentPlan: null,
      notes: `Quote request from storefront /p/${slug} (${displayName}): ${qMessage.trim()}`,
      ...(referralCode
        ? { referral: { code: referralCode, referrerAccountId } }
        : {}),
    });
    setQuoteSending(false);
    setQuoteResult(
      res.ok
        ? "Quote request recorded in this professional's Lead Sheet. They will reply to your email. (A case is created only when they convert your request — nothing is filed yet.)"
        : res.message
    );
    if (res.ok) {
      setQName("");
      setQEmail("");
      setQPhone("");
      setQMessage("");
    }
  };

  // Booking requests go to ONE canonical place: POST /api/bookings,
  // stored in preparer_appointments (migrations 0012 + 0017) with the
  // Accept / Propose / Decline workflow in the professional's booking
  // queue. They do NOT go through insertLead / preparer_leads — that
  // table stays for enquiries, quotes and orders only. The page has
  // this profile's row, so preparerId = profile.account_id (no slug
  // lookup needed, and a present provider is never overridden).
  // On failure the honest error is shown and "Call request collected"
  // is NEVER claimed — nothing was stored then.
  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingResult(null);
    if (!bName.trim() || !bEmail.trim() || !profile) return;
    setBookingSending(true);
    try {
      const res = await fetch(apiUrl("/api/bookings"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preparerId: profile.account_id,
          requesterName: bName.trim(),
          requesterEmail: bEmail.trim(),
          requesterPhone: bPhone.trim() || null,
          mode: bType,
          lengthMinutes: bLength,
          timePreference: bTimePref,
          preferredTime: bWhen.trim() || null,
          language: bLang,
          timezone: bTz.trim() || "America/New_York",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const note =
          typeof data.note === "string" && data.note ? ` ${data.note}` : "";
        setBookingResult(
          `Call request collected: ${bName.trim()} — ${bType} consultation (${bLength} min${bLength === 30 ? ", $99" : ", free"}), time preference ${bTimePref}, preferred time "${bWhen.trim() || "not given"}" (${bTz}). The booking calendar is NOT connected, so no booking was made and no calendar event was created; the professional confirms the time with you directly.${note}`
        );
        setBName("");
        setBEmail("");
        setBPhone("");
        setBWhen("");
      } else {
        setBookingResult(
          (typeof data.error === "string" && data.error) ||
            "Call request was NOT stored. Nothing was collected — please try again or contact the professional directly (see Contact above)."
        );
      }
    } catch {
      setBookingResult(
        "Call request was NOT stored — the bookings service is not reachable. Nothing was collected."
      );
    }
    setBookingSending(false);
  };

  // A quoted form has no locked price: send the visitor to the quote
  // form (pre-filled with the form code) instead of checkout.
  const requestQuoteFor = (formCode: string) => {
    setQMessage(`Request a quote for ${formCode}.`);
    setQuoteResult(null);
    document.getElementById("quote-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // --- Cart (checkout v2) --------------------------------------------------
  // Add one service to the cart (per-card Order button, the
  // single-service dropdown, or the bundle card). A quoted form
  // never enters the cart — it goes to the quote form. Adding the
  // same service twice adds a second cart entry (two cases, two
  // charges) — the cart list shows each entry with a Remove button,
  // so a duplicate is always visible, never hidden.
  const addToCart = (item: CartItem) => {
    if (item.kind === "form" && isQuotedForm(item.form)) {
      requestQuoteFor(item.form);
      return;
    }
    setCart((prev) => [...prev, item]);
    setCoStep(1);
    setCoResult(null);
    setCheckoutOpen(true);
  };

  const startOrder = (formCode: string) => {
    // A quoted form never enters the cart/checkout.
    if (isQuotedForm(formCode)) {
      requestQuoteFor(formCode);
      return;
    }
    addToCart({ kind: "form", form: formCode, tier: null, companionTier: null });
  };

  const addBundleToCart = (tier: "basic" | "standard" | "premium") => {
    addToCart({ kind: "bundle", form: "BUNDLE", tier, companionTier: null });
  };

  const setCartItemTier = (index: number, tier: ServiceLevel | null) => {
    setCart((prev) => prev.map((it, i) => (i === index ? { ...it, tier } : it)));
  };

  const setCartItemCompanion = (index: number, tier: "basic" | "standard" | "premium" | null) => {
    setCart((prev) => prev.map((it, i) => (i === index ? { ...it, companionTier: tier } : it)));
  };

  const removeCartItem = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const cartMailingAddress =
    coStreet.trim() || coCity.trim() || coState.trim() || coZip.trim()
      ? {
          street: coStreet.trim(),
          city: coCity.trim(),
          state: coState.trim(),
          zip: coZip.trim(),
        }
      : null;

  const cartLabels = (): string =>
    cart
      .map((it) => {
        const name = it.kind === "bundle" ? "Family Adjustment Bundle" : it.form;
        const tier = it.tier ? LEVEL_LABEL[it.tier] : "tier not picked";
        const comp = it.form === "I-821" && it.companionTier ? ` + I-765 (${it.companionTier})` : "";
        return `${name} — ${tier}${comp}`;
      })
      .join("; ");

  // Step 5 — check whether the visitor is already signed in (so
  // the account step shows their account instead of the forms).
  // Runs when the checkout opens and when the client reaches step 5.
  const checkCoAccount = async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setCoAccountChecked(true);
      return;
    }
    try {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (session?.user?.email) {
        setCoAccountEmail(session.user.email);
        setCoAccountUserId(session.user.id);
        // Prefill the step-4 email field from the signed-in
        // account — only when the client has not typed one.
        setCoEmail((prev) => prev || session.user.email!);
      }
    } catch {
      // Not signed in — the create / sign-in forms show.
    }
    setCoAccountChecked(true);
  };

  // Step 5 — create an account at checkout (email + a password the
  // client chooses). The password goes straight to Supabase Auth
  // from the browser and is cleared from state immediately after —
  // it is never sent to our API, never stored, never logged. With
  // email confirmation on, signUp returns a user with no session
  // yet; the route still creates the accounts row from the Auth
  // user id, and the success page tells the client to confirm
  // their email first, then sign in with the password they chose.
  const createCoAccount = async () => {
    setCoAccountError(null);
    if (!coEmail.trim() || !coAccountPassword) {
      setCoAccountError("Enter your email and choose a password.");
      return;
    }
    if (coAccountPassword.length < 8) {
      setCoAccountError("Choose a password of at least 8 characters.");
      return;
    }
    if (coAccountPassword !== coAccountConfirm) {
      setCoAccountError("The two passwords do not match.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setCoAccountError("Sign-in is not connected right now — try again, or record your order without paying and the office will send a payment link.");
      return;
    }
    setCoAccountBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: coEmail.trim(),
        password: coAccountPassword,
      });
      if (error || !data.user) {
        setCoAccountError(error?.message ?? "Your account could not be created — try signing in instead, or record your order without paying.");
        return;
      }
      setCoAccountUserId(data.user.id);
      setCoAccountEmail(data.user.email ?? coEmail.trim());
      setCoAccountPassword("");
      setCoAccountConfirm("");
    } finally {
      setCoAccountBusy(false);
    }
  };

  // Step 5 — sign in to an existing account. The password goes
  // straight to Supabase Auth from the browser and is cleared
  // from state immediately after.
  const signInCoAccount = async () => {
    setCoAccountError(null);
    if (!coEmail.trim() || !coAccountPassword) {
      setCoAccountError("Enter your email and password.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setCoAccountError("Sign-in is not connected right now — try again, or record your order without paying and the office will send a payment link.");
      return;
    }
    setCoAccountBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: coEmail.trim(),
        password: coAccountPassword,
      });
      if (error || !data.user) {
        setCoAccountError(error?.message ?? "Sign-in failed — check your email and password, or use the forgot-password link on the sign-in page.");
        return;
      }
      setCoAccountUserId(data.user.id);
      setCoAccountEmail(data.user.email ?? coEmail.trim());
      setCoAccountPassword("");
      setCoAccountConfirm("");
    } finally {
      setCoAccountBusy(false);
    }
  };

  // When the checkout opens, check whether the visitor is
  // already signed in — step 5 shows their account, and step 4's
  // email is prefilled from it (checkCoAccount only fills an
  // empty email field). The create / sign-in handlers set the
  // account state directly, so this runs once per open.
  useEffect(() => {
    if (checkoutOpen) void checkCoAccount();
  }, [checkoutOpen]);

  // Step 6 — "Buy now — secure checkout": the whole cart goes to
  // POST /api/storefront-checkout, which creates the Lead Sheet
  // lead and ONE Stripe Checkout Session. The browser is sent to
  // Stripe; a case is created only on payment. If the cart has no
  // payable item (DIY / Review / Human Review only), the route
  // records the lead and returns no checkout URL — the order is
  // recorded, nothing is charged.
  const submitBuyNow = async () => {
    setCoPayError(null);
    if (cart.length === 0 || !coPlan || !coSpeed || !coMethod || !coName.trim() || !coEmail.trim() || !profile) return;
    if (!cartAllTiersPicked || cartNeedsCompanion) return;
    if (!coAccountEmail && !coAccountUserId) {
      setCoPayError("Create an account or sign in first (step 5) — the account must exist before payment so the payment is tied to it.");
      return;
    }
    setCoSending(true);
    try {
      const supabase = getSupabase();
      let accessToken: string | null = null;
      try {
        const { data } = (await supabase?.auth.getSession()) ?? { data: null };
        accessToken = data?.session?.access_token ?? null;
      } catch {
        accessToken = null;
      }
      const res = await fetch(apiUrl("/api/storefront-checkout"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: ["Bearer", accessToken].join(" ") } : {}),
        },
        body: JSON.stringify({
          providerSlug: slug,
          items: cart.map((it) => ({
            kind: it.kind,
            form: it.form,
            tier: it.tier,
            companionTier: it.companionTier,
          })),
          addons: selectedAddons.map((a) => ({ id: a.id, name: a.name, priceCents: a.price_cents })),
          speed: coSpeed,
          paymentPlan: coPlan,
          filingMethod: coMethod,
          clientName: coName.trim(),
          clientEmail: coEmail.trim(),
          clientPhone: coPhone.trim() || null,
          mailingAddress: cartMailingAddress,
          preferredLanguage: coLang,
          userDirection: "yes",
          spouseMedicalFlag: false,
          referralCode: referralCode || null,
          referrerAccountId: referrerAccountId || null,
          authUserId: accessToken ? null : coAccountUserId,
        }),
      });
      const body = (await res.json()) as { error?: string; checkoutUrl?: string | null; leadId?: string };
      if (!res.ok) {
        setCoPayError(body.error ?? "The checkout could not be started. Nothing was charged — try again, or record your order without paying and the office will send a payment link.");
        return;
      }
      if (!body.checkoutUrl) {
        // Lead-only cart: recorded, nothing to charge.
        setCoResult(
          `Order recorded in ${displayName}'s Lead Sheet — ${cartLabels()}. No payment was taken — these items are paid from your case page after a case exists, or the professional will confirm your order and send a payment link. USCIS/NVC government fees are separate.`
        );
        setCheckoutOpen(false);
        setCoStep(1);
        setCart([]);
        setCoAddonIds([]);
        return;
      }
      window.location.assign(body.checkoutUrl);
    } catch {
      setCoPayError("The checkout could not be started — check your connection and try again. Nothing was charged.");
    } finally {
      setCoSending(false);
    }
  };

  // Step 6 — "Record my order without paying yet": the cart is
  // recorded as a lead in the professional's Lead Sheet (today's
  // behaviour) and NO payment is taken. A case is created only
  // when the professional converts the lead.
  const recordOrderWithoutPaying = async () => {
    setCoResult(null);
    if (cart.length === 0 || !coPlan || !coName.trim() || !coEmail.trim() || !profile) return;
    // Belt and braces: a quoted form must never place an order here.
    if (cart.some((it) => it.kind === "form" && isQuotedForm(it.form))) {
      setCoResult("One of these services is priced by quote — please use the quote form below instead of checkout.");
      return;
    }
    setCoSending(true);
    const addonText =
      selectedAddons.length > 0
        ? ` Add-ons: ${selectedAddons.map((a) => `${a.name} (${formatCents(a.price_cents)})`).join(", ")}.`
        : " No add-ons.";
    const addressText = cartMailingAddress
      ? ` Mailing address: ${cartMailingAddress.street}, ${cartMailingAddress.city}, ${cartMailingAddress.state} ${cartMailingAddress.zip}.`
      : "";
    const res = await insertLead({
      fullName: coName,
      email: coEmail,
      phone: coPhone,
      preferredLanguage: coLang,
      serviceInterested: `Storefront order: ${cartLabels()}`,
      quotedFeeCents: coTotal,
      paymentPlan: coPlan,
      notes:
        `Order from storefront /p/${slug} (${displayName}). ${cartLabels()} ` +
        `(prep fee ${formatCents(coPayableTotal)}).${addonText}${addressText} ` +
        `Payment plan: ${PLAN_LABEL[coPlan]}. Speed: ${coSpeed || "not picked"}. Filing method: ${coMethod || "not picked"}. Total prep + add-ons: ${formatCents(coTotal)}. ` +
        `USCIS/NVC government fees are SEPARATE — confirm the current fee at uscis.gov/fees before you pay. ` +
        `Confirming here records the order only and takes no payment — the professional confirms the order and sends a payment link. ` +
        `A case is created only when the professional converts this lead.`,
      ...(referralCode
        ? { referral: { code: referralCode, referrerAccountId } }
        : {}),
    });
    setCoSending(false);
    if (res.ok) {
      setCoResult(
        `Order recorded in ${displayName}'s Lead Sheet — prep + add-ons ${formatCents(coTotal)} (${PLAN_LABEL[coPlan]}). No payment was taken — the professional will confirm your order and send a payment link. USCIS/NVC government fees are separate. A case is created only when the professional converts your order.`
      );
      setCheckoutOpen(false);
      setCoStep(1);
      setCart([]);
      setCoAddonIds([]);
    } else {
      setCoResult(res.message);
    }
  };

  // --- Owner edit-mode saves ------------------------------------------------
  const saveProfileEdits = async () => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    if (eLawStudent && !eSupervisor.trim()) {
      setEditMsg("Law Student — Supervised Only requires the supervising attorney's name.");
      return;
    }
    setEditSaving(true);
    const { error: pErr } = await supabase
      .from("professional_profiles")
      .update({
        display_name: eDisplayName.trim() || null,
        company_name: eCompany.trim() || null,
        bio: eBio.trim() || null,
        languages_spoken: eLanguages,
        years_experience: eYears.trim() === "" ? null : Math.max(0, parseInt(eYears, 10) || 0),
        public_phone: ePhone.trim() || null,
        public_email: eEmail.trim() || null,
        whatsapp_number: eWhatsapp.trim() || null,
        public_address_text: eAddress.trim() || null,
        show_address: eShowAddress,
        office_hours: eOfficeHours.trim() || null,
        // Amenities + service area (Dec 4, 2026, part A): both
        // columns exist since migration 0001. Amenities are the
        // four fixed options only; service area is saved as
        // { label } — the same shape serviceAreaText() reads.
        amenities: eAmenities.filter((a) =>
          (AMENITY_OPTIONS as readonly string[]).includes(a)
        ),
        service_area: eServiceArea.trim() ? { label: eServiceArea.trim() } : {},
        is_law_student: eLawStudent,
        supervising_attorney_name: eLawStudent ? eSupervisor.trim() : null,
      })
      .eq("id", profile.id);
    setEditSaving(false);
    if (pErr) {
      setEditMsg(`Profile could NOT be saved: ${pErr.message}. (If the storefront columns are missing, migration 0015 has not run yet.)`);
      return;
    }
    setEditMsg("Profile saved as a draft — it is NOT published until you press Publish below. Reload the page to see it as visitors do.");
  };

  const saveSections = async () => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    setEditSaving(true);
    const { error } = await supabase
      .from("storefront_sections")
      .upsert(
        editSections.map((s, i) => ({
          id: s.id,
          professional_id: profile.account_id,
          section_type: s.section_type,
          title: s.title,
          body: s.body,
          sort_order: i,
          is_published: s.is_published,
        })),
        { onConflict: "id" }
      );
    // Delete rows the owner removed in the editor.
    const kept = new Set(editSections.map((s) => s.id));
    const removed = sections.filter((s) => !kept.has(s.id));
    let delErr: string | null = null;
    for (const r of removed) {
      const { error: dErr } = await supabase.from("storefront_sections").delete().eq("id", r.id);
      if (dErr) delErr = dErr.message;
    }
    setEditSaving(false);
    if (error || delErr) {
      setEditMsg(`Sections could NOT be saved: ${error?.message ?? delErr}. (Migration 0015 may not have run yet.)`);
      return;
    }
    setSections(editSections.map((s, i) => ({ ...s, sort_order: i })));
    setEditMsg("Sections saved as a draft — unpublished sections stay hidden from visitors until you tick Published and save again.");
  };

  const saveAddons = async () => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    setEditSaving(true);
    const { error } = await supabase
      .from("professional_addons")
      .upsert(
        editAddons.map((a, i) => ({
          id: a.id,
          professional_id: profile.account_id,
          name: a.name,
          description: a.description,
          price_cents: a.price_cents,
          is_locked_price: a.is_locked_price,
          is_active: a.is_active,
          sort_order: i,
        })),
        { onConflict: "id" }
      );
    const kept = new Set(editAddons.map((a) => a.id));
    const removed = addons.filter((a) => !kept.has(a.id));
    let delErr: string | null = null;
    for (const r of removed) {
      const { error: dErr } = await supabase.from("professional_addons").delete().eq("id", r.id);
      if (dErr) delErr = dErr.message;
    }
    setEditSaving(false);
    if (error || delErr) {
      setEditMsg(`Add-ons could NOT be saved: ${error?.message ?? delErr}. (Migration 0015 may not have run yet.)`);
      return;
    }
    setAddons(editAddons.filter((a) => a.is_active).map((a, i) => ({ ...a, sort_order: i })));
    setEditMsg("Add-ons saved. Locked prices cannot be changed — only the professional's own custom add-ons carry a price they set.");
  };

  // Form-fee editor save (Dec 10, 2026). Writes ONLY this profile's
  // rows (profile_id = the signed-in owner's own profile; RLS
  // insert/update policies from migration 0003 enforce the same
  // server-side). Upsert on the (profile_id, form_code) unique
  // constraint — rows are never deleted; is_offered = false is how
  // a form comes off the storefront. A fee of 0 is the "request a
  // quote" placeholder and is never displayed as a price.
  const saveFormFees = async () => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    const rows = editFormFees
      .filter((e) => e.existed || e.fee.trim() !== "")
      .map((e) => ({
        profile_id: profile.id,
        form_code: e.form_code,
        custom_fee_cents: Math.max(0, Math.round((parseFloat(e.fee) || 0) * 100)),
        is_offered: e.is_offered,
      }));
    if (rows.length === 0) {
      setEditMsg("No form fees to save yet — type a fee for at least one form first.");
      return;
    }
    setEditSaving(true);
    const { error } = await supabase
      .from("professional_form_fees")
      .upsert(rows, { onConflict: "profile_id,form_code" });
    setEditSaving(false);
    if (error) {
      setEditMsg(`Form fees could NOT be saved: ${error.message}`);
      return;
    }
    setEditFormFees(
      editFormFees.map((e) =>
        rows.some((r) => r.form_code === e.form_code) ? { ...e, existed: true } : e
      )
    );
    setFormFees(
      rows
        .filter((r) => r.is_offered)
        .map((r) => ({
          form_code: r.form_code,
          custom_fee_cents: r.custom_fee_cents,
          is_offered: true,
        }))
    );
    setEditMsg("Form fees saved. Offered forms now show on your storefront with the fee you set; unticked forms stay hidden.");
  };

  const setPublished = async (publish: boolean) => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    const { error } = await supabase
      .from("professional_profiles")
      .update({ is_published: publish })
      .eq("id", profile.id);
    if (error) {
      setEditMsg(`Publish state could NOT be changed: ${error.message}`);
      return;
    }
    setProfile({ ...profile, is_published: publish });
    setEditMsg(
      publish
        ? "Published — visitors now see your saved storefront."
        : "Unpublished — visitors no longer see this storefront. Your saved draft is kept."
    );
  };

  const uploadPhoto = async (file: File) => {
    setEditMsg(null);
    const supabase = getSupabase();
    if (!supabase || !profile) return;
    const path = `storefront-photos/${profile.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { error: upErr } = await supabase.storage.from("vault").upload(path, file, { upsert: false });
    if (upErr) {
      setEditMsg(`Photo could NOT be uploaded: ${upErr.message}. The private 'vault' bucket (or its upload policy) may not be set up yet — no photo was saved.`);
      return;
    }
    const { error: updErr } = await supabase
      .from("professional_profiles")
      .update({ photo_storage_path: path })
      .eq("id", profile.id);
    if (updErr) {
      setEditMsg(`Photo uploaded to the vault but the profile could NOT be updated: ${updErr.message}. (Migration 0015 may not have run yet.)`);
      return;
    }
    setStorefront({ ...(storefront ?? {
      display_name: null, photo_storage_path: null, public_phone: null, public_email: null,
      whatsapp_number: null, public_address_text: null, show_address: false, office_hours: null,
      is_law_student: false, supervising_attorney_name: null,
    }), photo_storage_path: path });
    const { data: signed } = await supabase.storage.from("vault").createSignedUrl(path, 3600);
    if (signed?.signedUrl) setPhotoUrl(signed.signedUrl);
    setEditMsg("Photo saved to the private vault. Save your profile, then Publish, for visitors to see it.");
  };

  const whatsappDigits = storefront?.whatsapp_number?.replace(/[^0-9]/g, "") ?? "";
  const editedDate = profile?.updated_at
    ? new Date(profile.updated_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : null;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-slate-900">
      <p className="rounded bg-niptei-navy px-4 py-3 text-sm font-semibold text-white">
        <Link href="/" className="text-white underline">
          ← Immigration with NIPTEI
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-niptei-navy">
        Professional profile: <span className="font-mono">immigration.niptei.com/app/p/{slug}</span>
      </h1>

      {/* Language picker — whole storefront translates. */}
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded border border-slate-300 bg-white px-3 py-2 text-sm">
        <label htmlFor="storefront-lang" className="font-medium">Storefront language:</label>
        <select
          id="storefront-lang"
          value={lang}
          onChange={(e) => setLang(e.target.value as LanguageCode)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label} — {l.native}
            </option>
          ))}
        </select>
        <span className="text-slate-500">
          {lang === "en" ? "Showing this storefront in English." : `Showing this storefront in ${languageLabel(lang)}.`}
        </span>
      </div>

      {status === "loading" && (
        <p className="mt-4 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
          Looking up this profile…
        </p>
      )}

      {status === "not_configured" && (
        <div className="mt-4 space-y-4">
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
            Directory not live — Supabase is not connected in this build, so no real profile can
            be looked up. Below is a clearly-labelled EXAMPLE of what a verified storefront shows.
            No real person, no verified bar number.
          </p>
          <div className="rounded border border-slate-300 bg-white p-5">
            <p className="inline-block rounded bg-blue-100 px-2 py-0.5 text-xs font-bold text-niptei-navy">
              EXAMPLE ONLY — not a real person, not verified
            </p>
            <h2 className="mt-2 text-xl font-bold text-niptei-navy">Example Attorney</h2>
            <p className="mt-1 text-sm font-semibold">Licensed Immigration Attorney — Bar Verified</p>
            <p className="mt-1 text-sm text-slate-600">
              Verification status: <strong>EXAMPLE — not verified</strong>.
            </p>
            <p className="mt-2 text-sm">Languages: English, Se habla español (example).</p>
            <p className="mt-1 text-sm">Services / forms: I-130, I-485 (example).</p>
            <p className="mt-1 text-sm">Prep fees: DIY $25/form · Review $150/form · Basic $999 · Standard $1,799 · Premium $2,799 (locked).</p>
            <p className="mt-2 text-sm text-slate-600">
              USCIS / NVC government fees are always on a SEPARATE line, never combined with the
              prep fee (I-485 $1,440 locked; I-130 $675 TO BE CONFIRMED; $120 AOS + $325 IV; $235
              USCIS Immigrant Fee). Confirm at uscis.gov/fees.
            </p>
          </div>
          {/* Smart Guided Intake — shown here too so the calculator can be
              tried while the directory is not live. Confirming returns 501
              until Supabase is wired; nothing is created. */}
          <SmartIntakeCalculator providerSlug={slug} />
        </div>
      )}

      {status === "not_found" && (
        <div className="mt-4 rounded border border-slate-300 bg-white p-5">
          <h2 className="text-xl font-bold text-niptei-navy">No verified professional at this address</h2>
          <p className="mt-1 text-sm text-slate-600">
            Either the slug is wrong or the profile is not listed. Unverified profiles are NOT
            listed in the directory. {loadError ?? ""}
          </p>
          <p className="mt-2 text-sm">
            Need help? Email{" "}
            <a href="mailto:nipteiapp@gmail.com" className="text-niptei-blue underline">
              nipteiapp@gmail.com
            </a>{" "}
            or call{" "}
            <a href="tel:+17729716129" className="text-niptei-blue underline">
              (772) 971-6129
            </a>
            .
          </p>
        </div>
      )}

      {status === "pending" && profile && (
        <div className="mt-4 rounded border border-amber-300 bg-amber-50 p-5">
          <h2 className="text-xl font-bold text-niptei-navy">{displayName}</h2>
          <p className="mt-1 text-sm font-semibold">{roleBadge(profile, storefront)}</p>
          <p className="mt-2 rounded border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900">
            {t("pendingVerification", lang)} — this profile is not listed yet, so no booking is
            available. Directory listing and live client assignments unlock once verification is
            approved.
          </p>
          <p className="mt-2 text-sm text-slate-600">{t("bookingDisabled", lang)}</p>
        </div>
      )}

      {status === "listed" && profile && (
        <div className="mt-4 space-y-4">
          {/* Owner edit banner (slug-owner check). */}
          {isOwner && (
            <div className="rounded border border-blue-300 bg-blue-50 p-4">
              <p className="text-sm font-bold text-niptei-navy">
                This is your storefront{previewMode ? " — PREVIEW mode (visitors do not see unpublished sections or unsaved edits)." : "."}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(!editOpen)}
                  className="rounded bg-niptei-blue px-3 py-1.5 text-sm font-semibold text-white"
                >
                  {editOpen ? "Close editor" : "Edit my storefront"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(!previewMode)}
                  className="rounded border border-niptei-blue px-3 py-1.5 text-sm font-semibold text-niptei-navy"
                >
                  {previewMode ? "Exit preview" : "Preview before publishing"}
                </button>
                <button
                  type="button"
                  onClick={() => void setPublished(!profile.is_published)}
                  className="rounded border border-slate-400 bg-white px-3 py-1.5 text-sm font-semibold"
                >
                  {profile.is_published ? "Unpublish" : "Publish"}
                </button>
              </div>
              <p className="mt-2 text-xs text-niptei-navy">
                Nothing publishes without you saving it: edits stay a draft until you press Save,
                and visitors only see published sections on a published storefront.
              </p>
            </div>
          )}

          {/* Owner editor — only the slug owner ever sees this. */}
          {isOwner && editOpen && (
            <div className="space-y-4 rounded border border-blue-300 bg-white p-5">
              <h2 className="text-lg font-bold text-niptei-navy">Edit my storefront</h2>
              {storefrontTablesMissing && (
                <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                  Sections and add-ons cannot be saved yet — migration 0015 has not run on the
                  database. Profile fields below will also fail to save until then.
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium">Name shown on the storefront</span>
                  <input type="text" value={eDisplayName} onChange={(e) => setEDisplayName(e.target.value)} placeholder="Leave blank to use your account name" className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Company name (if applicable)</span>
                  <input type="text" value={eCompany} onChange={(e) => setECompany(e.target.value)} className={inputCls} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium">Bio / about (leave blank and nothing shows — never invented)</span>
                  <textarea value={eBio} onChange={(e) => setEBio(e.target.value)} rows={3} className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Years of experience (only what you enter)</span>
                  <input type="number" min={0} value={eYears} onChange={(e) => setEYears(e.target.value)} placeholder="Leave blank if you prefer not to say" className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Office hours</span>
                  <input type="text" value={eOfficeHours} onChange={(e) => setEOfficeHours(e.target.value)} placeholder="e.g. Mon–Fri, 9am–5pm ET" className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Public phone</span>
                  <input type="tel" value={ePhone} onChange={(e) => setEPhone(e.target.value)} className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Public email</span>
                  <input type="email" value={eEmail} onChange={(e) => setEEmail(e.target.value)} className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">WhatsApp number</span>
                  <input type="tel" value={eWhatsapp} onChange={(e) => setEWhatsapp(e.target.value)} placeholder="e.g. +1 772 971 6129" className={inputCls} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Address to publish (optional)</span>
                  <input type="text" value={eAddress} onChange={(e) => setEAddress(e.target.value)} className={inputCls} />
                </label>
              </div>
              <label className="block rounded border border-red-300 bg-red-50 px-3 py-2 text-sm">
                <input type="checkbox" checked={eShowAddress} onChange={(e) => setEShowAddress(e.target.checked)} className="mr-2" />
                <strong>Show my address publicly.</strong> Warning: this address will be visible
                to anyone on the internet. Never tick this for a home address unless you mean it —
                your address is hidden by default.
              </label>
              <fieldset className="rounded border border-slate-300 p-3">
                <legend className="px-1 text-sm font-medium">Languages you speak</legend>
                <div className="flex flex-wrap gap-3">
                  {LANGUAGES.map((l) => (
                    <label key={l.code} className="text-sm">
                      <input
                        type="checkbox"
                        checked={eLanguages.includes(l.code)}
                        onChange={(e) =>
                          setELanguages(
                            e.target.checked
                              ? [...eLanguages, l.code]
                              : eLanguages.filter((c) => c !== l.code)
                          )
                        }
                        className="mr-1"
                      />
                      {l.label} ({l.native})
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="rounded border border-slate-300 p-3">
                <legend className="px-1 text-sm font-medium">What your office offers</legend>
                <div className="flex flex-wrap gap-3">
                  {AMENITY_OPTIONS.map((a) => (
                    <label key={a} className="text-sm">
                      <input
                        type="checkbox"
                        checked={eAmenities.includes(a)}
                        onChange={(e) =>
                          setEAmenities(
                            e.target.checked
                              ? [...eAmenities, a]
                              : eAmenities.filter((x) => x !== a)
                          )
                        }
                        className="mr-1"
                      />
                      {a}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  The free 15-minute call is a booking form only — never a
                  required step, and no calendar event is created unless you
                  accept a request with a date and time on a connected calendar.
                </p>
              </fieldset>
              <label className="block text-sm">
                <span className="font-medium">Service area (where you serve clients)</span>
                <input type="text" value={eServiceArea} onChange={(e) => setEServiceArea(e.target.value)} placeholder="e.g. Fort Pierce / Treasure Coast & South Florida, and nationwide — virtual" className={inputCls} />
              </label>
              {profile.role === "preparer" && (
                <fieldset className="rounded border border-slate-300 p-3">
                  <legend className="px-1 text-sm font-medium">Law student</legend>
                  <label className="block text-sm">
                    <input type="checkbox" checked={eLawStudent} onChange={(e) => setELawStudent(e.target.checked)} className="mr-2" />
                    I am a law student working under supervision — show the “Law Student — Supervised Only” badge.
                  </label>
                  {eLawStudent && (
                    <label className="mt-2 block text-sm">
                      <span className="font-medium">Supervising attorney&apos;s name *</span>
                      <input type="text" value={eSupervisor} onChange={(e) => setESupervisor(e.target.value)} className={inputCls} />
                    </label>
                  )}
                </fieldset>
              )}
              <label className="block text-sm">
                <span className="font-medium">Photo / logo (private vault upload — signed URL only, never public)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadPhoto(f);
                  }}
                  className="mt-1 block w-full text-sm"
                />
              </label>
              <button type="button" disabled={editSaving} onClick={() => void saveProfileEdits()} className="rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {editSaving ? "Saving…" : "Save profile (draft — not published yet)"}
              </button>

              {/* Sections editor */}
              <div>
                <h3 className="font-bold text-niptei-navy">Front-page sections</h3>
                <p className="text-sm text-slate-600">
                  Add, edit, and reorder sections. “What clients say” may hold ONLY real reviews
                  you have permission to show — never invented reviews or counts.
                </p>
                <div className="mt-2 space-y-2">
                  {editSections.map((s, i) => (
                    <div key={s.id} className="rounded border border-slate-300 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={s.section_type}
                          onChange={(e) =>
                            setEditSections(editSections.map((x) => (x.id === s.id ? { ...x, section_type: e.target.value as SectionType } : x)))
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-sm"
                        >
                          {SECTION_TYPES.map((st) => (
                            <option key={st} value={st}>{SECTION_TYPE_LABEL[st]}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={s.title}
                          onChange={(e) => setEditSections(editSections.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)))}
                          placeholder="Section title"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                        <label className="text-sm">
                          <input
                            type="checkbox"
                            checked={s.is_published}
                            onChange={(e) => setEditSections(editSections.map((x) => (x.id === s.id ? { ...x, is_published: e.target.checked } : x)))}
                            className="mr-1"
                          />
                          Published
                        </label>
                        <button type="button" disabled={i === 0} onClick={() => {
                          const next = [...editSections];
                          [next[i - 1], next[i]] = [next[i], next[i - 1]];
                          setEditSections(next);
                        }} className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40">↑</button>
                        <button type="button" disabled={i === editSections.length - 1} onClick={() => {
                          const next = [...editSections];
                          [next[i + 1], next[i]] = [next[i], next[i + 1]];
                          setEditSections(next);
                        }} className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40">↓</button>
                        <button type="button" onClick={() => setEditSections(editSections.filter((x) => x.id !== s.id))} className="rounded border border-red-300 px-2 py-1 text-xs text-red-700">Remove</button>
                      </div>
                      <textarea
                        value={s.body}
                        onChange={(e) => setEditSections(editSections.map((x) => (x.id === s.id ? { ...x, body: e.target.value } : x)))}
                        rows={3}
                        placeholder="Section text — write it in your own words."
                        className={inputCls}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 rounded border border-slate-300 p-3">
                  <p className="text-sm font-medium">Add a section</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <select value={newSectionType} onChange={(e) => setNewSectionType(e.target.value as SectionType)} className="rounded border border-slate-300 px-2 py-1 text-sm">
                      {SECTION_TYPES.map((st) => (
                        <option key={st} value={st}>{SECTION_TYPE_LABEL[st]}</option>
                      ))}
                    </select>
                    <input type="text" value={newSectionTitle} onChange={(e) => setNewSectionTitle(e.target.value)} placeholder="Title" className="rounded border border-slate-300 px-2 py-1 text-sm" />
                  </div>
                  <textarea value={newSectionBody} onChange={(e) => setNewSectionBody(e.target.value)} rows={2} placeholder="Section text" className={inputCls} />
                  <button
                    type="button"
                    disabled={!newSectionTitle.trim()}
                    onClick={() => {
                      setEditSections([
                        ...editSections,
                        {
                          id: crypto.randomUUID(),
                          professional_id: profile.account_id,
                          section_type: newSectionType,
                          title: newSectionTitle.trim(),
                          body: newSectionBody,
                          sort_order: editSections.length,
                          is_published: false,
                        },
                      ]);
                      setNewSectionTitle("");
                      setNewSectionBody("");
                    }}
                    className="mt-2 rounded bg-slate-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Add section (unpublished)
                  </button>
                </div>
                <button type="button" disabled={editSaving} onClick={() => void saveSections()} className="mt-2 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {editSaving ? "Saving…" : "Save sections"}
                </button>
              </div>

              {/* Form-fee editor (Dec 10, 2026) — the owner sets
                  which forms they offer and their own prep fee per
                  form. This writes professional_form_fees for THIS
                  profile only. Government (USCIS/NVC) fees are NOT
                  editable anywhere — they stay on their own line,
                  system-filled. */}
              <div>
                <h3 className="font-bold text-niptei-navy">Your services &amp; form fees</h3>
                <p className="text-sm text-slate-600">
                  Tick the forms you offer and set your prep fee for each one. Your fee is
                  shown on your service card. Leave the fee at 0 for a form clients must
                  request a quote for. USCIS / NVC government fees are never editable —
                  they are shown separately, filled in by the system.
                </p>
                <div className="mt-2 space-y-2">
                  {editFormFees.map((e) => {
                    const tpl = BUNDLE_TEMPLATES.find((b) => b.formCode === e.form_code);
                    return (
                      <div key={e.form_code} className="flex flex-wrap items-center gap-2 rounded border border-slate-300 p-3 text-sm">
                        <span className="min-w-40 font-medium">
                          {e.form_code}
                          {tpl ? ` — ${tpl.name}` : ""}
                        </span>
                        <label className="text-sm">
                          <input
                            type="checkbox"
                            checked={e.is_offered}
                            onChange={(ev) =>
                              setEditFormFees(
                                editFormFees.map((x) =>
                                  x.form_code === e.form_code ? { ...x, is_offered: ev.target.checked } : x
                                )
                              )
                            }
                            className="mr-1"
                          />
                          Offered on my storefront
                        </label>
                        <label className="text-sm">
                          My prep fee (USD){" "}
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={e.fee}
                            onChange={(ev) =>
                              setEditFormFees(
                                editFormFees.map((x) =>
                                  x.form_code === e.form_code ? { ...x, fee: ev.target.value } : x
                                )
                              )
                            }
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                        </label>
                      </div>
                    );
                  })}
                  {editFormFees.length === 0 && (
                    <p className="text-sm text-slate-500">
                      The form list could not be loaded — reload the page to try again. No
                      fees were changed.
                    </p>
                  )}
                </div>
                <button type="button" disabled={editSaving} onClick={() => void saveFormFees()} className="mt-2 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {editSaving ? "Saving…" : "Save form fees"}
                </button>
              </div>

              {/* Add-ons editor */}
              <div>
                <h3 className="font-bold text-niptei-navy">Additional services / add-ons</h3>
                <p className="text-sm text-slate-600">
                  Locked platform prices cannot be changed. Your own custom add-ons carry a price
                  you set, and are labelled on the storefront as your own service.
                </p>
                <div className="mt-2 space-y-2">
                  {editAddons.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-300 p-3 text-sm">
                      <span className="font-medium">{a.name}</span>
                      <span>{formatCents(a.price_cents)}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
                        {a.is_locked_price ? "Locked platform price" : "Your own service — price set by you"}
                      </span>
                      <label className="text-sm">
                        <input
                          type="checkbox"
                          checked={a.is_active}
                          onChange={(e) => setEditAddons(editAddons.map((x) => (x.id === a.id ? { ...x, is_active: e.target.checked } : x)))}
                          className="mr-1"
                        />
                        Show on storefront
                      </label>
                      <button type="button" onClick={() => setEditAddons(editAddons.filter((x) => x.id !== a.id))} className="rounded border border-red-300 px-2 py-1 text-xs text-red-700">Remove</button>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-slate-300 p-3 text-sm">
                  <span className="font-medium">Add a locked add-on:</span>
                  <select value={lockedAddonPick} onChange={(e) => setLockedAddonPick(e.target.value)} className="rounded border border-slate-300 px-2 py-1 text-sm">
                    {LOCKED_ADDONS.map((l) => (
                      <option key={l.name} value={l.name}>{l.name} — {formatCents(l.priceCents)}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={editAddons.some((a) => a.name === lockedAddonPick)}
                    onClick={() => {
                      const picked = LOCKED_ADDONS.find((l) => l.name === lockedAddonPick);
                      if (!picked) return;
                      setEditAddons([
                        ...editAddons,
                        {
                          id: crypto.randomUUID(),
                          professional_id: profile.account_id,
                          name: picked.name,
                          description: picked.blurb,
                          price_cents: picked.priceCents,
                          is_locked_price: true,
                          is_active: true,
                          sort_order: editAddons.length,
                        },
                      ]);
                    }}
                    className="rounded bg-slate-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Add locked add-on
                  </button>
                </div>
                <div className="mt-2 rounded border border-slate-300 p-3">
                  <p className="text-sm font-medium">Add your own custom add-on</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <input type="text" value={customAddonName} onChange={(e) => setCustomAddonName(e.target.value)} placeholder="Name" className="rounded border border-slate-300 px-2 py-1 text-sm" />
                    <input type="number" min={0} value={customAddonPrice} onChange={(e) => setCustomAddonPrice(e.target.value)} placeholder="Price in dollars" className="w-32 rounded border border-slate-300 px-2 py-1 text-sm" />
                    <input type="text" value={customAddonDesc} onChange={(e) => setCustomAddonDesc(e.target.value)} placeholder="Description" className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm" />
                    <button
                      type="button"
                      disabled={!customAddonName.trim() || customAddonPrice.trim() === ""}
                      onClick={() => {
                        setEditAddons([
                          ...editAddons,
                          {
                            id: crypto.randomUUID(),
                            professional_id: profile.account_id,
                            name: customAddonName.trim(),
                            description: customAddonDesc.trim(),
                            price_cents: Math.round(parseFloat(customAddonPrice) * 100) || 0,
                            is_locked_price: false,
                            is_active: true,
                            sort_order: editAddons.length,
                          },
                        ]);
                        setCustomAddonName("");
                        setCustomAddonPrice("");
                        setCustomAddonDesc("");
                      }}
                      className="rounded bg-slate-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Add my add-on
                    </button>
                  </div>
                </div>
                <button type="button" disabled={editSaving} onClick={() => void saveAddons()} className="mt-2 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {editSaving ? "Saving…" : "Save add-ons"}
                </button>
              </div>

              {editMsg && (
                <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {editMsg}
                </p>
              )}
            </div>
          )}

          {/* Profile card — a FREE LISTING shows name, role,
              languages and service area (+ verified badge) ONLY
              (Dec 4, 2026, founder approved). Photo, company, bio,
              years, amenities, office hours and platform plan are
              hidden while the listing is free. */}
          <div className="rounded border border-slate-300 border-t-4 border-t-niptei-gold bg-white p-5">
            <p className="inline-block rounded bg-niptei-navy px-2 py-0.5 text-xs font-bold text-white">
              ✓ {t("verified", lang)}
            </p>
            {!isFreeListing && photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt={`Photo of ${displayName}`} loading="lazy" width={128} height={128} className="mt-3 h-32 w-32 rounded-full object-cover" />
            ) : !isFreeListing ? (
              <p className="mt-3 text-sm text-slate-500">No photo provided.</p>
            ) : null}
            <h2 className="mt-2 text-xl font-bold text-niptei-navy">{displayName}</h2>
            {!isFreeListing && profile.company_name && <p className="text-sm text-slate-600">{profile.company_name}</p>}
            <p className="mt-1 text-sm font-semibold">{roleBadge(profile, storefront)}</p>
            {!isFreeListing && profile.role === "attorney" && (
              <p className="mt-1 text-sm text-slate-600">
                Bar state(s): {profile.bar_states.join(", ") || "—"} (bar number verified by admin —
                never shown as verified before approval).
              </p>
            )}
            {!isFreeListing && profile.role === "nonprofit" && (
              <p className="mt-1 text-sm text-slate-600">
                Accreditation:{" "}
                {profile.accreditation_level === "full_uscis_and_court"
                  ? "Full — USCIS and Court"
                  : "Partial — USCIS only"}{" "}
                (checked against the EOIR roster).
              </p>
            )}
            {!isFreeListing && storefront?.is_law_student && storefront.supervising_attorney_name && (
              <p className="mt-1 text-sm text-slate-600">
                Supervised by attorney {storefront.supervising_attorney_name}. A law student does
                not give legal advice and does not represent clients alone.
              </p>
            )}
            {!isFreeListing && profile.bio && <p className="mt-2 text-sm">{profile.bio}</p>}
            <p className="mt-2 text-sm">
              <strong>{t("languages", lang)}:</strong>{" "}
              {profile.languages_spoken.length > 0
                ? profile.languages_spoken
                    .map((c) => SPOKEN_LABEL[c as LanguageCode] ?? languageLabel(c))
                    .join(" · ")
                : "Not listed"}
            </p>
            {!isFreeListing && profile.years_experience != null && (
              <p className="mt-1 text-sm">
                Experience: {profile.years_experience} {profile.years_experience === 1 ? "year" : "years"}
              </p>
            )}
            {serviceAreaText(profile.service_area) && (
              <p className="mt-1 text-sm">Service area: {serviceAreaText(profile.service_area)}</p>
            )}
            {!isFreeListing && profile.amenities && profile.amenities.length > 0 && (
              <p className="mt-1 text-sm">
                What this office offers:{" "}
                {profile.amenities
                  .filter((a) => (AMENITY_OPTIONS as readonly string[]).includes(a))
                  .join(" · ")}
              </p>
            )}
            {!isFreeListing && storefront?.office_hours && (
              <p className="mt-1 text-sm">Office hours: {storefront.office_hours}</p>
            )}
            {!isFreeListing && (
              <p className="mt-1 text-sm">
                Platform plan: <strong>{PLAN_PRICE[profile.subscription_plan] ?? "—"}</strong>
              </p>
            )}
            {!isFreeListing && editedDate && (
              <p className="mt-2 text-xs text-slate-500">Edited {editedDate}.</p>
            )}
          </div>

          {/* Contact — a FREE LISTING shows no contact details
              (Dec 4, 2026, founder approved): the notice below
              replaces the phone / email / WhatsApp / address. */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("contact", lang)}</h2>
            {isFreeListing ? (
              <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {FREE_LISTING_NOTICE}
              </p>
            ) : (
              <>
                {storefront?.public_phone && (
                  <p className="mt-1 text-sm">
                    Phone:{" "}
                    <a href={`tel:${storefront.public_phone.replace(/[^0-9+]/g, "")}`} className="text-niptei-blue underline">
                      {storefront.public_phone}
                    </a>
                  </p>
                )}
                {storefront?.public_email && (
                  <p className="mt-1 text-sm">
                    Email:{" "}
                    <a href={`mailto:${storefront.public_email}`} className="text-niptei-blue underline">
                      {storefront.public_email}
                    </a>
                  </p>
                )}
                {whatsappDigits && (
                  <p className="mt-1 text-sm">
                    WhatsApp:{" "}
                    <a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer" className="text-niptei-blue underline">
                      Message on WhatsApp
                    </a>
                  </p>
                )}
                {storefront?.show_address && storefront.public_address_text && (
                  <p className="mt-1 text-sm">Address: {storefront.public_address_text}</p>
                )}
                {!storefront?.public_phone && !storefront?.public_email && !whatsappDigits && (
                  <p className="mt-1 text-sm text-slate-500">
                    No public contact details listed — use the quote form below and the professional
                    will reply by email.
                  </p>
                )}
              </>
            )}
          </div>

          {/* Free-listing notice (Dec 4, 2026, founder approved):
              shown in place of every interactive block below. */}
          {isFreeListing && (
            <div className="rounded border border-amber-300 bg-amber-50 p-5">
              <h2 className="text-lg font-bold text-amber-900">Free listing</h2>
              <p className="mt-1 text-sm text-amber-900">{FREE_LISTING_NOTICE}</p>
            </div>
          )}

          {/* Smart Guided Intake & Instant Fee Calculator — 4 questions,
              exact forms + gov fees (LOCKED / TO BE CONFIRMED), locked
              prep tiers, locked payment plans. Confirming posts to
              /api/confirm-intake-order, which creates the case + order +
              checklist in the real tables (501 until Supabase is wired).
              Hidden on a FREE LISTING (no new paying clients, no case
              acceptance) — the whole intake + services + cart + add-ons
              + sections + reviews + amenities block below is wrapped
              in the same condition. */}
          {!isFreeListing && (
            <>
              <SmartIntakeCalculator providerSlug={slug} providerName={displayName} />

          {/* Shared service-options explanation (Dec 10, 2026 redesign):
              the same simple options language as the main site, shown on
              every professional storefront. Presentation only — checkout
              behaviour and this professional's own service prices are
              unchanged. Platform add-on prices are the locked ones. */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">Your options on every service</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>
                <strong>Do it yourself (DIY) — $25 per form ($99 for a DIY bundle).</strong> We
                give you the checklist and the filing guide. If USCIS sends you an RFE, answering
                it is NOT included in self-service.
              </li>
              <li>
                <strong>Basic</strong> — we give you the document list; you gather and mail it.{" "}
                <strong>Standard</strong> — we complete the form for you. <strong>Premium</strong>{" "}
                — we handle everything, including an RFE.
              </li>
              <li>
                <strong>Review — $150 per form · Review Bundle $499</strong>{" "}
                — a human check of your finished packet before you mail it.
              </li>
              <li>
                <strong>Attorney / DOJ</strong> — a licensed attorney or DOJ-accredited
                representative can take your case instead; only they give legal advice or sign a
                Form G-28.
              </li>
              <li>
                <strong>Pay in Full or Pay in 3</strong> — Pay in 3: first payment now, the other
                two on days you choose, charged automatically. Government fees are always
                separate.
              </li>
            </ul>
          </div>

          {/* Services + ordering */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("services", lang)}</h2>
            <p className="mt-1 text-sm text-slate-600">
              Preparation fees are separate from USCIS / NVC government fees, which are always on
              their own line and never combined with the prep fee. Confirm USCIS fees at{" "}
              <a href={USCIS_FEES_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-niptei-blue underline">
                uscis.gov/fees
              </a>
              .
            </p>
            <p className="mt-2 text-sm font-semibold text-niptei-navy">
              Know the service you want? Order below — no call needed. Not sure yet?{" "}
              <a href="#free-call" className="underline">Book a free 15-minute call</a> below.
            </p>
            {/* Family bundle offer — the ONLY bundle with a locked
                combined price (Basic $999 / Standard $1,799 /
                Premium $2,799). Other bundles have no locked combined
                price — they are ordered form by form below, and the
                combined bundle price is not set (needs founder
                decision). */}
            <div className="mt-3 rounded border border-niptei-blue bg-blue-50 p-3">
              <p className="font-bold text-niptei-navy">
                Family Adjustment Bundle — I-130, I-130A, I-485, I-864, I-765, I-131, I-693
              </p>
              <p className="mt-1 text-sm text-slate-700">
                One bundle, one price, one case. Basic $999 (you save $528) · Standard $1,799
                (you save $649) · Premium $2,799 (you save $451) — versus $1,527 / $2,448 /
                $3,250 form by form.
              </p>
              <p className="mt-1 text-sm text-slate-700">
                {TIER_SHORT.basic} — {TIER_MEANING.basic}{" "}
                {TIER_SHORT.standard} — {TIER_MEANING.standard}{" "}
                {TIER_SHORT.premium} — {TIER_MEANING.premium}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["basic", "standard", "premium"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => addBundleToCart(tier)}
                    className="rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white"
                  >
                    Add {tier === "basic" ? "Basic" : tier === "standard" ? "Standard" : "Premium"} — {formatCents(BUNDLE_TIER_CENTS[tier])} to cart
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Other bundles (consular, K-1, TPS, humanitarian, and the rest) have no locked
                combined price yet — order their forms one by one below. Combined bundle price
                not set — needs founder decision.
              </p>
            </div>
            <div className="mt-3 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
              <p className="font-semibold">
                If your form must be mailed (paper filing), here&apos;s what each tier means:
              </p>
              <p className="mt-1">You sign the form online once your preparer completes it.</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>{PAPER_TIER_MEANING.basic}</li>
                <li>{PAPER_TIER_MEANING.standard}</li>
                <li>{PAPER_TIER_MEANING.premium}</li>
              </ul>
            </div>
            {formFees.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">
                No services listed yet — ask for a quote below and the professional will price
                your case.
              </p>
            )}
            <div className="mt-3 space-y-3">
              {formFees.map((f) => {
                const tpl = BUNDLE_TEMPLATES.find((b) => b.formCode === f.form_code);
                // Quoted forms carry custom_fee_cents = 0 as a placeholder
                // that must never be displayed — the card shows
                // "Request a quote" instead of any fee or tier price.
                const quoted = isQuotedForm(f.form_code);
                return (
                  <div key={f.form_code} className="rounded border border-slate-200 p-3">
                    <p className="font-bold text-niptei-navy">
                      {f.form_code}
                      {tpl ? ` — ${tpl.name}` : ""}
                    </p>
                    {quoted ? (
                      <p className="mt-1 text-sm font-semibold text-niptei-navy">
                        {t("requestQuote", lang)}
                      </p>
                    ) : f.custom_fee_cents > 0 ? (
                      <p className="mt-1 text-sm text-slate-600">
                        This professional&apos;s listed prep fee: {formatCents(f.custom_fee_cents)}.
                      </p>
                    ) : null}
                    {quoted ? null : (() => {
                      // Professional pricing (Dec 4, 2026): when
                      // this professional set their own price for
                      // the form, the card shows THEIR price as
                      // the charge — the same amount at every tier
                      // (the tier chooses the service level, not
                      // the price) — and never the locked tier
                      // prices as the charge. Otherwise the locked
                      // tier prices stand, as before.
                      const own = ownPriceCents(f.form_code);
                      const diyLine = `DIY ${formatCents(DIY_PER_FORM_CENTS)}/form · Review ${formatCents(REVIEW_PER_FORM_CENTS)}/form`;
                      if (own !== null) {
                        return (
                          <p className="mt-1 text-sm">
                            Tiers: {diyLine} · This professional&apos;s price {formatCents(own)} at any tier — the tier chooses the service level, not the price.
                          </p>
                        );
                      }
                      const basic = levelPriceCents(f.form_code, "basic");
                      const standard = levelPriceCents(f.form_code, "standard");
                      const premium = levelPriceCents(f.form_code, "premium");
                      if (basic == null && standard == null && premium == null) return null;
                      if (basic != null && basic === standard && basic === premium) {
                        return (
                          <p className="mt-1 text-sm">
                            Tiers (locked): {diyLine} · Flat {formatCents(basic)}.
                          </p>
                        );
                      }
                      return (
                        <p className="mt-1 text-sm">
                          Tiers (locked): {diyLine}
                          {basic != null ? ` · Basic ${formatCents(basic)}` : ""}
                          {standard != null ? ` · Standard ${formatCents(standard)}` : ""}
                          {premium != null ? ` · Premium ${formatCents(premium)}` : ""}.
                        </p>
                      );
                    })()}
                    <p className="mt-1 text-sm text-slate-600">{govFeeNoteFor(f.form_code)}</p>
                    {quoted ? (
                      <button
                        type="button"
                        onClick={() => requestQuoteFor(f.form_code)}
                        className="mt-2 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white"
                      >
                        {t("requestQuote", lang)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startOrder(f.form_code)}
                        className="mt-2 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white"
                      >
                        {t("orderThisService", lang)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {coResult && (
              <p className="mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
                {coResult}
              </p>
            )}
          </div>

          {/* 6-step cart checkout (v2) */}
          {checkoutOpen && (
            <div className="rounded border border-blue-300 bg-white p-5">
              <h2 className="text-lg font-bold text-niptei-navy">
                {t("checkout", lang)} — Step {coStep} of 6
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {coStep === 1 && "Choose the services — add as many as you need, then pick a tier for each. Nothing is pre-selected."}
                {coStep === 2 && "Choose how to pay — Pay in Full or Pay in 3 — and how fast you need the packet prepared. Nothing is pre-selected."}
                {coStep === 3 && "Choose how you want to file — online or on paper."}
                {coStep === 4 && "Your details, mailing address, and any add-ons — plus your direction to prepare the forms."}
                {coStep === 5 && "Create an account or sign in — the account must exist before payment, so the payment is tied to it."}
                {coStep === 6 && "Check everything, then pay with secure Stripe checkout — or record your order without paying."}
              </p>

              {coStep === 1 && (
                <div className="mt-3 space-y-3">
                  {/* Single-service dropdown — pick one offered service
                      and add it to the cart (in addition to the per-card
                      Order buttons). Quoted forms never enter checkout. */}
                  <label className="block text-sm">
                    <span className="font-medium">Add a service to your cart</span>
                    <select
                      value=""
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!v) return;
                        if (v === "BUNDLE") {
                          addToCart({ kind: "bundle", form: "BUNDLE", tier: null, companionTier: null });
                        } else {
                          startOrder(v);
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="">Choose a service…</option>
                      <option value="BUNDLE">Family Adjustment Bundle — Basic $999 / Standard $1,799 / Premium $2,799</option>
                      {formFees
                        .filter((f) => !isQuotedForm(f.form_code))
                        .map((f) => (
                          <option key={f.form_code} value={f.form_code}>
                            {f.form_code}
                            {BUNDLE_TEMPLATES.find((b) => b.formCode === f.form_code)
                              ? ` — ${BUNDLE_TEMPLATES.find((b) => b.formCode === f.form_code)?.name}`
                              : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  {cart.length === 0 && (
                    <p className="text-sm text-slate-500">
                      Your cart is empty — pick a service above, or use the Order button on a
                      service card. Quoted services are priced by quote, not here.
                    </p>
                  )}
                  {cart.map((it, index) => {
                    const name = it.kind === "bundle" ? "Family Adjustment Bundle" : it.form;
                    const bundleForms = it.kind === "bundle" ? "I-130, I-130A, I-485, I-864, I-765, I-131, I-693" : null;
                    return (
                      <div key={index} className="rounded border border-slate-300 px-3 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900">{name}</p>
                          <button
                            type="button"
                            onClick={() => removeCartItem(index)}
                            className="text-xs font-semibold text-red-700 underline"
                          >
                            Remove
                          </button>
                        </div>
                        {bundleForms && (
                          <p className="mt-1 text-xs text-slate-500">{bundleForms}</p>
                        )}
                        <div className="mt-2 space-y-1">
                          {LEVELS.map((lv) => {
                            const price = cartItemTierCents({ ...it, tier: lv });
                            const isOwn =
                              it.kind === "form" &&
                              (lv === "basic" || lv === "standard" || lv === "premium") &&
                              ownPriceCents(it.form) !== null;
                            return (
                              <label key={lv} className="block rounded border border-slate-200 px-2 py-1 text-sm">
                                <input
                                  type="radio"
                                  name={`co-tier-${index}`}
                                  checked={it.tier === lv}
                                  onChange={() => setCartItemTier(index, lv)}
                                  className="mr-2"
                                />
                                {LEVEL_LABEL[lv]}
                                {price != null && (
                                  <span className="text-slate-500">
                                    {" "}— {formatCents(price)}
                                    {isOwn ? " (this professional's price)" : ""}
                                  </span>
                                )}
                                {(lv === "basic" || lv === "standard" || lv === "premium") && (
                                  <span className="mt-0.5 block text-xs text-slate-600">
                                    {TIER_SHORT[lv as TierKey]} — {TIER_MEANING[lv as TierKey]}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                        {it.form === "I-821" && it.tier && it.tier !== "diy" && it.tier !== "review" && it.tier !== "human_review" && (
                          <div className="mt-2">
                            <p className="text-sm font-medium">
                              TPS also includes a work permit (Form I-765) — choose its tier too:
                            </p>
                            <div className="mt-1 flex flex-wrap gap-2">
                              {(["basic", "standard", "premium"] as const).map((ct) => (
                                <button
                                  key={ct}
                                  type="button"
                                  onClick={() => setCartItemCompanion(index, ct)}
                                  className={`rounded border px-3 py-1 text-sm font-semibold ${
                                    it.companionTier === ct
                                      ? "border-slate-900 bg-slate-900 text-white"
                                      : "border-slate-300 bg-white text-slate-800"
                                  }`}
                                >
                                  {ct === "basic" ? "Basic" : ct === "standard" ? "Standard" : "Premium"}
                                  {" — "}
                                  {formatCents(ownPriceCents("I-765") ?? levelPriceCents("I-765", ct) ?? 0)}
                                  {ownPriceCents("I-765") !== null ? " (this professional's price)" : ""}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <p className="text-xs text-slate-500">
                    DIY $25/form and Review $150/form are paid from your case
                    page after a case exists — they are recorded here as a request, never charged
                    at checkout. Basic / Standard / Premium use{" "}
                    {cartHasOwnPrice
                      ? "this professional's price where they set one, otherwise the locked tier price."
                      : "the locked tier price."}{" "}
                    Premium is our best option — your preparer handles everything, including submitting the
                    application for you.
                  </p>
                  <p className="text-xs text-slate-500">{COMPLETENESS_PROMISE}</p>
                </div>
              )}

              {coStep === 2 && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-medium">How do you want to pay the service fee?</p>
                  <p className="text-xs text-slate-500">
                    Every choice covers <strong>our service fee only</strong>. USCIS government
                    fees are separate, are paid to USCIS at filing, and are never part of any
                    payment plan.
                  </p>
                  {([
                    { id: "full_upfront" as const, label: "Pay in Full", note: "One payment now, no extra fee." },
                    { id: "installments_3" as const, label: "Pay in 3", note: "No extra fee. Work starts on your first payment." },
                  ]).map((o) => {
                    const pay3BlockedByCount = o.id === "installments_3" && cartPayable.length > 1;
                    const pay3BlockedByTps = o.id === "installments_3" && cartHasTps;
                    const disabled = pay3BlockedByCount || pay3BlockedByTps;
                    const split = coPayableTotal > 0 ? splitInvoices(coPayableTotal, o.id === "installments_3" ? "installments_3" : "full_upfront") : [];
                    return (
                      <label
                        key={o.id}
                        className={`block rounded border border-slate-300 px-3 py-2 text-sm ${disabled ? "text-slate-400" : ""}`}
                      >
                        <input
                          type="radio"
                          name="co-plan"
                          checked={coPlan === o.id}
                          disabled={disabled}
                          onChange={() => setCoPlan(o.id)}
                          className="mr-2"
                        />
                        <strong>{o.label}</strong> — {o.note}
                        {coPayableTotal > 0 && !disabled && (
                          <span className="text-slate-500">
                            {" "}
                            — {o.id === "installments_3"
                              ? `Instalment 1 ${formatCents(split[0]?.amountCents ?? 0)} now; instalments 2–3 will be charged automatically on their contract dates to the card you pay with`
                              : `${formatCents(coPayableTotal)} now`}
                          </span>
                        )}
                        {pay3BlockedByCount && (
                          <span className="block text-xs"> (Pay in 3 applies to one service at a time — this cart has more than one service to pay for. Choose Pay in Full, or pay for one service at a time.)</span>
                        )}
                        {pay3BlockedByTps && (
                          <span className="block text-xs"> (Pay in 3 is not available when TPS (I-821) is in the cart — the work permit is a second service in the same case. Choose Pay in Full.)</span>
                        )}
                      </label>
                    );
                  })}
                  {coPlan === "installments_3" && (
                    <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                      Missed-payment rule — read this before you pay: If you miss a payment, 50%
                      is added to the total amount. For example, a $999 service becomes $1,498.50.
                    </p>
                  )}
                  <p className="mt-3 text-sm font-medium">How fast do you need the packet prepared?</p>
                  <p className="text-xs text-slate-500">
                    Packet preparation time — NOT USCIS processing time.
                  </p>
                  {([
                    { id: "standard" as SpeedId, label: "Standard — 15 to 30 days", note: "$0 extra, included." },
                    { id: "rush" as SpeedId, label: "Rush — 7 days", note: "+$199 per case." },
                    { id: "express" as SpeedId, label: "24-Hour Express — 24 hours", note: "+$399 per case." },
                  ]).map((o) => (
                    <label key={o.id} className="block rounded border border-slate-300 px-3 py-2 text-sm">
                      <input
                        type="radio"
                        name="co-speed"
                        checked={coSpeed === o.id}
                        onChange={() => setCoSpeed(o.id)}
                        className="mr-2"
                      />
                      <strong>{o.label}</strong> — {o.note}
                    </label>
                  ))}
                </div>
              )}

              {coStep === 3 && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-medium">How do you want to file?</p>
                  {([
                    { id: "online" as const, label: "Online", note: "Filed on USCIS online, where the form allows it." },
                    { id: "paper" as const, label: "Paper", note: "Mailed to USCIS — the preparer handles the mailing as part of the service (see the tier meanings below)." },
                  ]).map((o) => (
                    <label key={o.id} className="block rounded border border-slate-300 px-3 py-2 text-sm">
                      <input
                        type="radio"
                        name="co-method"
                        checked={coMethod === o.id}
                        onChange={() => setCoMethod(o.id)}
                        className="mr-2"
                      />
                      <strong>{o.label}</strong> — {o.note}
                    </label>
                  ))}
                  {coMethod === "paper" && (
                    <div className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
                      <p className="font-semibold">
                        If your form must be mailed (paper filing), here&apos;s what each tier means:
                      </p>
                      <p className="mt-1">
                        You sign the form online once your preparer completes it.
                      </p>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        <li>{PAPER_TIER_MEANING.basic}</li>
                        <li>{PAPER_TIER_MEANING.standard}</li>
                        <li>{PAPER_TIER_MEANING.premium}</li>
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {coStep === 4 && (
                <div className="mt-3 space-y-3">
                  <label className="block text-sm">
                    <span className="font-medium">{t("preferredLanguage", lang)} *</span>
                    <select value={coLang} onChange={(e) => setCoLang(e.target.value as LanguageCode)} className={inputCls}>
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>{l.label} — {l.native}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">Your full name *</span>
                    <input type="text" required value={coName} onChange={(e) => setCoName(e.target.value)} className={inputCls} />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">Your email *</span>
                    <input type="email" required value={coEmail} onChange={(e) => setCoEmail(e.target.value)} className={inputCls} />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">Your phone</span>
                    <input type="tel" value={coPhone} onChange={(e) => setCoPhone(e.target.value)} className={inputCls} />
                  </label>
                  <fieldset className="rounded border border-slate-300 p-3">
                    <legend className="px-1 text-sm font-medium">Mailing address</legend>
                    <p className="text-xs text-slate-500">
                      Optional, but helpful — the preparer uses it for your case record.
                    </p>
                    <label className="mt-2 block text-sm">
                      <span className="font-medium">Street</span>
                      <input type="text" value={coStreet} onChange={(e) => setCoStreet(e.target.value)} className={inputCls} />
                    </label>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="block text-sm">
                        <span className="font-medium">City</span>
                        <input type="text" value={coCity} onChange={(e) => setCoCity(e.target.value)} className={inputCls} />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium">State</span>
                        <input type="text" value={coState} onChange={(e) => setCoState(e.target.value)} className={inputCls} />
                      </label>
                    </div>
                    <label className="mt-2 block text-sm">
                      <span className="font-medium">ZIP</span>
                      <input type="text" value={coZip} onChange={(e) => setCoZip(e.target.value)} className={inputCls} />
                    </label>
                  </fieldset>
                  {addons.length > 0 && (
                    <fieldset className="rounded border border-slate-300 p-3">
                      <legend className="px-1 text-sm font-medium">{t("addons", lang)}</legend>
                      {addons.map((a) => (
                        <label key={a.id} className="mt-1 block text-sm">
                          <input
                            type="checkbox"
                            checked={coAddonIds.includes(a.id)}
                            onChange={(e) =>
                              setCoAddonIds(
                                e.target.checked
                                  ? [...coAddonIds, a.id]
                                  : coAddonIds.filter((id) => id !== a.id)
                              )
                            }
                            className="mr-2"
                          />
                          {a.name} — {formatCents(a.price_cents)}
                          <span className="text-slate-500">
                            {" "}
                            ({a.is_locked_price ? "Locked platform price" : "This professional's own service"})
                          </span>
                        </label>
                      ))}
                      <p className="mt-1 text-xs text-slate-500">
                        Add-ons are billed separately by the professional — they are not in this
                        Stripe payment.
                      </p>
                    </fieldset>
                  )}
                  <label className="flex cursor-pointer items-start gap-2 rounded border border-slate-300 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={coUserDirection}
                      onChange={(e) => setCoUserDirection(e.target.checked)}
                      className="mt-0.5 h-5 w-5 flex-none"
                    />
                    <span>
                      I am asking {displayName} to prepare these forms for me. I understand{" "}
                      {displayName} is not a law firm, does not give legal advice, and cannot
                      guarantee approval. *
                    </span>
                  </label>
                </div>
              )}

              {coStep === 5 && (
                <div className="mt-3 space-y-3">
                  {!coAccountChecked ? (
                    <p className="text-sm text-slate-600">Checking your sign-in…</p>
                  ) : coAccountEmail ? (
                    <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                      <p>
                        <strong>Signed in as {coAccountEmail}</strong> — your payment will be
                        tied to this account, and your cases will appear on its dashboard.
                      </p>
                      <p className="mt-1">
                        Not your account? Sign out from your account page and come back.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setCoAccountMode("create"); setCoAccountError(null); }}
                          className={`rounded px-3 py-2 text-sm font-semibold ${coAccountMode === "create" ? "bg-slate-900 text-white" : "border border-slate-400"}`}
                        >
                          Create an account
                        </button>
                        <button
                          type="button"
                          onClick={() => { setCoAccountMode("signin"); setCoAccountError(null); }}
                          className={`rounded px-3 py-2 text-sm font-semibold ${coAccountMode === "signin" ? "bg-slate-900 text-white" : "border border-slate-400"}`}
                        >
                          Sign in
                        </button>
                      </div>
                      {coAccountMode === "create" ? (
                        <div className="space-y-3">
                          <p className="text-sm text-slate-600">
                            Create your account with the email above and a password you choose.
                            The password is yours — we never see it or store it. You will use it
                            to sign in to your dashboard after payment.
                          </p>
                          <label className="block text-sm">
                            <span className="font-medium">Choose a password *</span>
                            <input type="password" value={coAccountPassword} onChange={(e) => setCoAccountPassword(e.target.value)} className={inputCls} autoComplete="new-password" />
                          </label>
                          <label className="block text-sm">
                            <span className="font-medium">Repeat the password *</span>
                            <input type="password" value={coAccountConfirm} onChange={(e) => setCoAccountConfirm(e.target.value)} className={inputCls} autoComplete="new-password" />
                          </label>
                          <button
                            type="button"
                            disabled={coAccountBusy}
                            onClick={() => void createCoAccount()}
                            className="rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {coAccountBusy ? "Creating your account…" : "Create my account"}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-sm text-slate-600">
                            Sign in to your existing account — your payment will be tied to it.
                          </p>
                          <label className="block text-sm">
                            <span className="font-medium">Password *</span>
                            <input type="password" value={coAccountPassword} onChange={(e) => setCoAccountPassword(e.target.value)} className={inputCls} autoComplete="current-password" />
                          </label>
                          <button
                            type="button"
                            disabled={coAccountBusy}
                            onClick={() => void signInCoAccount()}
                            className="rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {coAccountBusy ? "Signing in…" : "Sign in"}
                          </button>
                          <p className="text-xs text-slate-500">
                            Forgot your password? Use the forgot-password link on the{" "}
                            <a href={appPath("/login")} className="font-semibold underline">sign-in page</a>.
                          </p>
                        </div>
                      )}
                      {coAccountError && (
                        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
                          {coAccountError}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              {coStep === 6 && (
                <div className="mt-3 space-y-2 text-sm">
                  <p className="font-semibold">Your order</p>
                  <ul className="list-disc space-y-1 pl-5">
                    {cart.map((it, index) => {
                      const name = it.kind === "bundle" ? "Family Adjustment Bundle" : it.form;
                      const prep = cartItemPrepCents(it);
                      const tierLabel = it.tier ? LEVEL_LABEL[it.tier] : "tier not picked";
                      return (
                        <li key={index}>
                          {name} — {tierLabel}
                          {it.form === "I-821" && it.companionTier ? ` + I-765 (${it.companionTier})` : ""}
                          {prep != null ? ` — ${formatCents(prep)}` : " — price to be confirmed"}
                          <span className="block text-xs text-slate-500">{govFeeNoteFor(it.form === "BUNDLE" ? "I-485" : it.form)}</span>
                        </li>
                      );
                    })}
                  </ul>
                  {cartLeadOnly.length > 0 && (
                    <p className="text-slate-600">
                      Lead-only (not charged at checkout — paid from your case page after a case
                      exists):{" "}
                      {cartLeadOnly.map((it) => `${it.kind === "bundle" ? "Family Adjustment Bundle" : it.form} — ${it.tier ? LEVEL_LABEL[it.tier] : ""}`).join(", ")}.
                    </p>
                  )}
                  <p><strong>Payment plan:</strong> {coPlan ? PLAN_LABEL[coPlan] : "—"}</p>
                  <p><strong>Speed:</strong> {coSpeed === "standard" ? "Standard — 15 to 30 days ($0)" : coSpeed === "rush" ? "Rush — 7 days (+$199 per case)" : coSpeed === "express" ? "24-Hour Express — 24 hours (+$399 per case)" : "—"}</p>
                  <p><strong>Filing method:</strong> {coMethod === "online" ? "Online" : coMethod === "paper" ? "Paper" : "—"}</p>
                  <p><strong>Service fee total:</strong> {formatCents(coPayableTotal)}</p>
                  <p><strong>Add-ons (billed separately by the professional):</strong> {selectedAddons.length > 0 ? selectedAddons.map((a) => `${a.name} (${formatCents(a.price_cents)})`).join(", ") : "None"}</p>
                  <p><strong>Charged now on Stripe:</strong> {formatCents(coChargedNow)}</p>
                  {coPlan === "installments_3" && (
                    <p>
                      <strong>Payment schedule (Pay in 3):</strong>{" "}
                      {splitInvoices(coPayableTotal, "installments_3").map((s) => `${s.label} ${formatCents(s.amountCents)} (due ${s.dueDate})`).join(" · ")}
                      {" "}— instalments 2–3 will be charged automatically on their contract dates to the card you pay with.
                    </p>
                  )}
                  <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2">
                    <strong>USCIS / NVC government fees — SEPARATE, never combined:</strong>{" "}
                    Government fees are paid to USCIS at filing, never here and never in any
                    payment plan. Confirm the current fee at{" "}
                    <a href={USCIS_FEES_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-niptei-blue underline">uscis.gov/fees</a>{" "}
                    before you pay.
                  </p>
                  {coMethod === "paper" && coPlan && (
                    <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2">
                      <strong>Paper filing — what your tier means:</strong>{" "}
                      {cartPayable.length > 0 && cartPayable[0].tier && (cartPayable[0].tier === "basic" || cartPayable[0].tier === "standard" || cartPayable[0].tier === "premium")
                        ? PAPER_TIER_MEANING[cartPayable[0].tier as TierKey]
                        : "Pick a tier in step 1 to see what it means for paper filing."}
                    </p>
                  )}
                  {cartHasAsylum && (
                    <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 font-semibold text-amber-900">
                      Asylum has a 1-year filing deadline — file within 1 year of your last
                      arrival. An attorney or DOJ-accredited representative is recommended.
                    </p>
                  )}
                  <p className="text-slate-700">
                    Prefer a lawyer — or want a second check? A licensed attorney or
                    DOJ-accredited nonprofit can take your case instead. Review ($150 per form)
                    is available on every form — add it from your
                    case page after your case is created. You can always file your own forms — DIY
                    is $25 per form. A preparer gives clerical help only and never chooses your
                    form or writes the legal argument. Form G-28 is for an attorney or
                    DOJ-accredited representative only.
                  </p>
                  <p className="rounded border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-900">
                    Our service fee is non-refundable. You will see this again before you pay on
                    Stripe.
                  </p>
                  <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2">
                    Paying here creates your case right away — you get the dashboard link and an
                    email invite to set your password. Or record your order without paying and the
                    professional will confirm it and send a payment link.
                  </p>
                  {coPayError && (
                    <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
                      {coPayError}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {coStep > 1 && (
                  <button type="button" onClick={() => setCoStep(coStep - 1)} className="rounded border border-slate-400 px-3 py-2 text-sm font-semibold">
                    Back
                  </button>
                )}
                {coStep < 6 && (
                  <button
                    type="button"
                    disabled={
                      (coStep === 1 && (!cartAllTiersPicked || cartNeedsCompanion)) ||
                      (coStep === 2 && (!coPlan || !coSpeed || (coPlan === "installments_3" && (cartPayable.length > 1 || cartHasTps)))) ||
                      (coStep === 3 && !coMethod) ||
                      (coStep === 4 && (!coName.trim() || !coEmail.trim() || !coUserDirection)) ||
                      (coStep === 5 && !coAccountEmail)
                    }
                    onClick={() => {
                      if (coStep === 5) setCoStep(6);
                      else setCoStep(coStep + 1);
                    }}
                    className="rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Continue
                  </button>
                )}
                {coStep === 6 && (
                  <>
                    <button
                      type="button"
                      disabled={coSending || cart.length === 0 || cartPayable.length === 0 || !coPlan || !coSpeed || !coMethod || !coAccountEmail}
                      onClick={() => void submitBuyNow()}
                      className="rounded bg-green-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {coSending ? "Starting your checkout…" : "Buy now — secure checkout"}
                    </button>
                    <button
                      type="button"
                      disabled={coSending || cart.length === 0}
                      onClick={() => void recordOrderWithoutPaying()}
                      className="rounded border border-slate-400 px-3 py-2 text-sm font-semibold disabled:opacity-50"
                    >
                      {coSending ? "Recording…" : "Record my order without paying yet"}
                    </button>
                  </>
                )}
                <button type="button" onClick={() => { setCheckoutOpen(false); setCoResult(null); setCoPayError(null); }} className="rounded border border-slate-400 px-3 py-2 text-sm">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {/* Additional services / add-ons */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("addons", lang)}</h2>
            {addons.length === 0 && !storefrontTablesMissing && !addonsRpcMissing && (
              <p className="mt-1 text-sm text-slate-500">
                No additional services listed — the professional can add their own from their
                dashboard.
              </p>
            )}
            {(storefrontTablesMissing || addonsRpcMissing) && (
              <p className="mt-1 text-sm text-slate-500">
                Additional services are not loaded yet — the storefront database updates
                (migrations 0015 and 0056) have not run yet.
              </p>
            )}
            <div className="mt-2 space-y-2">
              {addons.map((a) => (
                <label key={a.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={coAddonIds.includes(a.id)}
                    onChange={(e) => {
                      setCoAddonIds(
                        e.target.checked
                          ? [...coAddonIds, a.id]
                          : coAddonIds.filter((id) => id !== a.id)
                      );
                      if (e.target.checked && !checkoutOpen && formFees.length > 0) {
                        // Open checkout with the first PRICED form — a
                        // quoted form must never enter checkout. The
                        // tier is picked in checkout step 1.
                        const firstPriced = formFees.find((f) => !isQuotedForm(f.form_code));
                        if (!firstPriced) return;
                        addToCart({ kind: "form", form: firstPriced.form_code, tier: null, companionTier: null });
                      }
                    }}
                  />
                  <span className="font-medium">{a.name}</span>
                  <span>{formatCents(a.price_cents)}{a.name.startsWith("Certified Translation") ? " / page" : ""}</span>
                  <span className="text-slate-500">
                    {a.is_locked_price ? "Locked platform price" : "This professional's own service — price set by them"}
                  </span>
                  {a.description && <span className="w-full text-slate-600">{a.description}</span>}
                  <span className="text-niptei-blue">{t("addToOrder", lang)}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Locked add-on prices: translation $45/page, Packet Rescue $199, consultation $99/30
              min, RFE $399/$799/$1,499, FBI prep $149, FOIA prep $149, mock interview $199.
            </p>
          </div>

          {/* Free-form sections the professional added */}
          {otherSections.map((s) => (
            <div key={s.id} className="rounded border border-slate-300 bg-white p-5">
              <h2 className="text-lg font-bold text-niptei-navy">{s.title}</h2>
              {s.body ? (
                <p className="mt-1 whitespace-pre-wrap text-sm">{s.body}</p>
              ) : (
                <p className="mt-1 text-sm text-slate-500">Nothing written here yet.</p>
              )}
            </div>
          ))}

          {/* Reviews — only real ones, honest empty state */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">What clients say</h2>
            {realReviews.length > 0 ? (
              <ul className="mt-2 space-y-3">
                {realReviews.map((r) => (
                  <li key={r.id} className="rounded border border-slate-200 px-3 py-2">
                    <p className="text-sm">
                      <strong>
                        {"★".repeat(r.rating)}
                        {"☆".repeat(5 - r.rating)}
                      </strong>{" "}
                      <span className="text-slate-500">
                        {r.rating} of 5 — {r.display_name} — {r.service_form_code}
                        {r.service_name ? ` (${r.service_name})` : ""} —{" "}
                        {new Date(r.created_at).toLocaleDateString("en-US", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{r.body}</p>
                    {r.reply_text && (
                      <p className="mt-2 rounded bg-slate-50 px-2 py-1 text-sm">
                        <strong>Reply from {displayName}:</strong> {r.reply_text}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : reviewSections.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">{t("noReviewsYet", lang)}</p>
            ) : (
              reviewSections.map((s) => (
                <div key={s.id} className="mt-2">
                  {s.title !== "What clients say" && <p className="font-medium">{s.title}</p>}
                  <p className="whitespace-pre-wrap text-sm">{s.body}</p>
                </div>
              ))
            )}
            <p className="mt-2 text-xs text-slate-500">
              Only real reviews the professional has permission to show appear here.
            </p>
          </div>

          {/* Amenities */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded border border-slate-300 bg-white p-5">
              <h2 className="font-bold text-niptei-navy">{t("noNeedToCall", lang)}</h2>
              <p className="mt-1 text-sm text-slate-600">
                Pick a service above and order it right here — no phone call needed. If you prefer
                to talk first, the free 15-minute call below is $0.
              </p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-5">
              <h2 className="font-bold text-niptei-navy">{t("whatHappensNext", lang)}</h2>
              <ol className="mt-1 list-decimal pl-5 text-sm text-slate-700">
                <li>You order here and pay with secure Stripe checkout — your case is created right away and shows on your dashboard. (Or record your order without paying — it lands in {displayName}&apos;s Lead Sheet and they send you a payment link.)</li>
                <li>They review your order and confirm it with you.</li>
                <li>You complete intake and upload documents to the private vault.</li>
                <li>They prepare your packet and review it with you.</li>
                <li>You sign (E-Sign is not connected yet — signing is arranged directly) and the packet is filed.</li>
              </ol>
            </div>
            <div className="rounded border border-slate-300 bg-white p-5">
              <h2 className="font-bold text-niptei-navy">{t("docsSafe", lang)}</h2>
              <p className="mt-1 text-sm text-slate-600">
                Documents go to a private, encrypted vault that only you and {displayName} can
                see. Never send IDs or case numbers by unsecured chat.
              </p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-5">
              <h2 className="font-bold text-niptei-navy">{t("paySafely", lang)}</h2>
              <p className="mt-1 text-sm text-slate-600">
                Confirming an order on this page takes no payment — the locked prep fee is paid with secure Stripe checkout in step 5, or the
                professional sends a payment link after confirming your order. Never pay by gift
                card or wire to an individual. USCIS/NVC government fees are paid to the U.S.
                Department of Homeland Security, never to a person.
              </p>
            </div>
          </div>
            </>
          )}

          {/* Check we are real */}
          <div className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("checkReal", lang)}</h2>
            <p className="mt-1 text-sm">
              Verification status: <strong>Verified &amp; Listed</strong> — this profile was
              approved by an admin before it could be listed.
            </p>
            {profile.role === "attorney" && (
              <p className="mt-1 text-sm text-slate-600">
                Licensed Immigration Attorney — bar number verified by admin. You can also verify
                any attorney with the state bar where they are licensed
                {profile.bar_states.length > 0 ? ` (${profile.bar_states.join(", ")})` : ""}.
              </p>
            )}
            {profile.role === "nonprofit" && (
              <div className="mt-2 text-sm text-slate-600">
                <p>
                  DOJ-Accredited Nonprofit — {profile.accreditation_level === "full_uscis_and_court" ? "Full (USCIS and Court)" : "Partial (USCIS only)"}.
                </p>
                <div className="mt-2">
                  <EoirRosterLinks compact />
                </div>
              </div>
            )}
            {profile.role === "preparer" && (
              <p className="mt-1 text-sm text-slate-600">
                Document Preparer — clerical help only. A preparer does not give legal advice and
                does not represent you. If your case needs legal advice, ask for a licensed
                attorney or a DOJ-Accredited Representative.
              </p>
            )}
          </div>

          {/* Quote request + free call — hidden on a FREE LISTING
              (no messaging, no booking). */}
          {!isFreeListing && (
            <>
              <form id="quote-form" onSubmit={submitQuote} className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("requestQuote", lang)}</h2>
            <p className="mt-1 text-sm text-slate-600">
              Your request drops into this professional&apos;s Lead Sheet — and nobody
              else&apos;s.
            </p>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your full name *</span>
              <input type="text" required value={qName} onChange={(e) => setQName(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your email *</span>
              <input type="email" required value={qEmail} onChange={(e) => setQEmail(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your phone</span>
              <input type="tel" value={qPhone} onChange={(e) => setQPhone(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">{t("preferredLanguage", lang)}</span>
              <select value={qLang} onChange={(e) => setQLang(e.target.value as LanguageCode)} className={inputCls}>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.label} — {l.native}</option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">What do you need help with? *</span>
              <textarea required value={qMessage} onChange={(e) => setQMessage(e.target.value)} rows={3} placeholder="e.g. I-130 petition for my spouse…" className={inputCls} />
            </label>
            <button type="submit" disabled={quoteSending} className="mt-3 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {quoteSending ? "Sending…" : "Send quote request"}
            </button>
            {quoteResult && (
              <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {quoteResult}
              </p>
            )}
          </form>

          {/* Free 15-min call — NEVER a required step. Only for
              clients who need help choosing a service. */}
          <form id="free-call" onSubmit={submitBooking} className="rounded border border-slate-300 bg-white p-5">
            <h2 className="text-lg font-bold text-niptei-navy">{t("freeCall", lang)}</h2>
            <p className="mt-1 text-sm text-slate-600">
              Not sure yet? Book a free 15-minute call. Know the service you want? Order above —
              no call needed.
            </p>
            <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
              Booking calendar NOT connected — this form collects your request instead. No booking
              is made and no calendar event is created; the professional confirms the time with you
              directly. A longer 30-minute consultation is $99 (not legal advice unless from a
              licensed attorney).
            </p>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your full name *</span>
              <input type="text" required value={bName} onChange={(e) => setBName(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your email *</span>
              <input type="email" required value={bEmail} onChange={(e) => setBEmail(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Your phone</span>
              <input type="tel" value={bPhone} onChange={(e) => setBPhone(e.target.value)} className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Consultation type</span>
              <select value={bType} onChange={(e) => setBType(e.target.value as "phone" | "video" | "in_person")} className={inputCls}>
                <option value="video">Video consultation</option>
                <option value="phone">Phone consultation</option>
                <option value="in_person">In-person consultation</option>
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Length — price up front</span>
              <select value={bLength} onChange={(e) => setBLength(Number(e.target.value) as 15 | 30)} className={inputCls}>
                <option value={15}>Free 15-minute consultation — $0</option>
                <option value={30}>30-minute consultation — $99 (not legal advice unless from a licensed attorney)</option>
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Time preference</span>
              <select value={bTimePref} onChange={(e) => setBTimePref(e.target.value as "weekday" | "evening" | "weekend" | "any")} className={inputCls}>
                <option value="any">Any time</option>
                <option value="weekday">Weekday</option>
                <option value="evening">Evening</option>
                <option value="weekend">Weekend</option>
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Language</span>
              <select value={bLang} onChange={(e) => setBLang(e.target.value as LanguageCode)} className={inputCls}>
                <option value="en">English</option>
                <option value="es">Español</option>
                <option value="ht">Kreyòl</option>
                <option value="fr">Français</option>
                <option value="pt">Português</option>
                <option value="zh">中文</option>
                <option value="ar">العربية</option>
              </select>
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Timezone</span>
              <input type="text" value={bTz} onChange={(e) => setBTz(e.target.value)} placeholder="e.g. America/New_York" className={inputCls} />
            </label>
            <label className="mt-3 block text-sm">
              <span className="font-medium">Preferred time (your request — not a booking)</span>
              <input type="text" value={bWhen} onChange={(e) => setBWhen(e.target.value)} placeholder="e.g. weekday afternoons" className={inputCls} />
            </label>
            {referralCode && (
              <p className="mt-2 text-sm text-slate-600">
                Referred here by a family referral link (code {referralCode}) — this request goes
                to {displayName}&apos;s booking queue. Booking requests are not recorded as leads,
                so no referral source is stored with them.
              </p>
            )}
            <button type="submit" disabled={bookingSending} className="mt-3 rounded bg-niptei-blue px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {bookingSending ? "Sending…" : "Collect call request (no booking made)"}
            </button>
            {bookingResult && (
              <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {bookingResult}
              </p>
            )}
          </form>
            </>
          )}
        </div>
      )}

      {/* Ask NIPTEI copilot — public storefront. Non-AI FAQ answers
          in this build (OpenRouter NOT connected). */}
      <AskNipteiChat context="storefront" professionalId={profile?.account_id} />

      {/* Footer disclaimers */}
      <footer className="mt-6 space-y-1 border-t-2 border-t-niptei-navy pt-4 text-xs text-slate-500">
        {profile?.role === "preparer" && (
          <p>
            {displayName} is a document preparer, not a law firm and not attorneys. No legal
            advice is given here, and this service is not affiliated with USCIS or the U.S.
            Department of State.
          </p>
        )}
        {profile?.role === "attorney" && (
          <p>
            {displayName} is a licensed immigration attorney. Legal advice on this storefront is
            given only by the attorney. This service is not affiliated with USCIS or the U.S.
            Department of State.
          </p>
        )}
        {profile?.role === "nonprofit" && (
          <p>
            {displayName} is a DOJ-Accredited nonprofit organization. Only a DOJ-Accredited
            Representative or a licensed attorney gives legal advice or represents a client
            (8 CFR 292.1). This service is not affiliated with USCIS or the U.S. Department of
            State.
          </p>
        )}
        {!profile && (
          <p>
            Immigration with NIPTEI is not a law firm and is not affiliated with USCIS. Only a
            licensed attorney or DOJ-Accredited Representative gives legal advice or represents a
            client (8 CFR 292.1).
          </p>
        )}
        <p>
          Government fees change. Confirm the current fee at{" "}
          <a href={USCIS_FEES_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-niptei-blue underline">
            uscis.gov/fees
          </a>{" "}
          before you pay.
        </p>
        <p>
          Storefront: immigration.niptei.com/app/p/{slug}. Stripe checkout is connected —
          payments go through secure Stripe checkout. Calendar booking and E-Sign are NOT
          connected.
        </p>
      </footer>
    </main>
  );
}
