import { redirect } from "next/navigation";

// ONE client home (Dec 9, 2026): /client-dashboard was a duplicate
// of the /portal client home — same cases, same next step, same
// tools under a different name. The duplicate is removed: this
// route now sends every client to the single client home at
// /portal, where the sections that used to live only here
// (emergency help, journey map, renewal radar, paid-tools status,
// family helpers) now live too.
export default function ClientDashboardPage() {
  redirect("/portal");
}
