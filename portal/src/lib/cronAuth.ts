// Cron auth — fail-closed guard for scheduled routes (Stream B).
//
// The daily digest route (/api/cron/deadline-reminders) runs only when
// Vercel Cron calls it with the shared secret:
//   Authorization: Bearer <CRON_SECRET>
// Vercel Cron sends no user session, so a user token is never
// accepted here. Fail-closed, in this order:
//   1. CRON_SECRET is not set in env → 501, nothing runs, nothing is
//      sent. (A cron that cannot authenticate must not run at all.)
//   2. No / wrong Bearer token → 401, nothing runs.
//   3. Right token → the route may run.
// Pure — takes the values, returns the decision. No secrets are
// logged or returned.
export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 501 | 401; error: string };

export function checkCronAuth(args: {
  configuredSecret: string | undefined | null;
  authHeader: string | null;
}): CronAuthResult {
  const secret = (args.configuredSecret ?? "").trim();
  if (!secret) {
    return {
      ok: false,
      status: 501,
      error:
        "Scheduled reminders are not configured — CRON_SECRET is not set, so the daily digest cannot run. Nothing was sent.",
    };
  }
  const header = args.authHeader ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || token !== secret) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized — the scheduled-reminders call needs the CRON_SECRET bearer token. Nothing was sent.",
    };
  }
  return { ok: true };
}
