// /app/vault — the client's Keep-Your-Copy Vault page
// (Dec 12, 2026, Expert Additions #6). The real surface behind the
// membership amenity named on the pricing page: the signed-in
// client's own documents across all their cases + their paid
// receipts, via GET /api/vault. The same card also lives in the
// membership section of the client home (/portal).
import KeepYourCopyVault from "@/components/portal/KeepYourCopyVault";

export const metadata = {
  title: "Keep-Your-Copy Vault — Immigration with NIPTEI",
  robots: { index: false, follow: false },
};

export default function VaultPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 cmd-scope rounded-2xl shadow-cmd">
      <h1 className="text-xl font-bold">Keep-Your-Copy Vault</h1>
      <p className="mt-1 text-sm text-slate-600">
        Only you can see this page&apos;s contents — it lists documents and receipts from your own cases only.
      </p>
      <div className="mt-4">
        <KeepYourCopyVault />
      </div>
    </main>
  );
}
