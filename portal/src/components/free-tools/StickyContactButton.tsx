// Sticky contact button — WhatsApp / SMS click-to-text for the
// office's public number (Dec 3, 2026).
//
// Public number only: (772) 971-6129 — already public everywhere on
// the site. No new number, no new provider: WhatsApp
// https://wa.me/17729716129 first, sms:+17729716129 as the fallback.
// Mobile-first, fixed bottom-right, small enough to stay out of the
// way. Pages that use it add bottom padding (pb-24) so the button
// never covers calculator inputs or form fields.
"use client";

import {
  STICKY_CONTACT_PHONE_DISPLAY,
  STICKY_CONTACT_SMS_URL,
  STICKY_CONTACT_WHATSAPP_URL,
  qs,
  type QualifierLang,
} from "@/lib/sponsorQualifier";

export default function StickyContactButton({ lang }: { lang: QualifierLang }) {
  return (
    <div
      className="fixed bottom-4 right-4 z-40 flex flex-col gap-2"
      role="group"
      aria-label={STICKY_CONTACT_PHONE_DISPLAY}
    >
      <a
        href={STICKY_CONTACT_WHATSAPP_URL}
        target="_blank"
        rel="noreferrer"
        className="rounded-full bg-green-700 px-4 py-2 text-sm font-semibold text-white shadow-lg"
      >
        {qs("stickyWhatsapp", lang)} {STICKY_CONTACT_PHONE_DISPLAY}
      </a>
      <a
        href={STICKY_CONTACT_SMS_URL}
        className="rounded-full bg-slate-900 px-4 py-2 text-center text-sm font-semibold text-white shadow-lg"
      >
        {qs("stickyText", lang)} {STICKY_CONTACT_PHONE_DISPLAY}
      </a>
    </div>
  );
}
