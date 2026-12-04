// Form & Bundle Selector page (Dec 3, 2026 — professional
// dashboards). A real portal page — the pasted standalone widget
// HTML is a design reference only and was not pasted in.
import BundleSelector from "@/components/portal/BundleSelector";

export const metadata = {
  title: "Form & Bundle Selector — Portal",
  description:
    "Choose one of the 16 USCIS bundles or individual single forms for a case, with locked prices and edition alerts.",
};

export default function PortalBundlesPage() {
  return (
    <main className="mx-auto max-w-3xl p-4">
      <h1 className="text-xl font-bold">Form &amp; Bundle Selector</h1>
      <p className="mt-1 text-sm text-gray-600">
        Pick a case, then a bundle or single forms, then a tier. Prices
        are the locked platform prices — only the family bundle has a
        locked combined price. No payment is taken here.
      </p>
      <div className="mt-4">
        <BundleSelector />
      </div>
    </main>
  );
}
