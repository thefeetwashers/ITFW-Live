import type { Metadata } from "next";
import "./globals.css";
import FloridaNotice from "@/components/FloridaNotice";
import SiteNav from "@/components/SiteNav";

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

// The top bar is SiteNav (Header/Nav redesign, Dec 11, 2026):
// brand + the founder's five doors in one Menu dropdown + Log In
// and Register always visible. Signed-in dashboards keep their
// own role navigation (ProfessionalDashboardShell / PortalShell).
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <SiteNav />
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
