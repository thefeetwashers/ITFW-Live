// Preparer profile + public page card — preparer dashboard (Dec 4,
// 2026, prof-missing-pieces build, part A).
//
// This card used to be a LOCAL-STATE-ONLY example: its "Save profile
// (example — local only)" button saved nothing anywhere. The real
// editor now lives on the owner's own public page /p/<slug> (owner
// inline editor: company, photo, contact, languages, hours, service
// area, amenities, sections, add-ons). This card is now a real
// pointer to it: it reads the signed-in professional's live profile
// from GET /api/me and links to their page + editor. It edits
// nothing itself — nothing here can silently diverge from the page
// visitors see.
//
// Listing fee is LOCKED at $49/mo (preparer_pro_49). Verification
// status is "UPL agreement signed" — a preparer is NEVER labelled
// bar-verified or attorney-verified.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { appPath } from "@/lib/apiPath";
import { UplBadge } from "@/components/preparer/UplBadge";

export default function PreparerProfileCard() {
  const [slug, setSlug] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const sb = getSupabase();
        if (!sb) {
          setError("Supabase is not connected in this build — your profile could not be loaded.");
          setLoaded(true);
          return;
        }
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token ?? "";
        if (!token) {
          setError("Sign in first — your profile card is for signed-in professionals.");
          setLoaded(true);
          return;
        }
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(String(out?.error ?? "Your profile could not be loaded."));
        } else if (out?.profile) {
          setSlug(typeof out.profile.slug === "string" ? out.profile.slug : null);
          setCompanyName(
            typeof out.profile.companyName === "string" ? out.profile.companyName : null
          );
          setLanguages(Array.isArray(out.profile.languages) ? out.profile.languages : []);
        } else {
          setError("No professional profile exists for this account yet.");
        }
      } catch {
        setError("Your profile could not be loaded. Nothing was changed.");
      }
      setLoaded(true);
    })();
  }, []);

  return (
    <section
      aria-labelledby="preparer-profile-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
    >
      <h2 id="preparer-profile-heading" className="text-lg font-semibold">
        Your Preparer Profile &amp; Public Page
      </h2>
      <UplBadge />
      {!loaded ? (
        <p className="mt-2 text-sm text-slate-600">Loading your profile…</p>
      ) : error ? (
        <p className="mt-2 text-sm text-slate-600">{error}</p>
      ) : slug ? (
        <>
          <p className="mt-2 text-sm text-slate-600">
            Your public page is{" "}
            <Link
              href={appPath(`/p/${slug}`)}
              className="font-semibold text-blue-700 underline"
            >
              immigration.niptei.com/app/p/{slug}
            </Link>
            . Unverified profiles are NOT listed in the directory.
          </p>
          {companyName ? (
            <p className="mt-1 text-sm text-slate-600">Company: {companyName}</p>
          ) : null}
          <p className="mt-1 text-sm text-slate-600">
            Languages: {languages.length > 0 ? languages.join(", ") : "Not set"}
          </p>
          <p className="mt-3 text-sm">
            <Link
              href={appPath(`/p/${slug}`)}
              className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Edit my storefront →
            </Link>
          </p>
          <p className="mt-2 text-xs text-slate-600">
            The editor lives on your public page: company, photo / logo,
            public email / phone / WhatsApp, languages, office hours,
            service area, amenities, sections and additional services.
            Prices stay locked — the founder&apos;s prices ($999 / $1,799 /
            $2,799 family bundle, $25 DIY, $75 Review, $199 Human Review)
            cannot be changed from the editor.
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          No professional profile exists for this account yet. Register as
          a Document Preparer at /register (UPL agreement required), then
          an admin reviews your profile before it lists.
        </p>
      )}

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Verification status
          </dt>
          <dd className="mt-1 font-medium">UPL clerical agreement signed</dd>
          <dd className="mt-1 text-xs text-slate-600">
            Preparers are never labelled bar-verified or attorney-verified.
            Only a licensed attorney or DOJ-Accredited Representative is
            bar / DOJ verified (8 CFR 292.1).
          </dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Listing fee — locked
          </dt>
          <dd className="mt-1 font-medium">$49/mo — preparer_pro_49</dd>
          <dd className="mt-1 text-xs text-slate-600">
            Locked price. Listing goes live only after verification + active
            subscription.
          </dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Claim your profile
          </dt>
          <dd className="mt-1 text-xs text-slate-600">
            1. Register as Document Preparer at /register (UPL agreement
            required). 2. Pick your slug. 3. Admin review. 4. Subscribe
            $49/mo. 5. Your /p/&lt;slug&gt; page lists.
          </dd>
        </div>
      </dl>
    </section>
  );
}
