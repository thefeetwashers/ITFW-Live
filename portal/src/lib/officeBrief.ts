// Morning Office Brief — the founder's start-of-day summary
// (Dec 12, 2026, VA build). PURE builder: the API route queries
// the real stores and hands rows here; this file only shapes
// them into sections + a plain-text rendering for the email leg.
//
// HONESTY RULES: every number comes from a row the route read;
// a section with nothing in it says so in words ("Nothing new")
// instead of disappearing or padding; the Desk section degrades
// to an explicit "not ready" line while migration 0062 is
// unrun — the brief never invents Desk movement. Money appears
// ONLY as the founder's own unpaid-invoice total (her books,
// her brief — never in audit_log, whose scrubber forbids it).

export interface BriefSectionInput {
  count: number;
  lines: string[];
  /** Shown when count is 0. */
  emptyNote: string;
  /** Set when the section's store could not be read at all —
   *  the section then reports the failure, not a fake zero. */
  unavailable?: string;
}

export interface BriefSection extends BriefSectionInput {
  id: string;
  title: string;
}

export interface OfficeBrief {
  generatedAt: string;
  /** e.g. "yesterday and today" — the window the route queried. */
  windowLabel: string;
  sections: BriefSection[];
  /** One-line totals for the panel header. */
  headline: string;
  /** Plain-text rendering for the email leg. */
  text: string;
}

const SECTION_DEFS: { id: string; title: string }[] = [
  { id: "leads", title: "New leads" },
  { id: "cases_moved", title: "Cases that moved" },
  { id: "deadlines", title: "Deadlines inside 7 days" },
  { id: "unpaid", title: "Unpaid invoices" },
  { id: "desk", title: "Filing Desk movement" },
  { id: "va", title: "Office Assistant — actions taken and waiting" },
];

export function buildOfficeBrief(args: {
  generatedAt: string;
  windowLabel: string;
  sections: Record<string, BriefSectionInput>;
}): OfficeBrief {
  const sections: BriefSection[] = SECTION_DEFS.map((def) => {
    const input = args.sections[def.id] ?? {
      count: 0,
      lines: [],
      emptyNote: "Nothing new.",
      unavailable: "This section could not be read.",
    };
    return { ...def, ...input };
  });
  const totalActions = sections.reduce((n, s) => n + (s.unavailable ? 0 : s.count), 0);
  const headline =
    totalActions === 0
      ? "A quiet window — nothing new needs you this morning."
      : `${totalActions} item${totalActions === 1 ? "" : "s"} across ${sections.filter((s) => s.count > 0).length} section${sections.filter((s) => s.count > 0).length === 1 ? "" : "s"} need or inform you this morning.`;
  const lines: string[] = [
    "Morning Office Brief — Immigration with NIPTEI",
    `Window: ${args.windowLabel}.`,
    "",
    headline,
    "",
  ];
  for (const s of sections) {
    lines.push(`${s.title} — ${s.unavailable ? "could not be read" : s.count}`);
    if (s.unavailable) {
      lines.push(`  ${s.unavailable}`);
    } else if (s.count === 0) {
      lines.push(`  ${s.emptyNote}`);
    } else {
      for (const l of s.lines) lines.push(`  • ${l}`);
    }
    lines.push("");
  }
  lines.push(
    "Prepared by the Office Assistant from the platform's own records. " +
      "Immigration with NIPTEI is a document-preparation service, not a law firm and not affiliated with USCIS.",
  );
  return {
    generatedAt: args.generatedAt,
    windowLabel: args.windowLabel,
    sections,
    headline,
    text: lines.join("\n"),
  };
}
