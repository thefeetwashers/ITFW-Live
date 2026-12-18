// POST /api/confirm-intake-order — Smart Guided Intake confirmation.
//
// Thin wrapper over createIntakeOrder() in src/lib/intakeOrder.ts
// (Dec 3, 2026 — popup onboarding extraction). The order-creation
// body lives in the shared lib now; this route only parses the
// JSON body, checks the env vars, and maps the shared result to
// the response. Validation, responses, status codes and messages
// are EXACTLY as before, with one addition: the response now also
// carries firstInvoiceId (the first draft invoice's id).
//
// What the shared lib does, in order:
//   (1) Provider by slug in professional_profiles. (2) Find-or-
//       create the CLIENT via Supabase Auth + public.accounts.
//       (3) Case in `cases` (status 'intake'). (4) service_orders
//       + invoices (draft) + order_invoices + payment_plans +
//       payment_arrangements from the LOCKED tables — money is
//       INTEGER CENTS, gov fees stored separately and NEVER
//       invoiced, NO payment taken here (this order step takes no
//       payment; the client pays through secure Stripe checkout
//       or the professional sends a payment link).
//       (5) Checklist rows + preparer_leads ('converted') +
//       case_lifecycle stage 2. (6) Optional saved qualifier
//       result attach (Stream A, migration 0045).
//
// NOT LIVE until env vars are set: returns 501 / "not configured" and
// creates NOTHING when NEXT_PUBLIC_SUPABASE_URL or
// SUPABASE_SERVICE_ROLE_KEY is missing.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  type IntakeGoal,
  type BeneficiaryLocation,
  type FilingMethod,
  type SpeedId,
  type PaymentPlanType,
} from "@/lib/intakeCalculator";
import { createIntakeOrder } from "@/lib/intakeOrder";
import type { LanguageCode } from "@/lib/i18n";

export const runtime = "nodejs";

const LANGUAGE_CODES: readonly string[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Intake orders not configured — NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set. No client, case, order or invoice was created.",
        notConfigured: true,
      },
      { status: 501 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  // Flat model (Dec 10, 2026): there are no tier selections anymore.
  // A legacy `tierSelections` field in the request body is accepted
  // and IGNORED (old clients must not 400) — pricing is always
  // derived server-side from the determination's flat prices.
  const preferredLanguage =
    typeof body.preferredLanguage === "string" && LANGUAGE_CODES.includes(body.preferredLanguage)
      ? (body.preferredLanguage as LanguageCode)
      : "en";

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Dec 18, 2026: createIntakeOrder THROWS on a failed database
  // write; unguarded, the throw escaped this handler as a raw 500.
  // It is now a plain JSON error, like every other failure here.
  let result: Awaited<ReturnType<typeof createIntakeOrder>>;
  try {
    result = await createIntakeOrder(admin, {
    providerSlug: asString(body.providerSlug),
    goal: asString(body.goal) as IntakeGoal,
    beneficiaryLocation: (typeof body.beneficiaryLocation === "string" ? body.beneficiaryLocation : null) as BeneficiaryLocation | null,
    filingMethod: asString(body.filingMethod) as FilingMethod,
    speed: asString(body.speed) as SpeedId,
    paymentPlan: asString(body.paymentPlan) as PaymentPlanType,
    premiumProcessing: body.premiumProcessing === true,
    clientName: asString(body.clientName),
    clientEmail: asString(body.clientEmail),
    clientPhone: asString(body.clientPhone) || undefined,
    preferredLanguage,
    qualifierResultId:
      typeof body.qualifierResultId === "string" ? body.qualifierResultId : null,
    // Spouse-medical flag (guided intake question): when true, the two
    // medical items are added to the case's document checklist.
    spouseMedicalFlag: body.spouseMedicalFlag === true,
  });
  } catch (e) {
    return NextResponse.json(
      {
        error: `Your order could not be created: ${e instanceof Error ? e.message : "unknown error"}. Nothing was created and nothing was charged — please try again, or contact the office and we will take your order directly.`,
      },
      { status: 500 }
    );
  }

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    {
      ok: true,
      caseId: result.caseId,
      orderId: result.orderId,
      leadId: result.leadId,
      clientAccountId: result.clientAccountId,
      clientCreated: result.clientCreated,
      providerSlug: result.providerSlug,
      routedToFounder: result.routedToFounder,
      providerIsPublished: result.providerIsPublished,
      packageTitle: result.packageTitle,
      orderedForms: result.orderedForms,
      prepTotalCents: result.prepTotalCents,
      speedFeeCents: result.speedFeeCents,
      lockedGovFeeCents: result.lockedGovFeeCents,
      tbcGovFees: result.tbcGovFees,
      paymentPlan: result.paymentPlan,
      installments: result.installments,
      invoiceNumbers: result.invoiceNumbers,
      firstInvoiceId: result.firstInvoiceId,
      invoiceStatus: "draft",
      checklist: result.checklist,
      lifecycleStage: 2,
      lifecycleStageLabel: "payment_plan",
      redirectUrl: result.redirectUrl,
      qualifierAttached: result.qualifierAttached,
      qualifierResultId: result.qualifierResultId,
      qualifierNote: result.qualifierNote,
      paymentNote:
        "No payment was taken by this order — invoices are drafts; pay the first invoice through secure Stripe checkout or the professional sends a payment link. Government fees are paid separately, directly to USCIS / the Department of State.",
      premiumProcessing:
        body.premiumProcessing === true
          ? { added: true, feeCents: null, note: "Form I-907 $1,780 — TO BE CONFIRMED. Not added to any total." }
          : { added: false },
    },
    { status: 201 }
  );
}
