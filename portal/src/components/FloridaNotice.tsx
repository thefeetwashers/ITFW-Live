import {
  FLORIDA_NOTICE_CITATION,
  FLORIDA_STATUTORY_NOTICE,
} from "@/lib/floridaNotice";

/**
 * The Fla. Stat. § 501.1391 notice, posted conspicuously in every
 * language the platform offers services in (English, Spanish,
 * Haitian Creole) — all three shown stacked, English first as the
 * verbatim statutory reference text. Rendered site-wide from the
 * root layout and on the homepage.
 */
export default function FloridaNotice() {
  return (
    <div
      role="note"
      aria-label="Florida statutory notice"
      className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-800"
    >
      <p lang="en">{FLORIDA_STATUTORY_NOTICE.en}</p>
      <p lang="es" className="mt-1 text-slate-600">
        {FLORIDA_STATUTORY_NOTICE.es}
      </p>
      <p lang="ht" className="mt-1 text-slate-600">
        {FLORIDA_STATUTORY_NOTICE.ht}
      </p>
      <p className="mt-1 font-normal normal-case tracking-normal text-slate-500">
        {FLORIDA_NOTICE_CITATION}
      </p>
    </div>
  );
}
