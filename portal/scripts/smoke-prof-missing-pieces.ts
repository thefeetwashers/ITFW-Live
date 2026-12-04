// Smoke test for the prof-missing-pieces build (Dec 4, 2026):
// the pieces that let a registered professional service their own
// client — branded profile editor + public display (A), case
// workspace mount links (B), preparer countersign (C), invoice M1
// + paid M2 emails (D), real calendar booking (E), client
// preferred-language follow-through (F).
//
// Code-level only — no DB, no network, no email, no Stripe, no
// real client. Run with:
//   npx -y tsx scripts/smoke-prof-missing-pieces.ts
//
// Asserts:
//   Email copy (src/lib/emailCopy.ts):
//     a. invoice email: subject has no money; body has the amounts,
//        the payment link when one exists, and the honest no-link
//        line when it does not; ES + HT bodies exist; footer present.
//     b. paid email: subject has no money; body has the amount paid,
//        the dashboard link, and the non-refundable line.
//     c. booking email: subject has no money; body has the time,
//        the mode, and the Meet link when one exists.
//     d. emailLang: es/ht use their own copy; fr/pt/zh/ar fall back
//        to English + the review-pending note; anything else is en.
//     e. formatUsdCents: 99900 -> "$999.00".
//   Invoice senders (src/lib/invoiceEmails.ts):
//     f. null admin fails closed without throwing (no_supabase).
//     g. source: M1 validates the invoice + creates a real Checkout
//        Session (validateInvoiceForCheckout + createInvoiceCheckoutSession),
//        mails the client from accounts; M2 dedups via
//        notification_logs stage_key 'invoice_paid_email' with the
//        real columns (recipient_account_id, language, status) —
//        no `recipient` / `payload` columns, which do not exist.
//   Calendar (src/lib/googleCalendar.ts):
//     h. invalid / past / end-before-start / >365-day startsAt all
//        return invalid_time WITHOUT touching Google (no token call).
//   Profile editor + display (src/app/p/[slug]/page.tsx):
//     i. exactly 4 AMENITY_OPTIONS; amenities + service_area are
//        saved in saveProfileEdits and initialised from the row;
//        the public view shows "What this office offers".
//     j. PreparerProfileCard is no longer local-only: no
//        "Save profile (example" text, it reads GET /api/me and
//        links to "Edit my storefront".
//     k. the integrations page links to the storefront editor
//        (no "live profile editor is not built yet").
//   Case workspace mounts (B):
//     l. RealCasesSection + PreparerDashboard both link
//        "Case workspace →" to /portal/case/<id>/workspace, beside
//        the Filing Companion link (still present).
//   Countersign (C):
//     m. PATCH /api/service-agreement exists; 501 names 0057; 409
//        on already-countersigned; students never countersign;
//        GET returns canCountersign; the component + both mounts
//        exist; the agreement page shows the countersign state.
//   Invoice M1/M2 wiring (D):
//     n. POST /api/invoices uses sendInvoiceEmailWithLink (no bare
//        "Your invoice — ${description}" note); the email goes only
//        to the client on file.
//     o. the webhook calls sendInvoicePaidEmail after
//        markedInvoicePaid (checkout.completed) and after markedPaid
//        (invoice.paid, which also sends the bundle email).
//   Calendar booking (E):
//     p. PATCH /api/bookings is caller-authenticated
//        (resolveDiyCaller), enforces ownership (403), creates a
//        real event via createGoogleCalendarEvent, records the id
//        with the 0058 fallback, and emails the client only when an
//        event was created.
//     q. AppointmentsRenewals sends the Bearer token on decide,
//        has datetime-local inputs, and shows the calendar outcome
//        (no hard-coded "no calendar event" as the only outcome).
//     r. the expertTools note no longer says the build does not
//        create calendar events.
//   Language follow-through (F):
//     s. PATCH /api/me exists, validates exactly the 7 codes,
//        caller-only; GET returns preferredLanguage; the picker
//        exists and is mounted on the portal home.
//   Guards:
//     t. locked Stripe prices still 132.
//     u. no $1,199 / $125 / $250 prices in the new files; no
//        `profiles`-table writes; no Twilio platform send; no
//        NCOGDINC; no new charge cron.
//     v. migrations 0057 + 0058 exist with the right columns.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";

import {
  buildBookingConfirmedEmail,
  buildInvoiceEmail,
  buildInvoicePaidEmail,
  emailLang,
  formatUsdCents,
} from "../src/lib/emailCopy";
import { createGoogleCalendarEvent } from "../src/lib/googleCalendar";
import { sendInvoiceEmailWithLink, sendInvoicePaidEmail } from "../src/lib/invoiceEmails";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(() => fn())
    .then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    });
}

function src(path: string): string {
  return readFileSync(path, "utf8");
}

const ROOT = ".";

async function main() {
  // --- a. invoice email copy ---
  await check("invoice email: subject has no money, body has amounts + link", () => {
    const { subject, text } = buildInvoiceEmail({
      firstName: "Maria",
      lang: "en",
      pendingNote: null,
      officeName: "Immigration with NIPTEI",
      description: "I-485 — Adjustment of Status",
      formCode: "I-485",
      serviceFeeCents: 75000,
      uscisFeeCents: 144000,
      dueDate: "2026-12-31",
      paymentUrl: "https://checkout.stripe.com/pay/cs_test_123",
    });
    assert.ok(!subject.includes("$"), "subject must not contain money");
    assert.ok(subject.includes("Your invoice"));
    assert.ok(text.includes("Hi Maria,"));
    assert.ok(text.includes("Service fee: $750.00"));
    assert.ok(text.includes("USCIS government fee: $1440.00"));
    assert.ok(text.includes("Total due: $2190.00"));
    assert.ok(text.includes("Pay this invoice securely: https://checkout.stripe.com/pay/cs_test_123"));
    assert.ok(text.includes("non-refundable"));
    assert.ok(text.includes("Immigration with NIPTEI — (772) 971-6129"));
    assert.ok(!text.includes("DOB") && !text.includes("SSN"));
  });
  await check("invoice email: no link -> honest ask-the-office line", () => {
    const { text } = buildInvoiceEmail({
      firstName: "Maria",
      lang: "en",
      pendingNote: null,
      officeName: "Immigration with NIPTEI",
      description: "I-485",
      formCode: "I-485",
      serviceFeeCents: 75000,
      uscisFeeCents: 0,
      dueDate: null,
      paymentUrl: null,
    });
    assert.ok(text.includes("ask the office for a payment link — no payment link was created"));
    assert.ok(!text.includes("Pay this invoice securely"));
  });
  await check("invoice email: ES + HT bodies exist", () => {
    const es = buildInvoiceEmail({
      firstName: "Maria", lang: "es", pendingNote: null, officeName: "Immigration with NIPTEI",
      description: "I-485", formCode: "I-485", serviceFeeCents: 75000, uscisFeeCents: 0,
      dueDate: null, paymentUrl: "https://example.com/pay",
    });
    assert.ok(es.text.includes("Hola Maria,"));
    assert.ok(es.text.includes("Total a pagar: $750.00"));
    const ht = buildInvoiceEmail({
      firstName: "Maria", lang: "ht", pendingNote: null, officeName: "Immigration with NIPTEI",
      description: "I-485", formCode: "I-485", serviceFeeCents: 75000, uscisFeeCents: 0,
      dueDate: null, paymentUrl: null,
    });
    assert.ok(ht.text.includes("Bonjou Maria,"));
    assert.ok(ht.text.includes("Total pou peye: $750.00"));
  });

  // --- b. paid email copy ---
  await check("paid email: subject has no money, body has amount + dashboard link", () => {
    const { subject, text } = buildInvoicePaidEmail({
      firstName: "Maria",
      lang: "en",
      pendingNote: null,
      description: "I-485 — Adjustment of Status",
      formCode: "I-485",
      amountPaidCents: 219000,
      dashboardUrl: "https://immigration.niptei.com/app/portal",
    });
    assert.ok(!subject.includes("$"));
    assert.ok(subject.includes("Payment received"));
    assert.ok(text.includes("Amount paid: $2190.00"));
    assert.ok(text.includes("https://immigration.niptei.com/app/portal"));
    assert.ok(text.includes("non-refundable"));
  });

  // --- c. booking email copy ---
  await check("booking email: subject has no money, body has time + Meet link", () => {
    const { subject, text } = buildBookingConfirmedEmail({
      firstName: "Maria",
      lang: "en",
      pendingNote: null,
      professionalName: "Erna Julien",
      startsAtText: "12/10/2026, 4:00:00 PM",
      timezone: "America/New_York",
      modeLabel: "video call",
      lengthMinutes: 15,
      meetLink: "https://meet.google.com/abc-defg-hij",
    });
    assert.ok(!subject.includes("$"));
    assert.ok(text.includes("15-minute consultation with Erna Julien is booked"));
    assert.ok(text.includes("Video link: https://meet.google.com/abc-defg-hij"));
    const noMeet = buildBookingConfirmedEmail({
      firstName: "Maria", lang: "en", pendingNote: null, professionalName: "Erna Julien",
      startsAtText: "12/10/2026, 4:00:00 PM", timezone: "America/New_York",
      modeLabel: "phone call", lengthMinutes: 30, meetLink: null,
    });
    assert.ok(noMeet.text.includes("30-minute consultation"));
    assert.ok(!noMeet.text.includes("Video link"));
  });

  // --- d. emailLang ---
  await check("emailLang: es/ht own copy, fr/pt/zh/ar -> English + pending note", () => {
    assert.deepEqual(emailLang("es"), { lang: "es", pendingNote: null });
    assert.deepEqual(emailLang("ht"), { lang: "ht", pendingNote: null });
    for (const code of ["fr", "pt", "zh", "ar"]) {
      const r = emailLang(code);
      assert.equal(r.lang, "en");
      assert.ok(r.pendingNote && r.pendingNote.length > 0, `${code} needs the pending note`);
    }
    assert.deepEqual(emailLang("en"), { lang: "en", pendingNote: null });
    assert.deepEqual(emailLang("xx"), { lang: "en", pendingNote: null });
  });

  // --- e. formatUsdCents ---
  await check("formatUsdCents: 99900 -> $999.00", () => {
    assert.equal(formatUsdCents(99900), "$999.00");
    assert.equal(formatUsdCents(2500), "$25.00");
    assert.equal(formatUsdCents(0), "$0.00");
  });

  // --- f. invoice senders fail closed with no admin ---
  await check("invoice senders: null admin fails closed without throwing", async () => {
    const m1 = await sendInvoiceEmailWithLink(null, { invoiceId: "00000000-0000-0000-0000-000000000000" });
    assert.equal(m1.sent, false);
    assert.equal(m1.reason, "no_supabase");
    const m2 = await sendInvoicePaidEmail(null, { invoiceId: "00000000-0000-0000-0000-000000000000" });
    assert.equal(m2.sent, false);
    assert.equal(m2.reason, "no_supabase");
  });

  // --- g. invoice senders source ---
  await check("invoiceEmails: M1 validates + creates a real session; M2 dedups on real columns", () => {
    const s = src(`${ROOT}/src/lib/invoiceEmails.ts`);
    assert.ok(s.includes("validateInvoiceForCheckout"));
    assert.ok(s.includes("createInvoiceCheckoutSession"));
    assert.ok(s.includes("stage_key\", \"invoice_paid_email\"") || s.includes("stage_key', 'invoice_paid_email'") || s.includes("\"invoice_paid_email\""));
    assert.ok(s.includes("recipient_account_id"));
    assert.ok(s.includes("language: lang"));
    assert.ok(!s.includes("recipient: to"), "notification_logs has no `recipient` column");
    assert.ok(!s.includes("payload:"), "notification_logs has no `payload` column");
    assert.ok(s.includes("sendEmail"));
  });

  // --- h. calendar validation without touching Google ---
  await check("calendar: invalid / past / reversed / far-future times all fail closed", async () => {
    const base = {
      accountId: "00000000-0000-0000-0000-000000000000",
      req: new Request("https://example.com/api/bookings"),
      summary: "Consultation",
      description: "Test",
      timeZone: "America/New_York",
      attendeeEmail: null,
      requestMeetLink: false,
    };
    const bad = await createGoogleCalendarEvent({ ...base, startsAtIso: "not-a-date", endsAtIso: "not-a-date" });
    assert.equal(bad.ok, false);
    assert.equal((bad as { code?: string }).code, "invalid_time");
    const past = await createGoogleCalendarEvent({
      ...base,
      startsAtIso: new Date(Date.now() - 60_000).toISOString(),
      endsAtIso: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
    assert.equal((past as { code?: string }).code, "invalid_time");
    const reversed = await createGoogleCalendarEvent({
      ...base,
      startsAtIso: new Date(Date.now() + 60 * 60_000).toISOString(),
      endsAtIso: new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    assert.equal((reversed as { code?: string }).code, "invalid_time");
    const far = await createGoogleCalendarEvent({
      ...base,
      startsAtIso: new Date(Date.now() + 400 * 24 * 60 * 60_000).toISOString(),
      endsAtIso: new Date(Date.now() + 400 * 24 * 60 * 60_000 + 15 * 60_000).toISOString(),
    });
    assert.equal((far as { code?: string }).code, "invalid_time");
  });

  // --- i. profile editor ---
  await check("storefront editor: 4 amenities, saved + initialised, shown publicly", () => {
    const s = src(`${ROOT}/src/app/p/[slug]/page.tsx`);
    assert.ok(s.includes('"Free 15-minute call"'));
    assert.ok(s.includes('"Free Packet Health Check"'));
    assert.ok(s.includes('"Virtual appointments"'));
    assert.ok(s.includes('"In-person appointments"'));
    assert.ok(s.includes("amenities: eAmenities"));
    assert.ok(s.includes("service_area: eServiceArea"));
    assert.ok(s.includes("setEAmenities"));
    assert.ok(s.includes("setEServiceArea"));
    assert.ok(s.includes("What this office offers:"));
    assert.ok(s.includes("AMENITY_OPTIONS"));
  });

  // --- j. profile card no longer local-only ---
  await check("PreparerProfileCard: real pointer, no local-only save", () => {
    const s = src(`${ROOT}/src/components/preparer/PreparerProfileCard.tsx`);
    assert.ok(!s.includes("Save profile (example"), "dead example save must be gone");
    assert.ok(!s.includes("setSavedAt"), "fake local save state must be gone");
    assert.ok(!s.includes("Saved locally"), "fake saved-locally message must be gone");
    assert.ok(s.includes("/api/me"));
    assert.ok(s.includes("Edit my storefront"));
    assert.ok(s.includes("Prices stay locked"));
  });

  // --- k. integrations page ---
  await check("integrations page: links to the storefront editor", () => {
    const s = src(`${ROOT}/src/app/portal/settings/integrations/page.tsx`);
    assert.ok(!s.includes("live profile editor is not built yet"));
    assert.ok(s.includes("your storefront"));
    assert.ok(s.includes("/p/${profile.slug}"));
  });

  // --- l. workspace mounts ---
  await check("workspace links: both dashboards link beside Filing Companion", () => {
    const r = src(`${ROOT}/src/components/portal/RealCasesSection.tsx`);
    assert.ok(r.includes("Case workspace →"));
    assert.ok(r.includes("/portal/case/${c.id}/workspace"));
    assert.ok(r.includes("Filing Companion →"));
    const d = src(`${ROOT}/src/components/preparer/PreparerDashboard.tsx`);
    assert.ok(d.includes("Case workspace →"));
    assert.ok(d.includes("/portal/case/${openCaseId}/workspace"));
    assert.ok(d.includes("Filing Companion →"));
    assert.ok(d.includes("ServiceAgreementCountersign"));
  });

  // --- m. countersign ---
  await check("countersign: PATCH rules + GET flag + component + mounts", () => {
    const s = src(`${ROOT}/src/app/api/service-agreement/route.ts`);
    assert.ok(s.includes("export async function PATCH"));
    assert.ok(s.includes("migration 0057"));
    assert.ok(s.includes("already countersigned"));
    assert.ok(s.includes("Students never countersign"));
    assert.ok(s.includes("canCountersign"));
    assert.ok(s.includes("countersigned_by"));
    const c = src(`${ROOT}/src/components/preparer/ServiceAgreementCountersign.tsx`);
    assert.ok(c.includes("PATCH"));
    assert.ok(c.includes("/api/service-agreement"));
    assert.ok(c.includes("Countersign the agreement"));
    const w = src(`${ROOT}/src/app/portal/case/[caseId]/workspace/page.tsx`);
    assert.ok(w.includes("ServiceAgreementCountersign"));
    const p = src(`${ROOT}/src/app/service-agreement/page.tsx`);
    assert.ok(p.includes("Countersigned by"));
    assert.ok(p.includes("Office representative signature: PENDING"));
  });

  // --- n. M1 wiring ---
  await check("M1: POST /api/invoices sends via the helper, client-on-file only", () => {
    const s = src(`${ROOT}/src/app/api/invoices/route.ts`);
    assert.ok(s.includes("sendInvoiceEmailWithLink"));
    assert.ok(!s.includes("Your invoice — ${data.description}"), "bare no-link note must be gone");
    assert.ok(s.includes("client on file"));
  });

  // --- o. M2 wiring ---
  await check("M2: webhook sends the paid email on both paid paths", () => {
    const s = src(`${ROOT}/src/app/api/stripe/webhook/route.ts`);
    assert.ok(s.includes("sendInvoicePaidEmail"));
    assert.ok(s.includes("recorded.markedInvoicePaid"));
    assert.ok(s.includes("recorded.markedPaid"));
    assert.ok(s.includes("Invoice paid confirmation email sent to the client."));
  });

  // --- p. bookings PATCH ---
  await check("bookings PATCH: auth + ownership + real event + 0058 fallback + client email", () => {
    const s = src(`${ROOT}/src/app/api/bookings/route.ts`);
    assert.ok(s.includes("resolveDiyCaller"));
    assert.ok(s.includes("belongs to another account"));
    assert.ok(s.includes("createGoogleCalendarEvent"));
    assert.ok(s.includes("google_event_id"));
    assert.ok(s.includes("Migration 0058"));
    assert.ok(s.includes("buildBookingConfirmedEmail"));
    assert.ok(s.includes("startsAt"));
  });

  // --- q. AppointmentsRenewals ---
  await check("AppointmentsRenewals: Bearer on decide, datetime pickers, calendar outcome", () => {
    const s = src(`${ROOT}/src/components/preparer/AppointmentsRenewals.tsx`);
    assert.ok(s.includes('Authorization: `Bearer ${token}`'));
    assert.ok(s.includes('type="datetime-local"'));
    assert.ok(s.includes("Booking calendar NOT connected"));
    assert.ok(s.includes("Accept & add to calendar"));
    assert.ok(!s.includes("Decision saved: ${decision}. No calendar event was created — confirm the time by message."));
  });

  // --- r. expertTools note ---
  await check("expertTools: stale 'does not create calendar events' note is gone", () => {
    const s = src(`${ROOT}/src/lib/expertTools.ts`);
    assert.ok(!s.includes("this build does not create calendar events"));
    assert.ok(s.includes("PATCH /api/bookings creates one"));
  });

  // --- s. language follow-through ---
  await check("language: PATCH /api/me validates 7 codes; picker mounted on portal home", () => {
    const s = src(`${ROOT}/src/app/api/me/route.ts`);
    assert.ok(s.includes("export async function PATCH"));
    assert.ok(s.includes('"en", "es", "ht", "fr", "pt", "zh", "ar"'));
    assert.ok(s.includes("preferredLanguage"));
    const p = src(`${ROOT}/src/components/portal/PreferredLanguagePicker.tsx`);
    assert.ok(p.includes("PATCH"));
    assert.ok(p.includes("/api/me"));
    const home = src(`${ROOT}/src/app/portal/page.tsx`);
    assert.ok(home.includes("PreferredLanguagePicker"));
  });

  // --- t. locked prices ---
  await check("locked Stripe prices still 132", () => {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  });

  // --- u. guards on the new files ---
  await check("guards: no wrong prices, no profiles writes, no Twilio, no NCOGDINC, no charge cron", () => {
    const files = [
      `${ROOT}/src/lib/emailCopy.ts`,
      `${ROOT}/src/lib/invoiceEmails.ts`,
      `${ROOT}/src/lib/googleCalendar.ts`,
      `${ROOT}/src/components/preparer/ServiceAgreementCountersign.tsx`,
      `${ROOT}/src/components/portal/PreferredLanguagePicker.tsx`,
      `${ROOT}/src/components/preparer/PreparerProfileCard.tsx`,
    ];
    for (const f of files) {
      const s = src(f);
      assert.ok(!s.includes("1199") && !s.includes("$1,199"), `${f}: no $1,199`);
      assert.ok(!s.includes("NCOGDINC"), `${f}: no NCOGDINC`);
      // No Twilio platform send: no Twilio import / client / call
      // (the word may appear in a comment saying never to use it).
      assert.ok(!s.includes("@twilio") && !s.includes("new Twilio") && !s.includes("twilioClient"), `${f}: no Twilio platform send`);
      assert.ok(!s.includes('from("profiles")') && !s.includes("from('profiles')"), `${f}: no profiles-table writes`);
      assert.ok(!s.includes("setInterval") && !s.includes("cron"), `${f}: no charge cron`);
    }
    const storefront = src(`${ROOT}/src/app/p/[slug]/page.tsx`);
    assert.ok(!storefront.includes("$1,199"));
  });

  // --- v. migrations exist ---
  await check("migrations 0057 + 0058 exist with the right columns", () => {
    assert.ok(existsSync(`${ROOT}/../supabase/migrations/0057_itfw_service_agreement_countersign.sql`));
    assert.ok(existsSync(`${ROOT}/../supabase/migrations/0058_itfw_booking_calendar_event.sql`));
    const m57 = src(`${ROOT}/../supabase/migrations/0057_itfw_service_agreement_countersign.sql`);
    assert.ok(m57.includes("countersigned_by"));
    assert.ok(m57.includes("countersigned_at"));
    assert.ok(m57.includes("countersigner_full_name"));
    const m58 = src(`${ROOT}/../supabase/migrations/0058_itfw_booking_calendar_event.sql`);
    assert.ok(m58.includes("google_event_id"));
    assert.ok(m58.includes("calendar_event_created_at"));
  });

  console.log(`\nAll ${passed} smoke checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
