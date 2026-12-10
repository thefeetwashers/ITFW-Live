// BundleCta — the shared free-tool ending (Dec 9, 2026 redesign).
//
// Every free tool ends with the same offer, in the founder's locked
// words (src/lib/changes2026.ts PICK_YOUR_BUNDLE_LINE), linking to
// the bundle / buy view. One shared component so the ending can
// never drift between the hub, sponsor-income, visa-bulletin,
// 2026-changes and scanner pages.
import Link from "next/link";
import { PICK_YOUR_BUNDLE_LINE } from "@/lib/changes2026";

export default function BundleCta() {
  return (
    <p className="mt-6 rounded-lg border border-niptei-blue bg-blue-50 px-4 py-3 text-base font-semibold">
      <Link href="/buy" className="text-blue-800 underline">
        {PICK_YOUR_BUNDLE_LINE}
      </Link>
    </p>
  );
}
