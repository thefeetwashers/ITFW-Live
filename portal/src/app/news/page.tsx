// Immigration news — /news (Dec 11, 2026, "Nothing Missing" pass).
//
// Before this page, news existed only inside the chat (src/lib/
// immigrationNews.ts) — there was no indexable news page at all.
// This page renders the SAME built-in posts: dated official items
// already recorded in the platform's locked data, each with its
// date and official source. There is NO live feed connected, and
// the page says so — nothing here is invented, and no item claims
// to be live news. When a live feed is connected later, it
// replaces this list.
import type { Metadata } from "next";
import Link from "next/link";
import { publicMetadata, SEO_DISCLAIMER } from "@/lib/seo";
import {
  BUILT_IN_NEWS,
  LIVE_NEWS_FEED_STATUS,
} from "@/lib/immigrationNews";
import { formPageExists } from "@/lib/formPages";
import PageLeadCapture from "@/components/leads/PageLeadCapture";
import AskNipteiChat from "@/components/copilot/AskNipteiChat";

export const metadata: Metadata = publicMetadata("/news") ?? {
  title: "Immigration news & deadlines — Immigration with NIPTEI",
  description:
    "Dated immigration news posts from official sources only. No live feed is connected yet — every item shows its date and its official source, and nothing is invented.",
};

export default function NewsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-semibold text-niptei-blue">
        Immigration with NIPTEI
      </p>
      <h1 className="mt-2 text-3xl font-bold text-niptei-navy">
        Immigration news &amp; deadlines
      </h1>
      <p className="mt-3 text-slate-700">{SEO_DISCLAIMER}</p>
      <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {LIVE_NEWS_FEED_STATUS.note}
      </p>

      <div className="mt-6 space-y-4">
        {BUILT_IN_NEWS.map((item) => (
          <article
            key={item.id}
            className="rounded border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h2 className="text-base font-semibold">{item.title}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {item.date} · Source:{" "}
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-blue-700 underline"
              >
                {item.sourceLabel}
              </a>
            </p>
            <p className="mt-2 text-sm text-slate-700">{item.summary}</p>
            {item.forms.length > 0 && (
              <p className="mt-2 text-sm">
                Related forms:{" "}
                {item.forms.map((code, i) => (
                  <span key={code}>
                    {i > 0 ? " · " : ""}
                    {formPageExists(code) ? (
                      <Link
                        href={`/forms/${code}`}
                        className="font-semibold text-blue-700 underline"
                      >
                        Form {code}
                      </Link>
                    ) : (
                      <span className="font-semibold">Form {code}</span>
                    )}
                  </span>
                ))}
              </p>
            )}
          </article>
        ))}
      </div>

      <p className="mt-6 text-sm text-slate-700">
        A news item is a flag to read, not a decision about your case.
        If a change worries you,{" "}
        <Link href="/book" className="font-semibold text-blue-700 underline">
          book the free 15-minute call
        </Link>{" "}
        or ask a licensed attorney or DOJ-accredited representative.
      </p>

      <PageLeadCapture
        sourcePage="/news"
        sourceLabel="news page"
        defaultService="other"
        defaultNeed="A question about immigration news"
      />

      <div className="mt-6">
        <AskNipteiChat context="storefront" />
      </div>

      <p className="mt-4 text-xs text-slate-500">
        <Link href="/" className="text-blue-600 underline">
          ← Back to home
        </Link>
      </p>
    </main>
  );
}
