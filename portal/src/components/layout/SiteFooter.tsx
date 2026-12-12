// SiteFooter — the powerful footer (founder, Dec 11, 2026
// ~4:38 PM EST: "build a powerful footer and make sure it has
// its own sections that take visitors everywhere"). One content
// plan, shared with the static homepage footer:
//
//   FIND YOUR FORM · BUNDLES · FREE TOOLS · THE THREE DOORS ·
//   HELP & SAFETY, over a bottom strip that names what this
//   platform is and is not.
//
// Rules it is built under:
//   * LINKS, not restatements — the footer carries NO price
//     statements (the founder's no-duplicate rule, Dec 11, 2026:
//     a price lives in exactly one locked place and every other
//     surface links to it).
//   * Every link resolves to a real route — smoke-footer walks
//     this list against the route map.
//   * The Florida § 501.1391 notice is NOT part of this component:
//     the layout renders <FloridaNotice /> beside it, exactly as
//     before — the statutory block is the footer's legal anchor,
//     not a duplicate.
//   * Language: the layout chrome renders this footer in English;
//     the statutory notice beside it already carries EN / ES /
//     Kreyòl. No new translations are invented here.

import Link from "next/link";

type FooterLink = { label: string; href: string };
type FooterColumn = { heading: string; links: FooterLink[] };

export const SITE_FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: "Find your form",
    links: [
      { label: "All 112 forms A–Z", href: "/forms" },
      { label: "I-130 — Petition for Alien Relative", href: "/forms/I-130" },
      { label: "I-485 — Adjustment of Status", href: "/forms/I-485" },
      { label: "I-765 — Work Permit", href: "/forms/I-765" },
      { label: "N-400 — Citizenship", href: "/forms/N-400" },
      { label: "I-90 — Green Card Renewal", href: "/forms/I-90" },
    ],
  },
  {
    heading: "Bundles",
    links: [
      { label: "All bundles", href: "/bundles" },
      { label: "Family Adjustment", href: "/bundles/family-adjustment" },
      { label: "K-1 Fiancé", href: "/bundles/k1-fiance" },
      { label: "Citizenship", href: "/bundles/citizenship" },
      { label: "Asylum", href: "/bundles/humanitarian-asylum" },
    ],
  },
  {
    heading: "Free tools",
    links: [
      { label: "Sponsor Qualifier", href: "/free-tools/sponsor-income" },
      { label: "2026 Changes Check", href: "/free-tools/2026-changes" },
      { label: "Packet Health Check", href: "/diy" },
      { label: "Visa Bulletin", href: "/free-tools/visa-bulletin" },
      { label: "Official USCIS Tools", href: "/free-tools/uscis-tools" },
      { label: "Can I File It Myself? — the Honest Grader", href: "/do-it-yourself" },
      { label: "Practice Filing Studio", href: "/practice-studio" },
      { label: "News & Deadlines", href: "/news" },
    ],
  },
  {
    heading: "The three doors",
    links: [
      { label: "Client — register", href: "/join#door-client" },
      { label: "Document Preparer — register", href: "/join#door-preparer" },
      { label: "Attorney / DOJ — register", href: "/join#door-attorney" },
      { label: "For Attorneys — the Filing Desk", href: "/for-attorneys" },
      { label: "For Professionals", href: "/for-professionals" },
      { label: "Our Promise", href: "/promise" },
      { label: "Verify a Preparer", href: "/professionals" },
    ],
  },
  {
    heading: "Help & safety",
    links: [
      { label: "Free 15-minute call — (772) 971-6129", href: "tel:+17729716129" },
      { label: "Safety information is always free", href: "/safety" },
      {
        label: "National Domestic Violence Hotline — 1-800-799-7233",
        href: "tel:+18007997233",
      },
    ],
  },
];

export const SITE_FOOTER_BOTTOM_LINE =
  "Immigration with NIPTEI is not USCIS and is not affiliated with the U.S. government.";
export const SITE_FOOTER_COMPANY_LINE =
  "The Feet Washers, Inc. dba NIPTEI · Fort Pierce, Florida";

export default function SiteFooter() {
  return (
    <div className="border-t border-slate-200 pt-6">
      <nav
        aria-label="Site footer"
        className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-5"
      >
        {SITE_FOOTER_COLUMNS.map((col) => (
          <div key={col.heading}>
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {col.heading}
            </h2>
            <ul className="mt-2 space-y-1.5">
              {col.links.map((link) => (
                <li key={link.href + link.label}>
                  {link.href.startsWith("tel:") ? (
                    <a
                      href={link.href}
                      className="text-sm text-slate-700 underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      href={link.href}
                      className="text-sm text-slate-700 underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <p className="mt-6 text-sm font-medium text-slate-700">
        {SITE_FOOTER_BOTTOM_LINE}
      </p>
      <p className="mt-1 text-sm text-slate-500">{SITE_FOOTER_COMPANY_LINE}</p>
    </div>
  );
}
