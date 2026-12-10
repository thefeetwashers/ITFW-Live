import { redirect } from "next/navigation";

// ONE dashboard system (Dec 9, 2026): /back-office was the old
// all-roles demo page — the same cases, payments, messages and
// tools the role dashboards now carry, under a different name and
// full of example data. The duplicate is removed: this route sends
// every professional to the single client/professional home at
// /portal, which routes each role to its own dashboard in the one
// dashboard system (Preparer Command Center, Attorney Dashboard,
// DOJ Nonprofit Dashboard, Law Student Dashboard).
export default function BackOfficePage() {
  redirect("/portal");
}
