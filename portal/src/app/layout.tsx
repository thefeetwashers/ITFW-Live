import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import FloridaNotice from "@/components/FloridaNotice";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/layout/SiteFooter";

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
        {/* Site footer (Part 9, Dec 11, 2026): the powerful footer
            — five link columns that take visitors everywhere, over
            the legal anchor. Fla. Stat. § 501.1391 — the statutory
            not-an-attorney / not-accredited notice must appear on
            the main website in every language offered (EN / ES /
            Kreyòl). The notice block renders EXACTLY as before, in
            its own max-w-3xl measure; the columns link, they never
            restate a price (no-duplicate rule). */}
        <footer className="mx-auto max-w-6xl px-4 pb-8 pt-4">
          {/* Flagship pass (Dec 12, 2026): the link columns render
              inside a command-design panel (cmd-scope) — the dark
              "take you everywhere" footer of the approved design.
              The statutory notice below stays OUTSIDE the panel and
              renders exactly as before. */}
          <div className="cmd-scope rounded-2xl px-5 pb-5 shadow-cmd [&>*]:border-t-0">
            <SiteFooter />
          </div>
          <div className="mx-auto mt-4 max-w-3xl">
            <FloridaNotice />
          </div>
        </footer>
        {/* Vercel Web Analytics (Dec 17, 2026, founder-approved):
            visitor counting for every /app page. Renders the
            /_vercel/insights script; counts only once Web Analytics
            is enabled on the immigration-niptei project. */}
        <Analytics />
      </body>
    </html>
  );
}
