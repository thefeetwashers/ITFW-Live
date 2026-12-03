// Founder routing — single source of truth (Dec 3, 2026).
//
// The founder is Erna Julien, thefeetwashers@gmail.com, preparer
// account id 925d6855-fcbd-4fff-b188-9df79e5c101f, storefront slug
// 'ernaj'. When a visitor selects a service with NO provider link
// (/p/<slug>) and no referral code, the enquiry / intake / booking
// goes straight to HER — she is the named default, never a guessed
// preparer. Every other stream imports these constants from here;
// never re-hardcode the id or slug in a second place.
//
// The founder account is a PREPARER (she serves clients). The admin
// account is nipteiapp@gmail.com — a separate account, never merged
// with this one.
export const FOUNDER_ACCOUNT_ID = "925d6855-fcbd-4fff-b188-9df79e5c101f";
export const FOUNDER_SLUG = "ernaj";
export const FOUNDER_EMAIL = "thefeetwashers@gmail.com";
export const FOUNDER_PREPARER_NAME = "Erna Julien";

/** Public storefront path for the founder. */
export const FOUNDER_PROFILE_PATH = `/p/${FOUNDER_SLUG}`;

/** Note stored on a lead routed to the founder (no provider link). */
export const FOUNDER_ROUTED_NOTE = "Routed to the founder (no provider link used).";

/** Note returned for a booking request routed to the founder. */
export const FOUNDER_BOOKING_NOTE =
  "Requested via the founder (no provider link used).";

export function isFounderSlug(slug: string | null | undefined): boolean {
  return slug === FOUNDER_SLUG;
}

export function isFounderAccountId(id: string | null | undefined): boolean {
  return id === FOUNDER_ACCOUNT_ID;
}
