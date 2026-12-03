// Reads ?ref= / ?provider= / ?slug= from the URL and renders the Lead
// Generator funnel with them. Split out of app/leads/page.tsx so the
// page can wrap it in <Suspense> (required for useSearchParams).
// ?slug= is an alias for ?provider= (Dec 3, 2026, stream C): the
// storefront slug is called "slug" on /p/[slug], so links may carry
// either name — ?provider= wins when both are present. An empty
// value counts as absent, so ?provider= never blocks ?slug=.
// Founder default (Dec 3, 2026): with neither param present the
// funnel defaults to the founder slug ('ernaj') — a referral code is
// never overridden, and a slug that is present is never overridden.
// LeadGenerator itself applies the same default, so this is the
// explicit entry-point default.
"use client";

import { useSearchParams } from "next/navigation";
import LeadGenerator from "@/components/leads/LeadGenerator";
import { FOUNDER_SLUG } from "@/lib/founder";

export default function LeadGeneratorFromParams() {
  const params = useSearchParams();
  const referralCode = params.get("ref");
  // ?slug= is an alias for ?provider= — ?provider= wins when both
  // are present; an empty value counts as absent. A present slug is
  // never overridden by the founder default below.
  const providerSlug =
    params.get("provider")?.trim() ||
    params.get("slug")?.trim() ||
    null;
  const effectiveProviderSlug =
    providerSlug ?? (referralCode ? null : FOUNDER_SLUG);
  return <LeadGenerator referralCode={referralCode} providerSlug={effectiveProviderSlug} />;
}
