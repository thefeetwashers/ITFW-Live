// Smoke test: BACK-OFFICE SIDEBAR (founder approved the blueprint
// "Portal Blueprint — Sidebar & Every Room", Dec 12, 2026 —
// "Build the sidebar like this").
// Run with:
//   npx -y tsx scripts/smoke-sidebar.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only, as in the other smoke scripts.)
//
// FAKE DATA ONLY. No server, no Supabase, no network: the rail's
// room data and its pure access gate are imported and driven with
// fixtures, and every link target is proven against the file tree
// and the dashboard's own tab/panel anchors.
//
// Proves:
//   1. The professional groups stand in the blueprint's order with
//      the blueprint's room labels, room for room; the OWNER group
//      is "Owner Only" with its rooms in order.
//   2. Every room WITH a link resolves to something real: a route
//      whose page.tsx exists, or a Command Center tab id the
//      dashboard actually carries, plus a panel anchor that exists
//      in the dashboard/page source. No fabricated route or room.
//   3. The rooms WITHOUT a link are exactly the six the blueprint
//      draws as not-yet destinations (Books & Taxes, Email
//      Templates, Phone Log, Complaint Flags, Audit Log Viewer,
//      The Two-House Wall), each carrying its honest chip — drawn
//      as status rows, never as links.
//   4. The access gate: founder and admin fixtures see the
//      professional rooms AND the owner group; preparer / attorney
//      / nonprofit / law_student fixtures see the professional
//      rooms only; a client fixture, a failed /api/me body and a
//      null body see NOTHING. From source: the component renders
//      null until the session answer is in (fail closed), fetches
//      /api/me through apiUrl, and spreads OWNER_GROUP only under
//      access.owner.
//   5. Mounting: ProfessionalDashboardShell, the pipeline page,
//      the Owner landing and every /admin page mount the rail; the
//      Command Center sub-bar is untouched (its seven stops and
//      the OwnerViewSwitch still stand); the client portal's
//      PortalShell is NOT mounted with the back-office rail (it
//      keeps its own client sidebar).
//   6. The SiteNav phone fix: the bar's row wraps (flex-wrap) so
//      the ~465px cluster cannot overflow a 390px phone; the brand
//      and the five doors are unchanged.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  OWNER_GROUP,
  PROFESSIONAL_GROUPS,
  sidebarAccessFor,
  type SidebarRoom,
} from "../src/components/layout/BackOfficeSidebar";

const ROOT = join(__dirname, "..");
const SRC = (p: string) => readFileSync(join(ROOT, "src", p), "utf8");
const APP_PAGE = (route: string) =>
  existsSync(join(ROOT, "src", "app", route.replace(/^\//, ""), "page.tsx"));

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const ALL_GROUPS = [...PROFESSIONAL_GROUPS, OWNER_GROUP];
const ALL_ROOMS: SidebarRoom[] = ALL_GROUPS.flatMap((g) => g.rooms);

// ---- 1. Blueprint order, room for room --------------------------------------
check("professional groups stand in the blueprint's order", () => {
  assert.deepEqual(
    PROFESSIONAL_GROUPS.map((g) => g.heading),
    ["Today", "Casework", "Clients & Leads", "Money", "Grow", "Learn & Free Tools"]
  );
});
check("professional rooms match the blueprint, group by group, in order", () => {
  const expected: Record<string, string[]> = {
    Today: ["My Day", "Deadlines"],
    Casework: [
      "Pipeline",
      "Cases",
      "Document Review",
      "Checklists · 112 Forms",
      "RFE Tracker",
      "Filing Desk",
      "Shipments & Lockbox",
    ],
    "Clients & Leads": ["Clients", "Leads · CRM", "Messages"],
    Money: ["Payments", "Books & Taxes", "Path to $20K"],
    Grow: ["Marketing", "Email Templates", "Phone Log"],
    "Learn & Free Tools": ["Practice Studio", "Free Tools Hub"],
  };
  for (const g of PROFESSIONAL_GROUPS) {
    assert.deepEqual(g.rooms.map((r) => r.label), expected[g.heading], g.heading);
  }
});
check("owner group is 'Owner Only' with its rooms in order", () => {
  assert.equal(OWNER_GROUP.heading, "Owner Only");
  assert.deepEqual(
    OWNER_GROUP.rooms.map((r) => r.label),
    [
      "Verification Queue",
      "Shop Frames",
      "Clients, Payments & Ladder",
      "Cheatsheet",
      "Complaint Flags",
      "Audit Log Viewer",
      "The Two-House Wall",
    ]
  );
});

// ---- 2. Every link resolves to a real destination ---------------------------
const dashSrc = SRC("components/preparer/PreparerDashboard.tsx");
const dashPageSrc = SRC("app/preparer-dashboard/page.tsx");
const tabIds = [...dashSrc.matchAll(/"(command|leads|visa|profile|communicate|escalate|catalog|revenue|marketing)"/g)].map(
  (m) => m[1]
);
check("every linked room resolves to an existing route or a real dashboard tab/panel", () => {
  for (const room of ALL_ROOMS) {
    if (!room.href) continue;
    const href = room.href;
    if (href.startsWith("/preparer-dashboard")) {
      const [pathPart, hashPart] = href.split("#");
      if (hashPart) {
        assert.ok(
          dashPageSrc.includes(`id="${hashPart}"`) || dashSrc.includes(`id="${hashPart}"`),
          `${room.label}: hash anchor #${hashPart} must exist`
        );
        continue;
      }
      const q = new URLSearchParams(pathPart.split("?")[1] ?? "");
      const tab = q.get("tab");
      const panel = q.get("panel");
      if (tab) assert.ok(tabIds.includes(tab), `${room.label}: tab ${tab} must be a real dashboard tab`);
      if (panel) {
        assert.ok(
          dashSrc.includes(`id="${panel}"`),
          `${room.label}: panel anchor #${panel} must exist in the dashboard`
        );
      }
      assert.ok(APP_PAGE("/preparer-dashboard"), "the dashboard route must exist");
    } else {
      assert.ok(!href.includes("?"), `${room.label}: non-dashboard links carry no query`);
      assert.ok(APP_PAGE(href), `${room.label}: route ${href} must have a page`);
    }
  }
});
check("no room links to a route the blueprint forbids (no Books & Taxes page, no invented room)", () => {
  const hrefs = ALL_ROOMS.map((r) => r.href).filter(Boolean) as string[];
  for (const h of hrefs) {
    assert.ok(!/books|taxes|phone-log|complaint|audit-log/i.test(h), `fabricated route: ${h}`);
  }
});

// ---- 3. The unlinked rooms are exactly the honest six ------------------------
check("rooms without a link are exactly the six not-yet destinations, with honest chips", () => {
  const unlinked = ALL_ROOMS.filter((r) => !r.href).map((r) => [r.label, r.chipLabel]);
  assert.deepEqual(unlinked, [
    ["Books & Taxes", "Partial"],
    ["Email Templates", "Founder-gated"],
    ["Phone Log", "Missing"],
    ["Complaint Flags", "Missing"],
    ["Audit Log Viewer", "Missing"],
    ["The Two-House Wall", "Founder-gated"],
  ]);
});
check("every room carries a status chip from the blueprint's legend", () => {
  const legend = ["Live", "Partial", "Building", "Founder-gated", "Missing"];
  for (const room of ALL_ROOMS) assert.ok(legend.includes(room.chipLabel), room.label);
});

// ---- 4. The access gate -------------------------------------------------------
check("founder and admin fixtures see professional rooms AND the owner group", () => {
  assert.deepEqual(sidebarAccessFor({ ok: true, role: "preparer", isFounder: true }), {
    professional: true,
    owner: true,
  });
  assert.deepEqual(sidebarAccessFor({ ok: true, role: "admin", isFounder: false }), {
    professional: true,
    owner: true,
  });
});
check("professional fixtures see the professional rooms only — never the owner group", () => {
  for (const role of ["preparer", "attorney", "nonprofit", "law_student"]) {
    assert.deepEqual(
      sidebarAccessFor({ ok: true, role, isFounder: false }),
      { professional: true, owner: false },
      role
    );
  }
});
check("client, failed and null fixtures see nothing (fail closed)", () => {
  assert.deepEqual(sidebarAccessFor({ ok: true, role: "client", isFounder: false }), {
    professional: false,
    owner: false,
  });
  assert.deepEqual(sidebarAccessFor({ ok: false }), { professional: false, owner: false });
  assert.deepEqual(sidebarAccessFor(null), { professional: false, owner: false });
});
check("from source: the rail fails closed and gates the owner group on access.owner", () => {
  const rail = SRC("components/layout/BackOfficeSidebar.tsx");
  assert.ok(rail.includes("if (!access || (!access.professional && !access.owner)) return null;"));
  assert.ok(rail.includes('apiUrl("/api/me")'), "the session answer comes from /api/me");
  assert.ok(rail.includes("access.owner ? [OWNER_GROUP] : []"), "owner group spreads only for owners");
  assert.ok(rail.includes("getSupabase()"), "the token comes from the signed-in session");
});

// ---- 5. Mounting ---------------------------------------------------------------
check("the rail is mounted in the shell, the pipeline page and the whole /admin family", () => {
  const mounted = [
    "components/dashboard/ProfessionalDashboardShell.tsx",
    "app/pipeline/page.tsx",
    "components/admin/OwnerLanding.tsx",
    "app/admin/verifications/page.tsx",
    "app/admin/clients/page.tsx",
    "app/admin/payments/page.tsx",
    "app/admin/money-ladder/page.tsx",
    "app/admin/cases/page.tsx",
    "app/admin/cheatsheet/page.tsx",
  ];
  for (const f of mounted) assert.ok(SRC(f).includes("BackOfficeSidebar"), f);
});
check("the Command Center sub-bar is untouched — seven stops + the owner switch stand", () => {
  const nav = SRC("components/preparer/CommandCenterNav.tsx");
  for (const label of ["Pipeline", "Cases", "Catalog", "Leads", "Messages", "Revenue", "Marketing"]) {
    assert.ok(nav.includes(label), label);
  }
  assert.ok(nav.includes("OwnerViewSwitch"));
});
check("the client portal keeps its own sidebar — the back-office rail is not mounted there", () => {
  const shell = SRC("components/portal/PortalShell.tsx");
  assert.ok(!shell.includes("BackOfficeSidebar"));
  assert.ok(shell.includes('aria-label="Portal"'), "PortalShell's own left sidebar still stands");
});

// ---- 6. SiteNav phone fix -------------------------------------------------------
check("SiteNav wraps on phone widths; brand and the five doors unchanged", () => {
  const nav = SRC("components/SiteNav.tsx");
  assert.ok(nav.includes("flex max-w-5xl flex-wrap items-center"), "the row wraps instead of overflowing");
  assert.ok(nav.includes("Immigration with NIPTEI"));
  for (const label of ["Find your form", "Prices", "Ways to work", "Your case", "Our promise"]) {
    assert.ok(nav.includes(label), label);
  }
});

console.log(`\nsmoke-sidebar: ${passed} checks passed`);
