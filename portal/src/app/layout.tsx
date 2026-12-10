import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import FloridaNotice from "@/components/FloridaNotice";

// Site default metadata = the SEO pack's Home entry
// (seo-pack/meta-map.md §1). metadataBase is the site root;
// the portal's canonical is /app (basePath).
export const metadata: Metadata = {
  metadataBase: new URL("https://immigration.niptei.com"),
  title: "Immigration Document Preparer | Immigration with NIPTEI",
  description:
    "Immigration document preparer helping with green card, citizenship and family forms nationwide. Clear prices, free checks, not an attorney.",
  alternates: { canonical: "/app" },
  openGraph: {
    title: "Immigration Document Preparer | Immigration with NIPTEI",
    description:
      "Immigration document preparer helping with green card, citizenship and family forms nationwide. Clear prices, free checks, not an attorney.",
    url: "https://immigration.niptei.com/app",
    siteName: "Immigration with NIPTEI",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Immigration Document Preparer | Immigration with NIPTEI",
    description:
      "Immigration document preparer helping with green card, citizenship and family forms nationwide. Clear prices, free checks, not an attorney.",
  },
};

// The portal's main doors — the same 12-door logic as the public
// site (Dec 9, 2026 redesign). Removed / duplicate pages are NOT
// linked here: no teacher pages, no /client-dashboard (it redirects
// to /portal), no back-office demo. Signed-in dashboards keep their
// own role navigation (ProfessionalDashboardShell / PortalShell).
const MAIN_NAV: { href: string; label: string }[] = [
  { href: "/", label: "Start Here" },
  { href: "/buy", label: "Bundles & Prices" },
  { href: "/free-tools", label: "Free Checks" },
  { href: "/free-tools/filing-guide", label: "Forms & Filing" },
  { href: "/case-status", label: "Track My Case" },
  { href: "/interview-prep", label: "Interview & After" },
  { href: "/safety", label: "Help & Crisis" },
  { href: "/professionals", label: "Find a Professional" },
  { href: "/topics/getting-started", label: "Learn" },
  { href: "/for-professionals", label: "For Professionals" },
  { href: "/login", label: "Log In" },
];

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold text-niptei-navy">
              Immigration with NIPTEI
            </Link>
            <nav aria-label="Main" className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">
              {MAIN_NAV.map((item) => (
                <Link key={item.href + item.label} href={item.href} className="text-blue-700 hover:underline">
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {children}
        {/* Fla. Stat. § 501.1391 — the statutory not-an-attorney /
            not-accredited notice must appear on the main website in
            every language offered (EN / ES / Kreyòl). Site-wide
            footer, every page. */}
        <footer className="mx-auto max-w-3xl px-4 pb-8 pt-2">
          <FloridaNotice />
        </footer>
      </body>
    </html>
  );
}
