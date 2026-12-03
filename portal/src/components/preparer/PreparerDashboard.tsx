// Document Preparer Command Center — client-side composition.
// Preparer role only. All data on this page is example data until
// Supabase is connected; the banner in the page states that.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import ClientIdentityCard from "@/components/preparer/ClientIdentityCard";
import BillingPipeline from "@/components/preparer/BillingPipeline";
import AgencyNumberHub from "@/components/preparer/AgencyNumberHub";
import FamilyInviteManager from "@/components/preparer/FamilyInviteManager";
import ComplianceGuardrails from "@/components/preparer/ComplianceGuardrails";
import AgencyChecklists from "@/components/preparer/AgencyChecklists";
import LeadSheet from "@/components/preparer/LeadSheet";
import LeadLifecycle from "@/components/preparer/LeadLifecycle";
import LeadFollowUp from "@/components/preparer/LeadFollowUp";
import DailyCommand from "@/components/preparer/DailyCommand";
import CaseTodoNotes from "@/components/preparer/CaseTodoNotes";
import RfeTracker from "@/components/preparer/RfeTracker";
import MissingItemsTracker from "@/components/preparer/MissingItemsTracker";
import InvoiceActions from "@/components/preparer/InvoiceActions";
import BusinessToolsPanel from "@/components/preparer/BusinessToolsPanel";
import AppointmentsRenewals from "@/components/preparer/AppointmentsRenewals";
import ReferralCard from "@/components/portal/ReferralCard";
import PreparerProfileCard from "@/components/preparer/PreparerProfileCard";
import CommunicationHubPreparer from "@/components/preparer/CommunicationHubPreparer";
import DashboardEmailComposer from "@/components/comms/DashboardEmailComposer";
import CaseStatusSync from "@/components/preparer/CaseStatusSync";
import AttorneyHandoff from "@/components/preparer/AttorneyHandoff";
import StudentSupervisionGuardrail from "@/components/preparer/StudentSupervisionGuardrail";
import VisaBulletinManager from "@/components/preparer/VisaBulletinManager";
import TemplateVerification from "@/components/admin/TemplateVerification";
import { UplBadge } from "@/components/preparer/UplBadge";
import CeacTracker from "@/components/portal/CeacTracker";
import ServiceCatalog from "@/components/portal/ServiceCatalog";
import NvcDualTrackChecklist from "@/components/portal/NvcDualTrackChecklist";
import InterviewReadinessTracker from "@/components/portal/InterviewReadinessTracker";
import PostArrivalTracker from "@/components/portal/PostArrivalTracker";
import DeadlineRadar from "@/components/portal/DeadlineRadar";
import TranslationPhotoTracker from "@/components/portal/TranslationPhotoTracker";
import TranslationOrders from "@/components/portal/TranslationOrders";
import FamilyTreeRoster from "@/components/portal/FamilyTreeRoster";
import UnifiedThread from "@/components/comms/UnifiedThread";
import PermissionsPanel from "@/components/comms/PermissionsPanel";
import CaseCommandPanel from "@/components/nextstep/CaseCommandPanel";
import OneClickActions from "@/components/nextstep/OneClickActions";
import NotificationInbox from "@/components/nextstep/NotificationInbox";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";
import AskNipteiByoSettings from "@/components/copilot/AskNipteiByoSettings";
import GoogleConnectionsPanel from "@/components/google/GoogleConnectionsPanel";
import ClientInviteCard from "@/components/pro/ClientInviteCard";
import RenewalRadarSection from "@/components/dashboard/RenewalRadarSection";
import FeeWaiverCheckerSection from "@/components/dashboard/FeeWaiverCheckerSection";
import TotalCostEstimatorSection from "@/components/dashboard/TotalCostEstimatorSection";
import VaultExpirySection from "@/components/dashboard/VaultExpirySection";
import {
  LeadsPipelineSummary,
  TodayRemindersBanner,
} from "@/components/dashboard/DashboardEmbeds";

type TabId = "command" | "leads" | "visa" | "profile" | "communicate" | "escalate";

const TABS: { id: TabId; label: string }[] = [
  { id: "command", label: "Command Center" },
  { id: "leads", label: "Lead Sheet" },
  { id: "visa", label: "Visa Bulletin & Templates" },
  { id: "profile", label: "My Public Profile" },
  { id: "communicate", label: "Communication Hub" },
  { id: "escalate", label: "Escalation & Handoff" },
];

export default function PreparerDashboard() {
  const [tab, setTab] = useState<TabId>("command");

  // Open case for the Communication Hub email composer (Dec 1, 2026
  // fix): the composer was rendered with hardcoded null ids, so Send
  // could never enable — the live Gmail test proved every UI path
  // failed to load a case into it.
  // The assigned cases come from the same GET /api/my-cases the
  // AssignedCasesSection above this dashboard uses (one extra fetch
  // here — the page mounts the two as siblings with no shared
  // state). The first assigned case is the open one; with several
  // cases the preparer picks one in the small selector on the
  // communicate tab. No cases (or fetch failed / signed out) → the
  // ids stay null and the composer keeps its honest "needs a real
  // open case" message — no fake case is ever passed.
  const [assignedCases, setAssignedCases] = useState<MyCaseSummary[]>([]);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [professionalId, setProfessionalId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const res = await fetch("/api/my-cases", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          accountId?: string;
          cases?: MyCaseSummary[];
        };
        if (cancelled || !res.ok || !body.ok) return;
        setProfessionalId(typeof body.accountId === "string" ? body.accountId : null);
        const cases = Array.isArray(body.cases) ? body.cases : [];
        setAssignedCases(cases);
        setOpenCaseId(cases[0]?.id ?? null);
      } catch {
        // Cases unreadable — the composer keeps its honest no-case
        // state instead of inventing one.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const openCase = assignedCases.find((c) => c.id === openCaseId) ?? null;
  const caseLabel = (c: MyCaseSummary) =>
    `${c.forms.join(", ") || "Case"} — ${c.client?.fullName ?? "Client"}`;

  return (
    <div className="space-y-6">
      <UplBadge />
      <div role="tablist" aria-label="Preparer dashboard sections" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={
              "rounded-lg border px-4 py-2 text-sm font-medium " +
              (tab === t.id
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:border-blue-400")
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "command" ? (
        <div className="space-y-6">
          {/* Final sweep (Nov 28, 2026): next step FIRST. The
              CaseCommandPanel (next step -> colour checklist -> payment)
              now leads this tab; the thread, Daily Command and
              permissions follow it instead of burying it. */}
          <CaseCommandPanel
            role="preparer"
            route="outside_us"
            clientLanguage="es"
            showDailyCommand={false}
            showComms={false}
            canEditRoute
            guide="professional"
          />
          {/* One-click actions + notification inbox, beside the panel.
              No real case id exists in this example build, so the
              draft-email / status-update actions honestly say they need
              an open case instead of posting against the example id;
              chat and checklist links work. Pass a real case id here
              once the command tab loads a real case. */}
          <OneClickActions caseLabel="Example Client A — I-130 (EXAMPLE — no real case id yet)" />
          {/* Case status sync + USCIS Sandbox check (Dec 3, 2026
              mount fix): CaseStatusSync was built with the "Check
              live (sandbox)" button but mounted NOWHERE, so the
              button was unreachable in the UI — a live test of the
              cf69b037 deployment found it on no tab. It now mounts
              here, on the default Command Center tab, for the open
              assigned case — the same open-case state the email
              composer uses. The panel derives the professional from
              the session token (it already Bearer-hardens); no
              professionalId is passed. Manual entry (Save & Sync +
              draft-email) and the sandbox labelling
              (source: uscis_sandbox, mock: true) are unchanged. With
              no assigned case the panel is not rendered at all — an
              honest note shows instead, never example content. */}
          {openCaseId ? (
            <CaseStatusSync
              caseId={openCaseId}
              clientFullName={openCase?.client?.fullName}
              formLabel={openCase?.forms[0]}
            />
          ) : (
            <p
              role="status"
              className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600"
            >
              No open case yet — case status and the USCIS Sandbox check
              appear here once a case is assigned to you. Nothing here
              is example data.
            </p>
          )}
          <NotificationInbox />
          {/* EXPERT FEATURES, INSIDE THE DASHBOARD (Nov 28, 2026) —
              on the Command Center tab itself (the default tab), never
              hidden in a submenu: Renewal & Expiry Radar for every
              client in the pipeline (soonest first), the I-912 fee
              waiver check result per client, the Total Cost Estimator
              per case, vault expiry flags, and the live leads +
              pipeline summary. No rows are invented: with nothing on
              file each section shows its honest empty state. */}
          <TodayRemindersBanner />
          <LeadsPipelineSummary role="preparer" />
          <RenewalRadarSection renewals={[]} audience="professional" />
          <FeeWaiverCheckerSection audience="professional" />
          <TotalCostEstimatorSection audience="professional" />
          <VaultExpirySection documents={[]} audience="professional" />
          <PermissionsPanel role="preparer" />
          <UnifiedThread
            caseId="example-case-1"
            caseLabel="Example Client A — I-130 (EXAMPLE)"
            viewerRole="preparer"
            viewerName="You (Document Preparer)"
            clientLanguage="es"
          />
          <DailyCommand />
          <ClientIdentityCard />
          <CaseTodoNotes />
          <RfeTracker />
          <MissingItemsTracker />
          <BillingPipeline />
          <InvoiceActions />
          {/* Business tools (Nov 28, 2026) — own-Stripe status, calendar,
              e-sign, per-client vault, unread-per-case, invoice list,
              client search, monthly summary. No live account is wired
              in here yet, so every section shows its honest empty /
              not-connected state until real rows exist. */}
          <BusinessToolsPanel />
          <AgencyNumberHub />
          <FamilyInviteManager />
          {/* Invite your own client — reuses the family_invites magic
              invite + 6-digit code system (POST
              /api/professionals/invite-client). No account id is
              known in this example build, so the card shows its
              signed-in prompt until a real account id is passed. */}
          <ClientInviteCard invitedBy="" referralCode={null} />
          {/* Google Calendar / Drive / Gmail — connection UI + real
              OAuth flow (src/lib/googleOAuth.ts). The Google Cloud
              OAuth client is not set up yet, so every product shows
              "Not connected" until the founder finishes it. */}
          <GoogleConnectionsPanel accountId="" profileId="" />
          <ComplianceGuardrails />
          <AgencyChecklists />
          {/* Part 2 — NVC & Consular Processing Engine + 6 extra modules */}
          <CeacTracker />
          <ServiceCatalog />
          <NvcDualTrackChecklist />
          <InterviewReadinessTracker />
          <PostArrivalTracker />
          <DeadlineRadar />
          <TranslationPhotoTracker />
          <TranslationOrders />
          <FamilyTreeRoster />
          <AppointmentsRenewals />
          {/* Refer-a-Family — counts from REAL preparer_leads rows only.
              No leads are loaded in this example build, so the card shows
              0 referred / 0 became clients with the honest empty state,
              and "Referral reward: to be announced by the founder". */}
          <ReferralCard
            leads={[]}
            referrerAccountId={null}
            referralCode={null}
            storefrontSlug={null}
          />
        </div>
      ) : tab === "leads" ? (
        <div className="space-y-6">
          <LeadSheet />
          <LeadFollowUp />
          <LeadLifecycle />
        </div>
      ) : tab === "visa" ? (
        <div className="space-y-6">
          <VisaBulletinManager />
          <TemplateVerification />
        </div>
      ) : tab === "profile" ? (
        <PreparerProfileCard />
      ) : tab === "communicate" ? (
        <div className="space-y-6">
          <CommunicationHubPreparer />
          {/* In-dashboard email (Nov 28, 2026) — email the client from
              this dashboard, or send a one-click system draft. The
              composer gets the open case from the preparer's assigned
              cases (GET /api/my-cases): first assigned case by
              default, or the one picked in the selector below when
              there are several. With no assigned cases the composer
              keeps its honest "needs a real open case" note and Send
              stays disabled — no fake case is ever passed. */}
          {assignedCases.length > 1 ? (
            <label className="block text-sm font-medium">
              Emailing about
              <select
                value={openCaseId ?? ""}
                onChange={(e) => setOpenCaseId(e.target.value || null)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {assignedCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {caseLabel(c)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <DashboardEmailComposer
            caseId={openCaseId}
            professionalId={professionalId}
            caseLabel={openCase ? `Emailing about ${caseLabel(openCase)}.` : undefined}
          />
          {/* Ask NIPTEI copilot — professional view: BYO Chat AI
              settings + copilot preview. Non-AI FAQ answers in this
              build (OpenRouter NOT connected). */}
          <AskNipteiByoSettings profileLabel="Document Preparer — your own chat AI (BYO). Example profile only." />
          <AskNipteiChat context="professional" caseId="example-case-1" />
        </div>
      ) : (
        <div className="space-y-6">
          <AttorneyHandoff />
          <StudentSupervisionGuardrail />
        </div>
      )}
    </div>
  );
}
