// /unsubscribe — the public, no-login opt-out page (Dec 12, 2026).
//
// Every nurture draft promises this page (the draft line prints
// UNSUBSCRIBE_URL from lib/seo), and the Marketing panel's
// pre-send blocker stood until it existed with real storage
// behind it (public.email_opt_outs, migration 0063). A recipient
// opens it from an email link — optionally with ?email= and
// ?lang= (en | es | ht) — confirms the address, and presses one
// button. No account, no password, no dark patterns.
//
// Deliberately NOT in the sitemap and marked noindex: this is a
// utility page people arrive at from an email, not a page to be
// found. If the opt-out storage is not live yet, the form shows
// the honest unavailable state (nothing was recorded) with the
// phone/email route — it never pretends success.
import type { Metadata } from "next";
import UnsubscribeForm from "@/components/unsubscribe/UnsubscribeForm";
import { parseUnsubscribeLang } from "@/lib/unsubscribeCopy";

export const metadata: Metadata = {
  title: "Unsubscribe | Immigration with NIPTEI",
  description:
    "Stop Immigration with NIPTEI update and follow-up emails. No account, no password — confirm your email address and press one button.",
  robots: { index: false, follow: false },
};

export default function UnsubscribePage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const email =
    typeof searchParams.email === "string" ? searchParams.email : "";
  const lang = parseUnsubscribeLang(searchParams.lang);
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 cmd-scope rounded-2xl shadow-cmd">
      <UnsubscribeForm initialEmail={email} lang={lang} />
    </main>
  );
}
