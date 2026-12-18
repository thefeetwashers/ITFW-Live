// Canonical public address of the portal (Dec 18, 2026).
//
// Checkout success / cancel URLs (and every other payment return
// URL) must be built on this base. The raw NEXT_PUBLIC_APP_URL
// value cannot be trusted for it: the Dec 12, 2026 Connect fix
// (lib/stripeConnect.ts) documented that the production-effective
// value was the pre-move "https://immigration-niptei.vercel.app"
// — the portal project's own Vercel domain, from before the
// Dec 3, 2026 move under /app. A return URL built on that base
// (or on the bare public root) drops the /app prefix, and the
// return pages live in THIS app under basePath /app, so the URL
// 404s — the customer pays or presses Back on Stripe's page and
// lands on an error page. That is exactly the failure the founder
// reported on Dec 18, 2026 ("when they go back, the system gives
// an error message").
//
// Same doctrine as resolveConnectAppUrl: the env value is
// honoured only when it already points at immigration.niptei.com,
// and it is normalised to the canonical /app base either way. A
// stale or foreign env value can never mint a dead — or
// off-domain — payment return URL again.
export const CANONICAL_APP_URL = "https://immigration.niptei.com/app";

export function resolveAppUrl(envValue: string | undefined): string {
  if (envValue) {
    try {
      const parsed = new URL(envValue);
      if (parsed.hostname === "immigration.niptei.com") {
        return CANONICAL_APP_URL;
      }
    } catch {
      // Not a URL at all — fall through to the canonical base.
    }
  }
  return CANONICAL_APP_URL;
}
