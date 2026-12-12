// Portal Home header (Dec 11, 2026 — Frontend Phase 2).
//
// The top of the signed-in CLIENT portal home, rebuilt around the
// approved design: ONE status line, ONE "needs you" list, ONE
// primary upload button. Everything is derived by lib/portalHome.ts
// from the real case summaries the page already fetched from
// /api/my-cases — this component fetches nothing but the client's
// preferred language (GET /api/me, the same read
// PreferredLanguagePicker makes), so the needs-you headlines render
// in the client's language where the detection lib's trilingual
// copy supports it (EN / ES / HT). Before that read lands — and
// whenever it cannot — the list renders in English.
//
// The detailed case cards (RealCasesSection) and every other
// working card stay BELOW this header, unchanged. The upload
// button points at the case workspace, where the real upload
// pipeline (CaseUploads) lives — no upload machinery is rebuilt
// here.
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { MyCaseSummary } from "@/lib/caseReadiness";
import {
  caseStatusLine,
  caseWorkspaceHref,
  needsYouItems,
  primaryUploadHref,
} from "@/lib/portalHome";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import {
  PORTAL_COPY,
  PORTAL_COPY_REVIEW_NOTE,
  parsePortalLang,
} from "@/lib/portalCopy";

export default function PortalHomeHeader({
  cases,
}: {
  cases: MyCaseSummary[];
}) {
  const [preferredLanguage, setPreferredLanguage] = useState<string>("en");
  useEffect(() => {
    void (async () => {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = (await res.json().catch(() => ({}))) as {
          preferredLanguage?: unknown;
        };
        if (res.ok && typeof out?.preferredLanguage === "string") {
          setPreferredLanguage(out.preferredLanguage);
        }
      } catch {
        // English stands — the home still works.
      }
    })();
  }, []);

  const items = useMemo(
    () => needsYouItems(cases, preferredLanguage),
    [cases, preferredLanguage]
  );
  // Portal i18n framework (Dec 12, 2026): the header chrome reads
  // lib/portalCopy in the SAME language the needs-you headlines
  // use — one switch (the stored preferredLanguage) drives both.
  const lang = parsePortalLang(preferredLanguage);
  const copy = PORTAL_COPY[lang];
  if (cases.length === 0) return null;
  const primary = cases[0];
  const uploadHref = primaryUploadHref(cases, items);

  return (
    <div className="space-y-4">
      {/* ONE status line + the one primary action. */}
      <section
        aria-labelledby="portal-home-heading"
        className="rounded-lg border-2 border-slate-900 bg-white p-4 shadow-sm"
      >
        <h1 id="portal-home-heading" className="text-xl font-bold">
          {copy.home.atAGlance}
        </h1>
        <p className="mt-2 text-base font-medium">{caseStatusLine(primary)}</p>
        <p className="mt-1 text-sm text-slate-600">
          {copy.home.nextStepPrefix} {primary.nextStep}
        </p>
        {cases.length > 1 && (
          <p className="mt-1 text-xs text-slate-500">
            {copy.home.casesNote
              .replace("{count}", String(cases.length))
              .replace(
                "{forms}",
                primary.forms.length > 0 ? primary.forms.join(", ") : "first"
              )}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {uploadHref && (
            <Link
              href={uploadHref}
              className="rounded bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
            >
              {copy.home.uploadDocument}
            </Link>
          )}
          <Link
            href={caseWorkspaceHref(primary.id)}
            className="rounded border border-slate-300 px-4 py-2.5 text-sm"
          >
            {copy.home.openWorkspace}
          </Link>
        </div>
        {lang !== "en" && (
          <p className="mt-3 text-xs italic text-slate-500">
            {PORTAL_COPY_REVIEW_NOTE[lang]}
          </p>
        )}
      </section>

      {/* ONE needs-you list. */}
      <section
        aria-labelledby="needs-you-heading"
        className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 id="needs-you-heading" className="text-base font-semibold">
          {copy.home.needsYou}
        </h2>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            {copy.home.needsYouEmpty}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {cases.length > 1 && (
                      <span className="text-slate-500">
                        {item.caseLabel} —{" "}
                      </span>
                    )}
                    {item.title}
                  </p>
                  {item.detail && (
                    <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
                  )}
                </div>
                {item.href.startsWith("#") ? (
                  <a
                    href={item.href}
                    className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {item.actionLabel}
                  </a>
                ) : (
                  <Link
                    href={item.href}
                    className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {item.actionLabel}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
