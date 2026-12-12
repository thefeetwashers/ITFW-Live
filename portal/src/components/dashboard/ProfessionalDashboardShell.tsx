import type { ReactNode } from "react";
import Link from "next/link";
import DashboardTop from "@/components/nextstep/DashboardTop";
import BundlesCheatsheet from "@/components/cheatsheets/BundlesCheatsheet";
import BackOfficeSidebar from "@/components/layout/BackOfficeSidebar";
import type { BundlesCheatsheetRole } from "@/lib/bundleCheatsheet";

// ProfessionalDashboardShell — ONE dashboard system (Dec 9, 2026).
//
// The separate role dashboards (preparer / attorney / DOJ / law
// student) used to each re-implement the same frame — header, the
// next-step DashboardTop, the bundles cheatsheet, the footer — and
// drifted apart, so some roles ended up with weaker dashboards.
// They now all render through this single shell: the frame, the
// next-step order, and the shared core are identical for every
// professional role. What differs is only (a) the role's own
// sections, passed as children, and (b) what the server-side role
// permissions allow each role to see and do inside those sections.
// Role-specific power is NOT removed by the shell — the preparer
// command center, the attorney G-28 / supervision sections, the DOJ
// accreditation sections, and the student's assigned-cases-only list
// all keep living in their pages, as children of this shell.
export default function ProfessionalDashboardShell(props: {
  title: string;
  notice: ReactNode;
  cheatsheetRole: BundlesCheatsheetRole;
  /** Show the shared next-step DashboardTop (default true). The
   *  preparer page passes false: its command center carries its own
   *  daily command view. */
  showTop?: boolean;
  /** Show the bundles cheatsheet under the top (default true). */
  showCheatsheet?: boolean;
  maxWidth?: string;
  children: ReactNode;
}) {
  const showTop = props.showTop !== false;
  const showCheatsheet = props.showCheatsheet !== false;
  return (
    // Sidebar pass (Dec 12, 2026): the shell now stands beside the
    // persistent back-office rail — the rail is the frame's left
    // column on desktop and its top bar + drawer on phone. The
    // rail self-gates on the signed-in session (it renders nothing
    // signed out, while loading, or for a client), so the shell's
    // own content and gates are exactly as before; only the frame
    // gained its left column.
    <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row">
      <BackOfficeSidebar />
      <main className={`min-w-0 flex-1 ${props.maxWidth ?? "max-w-4xl"} px-4 py-8`}>
        <header>
          <h1 className="text-2xl font-bold">{props.title}</h1>
          <div className="mt-1 text-sm text-slate-600">{props.notice}</div>
        </header>

        {showTop && (
          <div className="mt-6">
            <DashboardTop
              nextStepInput={{ route: null, uscisStage: null, blockingItems: [], language: "en" }}
            />
          </div>
        )}

        {showCheatsheet && (
          <div className="mt-6">
            <BundlesCheatsheet role={props.cheatsheetRole} compact />
          </div>
        )}

        {props.children}

        <footer className="mt-8 text-xs text-slate-500">
          <Link href="/" className="text-blue-600 underline">
            ← Back to home
          </Link>
        </footer>
      </main>
    </div>
  );
}
