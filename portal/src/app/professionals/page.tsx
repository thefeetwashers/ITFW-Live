import type { Metadata } from "next";
import { PUBLIC_PAGE_META } from "@/lib/seo";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { LANGUAGES, nativeLanguageLabel, type LanguageCode } from "@/lib/i18n";

export const metadata: Metadata = {
  title: PUBLIC_PAGE_META["/professionals"].title,
  description: PUBLIC_PAGE_META["/professionals"].description,
};

// LIVE DIRECTORY — DO NOT CACHE (Dec 3, 2026 fix): Next.js 14 caches
// `fetch` in Server Components indefinitely by default (force-cache),
// and supabase-js reads PostgREST with plain GET `fetch`, so this page
// served a stale empty directory after a profile was published — the
// storefront (/p/[slug], a client component with no server cache) saw
// the row while /professionals kept showing "0 verified
// professionals" until the next redeploy. `revalidate = 0` makes every
// request read the live public_profiles view. `dynamic =
// "force-dynamic"` alone would NOT fix this: it forces dynamic
// rendering but leaves the fetch Data Cache in place.
export const revalidate = 0;
import {
  searchVerifiedProfessionals,
  profileFlatFeeForForm,
  storefrontUrl,
  verificationLabel,
  subscriptionPriceForRole,
  DIRECTORY_NOT_CONNECTED_NOTE,
  type DirectoryProfile,
} from "@/lib/verifiedDirectory";
import { FREE_LISTING_NOTICE } from "@/lib/trial";
import { isFounderAccountId, isFounderSlug } from "@/lib/founder";

const LANG_CODES = LANGUAGES.map((l) => l.code);

type ViewRow = {
  id: string;
  slug: string;
  account_id: string;
  full_name: string;
  company_name: string | null;
  role: string;
  bio: string | null;
  languages_spoken: LanguageCode[] | null;
  service_area: unknown;
  accepting_new_clients: boolean | null;
  practice_areas: string[] | null;
  accreditation_level: DirectoryProfile["accreditationLevel"];
};

type TierRow = {
  slug: string;
  listing_tier: string | null;
};

/** Service area, as the storefront shows it (same shape as the
 *  storefront's serviceAreaText — the view's service_area jsonb:
 *  { label } or { states } or a plain string). */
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

type FeeRow = {
  profile_id: string;
  form_code: string;
  custom_fee_cents: number;
};

function isLangCode(v: string | undefined): v is LanguageCode {
  return !!v && (LANG_CODES as string[]).includes(v);
}

export default async function ProfessionalsPage({
  searchParams,
}: {
  searchParams: { lang?: string | string[]; form?: string; max?: string; role?: string };
}) {
  const supabase = getSupabase();

  // Languages filter — MULTI-select (Dec 3, 2026): repeated `lang`
  // params (?lang=en&lang=es) from the checkbox group, or a
  // comma-separated list. Match-any in searchVerifiedProfessionals.
  const langs = Array.from(
    new Set(
      (Array.isArray(searchParams.lang)
        ? searchParams.lang
        : searchParams.lang
          ? [searchParams.lang]
          : []
      )
        .flatMap((v) => v.split(","))
        .map((v) => v.trim())
        .filter(isLangCode)
    )
  );
  const formCode = searchParams.form?.trim()
    ? searchParams.form.trim().toUpperCase()
    : undefined;
  const maxDollars = searchParams.max ? Number(searchParams.max) : NaN;
  const maxPriceCents =
    Number.isFinite(maxDollars) && maxDollars > 0
      ? Math.round(maxDollars * 100)
      : undefined;
  const role =
    searchParams.role === "preparer" ||
    searchParams.role === "attorney" ||
    searchParams.role === "nonprofit"
      ? searchParams.role
      : undefined;

  let profiles: DirectoryProfile[] = [];
  let loadError: string | null = null;
  if (!supabase) {
    loadError = DIRECTORY_NOT_CONNECTED_NOTE;
  } else {
    // The public_profiles VIEW (migration 0013, widened by 0059) is
    // the listing gate: a row in the view IS a listed
    // (verified-or-preparer, published) profile. Safe columns only
    // — no email, phone, bar_number, eoir_number, or
    // stripe_customer_id.
    const { data, error } = await supabase
      .from("public_profiles")
      .select(
        "id, slug, account_id, full_name, company_name, role, bio, languages_spoken, service_area, accepting_new_clients, practice_areas, accreditation_level"
      );
    if (error) {
      loadError = `Could not read the verified directory: ${error.message}`;
    } else {
      const rows = (data ?? []) as unknown as ViewRow[];
      // Listing tier (migration 0059): a SEPARATE best-effort
      // query, so this page keeps working before 0059 runs — the
      // columns do not exist yet then, and the select fails. Every
      // row defaults to 'full' in that case, which is correct:
      // the pre-0059 view only ever contained active subscriptions.
      const tierBySlug = new Map<string, "full" | "free">();
      try {
        const { data: tierData, error: tierError } = await supabase
          .from("public_profiles")
          .select("slug, listing_tier");
        if (!tierError && Array.isArray(tierData)) {
          for (const t of tierData as unknown as TierRow[]) {
            if (typeof t.slug === "string") {
              tierBySlug.set(
                t.slug,
                t.listing_tier === "free" ? "free" : "full"
              );
            }
          }
        }
      } catch {
        // 0059 columns not live yet — every row stays 'full'.
      }
      // Flat per-form fees, best effort: the anon policy may not return
      // them (see migration 0013 note). Missing fees mean "no form
      // filter match" for that profile — never an invented price.
      let feesByProfile = new Map<string, FeeRow[]>();
      const { data: feeData } = await supabase
        .from("professional_form_fees")
        .select("profile_id, form_code, custom_fee_cents");
      for (const row of (feeData ?? []) as unknown as FeeRow[]) {
        const list = feesByProfile.get(row.profile_id) ?? [];
        list.push(row);
        feesByProfile.set(row.profile_id, list);
      }
      profiles = rows
        .filter(
          (r) =>
            r.role === "preparer" || r.role === "attorney" || r.role === "nonprofit"
        )
        // The founder is NOT a tenant (founder correction, Dec 11,
        // 2026 ~4:30 PM EST): the platform itself is her selling
        // surface, so she never appears in the professionals
        // directory as a listed preparer. Her account stays the
        // internal Main House assignment target — only this public
        // listing excludes her.
        .filter((r) => !isFounderAccountId(r.account_id) && !isFounderSlug(r.slug))
        .map((r) => ({
          id: r.id,
          slug: r.slug,
          fullName: r.full_name,
          companyName: r.company_name,
          role: r.role as DirectoryProfile["role"],
          bio: r.bio,
          languagesSpoken: r.languages_spoken ?? [],
          acceptingNewClients: r.accepting_new_clients ?? true,
          practiceAreas: r.practice_areas ?? [],
          accreditationLevel: r.accreditation_level,
          // Present in the view = passes the 0013 listing gate.
          // The tier comes from the 0059 column (default 'full'
          // before 0059 runs). subscriptionStatus mirrors the tier
          // for the gate helpers: 'active' for full, 'canceled'
          // for free (a free listing is published but not paying).
          isPublished: true,
          subscriptionStatus: (tierBySlug.get(r.slug) ?? "full") === "free" ? "canceled" : "active",
          listingTier: tierBySlug.get(r.slug) ?? "full",
          serviceAreaText: serviceAreaText(r.service_area),
          isVerified: true,
          verificationStatus: "verified",
          formFees: (feesByProfile.get(r.id) ?? []).map((f) => ({
            formCode: f.form_code,
            feeCents: f.custom_fee_cents,
          })),
        }));
    }
  }

  const search = loadError
    ? null
    : searchVerifiedProfessionals(profiles, {
        languages: langs.length > 0 ? langs : undefined,
        formCode,
        maxPriceCents,
        role,
      });

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-bold">
          Find a Verified Professional — Flat Prices Only
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Only verified professionals are listed here. Unverified profiles
          are never shown. Every price is a flat locked price — never a
          percentage, never a per-lead fee. Immigration with NIPTEI — not a
          law firm, not affiliated with USCIS. Only a licensed attorney or
          DOJ-Accredited Representative gives legal advice (8 CFR 292.1).{" "}
          <Link href="/for-professionals" className="text-blue-700 underline">
            Are you a professional? See why to join →
          </Link>{" "}
          <Link href="/for-attorneys" className="text-blue-700 underline">
            Attorneys: the Filing Desk — $250 a form, flat →
          </Link>
        </p>

        <form
          method="get"
          className="mt-4 flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <fieldset className="text-sm">
            <legend className="font-medium">Languages</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <label key={l.code} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    name="lang"
                    value={l.code}
                    defaultChecked={langs.includes(l.code)}
                  />
                  {l.native} ({l.label})
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Tick every language you need — a professional matches when they
              speak at least one of them.
            </p>
          </fieldset>
          <label className="text-sm">
            Form{" "}
            <input
              name="form"
              defaultValue={formCode ?? ""}
              placeholder="e.g. I-130"
              className="w-24 rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <label className="text-sm">
            Max price ($){" "}
            <input
              name="max"
              defaultValue={searchParams.max ?? ""}
              placeholder="e.g. 500"
              inputMode="decimal"
              className="w-24 rounded border border-slate-300 px-2 py-1"
            />
          </label>
          <label className="text-sm">
            Role{" "}
            <select name="role" defaultValue={role ?? ""} className="rounded border border-slate-300 px-2 py-1">
              <option value="">Any role</option>
              <option value="preparer">Document preparer</option>
              <option value="attorney">Licensed attorney</option>
              <option value="nonprofit">DOJ-accredited nonprofit</option>
            </select>
          </label>
          <button
            type="submit"
            className="rounded bg-blue-700 px-3 py-1 text-sm font-medium text-white"
          >
            Search
          </button>
        </form>

        {loadError ? (
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {loadError}
          </p>
        ) : search ? (
          <section aria-labelledby="results-heading" className="mt-4">
            <h2 id="results-heading" className="text-base font-semibold">
              {search.results.length} verified professional
              {search.results.length === 1 ? "" : "s"}
              {search.totalListed > 0 ? ` (of ${search.totalListed} listed)` : ""}
              {search.freeListings.length > 0
                ? ` + ${search.freeListings.length} free listing${search.freeListings.length === 1 ? "" : "s"}`
                : ""}
            </h2>
            {search.emptyState ? (
              <p className="mt-2 rounded border border-slate-200 bg-white p-4 text-sm">
                {search.emptyState}
              </p>
            ) : (
              <>
                <ul className="mt-2 space-y-3">
                  {search.results.map((p) => {
                    const sub = subscriptionPriceForRole(p.role, p.accreditationLevel);
                    const fee = formCode ? profileFlatFeeForForm(p, formCode) : null;
                    return (
                      <li
                        key={p.id}
                        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                      >
                        <h3 className="font-semibold">
                          <Link href={storefrontUrl(p)} className="text-blue-700 underline">
                            {p.fullName}
                          </Link>
                          {p.companyName ? ` — ${p.companyName}` : ""}
                        </h3>
                        <p className="mt-1 text-sm text-slate-700">{verificationLabel(p)}</p>
                        <p className="mt-1 text-sm text-slate-700">
                          {p.role === "preparer"
                            ? "Document preparer"
                            : p.role === "attorney"
                              ? "Licensed attorney"
                              : "DOJ-accredited nonprofit"}
                          {sub ? ` — ${sub.label}` : ""}
                        </p>
                        <p className="mt-1 text-sm text-slate-700">
                          Languages:{" "}
                          {p.languagesSpoken.length > 0
                            ? p.languagesSpoken
                                .map((c) => nativeLanguageLabel(c))
                                .join(" · ")
                            : "Not listed"}
                        </p>
                        {p.serviceAreaText ? (
                          <p className="mt-1 text-sm text-slate-700">
                            Service area: {p.serviceAreaText}
                          </p>
                        ) : null}
                        {fee !== null && (
                          <p className="mt-1 text-sm font-medium">
                            {formCode} flat fee: ${(fee / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </p>
                        )}
                        {p.bio ? <p className="mt-1 text-sm text-slate-600">{p.bio}</p> : null}
                      </li>
                    );
                  })}
                </ul>
                {/* Free listings (Dec 4, 2026, founder approved): name,
                    role, languages and service area only, with the
                    verified badge if verified. That is ALL — no
                    services, no prices, no booking, no messaging, no
                    case acceptance until they subscribe again. */}
                {search.freeListings.length > 0 && (
                  <section aria-labelledby="free-listings-heading" className="mt-6">
                    <h3 id="free-listings-heading" className="text-base font-semibold">
                      Free listings — {search.freeListings.length}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">{FREE_LISTING_NOTICE}</p>
                    <ul className="mt-2 space-y-3">
                      {search.freeListings.map((p) => (
                        <li
                          key={p.id}
                          className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                        >
                          <h4 className="font-semibold">
                            <Link href={storefrontUrl(p)} className="text-blue-700 underline">
                              {p.fullName}
                            </Link>
                          </h4>
                          <p className="mt-1 text-sm text-slate-700">{verificationLabel(p)}</p>
                          <p className="mt-1 text-sm text-slate-700">
                            {p.role === "preparer"
                              ? "Document preparer"
                              : p.role === "attorney"
                                ? "Licensed attorney"
                                : "DOJ-accredited nonprofit"}
                          </p>
                          <p className="mt-1 text-sm text-slate-700">
                            Languages:{" "}
                            {p.languagesSpoken.length > 0
                              ? p.languagesSpoken
                                  .map((c) => nativeLanguageLabel(c))
                                  .join(" · ")
                              : "Not listed"}
                          </p>
                          {p.serviceAreaText ? (
                            <p className="mt-1 text-sm text-slate-700">
                              Service area: {p.serviceAreaText}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
            <p className="mt-3 text-xs text-slate-500">
              {search.excludedUnverifiedCount > 0
                ? `${search.excludedUnverifiedCount} unverified profile(s) were excluded by the listing gate and are never shown. `
                : ""}
              Prices shown are flat amounts. Government (USCIS / NVC) fees are
              always separate — confirm them at uscis.gov/fees before you pay.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
