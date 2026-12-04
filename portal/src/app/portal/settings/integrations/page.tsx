// Provider Integrations & Settings (Dec 3, 2026 — professional
// dashboards). A real portal page — the pasted standalone
// provider-settings.html is a design reference only and was not
// pasted in. The pasted page's example placeholder brand is
// gone: the brand shown here is the viewing professional's own
// company_name from their profile, fallback "Your practice".
//
// Four sections, all reusing existing wiring — nothing parallel:
//   1. Practice identity — read from professional_profiles via
//      /api/me (additive `profile` field). The live profile editor
//      is the owner editor on the professional's own public page
//      /p/<slug> (Dec 4, 2026, prof-missing-pieces build, part A) —
//      this page links to it instead of editing anything itself.
//   2. Stripe Connect — the existing StripeConnectSettings
//      component (BYO Stripe, migration 0039): client payments go
//      to the provider's own Stripe account. The platform never
//      holds client money and never takes a cut of professional
//      fees.
//   3. Email sender — the existing ByoSettings component
//      (provider_settings, migration 0014): platform AWS SES with
//      Reply-To = the provider's account email (zero DNS), or the
//      provider's own key.
//   4. SMS / WhatsApp — the existing ByoMessagingSettings
//      component (migration 0038): the provider's own TextBee /
//      WhatsApp connection; SMSGate paused per the founder's
//      Nov 29 focus.
//
// Professional roles only (preparer / attorney / nonprofit). A
// client, a law student, or a signed-out visitor gets an honest
// professional-only note — students use their supervising
// professional's integrations, not their own.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";
import StripeConnectSettings from "@/components/comms/StripeConnectSettings";
import ByoSettings from "@/components/comms/ByoSettings";
import ByoMessagingSettings from "@/components/comms/ByoMessagingSettings";

type MeProfile = {
  companyName: string | null;
  slug: string | null;
  languages: string[];
};

export default function PortalIntegrationsPage() {
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState("");
  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const sb = getSupabase();
        if (!sb) {
          setError("Supabase is not connected in this build, so your account cannot be verified.");
          setLoading(false);
          return;
        }
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token ?? "";
        if (!token) {
          setError("Sign in first — integrations are for signed-in professionals.");
          setLoading(false);
          return;
        }
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(String(out?.error ?? "Your account could not be verified."));
        } else {
          setRole(String(out.role ?? ""));
          if (out.profile) setProfile(out.profile as MeProfile);
        }
      } catch {
        setError("Your account could not be verified. Nothing was changed.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const brand = profile?.companyName ?? "Your practice";
  const isProfessional =
    role === "preparer" || role === "attorney" || role === "nonprofit";

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl p-4">
        <h1 className="text-xl font-bold">Integrations &amp; Settings</h1>
        <p className="mt-1 text-sm text-gray-600">Loading your account…</p>
      </main>
    );
  }

  if (error || !isProfessional) {
    return (
      <main className="mx-auto max-w-3xl p-4">
        <h1 className="text-xl font-bold">Integrations &amp; Settings</h1>
        <p className="mt-2 text-sm text-gray-600">
          {error ||
            (role === "law_student"
              ? "Integrations belong to your supervising professional — a law student does not connect their own Stripe, email, or messaging accounts. Your supervisor's integrations serve the cases assigned to you."
              : "Integrations & Settings is for professionals (preparers, attorneys, and DOJ nonprofits). Clients do not connect payment or messaging accounts here.")}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-4 space-y-6">
      <div>
        <h1 className="text-xl font-bold">Integrations &amp; Settings</h1>
        <p className="mt-1 text-sm text-gray-600">
          {brand} — connect your own accounts. The platform never holds
          your clients&apos; money, never splits legal fees, and never
          takes a percentage — flat subscription only.
        </p>
      </div>

      <section className="rounded border p-4">
        <h2 className="font-semibold">Practice identity</h2>
        <dl className="mt-2 text-sm">
          <div className="flex gap-2">
            <dt className="text-gray-600">Practice:</dt>
            <dd>{profile?.companyName ?? "Not set — shown as “Your practice”"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-gray-600">Public page:</dt>
            <dd>
              {profile?.slug ? (
                <a href={`/p/${profile.slug}`} className="underline">
                  /p/{profile.slug}
                </a>
              ) : (
                "Not published yet"
              )}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-gray-600">Languages:</dt>
            <dd>
              {profile && profile.languages.length > 0
                ? profile.languages.join(", ")
                : "Not set"}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-gray-600">
          Your profile is edited on your own public page — open{" "}
          <Link href={profile?.slug ? appPath(`/p/${profile.slug}`) : appPath("/professionals")} className="font-semibold text-blue-700 underline">
            your storefront
          </Link>{" "}
          and use the owner editor there (company, photo / logo, public
          email / phone / WhatsApp, languages, office hours, service
          area, amenities, sections and additional services). Prices
          stay locked — the founder&apos;s prices cannot be changed
          from the editor.
        </p>
      </section>

      <StripeConnectSettings profileLabel={brand} />

      <ByoSettings profileLabel={brand} />

      <ByoMessagingSettings profileLabel={brand} />

      <p className="text-xs text-gray-600">
        Platform email is AWS SES with Reply-To set to your account
        email — zero DNS setup. SMS and WhatsApp use your own TextBee
        or WhatsApp connection (BYO). The platform never sends from a
        shared number.
      </p>
    </main>
  );
}
