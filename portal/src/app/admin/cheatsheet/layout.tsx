import type { Metadata } from "next";

// The owner cheatsheet is a private desk tool: never index it.
// (The /admin/ prefix is also disallowed in robots.txt and
// excluded from the sitemap via PRIVATE_PATH_PREFIXES.)
export const metadata: Metadata = {
  title: "Filing Bundles Cheatsheet — Owner | Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function CheatsheetLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
