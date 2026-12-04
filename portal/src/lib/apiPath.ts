/**
 * Portal base path — single source of truth for the portal move to
 * immigration.niptei.com/app (Dec 3, 2026).
 *
 * The public site stays at the root of immigration.niptei.com. The
 * portal (Next.js app, Vercel project `immigration-niptei`) is served
 * under `/app` on that domain via `basePath: "/app"` in next.config.js
 * and a rewrite in static-site/vercel.json.
 *
 * Rules:
 * - Client-side `fetch("/api/...")` calls MUST go through `apiUrl()`.
 *   Next.js does NOT prefix fetch URLs with basePath; a bare
 *   "/api/..." fetch from a page served under /app would hit the
 *   static site (404). `apiUrl("/api/x")` returns "/app/api/x".
 * - Raw `<a href="/...">` anchors MUST go through `appPath()`.
 *   `<Link href="...">` and `router.push/replace` are prefixed by
 *   Next.js automatically and need no change.
 * - `window.location.assign(...)` destinations MUST go through
 *   `appPath()` (or come from `safeReturnTo` / `redirectAfterLogin`,
 *   which prefix internally).
 * - Public-facing storefront / referral links (shown to clients, in
 *   emails, in API responses) use the canonical
 *   `PORTAL_PUBLIC_URL` (https://immigration.niptei.com/app).
 * - Never hard-code a brand here. This file carries paths only.
 */

export const APP_BASE_PATH = "/app";

/** Canonical public address of the portal (for display + emails). */
export const PORTAL_PUBLIC_URL = "https://immigration.niptei.com/app";

/**
 * Prefix an app-relative path with the base path, idempotently.
 * "/portal" -> "/app/portal"; "/app/portal" -> "/app/portal"
 * (already prefixed); "/portal?x=1" -> "/app/portal?x=1".
 * A path that does not start with "/" is returned unchanged.
 */
export function withBase(path: string): string {
  if (!path.startsWith("/")) return path;
  if (path === APP_BASE_PATH || path.startsWith(APP_BASE_PATH + "/")) {
    return path;
  }
  return APP_BASE_PATH + path;
}

/**
 * Build an API URL from a caller-provided origin (e.g. notify.ts
 * baseUrl, which defaults to "" for same-origin): an origin of
 * "https://immigration.niptei.com" becomes
 * "https://immigration.niptei.com/app/api/x". Idempotent — an origin
 * that already ends in /app is not double-prefixed. An empty origin
 * falls back to the relative "/app/api/x".
 */
export function originApiUrl(origin: string, path: string): string {
  const o = origin.replace(/\/$/, "");
  if (!o) return withBase(path);
  if (o === APP_BASE_PATH || o.endsWith(APP_BASE_PATH)) return o + path;
  return o + APP_BASE_PATH + path;
}

/** API URL for a client-side fetch: apiUrl("/api/my-cases") -> "/app/api/my-cases". */
export function apiUrl(path: string): string {
  return withBase(path);
}

/** Page URL for a raw anchor or window.location: appPath("/login") -> "/app/login". */
export function appPath(path: string): string {
  return withBase(path);
}
