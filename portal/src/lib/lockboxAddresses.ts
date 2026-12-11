// USCIS lockbox filing addresses — verified Dec 11, 2026 against the
// official USCIS pages listed per row (sourceUrl / sourcePageUpdated).
//
// Addresses change — re-verify against the official USCIS page before
// relying on any address here. The founder's pasted routing table was
// checked against these pages and its three Florida claims matched:
//   * VAWA / T / U filings from Florida -> Phoenix Lockbox, Attn: 1367
//   * Family-based adjustment from Florida -> Chicago Lockbox, Attn: AOS
//   * Non-family filings from Florida -> Dallas Lockbox, Attn: NFB
// Its G-1650 ACH debit-block code was NOT on any official page and is
// not stored here.
//
// This table is also written as SQL in
// supabase/migrations/0061_itfw_uscis_filing_addresses.sql (same rows);
// the app reads THIS file so the suggestion works before that
// migration runs.

export type LockboxCategory = "family_aos" | "non_family" | "vawa_t_u";

export type LockboxCarrier = "USPS" | "FedEx" | "UPS" | "DHL";

export interface LockboxAddressRow {
  id: string;
  category: LockboxCategory;
  forms: string[];
  /** 2-letter state codes; territories / armed-forces / outside-US use
   *  the special codes AS, GU, MP, PR, VI, FM, MH, PW, AA, AE, AP,
   *  OUTSIDE_US. */
  states: string[];
  lockboxName: string;
  attnLine: string;
  uspsAddress: string;
  courierAddress: string;
  sourceUrl: string;
  sourcePageUpdated: string | null;
  lastVerifiedDate: "2026-12-11";
}

export const LOCKBOX_CATEGORIES: {
  id: LockboxCategory;
  label: string;
  description: string;
}[] = [
  {
    id: "family_aos",
    label: "Family-based adjustment of status",
    description:
      "Filing the family-based forms together (for example I-130 with I-485, I-765 and I-131) as one family adjustment packet.",
  },
  {
    id: "non_family",
    label: "Non-family filings",
    description:
      "Filing I-131, I-360, I-485 or I-765 outside a family-based adjustment packet.",
  },
  {
    id: "vawa_t_u",
    label: "VAWA / T / U filings",
    description:
      "Self-petitions and humanitarian filings under VAWA and the T and U programs, including I-360, I-192, I-601 and the other forms listed for this category.",
  },
];

const FAMILY_SOURCE =
  "https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms";
const NON_FAMILY_SOURCE =
  "https://www.uscis.gov/uscis-lockbox-filing-locations-chart";
const VAWA_SOURCE = "https://www.uscis.gov/Certain-VAWA-T-U-Filing-Locations";

export const LOCKBOX_ADDRESSES: LockboxAddressRow[] = [
  // --- A. Family-based adjustment (family_aos) -------------------------
  {
    id: "family_aos_dallas",
    category: "family_aos",
    forms: ["I-130", "I-131", "I-360", "I-485", "I-765", "I-824", "I-864"],
    states: ["GA", "MS", "TX", "VA", "WV"],
    lockboxName: "USCIS Dallas Lockbox",
    attnLine: "Attn: AOS",
    uspsAddress: "USCIS\nAttn: AOS\nP.O. Box 650288\nDallas, TX 75265-0288",
    courierAddress:
      "USCIS\nAttn: AOS (Box 650288)\n2501 S. State Hwy. 121 Business, Suite 400\nLewisville, TX 75067-8003",
    sourceUrl: FAMILY_SOURCE,
    sourcePageUpdated: "2026-12-01",
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "family_aos_phoenix",
    category: "family_aos",
    forms: ["I-130", "I-131", "I-360", "I-485", "I-765", "I-824", "I-864"],
    states: [
      "AL", "AK", "AZ", "AR", "CO", "HI", "ID", "KS", "KY", "LA", "MT",
      "NE", "NV", "NM", "NY", "ND", "OK", "OR", "SD", "TN", "UT", "WA",
      "WY",
    ],
    lockboxName: "USCIS Phoenix Lockbox",
    attnLine: "Attn: AOS",
    uspsAddress: "USCIS\nAttn: AOS\nP.O. Box 20500\nPhoenix, AZ 85036-0500",
    courierAddress:
      "USCIS\nAttn: AOS (Box 20500)\n2108 E. Elliot Rd.\nTempe, AZ 85284-1806",
    sourceUrl: FAMILY_SOURCE,
    sourcePageUpdated: "2026-12-01",
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "family_aos_chicago",
    category: "family_aos",
    forms: ["I-130", "I-131", "I-360", "I-485", "I-765", "I-824", "I-864"],
    states: [
      "AS", "AA", "AE", "AP", "CA", "MP", "CT", "DE", "DC", "FL", "GU",
      "IL", "IN", "IA", "ME", "MH", "MD", "MA", "MI", "FM", "MN", "MO",
      "NH", "NJ", "NC", "OH", "PW", "PA", "PR", "RI", "SC", "VI", "VT",
      "WI",
    ],
    lockboxName: "USCIS Chicago Lockbox",
    attnLine: "Attn: AOS",
    uspsAddress: "USCIS\nAttn: AOS\nP.O. Box 805887\nChicago, IL 60680",
    courierAddress:
      "USCIS\nAttn: AOS (Box 805887)\n131 S. Dearborn St., 3rd Floor\nChicago, IL 60603-5517",
    sourceUrl: FAMILY_SOURCE,
    sourcePageUpdated: "2026-12-01",
    lastVerifiedDate: "2026-12-11",
  },

  // --- B. Non-family filings (non_family) ------------------------------
  {
    id: "non_family_dallas",
    category: "non_family",
    forms: ["I-131", "I-360", "I-485", "I-765"],
    states: [
      "AL", "AK", "AS", "AR", "AA", "AE", "AP", "CO", "MP", "DE", "FL",
      "GA", "GU", "HI", "ID", "KS", "KY", "LA", "MH", "FM", "MS", "MT",
      "NE", "NV", "NM", "NY", "NC", "ND", "OK", "PW", "PR", "SC", "SD",
      "TN", "TX", "VI", "UT", "WY", "OUTSIDE_US",
    ],
    lockboxName: "USCIS Dallas Lockbox",
    attnLine: "Attn: NFB",
    uspsAddress: "USCIS\nAttn: NFB\nP.O. Box 660867\nDallas, TX 75266-0867",
    courierAddress:
      "USCIS\nAttn: NFB (Box 660867)\n2501 S. State Hwy. 121 Business, Suite 400\nLewisville, TX 75067-8003",
    sourceUrl: NON_FAMILY_SOURCE,
    sourcePageUpdated: null,
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "non_family_phoenix",
    category: "non_family",
    forms: ["I-131", "I-360", "I-485", "I-765"],
    states: ["AZ", "CA", "MN", "NJ", "OR", "PA", "VA"],
    lockboxName: "USCIS Phoenix Lockbox",
    attnLine: "Attn: NFB",
    uspsAddress: "USCIS\nAttn: NFB\nP.O. Box 21281\nPhoenix, AZ 85036-1281",
    courierAddress:
      "USCIS\nAttn: NFB (Box 21281)\n2108 E. Elliot Rd.\nTempe, AZ 85284-1806",
    sourceUrl: NON_FAMILY_SOURCE,
    sourcePageUpdated: null,
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "non_family_chicago",
    category: "non_family",
    forms: ["I-131", "I-360", "I-485", "I-765"],
    states: [
      "CT", "DC", "IL", "IN", "IA", "ME", "MD", "MA", "MI", "MO", "NH",
      "OH", "RI", "VT", "WA", "WV", "WI",
    ],
    lockboxName: "USCIS Chicago Lockbox",
    attnLine: "Attn: NFB",
    uspsAddress: "USCIS\nAttn: NFB\nP.O. Box 805371\nChicago, IL 60680-5371",
    courierAddress:
      "USCIS\nAttn: NFB (Box 805371)\n131 S. Dearborn St. - 3rd Floor\nChicago, IL 60603-5517",
    sourceUrl: NON_FAMILY_SOURCE,
    sourcePageUpdated: null,
    lastVerifiedDate: "2026-12-11",
  },

  // --- C. VAWA / T / U filings (vawa_t_u) ------------------------------
  {
    id: "vawa_t_u_dallas",
    category: "vawa_t_u",
    forms: [
      "I-102", "I-131", "I-192", "I-212", "I-290B", "I-360", "I-539",
      "I-601", "I-765", "I-824",
    ],
    states: ["AL", "GA", "KY", "LA", "MS", "TN", "TX"],
    lockboxName: "USCIS Dallas Lockbox",
    attnLine: "Attn: 1367",
    uspsAddress: "USCIS\nAttn: 1367\nP.O. Box 650745\nDallas, TX 75265-0745",
    courierAddress:
      "USCIS\nAttn: 1367 (Box 650745)\n2501 S. State Hwy. 121 Business, Suite 400\nLewisville, TX 75067-8003",
    sourceUrl: VAWA_SOURCE,
    sourcePageUpdated: "2026-11-10",
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "vawa_t_u_phoenix",
    category: "vawa_t_u",
    forms: [
      "I-102", "I-131", "I-192", "I-212", "I-290B", "I-360", "I-539",
      "I-601", "I-765", "I-824",
    ],
    states: [
      "AS", "AZ", "AR", "AA", "AE", "AP", "CA", "CO", "MP", "FL", "GU",
      "HI", "ID", "IA", "KS", "MH", "FM", "MN", "MO", "MT", "NE", "NV",
      "NM", "ND", "OK", "OR", "PW", "PR", "SD", "VI", "UT", "WA", "WY",
    ],
    lockboxName: "USCIS Phoenix Lockbox",
    attnLine: "Attn: 1367",
    uspsAddress: "USCIS\nAttn: 1367\nP.O. Box 20020\nPhoenix, AZ 85036-0020",
    courierAddress:
      "USCIS\nAttn: 1367 (Box 20020)\n2108 E. Elliot Rd.\nTempe, AZ 85284-1806",
    sourceUrl: VAWA_SOURCE,
    sourcePageUpdated: "2026-11-10",
    lastVerifiedDate: "2026-12-11",
  },
  {
    id: "vawa_t_u_chicago",
    category: "vawa_t_u",
    forms: [
      "I-102", "I-131", "I-192", "I-212", "I-290B", "I-360", "I-539",
      "I-601", "I-765", "I-824",
    ],
    states: [
      "AK", "CT", "DE", "DC", "IL", "IN", "ME", "MD", "MA", "MI", "NH",
      "NJ", "NY", "NC", "OH", "PA", "RI", "SC", "VT", "VA", "WV", "WI",
    ],
    lockboxName: "USCIS Chicago Lockbox",
    attnLine: "Attn: 1367",
    uspsAddress: "USCIS\nAttn: 1367\nP.O. Box 8075\nChicago, IL 60680-8075",
    courierAddress:
      "USCIS\nAttn: 1367 (Box 8075)\n131 S. Dearborn St. - 3rd Floor\nChicago, IL 60603-5517",
    sourceUrl: VAWA_SOURCE,
    sourcePageUpdated: "2026-11-10",
    lastVerifiedDate: "2026-12-11",
  },
];

export interface FilingAddressSuggestion {
  row: LockboxAddressRow;
  carrier: LockboxCarrier;
  /** The address to print for the chosen carrier: the P.O. Box address
   *  for USPS, the street address for any private courier. */
  address: string;
  isCourierAddress: boolean;
}

/** Suggest the USCIS filing address for a category + filer's state +
 *  carrier. Returns null when no row covers that state — never guesses. */
export function suggestFilingAddress(
  category: string,
  state: string,
  carrier: string,
): FilingAddressSuggestion | null {
  if (
    category !== "family_aos" &&
    category !== "non_family" &&
    category !== "vawa_t_u"
  ) {
    return null;
  }
  const lockboxCarrier: LockboxCarrier =
    carrier === "FedEx" || carrier === "UPS" || carrier === "DHL"
      ? carrier
      : "USPS";
  const normalized = typeof state === "string" ? state.trim().toUpperCase() : "";
  if (!normalized) return null;
  const row = LOCKBOX_ADDRESSES.find(
    (r) => r.category === category && r.states.includes(normalized),
  );
  if (!row) return null;
  const isCourierAddress = lockboxCarrier !== "USPS";
  return {
    row,
    carrier: lockboxCarrier,
    address: isCourierAddress ? row.courierAddress : row.uspsAddress,
    isCourierAddress,
  };
}
