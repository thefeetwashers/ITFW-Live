// Bundle Selection Email — Stream 4, Addition B (founder Dec 3,
// 2026 ~4:29 PM, corrected ~4:31 PM).
//
// PAID-ONLY: the email goes ONLY after the client has PAID for the
// service — never before. A visitor who has not paid gets NO filing
// information email. Triggers:
//   (1) popup onboarding — after payment (webhook, paid branch);
//   (2) guided intake — ONLY after the invoice/checkout is PAID,
//       never at case creation (same webhook paid branch);
//   (3) manual "email this selection" / resend — ONLY for paid cases
//       (POST /api/cases/:id/bundle-selection-email; unpaid -> no
//       email, honest message explaining it sends after payment).
//
// NON-REFUNDABLE (founder decision Dec 3 ~4:31 PM): "Our service fee
// is non-refundable" — shown at the payment step BEFORE payment and
// restated in this email. This OVERRIDES the Nov 19 refund-percentage
// proposal (proposal-only, configurable + draft-labelled). The refund
// policy still needs attorney review — its draft label stays. The
// INSTALLMENT CONTRACT was reviewed by a licensed attorney (founder,
// Dec 4, 2026 ~4:42 AM — attorney not named, do not invent one) and
// its draft label was removed (static page, Dec 4, 2026); the portal
// never rendered that label.
//
// CONTENT (client's language — EN/ES/HT; ES/HT agent-drafted,
// UNREVIEWED, pending native-speaker review): bundle + each form with
// its plain-language name + the tier; what will be filed (forms in
// filing order / stages); our fee + USCIS fee separately, USCIS fee
// labelled ESTIMATE; documents to gather (proof-to-gather checklist);
// what happens next; case reference; office (772) 971-6129. Never
// SSN / A-Number / passport in the email; no money in the subject.
//
// STANDARD: follows the scanner-email standard
// (portal/docs/email-consistency-audit-2026-12-03.md §6): greeting,
// ESTIMATE label, uscis.gov/fees line, attorney/DOJ option,
// "Next step", footer with phone. Sent via SES from
// updates@niptei.com. A copy is stored with the case (messages +
// message_sends) so the office holds the exact same record the
// client received. Email failure never blocks the case.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import {
  insertCaseThreadMessage,
  recordEmailSend,
} from "./caseStatusSync";
import {
  BUNDLES_CHEATSHEET,
  type CheatsheetBundle,
} from "./bundleCheatsheet";
import { matchBundleForCase } from "./bundleCompletion";

export const NON_REFUNDABLE_NOTICE =
  "Our service fee is non-refundable.";

export const OFFICE_PHONE = "(772) 971-6129";

type Lang = "en" | "es" | "ht";

const COPY: Record<
  Lang,
  {
    greeting: (name: string) => string;
    intro: string;
    selectedHeading: string;
    willFileHeading: string;
    feesHeading: string;
    ourFee: string;
    uscisFee: string;
    docsHeading: string;
    nextHeading: string;
    nextBody: string;
    caseRef: string;
    nonRefundable: string;
    attorneyOption: string;
    uscisFeesLine: string;
    nextStep: string;
    closing: string;
    footer: string;
    // Pay-in-3 schedule (Dec 4, 2026 — ES/HT agent-drafted,
    // UNREVIEWED, pending native-speaker review, like the rest).
    scheduleHeading: string;
    scheduleAuto: (installment: number, amount: string, date: string) => string;
    scheduleLink: (installment: number, amount: string, date: string) => string;
  }
> = {
  en: {
    greeting: (n) => `Hi ${n},`,
    intro:
      "Thank you for your payment. Here is the written record of what you selected and what we are going to file for you, so you are never lost.",
    selectedHeading: "What you selected",
    willFileHeading: "What we are going to file for you",
    feesHeading: "Fees",
    ourFee: "Our service fee",
    uscisFee: "USCIS government fee (ESTIMATE)",
    docsHeading: "Documents to gather",
    nextHeading: "What happens next",
    nextBody:
      "Your preparer will review your documents, prepare your forms, and contact you before anything is filed. Nothing is filed without your review and signature where a signature is required.",
    caseRef: "Case reference",
    nonRefundable: NON_REFUNDABLE_NOTICE,
    attorneyOption:
      "If you would rather have an attorney or a DOJ-accredited representative handle your case, we can connect you — Review is $150 per form and a human always checks. A document preparer cannot give legal advice.",
    uscisFeesLine:
      "USCIS fees change. Confirm the current fee at uscis.gov/fees before you pay anything to USCIS.",
    nextStep:
      "Next step: gather the documents listed above and upload them in your portal.",
    closing: "Thank you for trusting us with your case.",
    footer:
      "Immigration with NIPTEI — document preparation only, not a law firm and not affiliated with USCIS. Questions? Call (772) 971-6129.",
    scheduleHeading: "Your remaining payments",
    scheduleAuto: (i, amount, date) =>
      `Payment ${i}: ${amount} on ${date} — charged automatically to the card you paid with.`,
    scheduleLink: (i, amount, date) =>
      `Payment ${i}: ${amount} due ${date} — pay with the link we emailed you before that day.`,
  },
  es: {
    greeting: (n) => `Hola ${n},`,
    intro:
      "Gracias por su pago. Aquí está el registro escrito de lo que usted seleccionó y lo que vamos a presentar por usted, para que nunca se pierda.",
    selectedHeading: "Lo que usted seleccionó",
    willFileHeading: "Lo que vamos a presentar por usted",
    feesHeading: "Tarifas",
    ourFee: "Nuestra tarifa de servicio",
    uscisFee: "Tarifa del gobierno de USCIS (ESTIMADO)",
    docsHeading: "Documentos que debe reunir",
    nextHeading: "Qué sigue",
    nextBody:
      "Su preparador revisará sus documentos, preparará sus formularios y se comunicará con usted antes de presentar nada. Nada se presenta sin su revisión y firma donde se requiera una firma.",
    caseRef: "Referencia del caso",
    nonRefundable: "Nuestra tarifa de servicio no es reembolsable.",
    attorneyOption:
      "Si prefiere que un abogado o un representante acreditado por el DOJ maneje su caso, podemos conectarlo — Revisión $99 / Revisión humana $199. Un preparador de documentos no puede dar asesoría legal.",
    uscisFeesLine:
      "Las tarifas de USCIS cambian. Confirme la tarifa actual en uscis.gov/fees antes de pagar nada a USCIS.",
    nextStep:
      "Próximo paso: reúna los documentos de la lista y súbalos en su portal.",
    closing: "Gracias por confiar en nosotros con su caso.",
    footer:
      "Immigration with NIPTEI — solo preparación de documentos, no es un bufete de abogados y no está afiliado con USCIS. ¿Preguntas? Llame al (772) 971-6129.",
    scheduleHeading: "Sus pagos restantes",
    scheduleAuto: (i, amount, date) =>
      `Pago ${i}: ${amount} el ${date} — se cobra automáticamente a la tarjeta con la que pagó.`,
    scheduleLink: (i, amount, date) =>
      `Pago ${i}: ${amount} vence el ${date} — pague con el enlace que le enviamos por correo antes de ese día.`,
  },
  ht: {
    greeting: (n) => `Bonjou ${n},`,
    intro:
      "Mèsi pou peman ou. Men dosye ekri sou sa ou te chwazi ak sa nou pral depoze pou ou, pou ou pa janm pèdi.",
    selectedHeading: "Sa ou te chwazi",
    willFileHeading: "Sa nou pral depoze pou ou",
    feesHeading: "Frè",
    ourFee: "Frè sèvis nou",
    uscisFee: "Frè gouvènman USCIS (ESTIME)",
    docsHeading: "Dokiman pou rasanble",
    nextHeading: "Sa k ap pase apre",
    nextBody:
      "Preparateur ou pral revize dokiman ou yo, prepare fòm ou yo, epi kontakte ou anvan anyen depoze. Anyen pa depoze san revizyon ou ak siyati ou kote yo mande yon siyati.",
    caseRef: "Referans ka a",
    nonRefundable: "Frè sèvis nou pa ranbousab.",
    attorneyOption:
      "Si ou pito yon avoka oswa yon reprezantan DOJ akredite okipe ka ou, nou ka konekte ou — Revizyon $99 / Revizyon moun $199. Yon preparateur dokiman pa ka bay konsèy legal.",
    uscisFeesLine:
      "Frè USCIS yo chanje. Konfime frè aktyèl la nan uscis.gov/fees anvan ou peye anyen bay USCIS.",
    nextStep:
      "Pwochen etap: rasanble dokiman ki nan lis la epi telechaje yo nan pòtay ou.",
    closing: "Mèsi paske ou fè nou konfyans ak ka ou.",
    footer:
      "Immigration with NIPTEI — preparasyon dokiman sèlman, se pa yon kabinè avoka epi li pa afilye ak USCIS. Kesyon? Rele (772) 971-6129.",
    scheduleHeading: "Peman ki rete yo",
    scheduleAuto: (i, amount, date) =>
      `Peman ${i}: ${amount} nan dat ${date} — y ap chaje otomatikman sou kat ou te peye avèk li.`,
    scheduleLink: (i, amount, date) =>
      `Peman ${i}: ${amount} pou dat ${date} — peye ak lyen nou te voye ba ou pa imèl anvan jou sa a.`,
  },
};

function firstNameOf(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export interface BundleSelectionPaymentLine {
  installment: number;
  amountCents: number;
  dueDate: string;
  /** "auto" = charged automatically to the card the client paid
   *  with; "link" = the client pays with a payment link. */
  collection: "auto" | "link";
}

export interface BundleSelectionEmailInput {
  clientFirstName: string;
  bundle: CheatsheetBundle;
  /** Tier the client chose for the bundle (case service_option). */
  tierLabel: string | null;
  /** Paid invoices only — our fee + USCIS fee are summed from these. */
  paidServiceFeeCents: number;
  paidUscisFeeCents: number;
  caseId: string;
  language: Lang;
  /** The forms the client actually bought (Dec 4, 2026). The
   *  email lists ONLY these — a subset bought from the cheatsheet
   *  picker is never listed as the whole bundle. Absent = the
   *  whole bundle. */
  selectedForms?: string[];
  /** Pay-in-3 schedule (Dec 4, 2026) — the instalments still to
   *  pay, with the days and how each is collected. Absent or
   *  empty = Pay in Full (nothing left to pay). */
  paymentSchedule?: BundleSelectionPaymentLine[];
}

/** Subject: no money, no PII. */
export function bundleSelectionSubject(bundle: CheatsheetBundle): string {
  return `Your bundle selection — ${bundle.title} — Immigration with NIPTEI`;
}

export function buildBundleSelectionEmail(
  input: BundleSelectionEmailInput
): { subject: string; text: string } {
  const c = COPY[input.language];
  const lines: string[] = [];
  lines.push(c.greeting(firstNameOf(input.clientFirstName)));
  lines.push("");
  lines.push(c.intro);
  lines.push("");
  lines.push(`${c.selectedHeading}: ${input.bundle.title}`);
  if (input.tierLabel) lines.push(`Tier: ${input.tierLabel}`);
  // Dec 4, 2026: list ONLY the forms the client bought. A subset
  // bought from the cheatsheet picker shows its forms; stages
  // with none of the bought forms are skipped entirely.
  const selected = input.selectedForms
    ? new Set(input.selectedForms.map((code) => code.toUpperCase()))
    : null;
  const stagesShown = input.bundle.stages
    .map((stage) => ({
      ...stage,
      forms: selected
        ? stage.forms.filter((f) => selected.has(f.code.toUpperCase()))
        : stage.forms,
    }))
    .filter((stage) => stage.forms.length > 0);
  for (const stage of stagesShown) {
    lines.push(`  ${stage.title}`);
    for (const form of stage.forms) {
      lines.push(`    - ${form.code} — ${form.label}`);
    }
  }
  lines.push("");
  lines.push(`${c.willFileHeading}:`);
  for (const stage of stagesShown) {
    lines.push(`  ${stage.title}: ${stage.forms.map((f) => f.code).join(", ")}`);
  }
  lines.push("");
  lines.push(`${c.feesHeading}:`);
  lines.push(`  ${c.ourFee}: ${dollars(input.paidServiceFeeCents)}`);
  lines.push(`  ${c.uscisFee}: ${dollars(input.paidUscisFeeCents)}`);
  lines.push(`  ${c.uscisFeesLine}`);
  lines.push("");
  // Dec 4, 2026: the Pay-in-3 schedule — the instalments still
  // to pay, the days the client picked, and how each is collected.
  if (input.paymentSchedule && input.paymentSchedule.length > 0) {
    lines.push(`${c.scheduleHeading}:`);
    for (const line of input.paymentSchedule) {
      lines.push(
        `  ${
          line.collection === "auto"
            ? c.scheduleAuto(line.installment, dollars(line.amountCents), line.dueDate)
            : c.scheduleLink(line.installment, dollars(line.amountCents), line.dueDate)
        }`
      );
    }
    lines.push("");
  }
  lines.push(`${c.docsHeading}:`);
  for (const doc of input.bundle.documents ?? []) {
    lines.push(`  - ${doc}`);
  }
  lines.push("");
  lines.push(`${c.nextHeading}: ${c.nextBody}`);
  lines.push("");
  lines.push(`${c.caseRef}: ${input.caseId}`);
  lines.push("");
  lines.push(c.nonRefundable);
  lines.push("");
  lines.push(c.attorneyOption);
  lines.push("");
  lines.push(c.nextStep);
  lines.push("");
  lines.push(c.closing);
  lines.push("");
  lines.push(c.footer);
  return { subject: bundleSelectionSubject(input.bundle), text: lines.join("\n") };
}

export type BundleSelectionSendResult =
  | { sent: true; messageId: string | null }
  | { sent: false; reason: string };

const STORE_MARKER = "BUNDLE SELECTION EMAIL";

/** Paid-only send. Reads the case + client + paid invoices from
 *  Supabase, builds the email in the client's language, sends via
 *  SES, and stores a copy with the case (messages + message_sends).
 *  Never throws — callers (webhook, resend route) report the reason.
 *  Never sends for an unpaid case. Idempotent: a case that already
 *  has a stored copy is not emailed twice. */
export async function sendBundleSelectionEmail(
  admin: SupabaseClient,
  args: { caseId: string }
): Promise<BundleSelectionSendResult> {
  const caseId = args.caseId;
  try {
    const { data: caseRow, error: caseError } = await admin
      .from("cases")
      .select("id, client_id, assigned_provider_id, forms, service_option, preferred_language")
      .eq("id", caseId)
      .maybeSingle();
    if (caseError || !caseRow) {
      return { sent: false, reason: "Case not found." };
    }
    const row = caseRow as Record<string, unknown>;
    const forms = Array.isArray(row.forms)
      ? (row.forms as unknown[]).map(String)
      : [];
    const bundle = matchBundleForCase(forms);
    if (!bundle) {
      return { sent: false, reason: "No bundle matches this case's forms — nothing to email." };
    }
    const clientId = typeof row.client_id === "string" ? row.client_id : "";
    const providerId =
      typeof row.assigned_provider_id === "string"
        ? row.assigned_provider_id
        : "";
    const langRaw =
      typeof row.preferred_language === "string" ? row.preferred_language : "en";
    const language: Lang =
      langRaw === "es" || langRaw === "ht" ? langRaw : "en";

    // Paid-only gate: at least one PAID invoice for this case.
    const { data: invoiceRows } = await admin
      .from("invoices")
      .select("service_fee_cents, uscis_fee_cents, status")
      .eq("case_id", caseId);
    const paid = (Array.isArray(invoiceRows) ? invoiceRows : []).filter(
      (r) => (r as Record<string, unknown>).status === "paid"
    ) as Record<string, unknown>[];
    if (paid.length === 0) {
      return {
        sent: false,
        reason:
          "Not paid yet — the selection email sends only after payment is confirmed.",
      };
    }
    const paidServiceFeeCents = paid.reduce(
      (s, r) => s + (typeof r.service_fee_cents === "number" ? r.service_fee_cents : 0),
      0
    );
    const paidUscisFeeCents = paid.reduce(
      (s, r) => s + (typeof r.uscis_fee_cents === "number" ? r.uscis_fee_cents : 0),
      0
    );

    // Dec 4, 2026: the Pay-in-3 schedule — the instalments still
    // to pay (status "scheduled"), with the days the client picked
    // and how each is collected (a payment link on the arrangement
    // = pay by link, otherwise charged automatically to the card).
    // Best-effort: a failed read means no schedule section, never
    // a failed send.
    let paymentSchedule: BundleSelectionPaymentLine[] = [];
    try {
      const { data: orderRows } = await admin
        .from("service_orders")
        .select("id")
        .eq("case_id", caseId);
      const orderIds = (Array.isArray(orderRows) ? orderRows : [])
        .map((r) => (r as Record<string, unknown>).id)
        .filter((v): v is string => typeof v === "string");
      if (orderIds.length > 0) {
        const { data: arrangementRows } = await admin
          .from("payment_arrangements")
          .select("installment_number, due_date, amount_cents, status, stripe_payment_link")
          .in("order_id", orderIds)
          .eq("status", "scheduled")
          .order("installment_number", { ascending: true });
        paymentSchedule = (Array.isArray(arrangementRows) ? arrangementRows : [])
          .map((r) => {
            const row = r as Record<string, unknown>;
            const installment =
              typeof row.installment_number === "number" ? row.installment_number : 0;
            const amountCents =
              typeof row.amount_cents === "number" ? row.amount_cents : 0;
            const dueDate = typeof row.due_date === "string" ? row.due_date : "";
            if (installment < 2 || amountCents <= 0 || !dueDate) return null;
            return {
              installment,
              amountCents,
              dueDate,
              collection:
                typeof row.stripe_payment_link === "string" && row.stripe_payment_link
                  ? ("link" as const)
                  : ("auto" as const),
            };
          })
          .filter((v): v is BundleSelectionPaymentLine => v !== null);
      }
    } catch {
      paymentSchedule = [];
    }

    // Idempotency: a stored copy means it already went out.
    const { data: existing } = await admin
      .from("messages")
      .select("id")
      .eq("case_id", caseId)
      .like("body_original", `${STORE_MARKER}%`)
      .limit(1);
    if (Array.isArray(existing) && existing.length > 0) {
      return { sent: false, reason: "Already sent for this case." };
    }

    const { data: clientRow } = await admin
      .from("accounts")
      .select("full_name, email")
      .eq("id", clientId)
      .maybeSingle();
    const client = clientRow as Record<string, unknown> | null;
    const clientEmail = typeof client?.email === "string" ? client.email : "";
    const clientName =
      typeof client?.full_name === "string" ? client.full_name : "";
    if (!clientEmail) {
      return { sent: false, reason: "No email address on file for the client." };
    }

    const tierLabel =
      typeof row.service_option === "string" && row.service_option
        ? row.service_option
        : null;
    const { subject, text } = buildBundleSelectionEmail({
      clientFirstName: clientName,
      bundle,
      tierLabel,
      paidServiceFeeCents,
      paidUscisFeeCents,
      caseId,
      language,
      // Dec 4, 2026: the case's forms are the forms the client
      // actually bought (a subset when they picked from the
      // cheatsheet) — the email lists only those.
      selectedForms: forms,
      paymentSchedule,
    });

    const sent = await sendEmail({ to: clientEmail, subject, text });
    if (!sent.ok) {
      return {
        sent: false,
        reason: sent.error ?? "The email could not be sent. The case still exists.",
      };
    }

    // Store the exact same record with the case (marker line first,
    // so the office — and the idempotency check — can find it).
    const storedBody = `${STORE_MARKER} — case ${caseId}\n\n${text}`;
    const providerRole = await providerRoleOf(admin, providerId);
    const stored = await insertCaseThreadMessage(admin, {
      caseId,
      senderId: providerId || clientId,
      senderRole: providerRole,
      recipientId: clientId,
      recipientRole: "client",
      body: storedBody,
      language,
    });
    if (stored.ok && stored.messageId) {
      await recordEmailSend(admin, {
        messageId: stored.messageId,
        status: "sent",
        providerMessageId: sent.messageId ?? null,
      });
    }
    return { sent: true, messageId: stored.messageId };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "The email could not be sent. The case still exists.",
    };
  }
}

async function providerRoleOf(
  admin: SupabaseClient,
  providerId: string
): Promise<"preparer" | "attorney" | "nonprofit" | "admin"> {
  if (!providerId) return "admin";
  const { data } = await admin
    .from("accounts")
    .select("role")
    .eq("id", providerId)
    .maybeSingle();
  const role = (data as Record<string, unknown> | null)?.role;
  if (role === "attorney" || role === "nonprofit" || role === "preparer") {
    return role;
  }
  return "admin";
}

// Re-exported for the smoke: the 16-bundle list the email draws from.
export const BUNDLE_SELECTION_EMAIL_BUNDLES = BUNDLES_CHEATSHEET;
