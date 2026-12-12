// Command Center nav bar — the persistent top bar of the preparer
// dashboard. Items with an href render as real links; the rest are
// tab buttons that call onSelect(id). Styling matches the tab
// buttons this bar replaces (rounded-lg border, active = blue).
//
// The OwnerViewSwitch rides at the end of this bar (Dec 12, 2026 —
// one login, two views): it self-fetches /api/me and renders ONLY
// for the founder's own session or an admin session, so tenant
// preparers never see it. In this bar the session is standing in
// Preparer view.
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
];

const BASE = "rounded-lg border px-4 py-2 text-sm font-medium ";
const ACTIVE = "border-blue-600 bg-blue-600 text-white";
const IDLE = "border-slate-300 bg-white text-slate-700 hover:border-blue-400";

export default function CommandCenterNav({ active, onSelect }: CommandCenterNavProps) {
  return (
    <nav aria-label="Command Center" className="flex flex-wrap gap-2">
      {ITEMS.map((item) =>
        item.href ? (
          <a key={item.id} href={appPath(item.href)} className={BASE + IDLE}>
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
