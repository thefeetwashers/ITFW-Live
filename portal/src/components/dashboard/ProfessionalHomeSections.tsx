"use client";

// ProfessionalHomeSections — real home data for the professional
// dashboards (Dec 12, 2026, portal elevation Phase 2).
//
// The attorney / DOJ / law-student home pages used to mount the
// renewal radar, the vault expiry section, the invite card and the
// referral card with hardcoded empty props (renewals={[]},
// documents={[]}, leads={[]}, invitedBy="") — the sections then
// printed "nothing on file" even for a professional whose pipeline
// had real dates, documents and referrals. That was a lie of
// omission: the data already existed behind GET
// /api/preparer-dashboard (the Command Center route, Dec 3, 2026),
// the pages simply never called it.
//
// These wrappers call that route ONCE (module-level cached promise,
// shared by every mount on the page) with the signed-in session's
// Bearer token and feed the existing sections their real props —
// renewals + caseLabels + error, documents + error, and the
// referral leads / code / storefront slug / account id the invite
// and referral cards need. Honesty rules, same as the Command
// Center: a per-section error string means "could not be read" and
// the section says so; an empty array with no error means nothing
// is on file; signed out (no token) the sections keep their plain
// empty rendering — no data is ever invented here.

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import RenewalRadarSection from "@/components/dashboard/RenewalRadarSection";
import VaultExpirySection from "@/components/dashboard/VaultExpirySection";
import ReferralCard from "@/components/portal/ReferralCard";
import ClientInviteCard from "@/components/pro/ClientInviteCard";
import type { RenewalInput } from "@/lib/renewals";
import type { VaultDocumentInput } from "@/lib/vaultExpiry";
import type { ReferralLeadRow } from "@/lib/referrals";

type ProfessionalHomeData = {
  accountId: string | null;
  renewals: RenewalInput[];
  renewalsError: string | null;
  vaultDocuments: VaultDocumentInput[];
  vaultError: string | null;
  referralLeads: ReferralLeadRow[];
  referralsError: string | null;
  referralCode: string | null;
  storefrontSlug: string | null;
  caseLabels: Record<string, string>;
};

const READ_ERRORS = {
  renewals: "Renewals could not be read. Try again in a moment.",
  vault: "Vault documents could not be read. Try again in a moment.",
  referrals: "Referral leads could not be read. Try again in a moment.",
} as const;

let cached: Promise<ProfessionalHomeData | null> | null = null;

function loadProfessionalHome(): Promise<ProfessionalHomeData | null> {
  if (!cached) {
    cached = (async () => {
      const sb = getSupabase();
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return null;
      try {
        const res = await fetch(apiUrl("/api/preparer-dashboard"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          accountId?: string;
          renewals?: RenewalInput[];
          renewalsError?: string | null;
          vaultDocuments?: VaultDocumentInput[];
          vaultError?: string | null;
          referralLeads?: ReferralLeadRow[];
          referralsError?: string | null;
          referralCode?: string | null;
          storefrontSlug?: string | null;
        } | null;
        if (!res.ok || !body?.ok) {
          // Signed in but the read failed (or the role gate said
          // no): the sections report a read error instead of
          // claiming "nothing on file".
          return {
            accountId: null,
            renewals: [],
            renewalsError: READ_ERRORS.renewals,
            vaultDocuments: [],
            vaultError: READ_ERRORS.vault,
            referralLeads: [],
            referralsError: READ_ERRORS.referrals,
            referralCode: null,
            storefrontSlug: null,
            caseLabels: {},
          };
        }
        const vaultDocuments = Array.isArray(body.vaultDocuments)
          ? body.vaultDocuments
          : [];
        // Case labels for the radar come from the vault rows of the
        // same response (each carries its case's client label) —
        // real data only, never a name invented on the client.
        const caseLabels: Record<string, string> = {};
        for (const doc of vaultDocuments) {
          if (doc.caseId && doc.clientLabel && !caseLabels[doc.caseId]) {
            caseLabels[doc.caseId] = doc.clientLabel;
          }
        }
        return {
          accountId: typeof body.accountId === "string" ? body.accountId : null,
          renewals: Array.isArray(body.renewals) ? body.renewals : [],
          renewalsError:
            typeof body.renewalsError === "string" ? body.renewalsError : null,
          vaultDocuments,
          vaultError: typeof body.vaultError === "string" ? body.vaultError : null,
          referralLeads: Array.isArray(body.referralLeads)
            ? body.referralLeads
            : [],
          referralsError:
            typeof body.referralsError === "string" ? body.referralsError : null,
          referralCode:
            typeof body.referralCode === "string" ? body.referralCode : null,
          storefrontSlug:
            typeof body.storefrontSlug === "string" ? body.storefrontSlug : null,
          caseLabels,
        };
      } catch {
        return {
          accountId: null,
          renewals: [],
          renewalsError: READ_ERRORS.renewals,
          vaultDocuments: [],
          vaultError: READ_ERRORS.vault,
          referralLeads: [],
          referralsError: READ_ERRORS.referrals,
          referralCode: null,
          storefrontSlug: null,
          caseLabels: {},
        };
      }
    })();
  }
  return cached;
}

function useProfessionalHome(): ProfessionalHomeData | null | undefined {
  const [data, setData] = useState<ProfessionalHomeData | null | undefined>(
    undefined,
  );
  useEffect(() => {
    let cancelled = false;
    void loadProfessionalHome().then((d) => {
      if (!cancelled) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return data;
}

export function ProfessionalRenewalRadar() {
  const data = useProfessionalHome();
  return (
    <RenewalRadarSection
      renewals={data?.renewals ?? []}
      caseLabels={data?.caseLabels}
      error={data?.renewalsError ?? null}
      audience="professional"
    />
  );
}

export function ProfessionalVaultExpiry() {
  const data = useProfessionalHome();
  return (
    <VaultExpirySection
      documents={data?.vaultDocuments ?? []}
      error={data?.vaultError ?? null}
      audience="professional"
    />
  );
}

export function ProfessionalReferralCard() {
  const data = useProfessionalHome();
  return (
    <>
      <div className="mt-4">
        <ClientInviteCard
          invitedBy={data?.accountId ?? ""}
          referralCode={data?.referralCode ?? null}
        />
      </div>
      <div className="mt-4">
        <ReferralCard
          leads={data?.referralLeads ?? []}
          referrerAccountId={data?.accountId ?? null}
          referralCode={data?.referralCode ?? null}
          storefrontSlug={data?.storefrontSlug ?? null}
          error={data?.referralsError ?? null}
        />
      </div>
    </>
  );
}
