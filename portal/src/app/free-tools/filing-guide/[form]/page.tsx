// /free-tools/filing-guide/[form] — one USCIS filing guide per form
// (Dec 4, 2026). Renders the generic FilingGuideTool for the guide
// in src/lib/uscisFilingGuides.ts. Unknown form codes 404.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import FilingGuideTool from "@/components/filing-guides/FilingGuideTool";
import {
  allFilingGuideCodes,
  getFilingGuide,
} from "@/lib/uscisFilingGuides";

export function generateStaticParams() {
  return allFilingGuideCodes().map((form) => ({ form }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ form: string }>;
}): Promise<Metadata> {
  const { form } = await params;
  const guide = getFilingGuide(form);
  if (!guide) return { title: "Filing guide not found — Immigration with NIPTEI" };
  return {
    title: `Form ${guide.formCode} filing guide — Immigration with NIPTEI`,
    description: `Plain-English questions from the official USCIS instructions for Form ${guide.formCode} (${guide.title}) — what USCIS asks, where to file, and the edition to use. Free.`,
  };
}

export default async function FilingGuideFormPage({
  params,
}: {
  params: Promise<{ form: string }>;
}) {
  const { form } = await params;
  const guide = getFilingGuide(form);
  if (!guide) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">Immigration with NIPTEI</p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Form {guide.formCode} — {guide.title}
      </h1>
      <p className="mt-3 text-slate-700">
        The questions below come from the official USCIS instructions for
        this form, in plain English. Answer them to prepare — your answers
        stay on this page and are not saved or sent anywhere.
      </p>
      <div className="mt-6">
        <FilingGuideTool guide={guide} />
      </div>
      <p className="mt-6 text-xs text-slate-500">
        <Link href="/free-tools/filing-guide" className="text-blue-600 underline">
          ← All filing guides
        </Link>{" "}
        ·{" "}
        <Link href="/free-tools" className="text-blue-600 underline">
          Free tools
        </Link>
      </p>
    </main>
  );
}
