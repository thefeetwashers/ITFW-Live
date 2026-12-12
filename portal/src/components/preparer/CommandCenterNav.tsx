// Command Center nav bar — the persistent top bar of the preparer
// dashboard. Items with an href render as real links; the rest are
// tab buttons that call onSelect(id).
//
// The OwnerViewSwitch rides at the end of this bar (Dec 12, 2026 —
// one login, two views): it self-fetches /api/me and renders ONLY
// for the founder's own session or an admin session, so tenant
// preparers never see it. In this bar the session is standing in
// Preparer view.
//
// Flagship pass (Dec 12, 2026): the bar now wears the command
// design system — one full-width slate bar, the active stop a
// raised pill with the sky dot, exactly as the founder-approved
// Command Center design draws it. Items, order, the switch and
// behaviour are unchanged.
"use client";

import { appPath } from "@/lib/apiPath";
import OwnerViewSwitch from "@/components/owner/OwnerViewSwitch";

export interface CommandCenterNavProps {
  active: string;
  onSelect: (id: string) => void;
}

const ITEMS: { id: string; label: string; href?: string }[] = [
  { id: "pipeline", label: "Pipeline", href: "/pipeline" },
  { id: "command", label: "Cases" },
  { id: "catalog", label: "Catalog" },
  { id: "leads", label: "Leads" },
  { id: "communicate", label: "Messages" },
  { id: "revenue", label: "Revenue" },
  { id: "marketing", label: "Marketing" },
  { id: "assistant", label: "Assistant" },
];

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ";
const ACTIVE = "bg-cmd-card3 text-white shadow-cmd-sm";
const IDLE = "text-slate-300 hover:bg-cmd-card2 hover:text-white";

export default function CommandCenterNav({ active, onSelect }: CommandCenterNavProps) {
  return (
    <nav
      aria-label="Command Center"
      className="flex flex-wrap items-center gap-1 rounded-2xl border border-cmd-line bg-cmd-card p-1.5 shadow-cmd-sm"
    >
      {ITEMS.map((item) =>
        item.href ? (
          // Accessibility (Dec 12, 2026, Sweep B item 4): the
          // Pipeline LINK gets the same current-page treatment
          // the tab buttons already had — aria-current + the
          // active pill + sky dot. Before this, a screen reader
          // (and a sighted keyboard user) could not tell the
          // Pipeline stop was the current one.
          <a
            key={item.id}
            href={appPath(item.href)}
            aria-current={active === item.id ? "page" : undefined}
            className={BASE + (active === item.id ? ACTIVE : IDLE)}
          >
            {active === item.id ? (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cmd-sky" />
            ) : null}
            {item.label}
          </a>
        ) : (
          <button
            key={item.id}
            type="button"
            aria-current={active === item.id ? "page" : undefined}
            onClick={() => onSelect(item.id)}
            className={BASE + (active === item.id ? ACTIVE : IDLE)}
          >
            {active === item.id ? (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cmd-sky" />
            ) : null}
            {item.label}
          </button>
        )
      )}
      <div className="ml-auto">
        <OwnerViewSwitch active="preparer" />
      </div>
    </nav>
  );
}
