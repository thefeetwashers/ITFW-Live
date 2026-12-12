// Document Preparer Command Center — client-side composition.
// Professional roles only (preparer / attorney / DOJ nonprofit /
// law student). Real data only: assigned cases from GET /api/my-cases
// and renewals / vault / referrals from GET /api/preparer-dashboard.
// The role gate is server-side — both routes read the caller's role
// from the verified Bearer token and 401/403 everyone else — and this
// component renders an honest sign-in / professional-only state when
// the gate refuses, never demo content. No example case, client, or
// receipt is ever rendered here.
// NOTE (Dec 3, 2026): a true server-component role gate is impossible
// on this page — the browser session lives in localStorage, no route
// sets a cookie, and no server page can read the session. The gate
// therefore lives in the API routes (server-side, token-verified) and
// the render gate here, which trusts only what those routes return.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import type { RenewalInput } from "@/lib/renewals";
import type { VaultDocumentInput } from "@/lib/vaultExpiry";
import type { ReferralLeadRow } from "@/lib/referrals";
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
import CommandCenterNav from "@/components/preparer/CommandCenterNav";
import FilingDeskQueue from "@/components/preparer/FilingDeskQueue";
import ServiceCatalogFull from "@/components/preparer/ServiceCatalogFull";
import PathTo20kPanel from "@/components/preparer/PathTo20kPanel";
import MarketingEnginePanel from "@/components/preparer/MarketingEnginePanel";
import ShipmentCreateForm from "@/components/preparer/ShipmentCreateForm";
import MissingItemsTracker from "@/components/preparer/MissingItemsTracker";
import DocumentReviewQueue from "@/components/preparer/DocumentReviewQueue";
import MissingDocAutopilotPanel from "@/components/preparer/MissingDocAutopilotPanel";
import InvoiceActions from "@/components/preparer/InvoiceActions";
import BusinessToolsPanel from "@/components/preparer/BusinessToolsPanel";
import AppointmentsRenewals from "@/components/preparer/AppointmentsRenewals";
import ReferralCard from "@/components/portal/ReferralCard";
import PreparerProfileCard from "@/components/preparer/PreparerProfileCard";
import CommunicationHubPreparer from "@/components/preparer/CommunicationHubPreparer";
import DashboardEmailComposer from "@/components/comms/DashboardEmailComposer";
import CaseStatusSync from "@/components/preparer/CaseStatusSync";
import CaseStatusInlineChecker from "@/components/case-status/CaseStatusInlineChecker";
import ServiceAgreementCountersign from "@/components/preparer/ServiceAgreementCountersign";
import TrialBanner from "@/components/TrialBanner";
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
import {apiUrl, appPath} from "@/lib/apiPath";
import {
  LeadsPipelineSummary,
  TodayRemindersBanner,
} from "@/components/dashboard/DashboardEmbeds";

type TabId =
  | "command"
  | "leads"
  | "visa"
  | "profile"
  | "communicate"
  | "escalate"
  | "catalog"
  | "revenue"
  | "marketing";

// Secondary destinations not in the Command Center bar (Dec 11,
// 2026): the bar carries Pipeline / Cases / Catalog / Leads /
// Messages / Revenue / Marketing; these three keep their tab
// content and get a slim row under the bar.
const TAB_IDS: TabId[] = [
  "command",
  "leads",
  "visa",
  "profile",
  "communicate",
  "escalate",
  "catalog",
  "revenue",
  "marketing",
];

const SECONDARY_TABS: { id: TabId; label: string }[] = [
  { id: "visa", label: "Visa Bulletin & Templates" },
  { id: "profile", label: "My Public Profile" },
  { id: "escalate", label: "Escalation & Handoff" },
];

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

type GateState = "loading" | "allowed" | "signed-out" | "not-professional" | "unavailable";

export default function PreparerDashboard() {
  const [tab, setTab] = useState<TabId>("command");

  // Sidebar deep-link (Dec 12, 2026): the back-office rail points
  // at this dashboard with the tab (and panel) named in the query
  // string — ?tab=catalog, ?tab=command&panel=cc-filing-desk. On
  // mount the tab is set from the URL; the panel then scrolls into
  // view once the gated content has mounted — the fingertips bar's
  // set-then-scroll pattern, retried while the role gate resolves.
  // An unknown tab or panel is ignored: the dashboard opens on its
  // default tab exactly as before.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("tab");
    if (wanted && (TAB_IDS as string[]).includes(wanted)) {
      setTab(wanted as TabId);
    }
    const panel = params.get("panel");
    if (!panel) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const el = document.getElementById(panel);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        window.clearInterval(timer);
      } else if (tries >= 20) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
    // Mount-only: the URL is read once, when the dashboard opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Role gate (Dec 3, 2026 honesty fix, audit blocker B6): the gate
  // decision comes from the server — GET /api/my-cases returns the
  // caller's role from the verified Bearer token. "allowed" only for
  // preparer / attorney / nonprofit / law_student. Every other state
  // renders an honest note below and NO dashboard content, never
  // demo content. A client sees the professional-only state; a
  // signed-out visitor sees the sign-in state; admin/founder see
  // the professional-only state (they have /admin pages).
  const [gateState, setGateState] = useState<GateState>("loading");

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

  // Command Center sections (Dec 3, 2026 honesty fix): real rows
  // from GET /api/preparer-dashboard — renewals, vault documents,
  // referral leads, the caller's own referral code and storefront
  // slug. Each section also carries an error string: when set, the
  // section says the data could not be read instead of claiming
  // "nothing on file". An empty array with no error means nothing
  // is on file.
  const [renewals, setRenewals] = useState<RenewalInput[]>([]);
  const [renewalsError, setRenewalsError] = useState<string | null>(null);
  const [vaultDocuments, setVaultDocuments] = useState<VaultDocumentInput[]>([]);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [referralLeads, setReferralLeads] = useState<ReferralLeadRow[]>([]);
  const [referralsError, setReferralsError] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [storefrontSlug, setStorefrontSlug] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setGateState("unavailable");
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setGateState("signed-out");
        return;
      }
      try {
        const res = await fetch(apiUrl("/api/my-cases"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          accountId?: string;
          role?: string;
          cases?: MyCaseSummary[];
        };
        if (cancelled) return;
        if (res.status === 401 || !res.ok || !body.ok) {
          setGateState(res.status === 401 ? "signed-out" : "unavailable");
          return;
        }
        const role = typeof body.role === "string" ? body.role : "";
        if (!PROFESSIONAL_ROLES.includes(role)) {
          setGateState("not-professional");
          return;
        }
        setProfessionalId(typeof body.accountId === "string" ? body.accountId : null);
        const cases = Array.isArray(body.cases) ? body.cases : [];
        setAssignedCases(cases);
        setOpenCaseId(cases[0]?.id ?? null);
        setGateState("allowed");
        // Command Center sections — same token, same server-side
        // role gate, via GET /api/preparer-dashboard.
        try {
          const dashRes = await fetch(apiUrl("/api/preparer-dashboard"), {
            headers: { Authorization: `Bearer ${token}` },
          });
          const dash = (await dashRes.json()) as {
            ok?: boolean;
            renewals?: RenewalInput[];
            renewalsError?: string | null;
            vaultDocuments?: VaultDocumentInput[];
            vaultError?: string | null;
            referralLeads?: ReferralLeadRow[];
            referralsError?: string | null;
            referralCode?: string | null;
            storefrontSlug?: string | null;
          };
          if (cancelled || !dashRes.ok || !dash.ok) return;
          setRenewals(Array.isArray(dash.renewals) ? dash.renewals : []);
          setRenewalsError(typeof dash.renewalsError === "string" ? dash.renewalsError : null);
          setVaultDocuments(Array.isArray(dash.vaultDocuments) ? dash.vaultDocuments : []);
          setVaultError(typeof dash.vaultError === "string" ? dash.vaultError : null);
          setReferralLeads(Array.isArray(dash.referralLeads) ? dash.referralLeads : []);
          setReferralsError(typeof dash.referralsError === "string" ? dash.referralsError : null);
          setReferralCode(typeof dash.referralCode === "string" ? dash.referralCode : null);
          setStorefrontSlug(typeof dash.storefrontSlug === "string" ? dash.storefrontSlug : null);
        } catch {
          // Sections keep their honest empty state; a failed fetch
          // is reported as a read error on the sections below.
          if (!cancelled) {
            setRenewalsError("Renewals could not be read. Try again in a moment.");
            setVaultError("Vault documents could not be read. Try again in a moment.");
            setReferralsError("Referral leads could not be read. Try again in a moment.");
          }
        }
      } catch {
        if (!cancelled) setGateState("unavailable");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fingertips bar (flagship pass, Dec 12, 2026): jump from any
  // tab back to the Command tab panel the preparer wants — the
  // tab mounts first, then the panel scrolls into view.
  const goCommandPanel = (id: string) => {
    setTab("command");
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const openCase = assignedCases.find((c) => c.id === openCaseId) ?? null;
  const caseLabel = (c: MyCaseSummary) =>
    `${c.forms.join(", ") || "Case"} — ${c.client?.fullName ?? "Client"}`;
  const caseLabels = Object.fromEntries(
    assignedCases.map((c) => [c.id, caseLabel(c)]),
  );

  if (gateState === "loading") {
    return (
      <p
        role="status"
        className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600"
      >
        Checking your sign-in and role…
      </p>
    );
  }
  if (gateState === "signed-out") {
    return (
      <p
        role="status"
        className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
      >
        Sign in to see your Command Center.{" "}
        <a href={appPath("/login")} className="font-semibold text-blue-700 underline">
          Sign in
        </a>
      </p>
    );
  }
  if (gateState === "not-professional") {
    return (
      <p
        role="status"
        className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
      >
        This Command Center is for document preparers, attorneys,
        DOJ-accredited nonprofits and supervised law students. Your
        cases are in the{" "}
        <a href={appPath("/portal")} className="font-semibold text-blue-700 underline">
          Client Portal
        </a>
        .
      </p>
    );
  }
  if (gateState === "unavailable") {
    return (
      <p
        role="status"
        className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
      >
        Your Command Center could not be read right now. Try again in a
        moment — nothing here is shown as example data.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <TrialBanner />
      <UplBadge />
      <CommandCenterNav active={tab} onSelect={(id) => setTab(id as TabId)} />
      <div className="flex flex-wrap gap-2">
        {SECONDARY_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => setTab(t.id)}
            className={
              "rounded-lg border px-3 py-1 text-xs font-medium " +
              (tab === t.id
                ? // Accessibility (Dec 12, 2026, Sweep B item 4):
                  // white on cmd-sky2 (#0ea5e9) measures 2.77:1 —
                  // below WCAG AA for this 12px text. Slate-950 on
                  // the same sky measures ~7.9:1 and matches the
                  // OwnerViewSwitch active pill (bg-cmd-sky
                  // text-slate-950).
                  "border-cmd-sky2 bg-cmd-sky2 font-semibold text-slate-950"
                : "border-cmd-line2 bg-cmd-card text-slate-200 hover:border-cmd-sky")
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Fingertips bar (flagship pass, Dec 12, 2026): the
          most-used Command Center actions, one tap from where
          the preparer stands, on every tab — open the open case's
          workspace, add a note, create a shipment, check the
          catalog price. Every stop is a panel or page that
          already exists; nothing new is wired here. */}
      <div className="flex flex-wrap gap-2" aria-label="Quick actions">
        {openCaseId ? (
          <a
            href={appPath(`/portal/case/${openCaseId}/workspace`)}
            className="rounded-xl bg-cmd-gold px-4 py-2 text-sm font-bold text-amber-950 hover:bg-amber-300"
          >
            Open the case workspace
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => goCommandPanel("cc-case-notes")}
          className="rounded-xl border border-cmd-line2 bg-cmd-card2 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-cmd-sky"
        >
          Add a note
        </button>
        <button
          type="button"
          onClick={() => goCommandPanel("cc-shipment")}
          className="rounded-xl border border-cmd-line2 bg-cmd-card2 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-cmd-sky"
        >
          Create a shipment
        </button>
        <button
          type="button"
          onClick={() => setTab("catalog")}
          className="rounded-xl border border-cmd-line2 bg-cmd-card2 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-cmd-sky"
        >
          Check the catalog price
        </button>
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
              Wired to the open assigned case (Dec 3, 2026 honesty
              fix): with a real case id the draft-email / status-update
              actions post against it; with no open case they honestly
              say they need one instead of posting against a demo id. */}
          <OneClickActions
            caseId={openCaseId}
            caseLabel={openCase ? caseLabel(openCase) : undefined}
          />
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
          {/* Case Status Online (Dec 4, 2026): the USCIS checker
              inline on the open case — the professional clicks the
              case and checks the receipt here, without leaving the
              dashboard. Same panel as the client case card; the
              save button writes the checked status to the case +
              case_watch through POST /api/case-status. */}
          {openCaseId ? (
            <CaseStatusInlineChecker
              caseId={openCaseId}
              formLabel={openCase?.forms[0]}
              canSave
            />
          ) : null}
          {/* Mailing records (Dec 11, 2026): record what was mailed
              for the open case (POST /api/case-shipments) with the
              verified USCIS lockbox suggestion. The form handles a
              null caseId itself with an honest note. */}
          <div id="cc-shipment" className="scroll-mt-4">
            <ShipmentCreateForm
              caseId={openCaseId}
              caseLabel={openCase ? caseLabel(openCase) : undefined}
            />
          </div>
          {/* Filing Companion (Dec 4, 2026): the per-case guided
              walkthrough for the open assigned case — the client
              files in their own myUSCIS account, or on paper, with
              the prepared answers in order. */}
          {openCaseId ? (
            <p className="mt-3 text-sm">
              <a
                href={appPath(`/portal/filing-companion?caseId=${openCaseId}`)}
                className="font-semibold text-blue-700 underline"
              >
                Filing Companion →
              </a>
              {" · "}
              {/* Case workspace (Dec 4, 2026, prof-missing-pieces
                  build, part B): the single-case workspace for the
                  open assigned case. */}
              <a
                href={appPath(`/portal/case/${openCaseId}/workspace`)}
                className="font-semibold text-blue-700 underline"
              >
                Case workspace →
              </a>
            </p>
          ) : null}
          {/* Service agreement countersign (Dec 4, 2026, part C):
              after the client signs, the assigned professional
              countersigns here. Students never countersign. */}
          {openCaseId ? (
            <ServiceAgreementCountersign caseId={openCaseId} />
          ) : null}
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
          <RenewalRadarSection
            renewals={renewals}
            audience="professional"
            caseLabels={caseLabels}
            error={renewalsError}
          />
          <FeeWaiverCheckerSection audience="professional" />
          <TotalCostEstimatorSection audience="professional" />
          <VaultExpirySection
            documents={vaultDocuments}
            audience="professional"
            error={vaultError}
          />
          <PermissionsPanel role="preparer" />
          {/* Unified thread — the open assigned case only (Dec 3, 2026
              honesty fix). The thread starts empty (initialMessages
              is []) — no example messages are ever shown as a real
              client's words. No open case → an honest note, never a
              demo thread. */}
          {openCaseId ? (
            <UnifiedThread
              caseId={openCaseId}
              caseLabel={openCase ? caseLabel(openCase) : "Case"}
              viewerRole="preparer"
              viewerName="You (Document Preparer)"
              clientLanguage="es"
              initialMessages={[]}
            />
          ) : (
            <p
              role="status"
              className="rounded border border-slate-300 bg-white p-3 text-sm text-slate-600"
            >
              No open case yet — the message thread appears here once a
              case is assigned to you. Nothing here is example data.
            </p>
          )}
          <DailyCommand />
          <ClientIdentityCard />
          <div id="cc-case-notes" className="scroll-mt-4">
            <CaseTodoNotes
              caseId={openCaseId}
              caseLabel={openCase ? caseLabel(openCase) : undefined}
            />
          </div>
          <div id="cc-rfe" className="scroll-mt-4">
            <RfeTracker
              caseId={openCaseId}
              caseLabel={openCase ? caseLabel(openCase) : undefined}
            />
          </div>
          {/* Document review queue (Dec 3, 2026 — professional
              dashboards): the REAL review tool — accept / request a
              retake (with a trilingual note) / mark under review.
              MissingItemsTracker stays below as the labelled
              template browser; this queue is what actually changes
              review_status. */}
          <div id="cc-doc-review" className="scroll-mt-4">
            <DocumentReviewQueue />
          </div>
          <MissingItemsTracker />
          {/* Missing-Document Autopilot (Dec 10, 2026): per-document
              state + escalation stage + human-call-task indicator.
              Props-driven; renders labelled EXAMPLE rows until the
              dashboard is wired to live missing-item records. */}
          <MissingDocAutopilotPanel />
          <div id="cc-payments" className="scroll-mt-4 space-y-6">
            <BillingPipeline />
            <InvoiceActions />
          </div>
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
              /api/professionals/invite-client). Wired to the signed-in
              professional's real account id and referral code (Dec 3,
              2026 honesty fix); the card shows its signed-in prompt
              until the id is known. */}
          <ClientInviteCard invitedBy={professionalId ?? ""} referralCode={referralCode} />
          {/* Google Calendar / Drive / Gmail — connection UI + real
              OAuth flow (src/lib/googleOAuth.ts). The account id comes
              from the signed-in professional (Dec 3, 2026 honesty
              fix); the panel falls back to /api/me when it is null.
              Every product shows "Not connected" until the connection
              is made. */}
          <GoogleConnectionsPanel accountId={professionalId} />
          <ComplianceGuardrails />
          <AgencyChecklists />
          {/* Part 2 — NVC & Consular Processing Engine + 6 extra modules */}
          <CeacTracker />
          <ServiceCatalog />
          <NvcDualTrackChecklist />
          <InterviewReadinessTracker />
          <PostArrivalTracker />
          <div id="cc-deadlines" className="scroll-mt-4">
            <DeadlineRadar />
          </div>
          <TranslationPhotoTracker />
          <TranslationOrders />
          <FamilyTreeRoster />
          <AppointmentsRenewals />
          {/* Refer-a-Family — counts from REAL preparer_leads rows only
              (Dec 3, 2026 honesty fix: the caller's own referred leads,
              referral code and storefront slug from
              GET /api/preparer-dashboard). "Referral reward: to be
              announced by the founder" — no amount invented. */}
          <ReferralCard
            leads={referralLeads}
            referrerAccountId={professionalId}
            referralCode={referralCode}
            storefrontSlug={storefrontSlug}
            error={referralsError}
          />
          {/* Filing Desk queue (Part 7, Dec 11, 2026): incoming
              Desk cases from attorneys / DOJ reps — distinct from
              Main House cases; the API scopes visibility
              (founder/admin all, a preparer only their assigned). */}
          <div id="cc-filing-desk" className="scroll-mt-4">
            <FilingDeskQueue />
          </div>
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
      ) : tab === "catalog" ? (
        <ServiceCatalogFull />
      ) : tab === "revenue" ? (
        <PathTo20kPanel />
      ) : tab === "marketing" ? (
        <MarketingEnginePanel />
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
          <AskNipteiChat
            context="professional"
            caseId={openCaseId ?? undefined}
            professionalId={professionalId ?? undefined}
          />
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
