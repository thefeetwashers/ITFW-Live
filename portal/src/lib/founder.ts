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
//
// FOUNDER HAS NO STOREFRONT (founder correction, Dec 11, 2026
// ~4:30 PM EST): the founder is the OWNER — the platform itself
// (homepage, form pages, bundle pages, pricing) is her selling
// surface. /p/ernaj is RETIRED: the storefront page routes its
// visitors to the platform's main door, and the professionals
// directory never lists her as a tenant. This account remains
// ONLY the internal Main House assignment target (below), and its
// subscription-exempt status is untouched. The shop system —
// storefronts, directory listings, rent — is for TENANTS.
export const FOUNDER_ACCOUNT_ID = "925d6855-fcbd-4fff-b188-9df79e5c101f";
export const FOUNDER_SLUG = "ernaj";
export const FOUNDER_EMAIL = "thefeetwashers@gmail.com";
export const FOUNDER_PREPARER_NAME = "Erna Julien";

/** The founder's former storefront path. RETIRED Dec 11, 2026:
 *  the page now routes visitors to the platform's main door (the
 *  founder has no storefront — see the note above). Kept as a
 *  constant because older links still point at it and land,
 *  through the redirect, on the platform itself. */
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
