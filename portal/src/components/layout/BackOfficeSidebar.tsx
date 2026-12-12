// Back-office sidebar — the persistent left rail of the signed-in
// portal (sidebar pass, Dec 12, 2026; founder approved the
// blueprint "Portal Blueprint — Sidebar & Every Room" — "Build the
// sidebar like this").
//
// The rail stands in the signed-in shell family: the professional
// dashboards (through ProfessionalDashboardShell), the /pipeline
// page, and the /admin Owner family. It is built from the flagship
// pass's ONE token set (cmd palette + .cc-chip family) — no second
// palette, no new framework.
//
// ROOMS: the groups and labels are the blueprint's, room for room.
// A room with a real destination links to it — a route that exists,
// or the Command Center with its tab (and panel) named in the
// query string, the deep-link the dashboard now honours. A room
// whose destination does NOT exist yet (Books & Taxes, Email
// Templates, Phone Log, Complaint Flags, Audit Log Viewer, The
// Two-House Wall) is drawn as an honest status row with its chip —
// never as a working link, never a fabricated route (no-duplicate /
// nothing-invented rules). Its chip says where it stands: Live,
// Partial, Building, Founder-gated, Missing.
//
// GATING: the rail self-fetches GET /api/me exactly like
// OwnerViewSwitch does — the role and the founder flag are computed
// server-side from the account row; the client supplies neither.
// It renders NOTHING while loading, on any error, signed out, and
// for a client session (the client portal keeps its own
// PortalShell sidebar). The professional rooms surface for the
// professional roles the Command Center itself allows; the OWNER
// group renders ONLY for the founder's own session or an admin
// session. The rail only ever SURFACES destinations — every
// destination keeps its own gate, and nothing here grants access.
//
// The wall (the blueprint's own note): every room here shows only
// accounts connected to the signed-in person. No room on this
// sidebar opens another house's client.
"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getSupabase } from "@/lib/supabase";
import { apiUrl, appPath } from "@/lib/apiPath";

type ChipKind = "ready" | "pending" | "founder" | "example";

export interface SidebarRoom {
  label: string;
  /** App-relative destination. Absent = honest status row, no link. */
  href?: string;
  chip: ChipKind;
  chipLabel: "Live" | "Partial" | "Building" | "Founder-gated" | "Missing";
  /** Route prefixes that mark this room as the standing one. */
  paths?: string[];
  /** With paths: match the pathname exactly (no prefix children). */
  exact?: boolean;
  /** Command Center deep-link state that marks this room. */
  tab?: string;
  panel?: string;
  hash?: string;
}

export interface SidebarGroup {
  heading: string;
  rooms: SidebarRoom[];
}

const DASH = "/preparer-dashboard";
const tabHref = (tab: string, panel?: string) =>
  panel ? `${DASH}?tab=${tab}&panel=${panel}` : `${DASH}?tab=${tab}`;

export const PROFESSIONAL_GROUPS: SidebarGroup[] = [
  {
    heading: "Today",
    rooms: [
      { label: "My Day", href: "/today", chip: "ready", chipLabel: "Live", paths: ["/today"] },
      {
        label: "Deadlines",
        href: tabHref("command", "cc-deadlines"),
        chip: "ready",
        chipLabel: "Live",
        panel: "cc-deadlines",
      },
    ],
  },
  {
    heading: "Casework",
    rooms: [
      { label: "Pipeline", href: "/pipeline", chip: "ready", chipLabel: "Live", paths: ["/pipeline"] },
      { label: "Cases", href: DASH, chip: "ready", chipLabel: "Live", tab: "command" },
      {
        label: "Document Review",
        href: tabHref("command", "cc-doc-review"),
        chip: "ready",
        chipLabel: "Live",
        panel: "cc-doc-review",
      },
      {
        label: "Checklists · 112 Forms",
        href: tabHref("catalog"),
        chip: "pending",
        chipLabel: "Building",
        tab: "catalog",
      },
      {
        label: "RFE Tracker",
        href: tabHref("command", "cc-rfe"),
        chip: "ready",
        chipLabel: "Live",
        panel: "cc-rfe",
      },
      {
        label: "Filing Desk",
        href: tabHref("command", "cc-filing-desk"),
        chip: "pending",
        chipLabel: "Partial",
        panel: "cc-filing-desk",
      },
      {
        label: "Shipments & Lockbox",
        href: tabHref("command", "cc-shipment"),
        chip: "ready",
        chipLabel: "Live",
        panel: "cc-shipment",
      },
    ],
  },
  {
    heading: "Clients & Leads",
    rooms: [
      { label: "Clients", href: `${DASH}#cc-clients`, chip: "ready", chipLabel: "Live", hash: "cc-clients" },
      { label: "Leads · CRM", href: tabHref("leads"), chip: "pending", chipLabel: "Partial", tab: "leads" },
      { label: "Messages", href: tabHref("communicate"), chip: "pending", chipLabel: "Partial", tab: "communicate" },
    ],
  },
  {
    heading: "Money",
    rooms: [
      {
        label: "Payments",
        href: tabHref("command", "cc-payments"),
        chip: "ready",
        chipLabel: "Live",
        panel: "cc-payments",
      },
      // No Books & Taxes page exists yet — the blueprint draws the
      // room as a Partial status row, and so does the rail.
      { label: "Books & Taxes", chip: "pending", chipLabel: "Partial" },
      { label: "Path to $20K", href: tabHref("revenue"), chip: "ready", chipLabel: "Live", tab: "revenue" },
    ],
  },
  {
    heading: "Grow",
    rooms: [
      { label: "Marketing", href: tabHref("marketing"), chip: "ready", chipLabel: "Live", tab: "marketing" },
      // The email templates live in code (lib/draftedEmails.ts) with
      // sending switched off at the founder's SES gate — there is no
      // templates page to link to, so the room is a status row.
      { label: "Email Templates", chip: "founder", chipLabel: "Founder-gated" },
      // No phone log exists yet — named on purpose, as Missing.
      { label: "Phone Log", chip: "example", chipLabel: "Missing" },
    ],
  },
  {
    heading: "Learn & Free Tools",
    rooms: [
      {
        label: "Practice Studio",
        href: "/practice-studio",
        chip: "ready",
        chipLabel: "Live",
        paths: ["/practice-studio"],
      },
      {
        label: "Free Tools Hub",
        href: "/free-tools",
        chip: "ready",
        chipLabel: "Live",
        paths: ["/free-tools"],
      },
    ],
  },
];

export const OWNER_GROUP: SidebarGroup = {
  heading: "Owner Only",
  rooms: [
    {
      label: "Verification Queue",
      href: "/admin/verifications",
      chip: "ready",
      chipLabel: "Live",
      paths: ["/admin/verifications"],
    },
    {
      label: "Shop Frames",
      href: "/admin",
      chip: "ready",
      chipLabel: "Live",
      paths: ["/admin"],
      exact: true,
    },
    {
      label: "Clients, Payments & Ladder",
      href: "/admin/clients",
      chip: "ready",
      chipLabel: "Live",
      paths: ["/admin/clients", "/admin/payments", "/admin/money-ladder"],
    },
    {
      label: "Cheatsheet",
      href: "/admin/cheatsheet",
      chip: "ready",
      chipLabel: "Live",
      paths: ["/admin/cheatsheet"],
    },
    // Complaint flags have no store anywhere in the schema yet —
    // the room is drawn honestly as Missing, never as a link.
    { label: "Complaint Flags", chip: "example", chipLabel: "Missing" },
    // The audit log is written everywhere but has no viewer yet.
    { label: "Audit Log Viewer", chip: "example", chipLabel: "Missing" },
    // The Two-House wall is a state, not a page: enforced in the
    // app today, its database teeth are the founder-run migration.
    { label: "The Two-House Wall", chip: "founder", chipLabel: "Founder-gated" },
  ],
};

export interface SidebarAccess {
  professional: boolean;
  owner: boolean;
}

const PROFESSIONAL_ROLES = ["preparer", "attorney", "nonprofit", "law_student"];

/**
 * Who sees what — the rail's whole gate, pure so the smoke can
 * drive it with fixtures. Mirrors the gates the destinations
 * themselves keep: the Command Center allows the professional
 * roles; the Owner surfaces allow the founder account or an admin
 * session (requireOwner). A client session gets neither — the
 * client portal has its own sidebar.
 */
export function sidebarAccessFor(me: {
  ok?: boolean;
  role?: string;
  isFounder?: boolean;
} | null): SidebarAccess {
  if (!me || me.ok !== true) return { professional: false, owner: false };
  const owner = me.isFounder === true || me.role === "admin";
  const professional =
    owner || (typeof me.role === "string" && PROFESSIONAL_ROLES.includes(me.role));
  return { professional, owner };
}

interface DashState {
  tab: string;
  panel: string | null;
  hash: string | null;
}

function roomIsActive(room: SidebarRoom, pathname: string, dash: DashState): boolean {
  if (room.paths) {
    return room.paths.some((p) =>
      room.exact ? pathname === p : pathname === p || pathname.startsWith(p + "/")
    );
  }
  if (pathname !== DASH) return false;
  if (room.hash) return dash.hash === room.hash;
  if (room.panel) return dash.panel === room.panel;
  if (room.tab) return dash.tab === room.tab && !dash.panel && !dash.hash;
  return false;
}

const CHIP_CLASS: Record<ChipKind, string> = {
  ready: "cc-chip-ready",
  pending: "cc-chip-pending",
  founder: "cc-chip-founder",
  example: "cc-chip-example",
};

export default function BackOfficeSidebar() {
  const pathname = usePathname() ?? "";
  const [access, setAccess] = useState<SidebarAccess | null>(null);
  const [dash, setDash] = useState<DashState>({ tab: "command", panel: null, hash: null });
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Session → access (the OwnerViewSwitch pattern): the decision
  // comes from GET /api/me; anything short of a clean answer —
  // loading, error, signed out — renders nothing (fail closed).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json()) as {
          ok?: boolean;
          role?: string;
          isFounder?: boolean;
        };
        if (!cancelled) setAccess(sidebarAccessFor(body));
      } catch {
        // Fail closed: no rail is shown.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The standing Command Center state, for active-room marking:
  // the dashboard's tab/panel deep-link and the page hash. Read
  // from the URL on mount and on navigation — the in-page sub-bar
  // stays the live tab switcher; the rail marks where a link
  // lands, and the plain dashboard stands on its default tab.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setDash({
      tab: params.get("tab") ?? "command",
      panel: params.get("panel"),
      hash: window.location.hash ? window.location.hash.slice(1) : null,
    });
    setDrawerOpen(false);
  }, [pathname]);

  if (!access || (!access.professional && !access.owner)) return null;

  const groups: SidebarGroup[] = [
    ...(access.professional ? PROFESSIONAL_GROUPS : []),
    ...(access.owner ? [OWNER_GROUP] : []),
  ];

  const standingRoom = groups
    .flatMap((g) => g.rooms)
    .find((r) => roomIsActive(r, pathname, dash));

  const navList = (
    <>
      {groups.map((group) => (
        <div key={group.heading} className="mt-5 first:mt-0">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {group.heading}
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {group.rooms.map((room) => {
              const active = roomIsActive(room, pathname, dash);
              const chip = (
                <span className={`cc-chip ${CHIP_CLASS[room.chip]}`}>{room.chipLabel}</span>
              );
              return (
                <li key={room.label}>
                  {room.href ? (
                    <a
                      href={appPath(room.href)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${
                        active
                          ? "bg-cmd-card3 font-semibold text-white shadow-cmd-sm"
                          : "text-slate-200 hover:bg-cmd-card2 hover:text-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {active ? (
                          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-cmd-sky" />
                        ) : null}
                        {/* Labels wrap rather than truncate: the
                            longest room name (Checklists · 112
                            Forms) must read in full beside its chip. */}
                        <span className="leading-snug">{room.label}</span>
                      </span>
                      {chip}
                    </a>
                  ) : (
                    <span
                      aria-disabled="true"
                      className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-slate-400"
                    >
                      <span className="truncate">{room.label}</span>
                      {chip}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="mt-6 px-3 text-[11px] leading-relaxed text-slate-500">
        The wall: every room here shows only accounts connected to you. No room
        on this sidebar opens another house&rsquo;s client.
      </p>
    </>
  );

  return (
    <div className="w-full shrink-0 lg:w-72">
      {/* Phone: a top bar with the standing room + a drawer toggle.
          The drawer is this same list — one nav, two housings. */}
      <div className="px-4 pt-4 lg:hidden">
        <div className="rounded-2xl border border-cmd-line bg-cmd-card p-2 shadow-cmd-sm">
          <button
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="back-office-sidebar-drawer"
            onClick={() => setDrawerOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-white hover:bg-cmd-card2"
          >
            <span>
              Back office
              {standingRoom ? (
                <span className="font-normal text-slate-300"> — {standingRoom.label}</span>
              ) : null}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              {drawerOpen ? "▴" : "▾"}
            </span>
          </button>
          {drawerOpen ? (
            <nav id="back-office-sidebar-drawer" aria-label="Back office" className="px-1 pb-2 pt-1">
              {navList}
            </nav>
          ) : null}
        </div>
      </div>

      {/* Desktop / tablet: the persistent left rail. */}
      <aside className="hidden px-4 py-8 lg:block">
        <nav
          aria-label="Back office"
          className="sticky top-4 rounded-2xl border border-cmd-line bg-cmd-card p-3 shadow-cmd-sm"
        >
          {navList}
        </nav>
      </aside>
    </div>
  );
}
