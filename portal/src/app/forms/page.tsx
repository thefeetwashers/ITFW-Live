// All forms index — /forms (Dec 11, 2026, Part 5).
// The full list of form pages in catalog order — the rotation's
// home base. Every entry links to that form's own page, where the
// client sees the documents needed, the method ladder with a
// per-method add-to-cart button, and both fees on separate lines.
// DS-260 / DS-160 are Department of State forms with no page here,
// so they are not listed.
import type { Metadata } from "next";
import Link from "next/link";
import { SEO_DISCLAIMER } from "@/lib/seo";
import { allFormPageCodes, resolveFormPage } from "@/lib/formPages";

export const metadata: Metadata = {
  title: "All forms — Immigration with NIPTEI",
  description:
    "Every immigration form Immigration with NIPTEI prepares, in catalog order. Open any form to see the documents you need, the ways to work, and the price line by line.",
};

export default function FormsIndexPage() {
  const codes = allFormPageCodes();
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">
        Immigration with NIPTEI
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">All forms</h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-3 text-sm text-slate-700">
        Every form below has its own page: the documents you need for
        it, the ways we can work on it, and the price line by line —
        our preparation fee and the government fee always on separate
        lines. Open one form, add it to your cart, then use the
        Previous / Next arrows on its page to walk through the rest
        one by one and add each form you want to file together.
      </p>
      <ol className="mt-6 space-y-1 text-sm">
        {codes.map((code, i) => {
          const page = resolveFormPage(code);
          return (
            <li
              key={code}
              className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-1.5"
            >
              <span>
                <span className="mr-2 text-slate-400">{i + 1}.</span>
                <Link
                  href={`/forms/${code}`}
                  className="font-semibold text-blue-700 underline"
                >
                  Form {code}
                </Link>
                {page ? (
                  <span className="text-slate-700"> — {page.name}</span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-6 text-xs text-slate-500">
        Forms DS-260 and DS-160 belong to the U.S. Department of State
        and are completed in your own CEAC / State Department account —
        they have no page here, and we never ask for your account
        password.
      </p>
      <p className="mt-4 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
    </main>
  );
}
