// Shared intake-order creation (Dec 3, 2026 — popup onboarding).
//
// This is the order-creation body of POST /api/confirm-intake-order,
// extracted verbatim so the popup route (POST /api/popup-onboarding)
// creates EXACTLY the same real client + case + order + invoices +
// plan + lead + lifecycle + checklist rows. The confirm route is now
// a thin wrapper over this function; its validation, responses,
// status codes and messages are unchanged.
//
// What it does, in order (same as the confirm route documents):
//   (1) Finds the provider by slug in professional_profiles.
//   (2) Finds-or-creates the CLIENT via Supabase Auth
//       (inviteUserByEmail) + public.accounts (role 'client').
//       NEVER sets email_confirm: true; the Auth user / accounts
//       row is NEVER deleted on failure.
//   (3) Creates the case in `cases` (status 'intake'), with the
//       intake answers in cases.pathfinder_route (jsonb).
//   (4) Creates service_orders + invoices (draft) + order_invoices
//       + payment_plans + payment_arrangements from the LOCKED
//       tables — or, on a professional storefront, from the
//       provider's own per-form prices where set (professional
//       pricing, Dec 4, 2026; the founder's orders always use the
//       locked tables). Money is INTEGER CENTS. Gov fees are stored
//       separately and NEVER invoiced. NO payment is taken here.
//   (5) Lead Sheet row (preparer_leads, pipeline_stage
//       'converted') + case_lifecycle stage 2 + checklist rows
//       via insertChecklistRows().
//   (6) Optionally attaches a saved qualifier result (Stream A,
//       migration 0045) — only when the row belongs to THIS
//       client; a stranger's id / missing row / missing table
//       NEVER fails the order.
//   (7) Optional additionalForms (popup only): validated form
//       codes the visitor asked about that are NOT part of this
//       order. They are stored as codes only — in
//       cases.pathfinder_route.additional_forms and in the lead
//       notes — so the founder sees them as follow-ups. They are
//       NEVER charged and NEVER priced here.
//
// On any failure AFTER the first write, created rows are removed
// best-effort (deleting the case cascades to its orders / invoices
// / plans / arrangements / lifecycle / checklist rows; the
// preparer_leads row is deleted explicitly) and the result says
// what was removed. The function returns a plain result object —
// it never builds a NextResponse — so both routes map it the same
// way. No migration is needed: every column used already exists.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  validateIntakeOrder,
  payChoiceForPlan,
  formatDollars,
  type IntakeGoal,
  type BeneficiaryLocation,
  type FilingMethod,
  type SpeedId,
  type TierSelection,
  type PaymentPlanType,
} from "./intakeCalculator";
import { insertChecklistRows } from "./formChecklists";
import { spouseMedicalExtraItems } from "./spouseMedicalFlag";
import { qualifierSummaryFromRow } from "./qualifierResults";
import type { LanguageCode } from "./i18n";
import { FOUNDER_SLUG } from "./founder";
import { isFounderExempt } from "./founderExemption";
import { listingTierForStatus } from "./trial";
import type { OwnPriceMap } from "./professionalPricing";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MailingAddress {
  street: string;
  city: string;
  state: string;
  zip: string;
}

export interface CreateIntakeOrderInput {
  providerSlug: string;
  goal: IntakeGoal;
  beneficiaryLocation: BeneficiaryLocation | null;
  filingMethod: FilingMethod;
  speed: SpeedId;
  tierSelections: TierSelection[];
  paymentPlan: PaymentPlanType;
  premiumProcessing: boolean;
  clientName: string;
  clientEmail: string;
  clientPhone?: string | null;
  preferredLanguage: LanguageCode;
  /** Mailing address (storefront checkout step 4, optional). Stored
   *  on the case's pathfinder_route.mailing_address and on the
   *  client's accounts row (mailing_address jsonb, migration 0001)
   *  — set on create, updated on an existing account only when
   *  currently null, never silently overwritten. */
  mailingAddress?: MailingAddress | null;
  qualifierResultId?: string | null;
  /** Spouse / beneficiary in medical care or living with a disability
   *  (guided intake question, spouseMedicalFlag.ts). When true, the
   *  two medical items (ALL medical records + doctor's letter) are
   *  added to the case's document checklist automatically. The popup
   *  flow passes the same field — the popup coordinator owns the popup
   *  question UI; this lib only carries the flag through. */
  spouseMedicalFlag?: boolean;
  /** Popup only: validated additional form codes (follow-ups,
   *  never charged). The confirm route passes none. */
  additionalForms?: string[];
  /** Buy page (Dec 4, 2026): the days the client picked for Pay-in-3
   *  instalments 2 and 3 (YYYY-MM-DD). Passed through to
   *  validateIntakeOrder, which overrides the system monthly due
   *  dates on the instalment invoices + arrangements. */
  installmentDueDates?: [string, string] | null;
  /** Buy page (Dec 4, 2026): the family-bundle forms the client
   *  picked from the cheatsheet. Passed through to
   *  validateIntakeOrder, which prices a subset form-by-form. */
  bundleSelectedForms?: string[] | null;
  /** Professional pricing (Dec 4, 2026): the provider's own
   *  per-form prices, in cents, keyed by prep-item key. Absent =
   *  locked prices. The invoice total is derived from this map
   *  through validateIntakeOrder, so the invoice always matches
   *  what Stripe charged — never the locked total when the
   *  professional's price was charged instead. */
  ownPrices?: OwnPriceMap | null;
}

export interface IntakeOrderChecklist {
  templateId: string | null;
  insertedInboxItems: number;
  insertedAuditItems: number;
  errors: string[];
  note?: string;
}

export interface IntakeOrderSuccess {
  ok: true;
  caseId: string;
  orderId: string;
  leadId: string;
  clientAccountId: string;
  clientCreated: boolean;
  providerSlug: string;
  routedToFounder: boolean;
  providerIsPublished: boolean;
  packageTitle: string;
  orderedForms: string[];
  prepTotalCents: number;
  speedFeeCents: number;
  lockedGovFeeCents: number;
  tbcGovFees: string[];
  paymentPlan: PaymentPlanType;
  installments: { label: string; amountCents: number; dueDate: string }[];
  invoiceNumbers: string[];
  /** Id of the first draft invoice — the popup route passes this
   *  to Stripe as metadata invoice_id so the webhook marks THIS
   *  invoice paid instead of inventing a second paid row. The
   *  confirm route previously returned only invoiceNumbers. */
  firstInvoiceId: string | null;
  invoiceStatus: "draft";
  checklist: IntakeOrderChecklist;
  lifecycleStage: 2;
  lifecycleStageLabel: "payment_plan";
  redirectUrl: string;
  qualifierAttached: boolean;
  qualifierResultId: string | null;
  qualifierNote: string | null;
}

export interface IntakeOrderFailure {
  ok: false;
  status: number;
  error: string;
}

export type CreateIntakeOrderResult = IntakeOrderSuccess | IntakeOrderFailure;

function unlocksStageForSlice(index: number, count: number): string {
  if (count === 1) return "intake_and_docs";
  if (index === 0) return "intake_and_docs";
  if (index === count - 1) return "esign_and_download";
  return "drafting";
}

export async function createIntakeOrder(
  admin: SupabaseClient,
  input: CreateIntakeOrderInput
): Promise<CreateIntakeOrderResult> {
  let validated;
  try {
    validated = validateIntakeOrder({
      providerSlug: input.providerSlug,
      goal: input.goal,
      beneficiaryLocation: input.beneficiaryLocation,
      filingMethod: input.filingMethod,
      speed: input.speed,
      tierSelections: input.tierSelections,
      paymentPlan: input.paymentPlan,
      premiumProcessing: input.premiumProcessing,
      clientName: input.clientName,
      clientEmail: input.clientEmail,
      clientPhone: input.clientPhone ?? undefined,
      preferredLanguage: input.preferredLanguage,
      installmentDueDates: input.installmentDueDates ?? null,
      bundleSelectedForms: input.bundleSelectedForms ?? null,
      ownPrices: input.ownPrices ?? null,
    });
  } catch (e) {
    return {
      ok: false,
      status: 400,
      error: `Validation failed: ${e instanceof Error ? e.message : "invalid intake order."} Nothing was created.`,
    };
  }

  const { determination, prep, lockedGovFeeCents, installments } = validated;
  if (prep.prepFeeCents === null) {
    return {
      ok: false,
      status: 400,
      error:
        "The order cannot be priced yet — a required tier is unpicked or has no locked price. Nothing was created.",
    };
  }
  const prepTotalCents = prep.prepFeeCents;
  const paymentPlan = input.paymentPlan;
  const clientEmail = input.clientEmail;
  const clientName = input.clientName;
  const clientPhone = input.clientPhone || null;
  const preferredLanguage = input.preferredLanguage;
  // Mailing address: trimmed, or null when nothing was given. The
  // address is stored with the case and (for a new client) the
  // account — never invented, never a default.
  const mailingAddress: MailingAddress | null =
    input.mailingAddress &&
    (input.mailingAddress.street.trim() ||
      input.mailingAddress.city.trim() ||
      input.mailingAddress.state.trim() ||
      input.mailingAddress.zip.trim())
      ? {
          street: input.mailingAddress.street.trim(),
          city: input.mailingAddress.city.trim(),
          state: input.mailingAddress.state.trim(),
          zip: input.mailingAddress.zip.trim(),
        }
      : null;
  // The validated slug — validateIntakeOrder defaults an empty slug
  // to the founder (FOUNDER_SLUG). A slug that was present is kept
  // as-is, and the profile lookup below still 404s when it matches
  // no professional. Never fall back to the raw input slug here.
  const providerSlug = validated.providerSlug;
  const routedToFounder = providerSlug === FOUNDER_SLUG;
  const additionalForms = (input.additionalForms ?? []).filter(Boolean);

  // Reject tier picks for prep items that do not exist in this intake —
  // the server must not accept junk the calculator never offered.
  const knownKeys = new Set(determination.prepItems.map((i) => i.key));
  const unknownKeys = input.tierSelections
    .filter((s) => !knownKeys.has(s.key))
    .map((s) => s.key);
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Unknown prep item(s) in tierSelections: ${unknownKeys.join(", ")}. Nothing was created.`,
    };
  }

  // (1) Provider by slug in professional_profiles.
  const { data: profile, error: profileError } = await admin
    .from("professional_profiles")
    .select("id, account_id, role, slug, is_published, subscription_status")
    .eq("slug", providerSlug)
    .maybeSingle();
  if (profileError) {
    return {
      ok: false,
      status: 500,
      error: `Could not look up the professional: ${profileError.message}. Nothing was created.`,
    };
  }
  const provider = profile as unknown as {
    id: string;
    account_id: string;
    role: "preparer" | "attorney" | "nonprofit";
    slug: string;
    is_published: boolean;
    subscription_status?: unknown;
  } | null;
  if (!provider) {
    return {
      ok: false,
      status: 404,
      error: `No professional profile with slug "${providerSlug}". Nothing was created.`,
    };
  }
  // FREE LISTING (Dec 4, 2026, founder approved): a free-listed
  // professional takes no new cases — no case acceptance, no
  // intake order — until they subscribe again. Refused BEFORE any
  // client, case or order row is created. The founder is exempt
  // (active by exemption, never a free listing).
  if (!isFounderExempt(provider.account_id)) {
    const tier = listingTierForStatus({
      isPublished: provider.is_published === true,
      subscriptionStatus:
        typeof provider.subscription_status === "string"
          ? provider.subscription_status
          : "none",
      isVerifiedOrPreparer: true,
    });
    if (tier !== "full") {
      return {
        ok: false,
        status: 400,
        error:
          "This professional is on the free listing and is not taking new cases until they subscribe again. Nothing was created.",
      };
    }
  }

  // (2) Find-or-create the CLIENT via Supabase Auth + public.accounts.
  let clientAccountId: string;
  let clientCreated = false;
  const { data: existingAccount, error: lookupError } = await admin
    .from("accounts")
    .select("id, auth_user_id, mailing_address")
    .eq("email", clientEmail)
    .maybeSingle();
  if (lookupError) {
    return {
      ok: false,
      status: 500,
      error: `Could not look up the client account: ${lookupError.message}. Nothing was created.`,
    };
  }
  const existing = existingAccount as unknown as { id: string; auth_user_id: string; mailing_address?: unknown } | null;
  if (existing) {
    clientAccountId = existing.id;
    // A mailing address the client gave now is saved on their
    // account ONLY when the account has none yet — never silently
    // overwrite an address already on file. Best-effort: a failed
    // update never fails the order.
    if (mailingAddress && !existing.mailing_address) {
      try {
        await admin
          .from("accounts")
          .update({ mailing_address: mailingAddress, address_updated_at: new Date().toISOString() })
          .eq("id", existing.id)
          .is("mailing_address", null);
      } catch {
        // Best-effort only — the address still travels with the case.
      }
    }
  } else {
    // Brand-new client: invite email — they set their own password from
    // the invite link. email_confirm is NEVER set to true; the normal
    // Supabase Auth email-confirmation flow applies.
    const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(clientEmail, {
      data: { full_name: clientName, role: "client" },
    });
    if (inviteError || !inviteData.user) {
      const msg = inviteError?.message ?? "unknown error";
      if (/already registered|already exists/i.test(msg)) {
        return {
          ok: false,
          status: 409,
          error:
            "An Auth account with this email already exists but has no client profile row — sign in with that email, or ask the admin to link it. No duplicate account was created.",
        };
      }
      return {
        ok: false,
        status: 400,
        error: `Supabase Auth could not invite the client: ${msg}. Nothing was created.`,
      };
    }
    const authUserId = inviteData.user.id;
    const { data: account, error: accountError } = await admin
      .from("accounts")
      .insert({
        auth_user_id: authUserId,
        role: "client",
        full_name: clientName,
        email: clientEmail,
        phone: clientPhone,
        preferred_language: preferredLanguage,
        mailing_address: mailingAddress,
        is_verified: false,
        verification_status: "not_required",
        onboarding_status: "active",
      })
      .select("id")
      .single();
    if (accountError || !account) {
      return {
        ok: false,
        status: 500,
        error: `Client Auth user was invited, but the public.accounts row could not be written: ${accountError?.message ?? "unknown error"}. The Auth user exists — ask the admin to finish the profile; do not re-register with the same email.`,
      };
    }
    clientAccountId = (account as { id: string }).id;
    clientCreated = true;
  }

  // (2b) Saved qualifier result (Stream A): an optional
  // qualifierResultId from /intake?qr=<id>. It attaches ONLY when
  // the row belongs to THIS client account (same account id — the
  // client was just found or created by email above, so the email
  // the visitor typed in intake is the ownership proof, the same
  // as the rest of this route). A stranger's id, a missing row, or
  // a missing 0045 table is never fatal: the order proceeds and
  // the response reports qualifierAttached: false.
  const qualifierResultId =
    typeof input.qualifierResultId === "string" && UUID_RE.test(input.qualifierResultId)
      ? input.qualifierResultId
      : null;
  let qualifierBlock: Record<string, unknown> | null = null;
  let qualifierNote: string | null = null;
  if (qualifierResultId) {
    const { data: qrRow, error: qrError } = await admin
      .from("qualifier_results")
      .select("*")
      .eq("id", qualifierResultId)
      .maybeSingle();
    const qr = qrRow as Record<string, unknown> | null;
    if (qrError) {
      qualifierNote =
        "Your saved qualifier result could not be read, so it was not attached to this case. The case was still created — re-attach the result from your case page.";
    } else if (!qr) {
      qualifierNote =
        "No saved qualifier result with that id exists, so nothing was attached. The case was still created.";
    } else if (String(qr["account_id"] ?? "") !== clientAccountId) {
      qualifierNote =
        "That saved qualifier result belongs to a different account, so it was not attached to this case. The case was still created.";
    } else {
      const summary = qualifierSummaryFromRow(qr);
      qualifierBlock = {
        result_id: summary.id,
        tool_id: summary.toolId,
        household_size: summary.householdSize,
        region: summary.region,
        shortfall: summary.shortfall,
        multiplier: summary.multiplier,
        assets_needed: summary.assetsNeeded,
        total_countable_assets: summary.totalCountableAssets,
        assets_cover_shortfall: summary.assetsCoverShortfall,
        fee_waiver_outcome: summary.feeWaiverOutcome,
        examples_shown: summary.examplesShown,
        summary_line: summary.summaryLine,
      };
    }
  }

  // Everything from here on is written under one best-effort cleanup:
  // on failure the case is deleted (cascades to orders / invoices /
  // plans / arrangements / lifecycle / checklist rows) and the lead row
  // is deleted explicitly. Deleting the case also detaches any
  // qualifier result (migration 0045 FK is ON DELETE SET NULL), so a
  // failed order never strands a result on a case that does not exist.
  // The client account is never deleted.
  let caseId: string | null = null;
  let leadId: string | null = null;
  const fail = async (message: string, status = 500): Promise<IntakeOrderFailure> => {
    if (caseId) {
      await admin.from("cases").delete().eq("id", caseId);
    }
    if (leadId) {
      await admin.from("preparer_leads").delete().eq("id", leadId);
    }
    return {
      ok: false,
      status,
      error: `${message} Any case / order / invoice rows created by this request were removed; the client account was left untouched.`,
    };
  };

  try {
    // (3) Case. status 'intake' (cases.status enum) — there is no
    // pipeline_stage column on cases. The intake answers go in
    // pathfinder_route; the route key parses via parsePathfinderRoute().
    const routeValue =
      determination.goal === "family"
        ? determination.forms.includes("I-485")
          ? "inside_us"
          : "outside_us"
        : undefined;
    const { data: caseRow, error: caseError } = await admin
      .from("cases")
      .insert({
        client_id: clientAccountId,
        assigned_provider_id: provider.account_id,
        assigned_provider_role: provider.role,
        case_for: "myself",
        help_needed: "preparer",
        service_option: "preparer",
        forms: determination.forms,
        status: "intake",
        pathfinder_route: {
          ...(routeValue ? { route: routeValue } : {}),
          goal: determination.goal,
          filing_method: input.filingMethod,
          speed: input.speed,
          package_title: determination.packageTitle,
          premium_processing: input.premiumProcessing === true,
          intake_source: "smart-intake-calculator",
          // Mailing address the client gave at checkout (storefront
          // step 4) — stored with the case so the packet can be
          // mailed to it.
          ...(mailingAddress ? { mailing_address: mailingAddress } : {}),
          // Popup only: additional forms the visitor asked about
          // (codes only, never prices, never charged).
          ...(additionalForms.length > 0 ? { additional_forms: additionalForms } : {}),
          // (7) Saved qualifier result, when one was attached:
          // the headline numbers travel with the case so the
          // checklist and dashboard can show the shortfall line.
          ...(qualifierBlock ? { qualifier: qualifierBlock } : {}),
        },
      })
      .select("id")
      .single();
    if (caseError || !caseRow) throw new Error(`Case could not be created: ${caseError?.message ?? "unknown error"}.`);
    caseId = (caseRow as { id: string }).id;

    // (7b) Attach the saved qualifier result to the new case.
    // The row is updated only for THIS client (account_id guard);
    // deleting the case later detaches it again (0045 FK is
    // ON DELETE SET NULL). A failed attach never fails the order
    // — the result stays 'saved' and re-attachable, and the
    // response says so.
    let qualifierAttached = false;
    if (qualifierBlock && qualifierResultId) {
      const { error: attachError } = await admin
        .from("qualifier_results")
        .update({
          case_id: caseId,
          status: "attached_to_case",
          updated_at: new Date().toISOString(),
        })
        .eq("id", qualifierResultId)
        .eq("account_id", clientAccountId);
      if (attachError) {
        qualifierNote =
          "Your saved qualifier result was recorded on this case, but the link back to the result could not be written. The case was still created — ask your provider to re-attach it.";
      } else {
        qualifierAttached = true;
      }
    }

    // (4a) service_orders — prep fee ONLY; gov fees separate.
    const tierSummary = determination.prepItems
      .map((item) => {
        const pick = input.tierSelections.find((s) => s.key === item.key);
        return pick ? `${item.key} ${pick.tier}` : `${item.key} (unpicked)`;
      })
      .join(", ");
    const packageTitle = `${determination.packageTitle} — ${tierSummary} — ${input.speed}`;
    const { data: orderRow, error: orderError } = await admin
      .from("service_orders")
      .insert({
        case_id: caseId,
        client_id: clientAccountId,
        provider_id: provider.account_id,
        package_title: packageTitle,
        ordered_forms: determination.forms,
        payment_plan_type: paymentPlan,
        total_service_fee_cents: prepTotalCents,
        estimated_uscis_gov_fee_cents: lockedGovFeeCents,
      })
      .select("id")
      .single();
    if (orderError || !orderRow) throw new Error(`Service order could not be created: ${orderError?.message ?? "unknown error"}.`);
    const orderId = (orderRow as { id: string }).id;
    const invoicePrefix = `INV-${orderId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

    // (4b) invoices (0001, canonical) + order_invoices (0006, milestone
    // slices 1:1 linked via invoice_id). Invoices are 'draft' — no
    // payment is taken here; the professional sends a payment link.
    const invoiceNumbers: string[] = [];
    const invoiceIds: string[] = [];
    for (let i = 0; i < installments.length; i++) {
      const slice = installments[i];
      const invoiceNumber = `${invoicePrefix}-${i + 1}`;
      const { data: invoiceRow, error: invoiceError } = await admin
        .from("invoices")
        .insert({
          case_id: caseId,
          client_id: clientAccountId,
          provider_id: provider.account_id,
          description: `${packageTitle} — ${slice.label}`,
          form_code: determination.forms[0] ?? null,
          service_fee_cents: slice.amountCents,
          uscis_fee_cents: 0,
          status: "draft",
          due_at: new Date(`${slice.dueDate}T00:00:00.000Z`).toISOString(),
        })
        .select("id")
        .single();
      if (invoiceError || !invoiceRow) throw new Error(`Invoice ${invoiceNumber} could not be created: ${invoiceError?.message ?? "unknown error"}.`);
      const invoiceId = (invoiceRow as { id: string }).id;
      invoiceIds.push(invoiceId);
      const { error: orderInvoiceError } = await admin.from("order_invoices").insert({
        order_id: orderId,
        invoice_id: invoiceId,
        invoice_number: invoiceNumber,
        milestone_step: i + 1,
        milestone_label: slice.label,
        amount_cents: slice.amountCents,
        status: "unpaid",
        unlocks_stage: unlocksStageForSlice(i, installments.length),
      });
      if (orderInvoiceError) throw new Error(`Order invoice ${invoiceNumber} could not be created: ${orderInvoiceError.message}.`);
      invoiceNumbers.push(invoiceNumber);
    }

    // (4c) payment_plans (0002/0003) — pay_choice spelling: full_upfront
    // is stored as 'all_at_once'; all_at_once carries NO installment
    // amounts (0003 trigger), the other plans carry exactly 3 / 6 / 12.
    const { error: planError } = await admin.from("payment_plans").insert({
      case_id: caseId,
      client_id: clientAccountId,
      provider_id: provider.account_id,
      total_service_fee_cents: prepTotalCents,
      pay_choice: payChoiceForPlan(paymentPlan),
      installment_amounts_cents: paymentPlan === "full_upfront" ? [] : installments.map((s) => s.amountCents),
      paid_cents: 0,
      missed_payment_penalty_percent: 50,
      status: "active",
    });
    if (planError) throw new Error(`Payment plan could not be created: ${planError.message}.`);

    // (4d) payment_arrangements (0009) — auto-draft schedule mirroring
    // the order_invoices slices; it does NOT create a second total.
    const { error: arrangementError } = await admin.from("payment_arrangements").insert(
      installments.map((slice, i) => ({
        order_id: orderId,
        installment_number: i + 1,
        due_date: slice.dueDate,
        amount_cents: slice.amountCents,
        status: "scheduled",
      }))
    );
    if (arrangementError) throw new Error(`Payment arrangements could not be created: ${arrangementError.message}.`);

    // (4e) Lead Sheet landing: preparer_leads row for THIS professional,
    // pipeline_stage 'converted' (a case now exists). preparer_leads has
    // no case_id column, so the case id is carried in notes (known gap).
    const { data: leadRow, error: leadError } = await admin
      .from("preparer_leads")
      .insert({
        preparer_id: provider.account_id,
        full_name: clientName,
        email: clientEmail,
        phone: clientPhone,
        preferred_language: preferredLanguage,
        lead_source: `smart-intake /p/${providerSlug}`,
        service_interested: packageTitle,
        quoted_fee_cents: prepTotalCents,
        payment_plan_offered: paymentPlan,
        pipeline_stage: "converted",
        notes: `Smart Intake order — case_id ${caseId}. Prep fee ${formatDollars(prepTotalCents)} (${paymentPlan}); locked gov fees ${formatDollars(lockedGovFeeCents)} separate, never invoiced here. No payment was taken when this order was created — payment is taken through secure Stripe checkout. If the checkout is not completed, send a payment link for invoice ${invoiceNumbers[0] ?? ""}.${mailingAddress ? ` Mailing address: ${mailingAddress.street}, ${mailingAddress.city}, ${mailingAddress.state} ${mailingAddress.zip}.` : ""}${additionalForms.length > 0 ? ` Additional forms requested (follow-up, NOT charged): ${additionalForms.join(", ")}.` : ""}`,
      })
      .select("id")
      .single();
    if (leadError || !leadRow) throw new Error(`Lead Sheet row could not be created: ${leadError?.message ?? "unknown error"}.`);
    leadId = (leadRow as { id: string }).id;

    // (4f) Lifecycle: stage 2 = payment_plan (0010 case_lifecycle).
    const { error: lifecycleError } = await admin.from("case_lifecycle").insert({
      case_id: caseId,
      stage: 2,
      is_current: true,
      stage_changed_by: provider.account_id,
    });
    if (lifecycleError) throw new Error(`Lifecycle stage could not be recorded: ${lifecycleError.message}.`);

    // (5) Checklist into inbox_items + packet_audit_items (NOT documents).
    const checklistTier =
      input.tierSelections.find((s) => determination.prepItems.some((i) => i.key === s.key && i.tierPrices))?.tier ?? "standard";
    let checklist: IntakeOrderChecklist;
    if (!determination.templateId) {
      checklist = {
        templateId: null,
        insertedInboxItems: 0,
        insertedAuditItems: 0,
        errors: [],
        note: "No checklist template exists for standalone I-765 in src/lib/formChecklists.ts yet — TO BE CONFIRMED. No checklist rows were created; the professional adds the checklist by hand until a template exists.",
      };
    } else {
      const inserted = await insertChecklistRows(admin, {
        caseId,
        clientId: clientAccountId,
        requestedBy: provider.account_id,
        providerId: provider.account_id,
        templateId: determination.templateId,
        tier: checklistTier as "basic" | "standard" | "premium",
        // Spouse-medical flag: the two medical items ride with the
        // template rows when the intake answer was YES.
        extraItems: input.spouseMedicalFlag === true ? spouseMedicalExtraItems() : undefined,
      });
      checklist = {
        templateId: inserted.templateId,
        insertedInboxItems: inserted.insertedInboxItems,
        insertedAuditItems: inserted.insertedAuditItems,
        errors: inserted.errors,
      };
      if (inserted.errors.length > 0) {
        throw new Error(`Checklist could not be fully created: ${inserted.errors.join(" ")}`);
      }
    }

    // (6) Success — same fields the confirm route returned, plus
    // firstInvoiceId (new, Dec 3, 2026).
    const tbcGovFees = determination.govFees.filter((f) => !f.locked).map((f) => f.label);
    return {
      ok: true,
      caseId,
      orderId,
      leadId,
      clientAccountId,
      clientCreated,
      providerSlug,
      routedToFounder,
      providerIsPublished: provider.is_published,
      packageTitle,
      orderedForms: determination.forms,
      prepTotalCents,
      speedFeeCents: prep.speedFeeCents,
      lockedGovFeeCents,
      tbcGovFees,
      paymentPlan,
      installments,
      invoiceNumbers,
      firstInvoiceId: invoiceIds[0] ?? null,
      invoiceStatus: "draft",
      checklist,
      lifecycleStage: 2,
      lifecycleStageLabel: "payment_plan",
      redirectUrl: `/portal?caseId=${caseId}`,
      qualifierAttached,
      qualifierResultId: qualifierAttached ? qualifierResultId : null,
      qualifierNote,
    };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Intake order could not be completed.");
  }
}
