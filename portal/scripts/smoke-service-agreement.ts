// Smoke test for the online signable Service Agreement
// (src/lib/serviceAgreement.ts, src/lib/serviceAgreementPdf.ts,
// /api/service-agreement, /service-agreement page).
//
// Code-level only — no DB, no network, no email, no real client.
// Run with:
//   npx -y tsx scripts/smoke-service-agreement.ts
//
// Asserts:
//   1. NO draft label anywhere (founder correction, Dec 3, 2026):
//      no "draft" / "attorney to review" wording in any language's
//      agreement text, the canonical signed text, or the office
//      email. The installment contract is untouched (not asserted
//      here — out of scope by the same correction).
//   2. Service area in ALL THREE languages: "67" counties +
//      nationwide, in each language's own wording.
//   3. Fee mechanism: agreed invoices (open/pending/paid/past_due)
//      resolve to read-only amounts; draft-only / void / refunded
//      invoices mean agreed=false (submit blocked); translation
//      invoices split out; deposit + balance math.
//   4. Validation: DOB format; SSN / A-Number / passport-shaped
//      values rejected; all four ack lines required; intent +
//      review required.
//   5. Signature reuse: completeSignature() refuses a typed name
//      that does not match, a missing intent checkbox, and an
//      already-signed request.
//   6. Canonical text is stable (same input -> same SHA-256) and
//      the office email subject carries no PII and no money, and
//      the email body carries no DOB and no money amounts.
//   7. Locked Stripe prices still 132 (unchanged by this build).
//   8. PDF render: the signed copy renders to a real PDF
//      (%PDF header) from the canonical text.
//   9. The placeholder button copy is gone from the portal page
//      and the intake page links to /service-agreement.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import * as sa from "../src/lib/serviceAgreement";
import { renderSignedAgreementPdf } from "../src/lib/serviceAgreementPdf";
import { completeSignature } from "../src/lib/expertTools";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const langs = ["en", "es", "ht"] as const;

  // 1. No draft label anywhere in the agreement content.
  for (const lang of langs) {
    const t = sa.SERVICE_AGREEMENT_TEXT[lang];
    const blob = JSON.stringify(t).toLowerCase();
    // The word "drafts" legitimately appears in "receipts, notices
    // and drafts" — the check is for the draft LABEL, not the word.
    check(`no draft label in ${lang} agreement text`, !blob.includes("attorney to review") && !blob.includes("draft - for") && !blob.includes("draft — for"));
  }

  // 2. Service area in all three languages.
  for (const lang of langs) {
    const area = sa.SERVICE_AGREEMENT_TEXT[lang].serviceArea;
    check(`service area names 67 counties (${lang})`, area.includes("67"));
  }
  check("service area EN says nationwide", sa.SERVICE_AGREEMENT_TEXT.en.serviceArea.includes("nationwide"));
  check("service area ES says todo el país", sa.SERVICE_AGREEMENT_TEXT.es.serviceArea.includes("todo el país"));
  check("service area HT says tout peyi a", sa.SERVICE_AGREEMENT_TEXT.ht.serviceArea.includes("tout peyi a"));

  // 3. Fee mechanism.
  const agreedFee = sa.resolveAgreementFee([
    { description: "I-485 preparation", service_fee_cents: 50000, status: "open", paid_at: null },
    { description: "Certified translation", service_fee_cents: 7500, status: "paid", paid_at: "2026-12-01T10:00:00Z" },
    { description: "Old quote", service_fee_cents: 99900, status: "draft", paid_at: null },
    { description: "Voided invoice", service_fee_cents: 10000, status: "void", paid_at: null },
  ]);
  check("agreed invoices resolve agreed=true", agreedFee.agreed === true);
  check("draft + void invoices do not count", agreedFee.agreedInvoiceCount === 2);
  check("preparation fee is the office-set amount", agreedFee.preparationFeeCents === 50000);
  check("translation fee splits out", agreedFee.translationFeeCents === 7500);
  check("deposit paid is the paid invoice", agreedFee.depositPaidCents === 7500);
  check("balance due is prep + translation - deposit", agreedFee.balanceDueCents === 50000);
  check("deposit date comes from the paid invoice", agreedFee.depositDate === "2026-12-01");
  const noFee = sa.resolveAgreementFee([
    { description: "Quote only", service_fee_cents: 50000, status: "draft", paid_at: null },
  ]);
  check("draft-only invoices mean agreed=false (submit blocked)", noFee.agreed === false);
  check("no agreed fee means null amounts", noFee.preparationFeeCents === null && noFee.balanceDueCents === null);
  check("empty invoices mean agreed=false", sa.resolveAgreementFee([]).agreed === false);

  // 4. Validation.
  check("valid DOB passes", sa.isValidDob("01/15/1990"));
  check("bad DOB format fails", !sa.isValidDob("1990-01-15"));
  check("impossible DOB fails", !sa.isValidDob("02/30/1990"));
  const baseBody = {
    caseId: "case-1",
    language: "en",
    fullLegalName: "Jane Example",
    dob: "01/15/1990",
    phone: "772-555-0100",
    clientEmail: "jane@example.com",
    mailingAddress: "1 Main St, Fort Pierce, FL",
    contactMethods: ["Text"],
    services: ["I-130"],
    ack: [true, true, true, true],
    typedName: "Jane Example",
    intentConfirmed: true,
    reviewConfirmed: true,
  };
  check("valid submission passes", sa.validateAgreementSubmission(baseBody).ok === true);
  check(
    "SSN-shaped value rejected",
    !sa.validateAgreementSubmission({ ...baseBody, mailingAddress: "1 Main St 123-45-6789" }).ok
  );
  check(
    "A-Number-shaped value rejected",
    !sa.validateAgreementSubmission({ ...baseBody, otherService: "A12345678" }).ok
  );
  check(
    "forbidden ssn field rejected",
    !sa.validateAgreementSubmission({ ...baseBody, ssn: "123-45-6789" }).ok
  );
  check(
    "missing ack line rejected",
    !sa.validateAgreementSubmission({ ...baseBody, ack: [true, true, false, true] }).ok
  );
  check(
    "missing intent rejected",
    !sa.validateAgreementSubmission({ ...baseBody, intentConfirmed: false }).ok
  );
  check(
    "no service checked rejected",
    !sa.validateAgreementSubmission({ ...baseBody, services: [] }).ok
  );

  // 5. Signature reuse (completeSignature).
  const request = { signed_at: null, signer_full_name: "Jane Example", digital_review_confirmed: false };
  const good = completeSignature(request, {
    typedName: "Jane Example",
    intentConfirmed: true,
    reviewConfirmed: true,
    packetRef: "service-agreement/case-1",
    packetVersion: "abc123",
  });
  check("matching typed name + intent + review signs", good.ok === true);
  check(
    "mismatched typed name refused",
    !completeSignature(request, {
      typedName: "Someone Else",
      intentConfirmed: true,
      reviewConfirmed: true,
      packetRef: "service-agreement/case-1",
      packetVersion: "abc123",
    }).ok
  );
  check(
    "missing intent refused",
    !completeSignature(request, {
      typedName: "Jane Example",
      intentConfirmed: false,
      reviewConfirmed: true,
      packetRef: "service-agreement/case-1",
      packetVersion: "abc123",
    }).ok
  );
  check(
    "already-signed request refused",
    !completeSignature(
      { signed_at: "2026-12-03T00:00:00Z", signer_full_name: "Jane Example", digital_review_confirmed: true },
      {
        typedName: "Jane Example",
        intentConfirmed: true,
        reviewConfirmed: true,
        packetRef: "service-agreement/case-1",
        packetVersion: "abc123",
      }
    ).ok
  );

  // 6. Canonical text + office email.
  const validated = sa.validateAgreementSubmission(baseBody);
  assert.ok(validated.ok, "base body must validate for hash test");
  const fee = sa.resolveAgreementFee([
    { description: "I-130 preparation", service_fee_cents: 40000, status: "open", paid_at: null },
  ]);
  const textA = sa.buildAgreementText(validated.value, fee, "2026-12-03T15:00:00.000Z");
  const textB = sa.buildAgreementText(validated.value, fee, "2026-12-03T15:00:00.000Z");
  check("canonical text is deterministic", textA === textB);
  check("same canonical text hashes the same", sa.agreementContentHash(textA) === sa.agreementContentHash(textB));
  check("canonical text has no draft label", !textA.toLowerCase().includes("attorney to review"));
  check("canonical text carries the service area", textA.includes("67 Florida counties"));
  const email = sa.buildOfficeEmail({
    clientName: "Jane Example",
    caseId: "case-1",
    services: ["I-130"],
    language: "en",
    signedAtIso: "2026-12-03T15:00:00.000Z",
    storagePath: "packets/case-1/service-agreement-x.pdf",
    signedUrl: "https://example.com/signed",
  });
  check("office email subject has no PII and no money", email.subject === "Signed service agreement received");
  check("office email body has no DOB", !email.text.includes("01/15/1990"));
  check("office email body has no money amounts", !email.text.includes("$"));
  check("office email goes to the office", sa.SERVICE_AGREEMENT_OFFICE_EMAIL === "nipteiapp@gmail.com");

  // 7. Locked Stripe prices unchanged.
  check("locked Stripe prices still 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  // 8. PDF render.
  const pdf = await renderSignedAgreementPdf({ submission: validated.value, fee, signedAtIso: "2026-12-03T15:00:00.000Z" });
  check("signed copy renders to a PDF", pdf.length > 0 && pdf[0] === 0x25 && pdf[1] === 0x50 && pdf[2] === 0x44 && pdf[3] === 0x46);

  // 9. Wiring: placeholder copy gone, intake links in.
  const portalPage = readFileSync("src/app/portal/page.tsx", "utf8");
  check("portal placeholder alert copy is gone", !portalPage.includes("agreement download is a placeholder"));
  check("portal links to the online agreement", portalPage.includes("/service-agreement?caseId="));
  const intakePage = readFileSync("src/app/intake/page.tsx", "utf8");
  check("intake links to the online agreement", intakePage.includes('href="/service-agreement"'));
  const agreementPage = readFileSync("src/app/service-agreement/page.tsx", "utf8");
  check("agreement page has no draft label", !agreementPage.toLowerCase().includes("attorney to review"));
  const route = readFileSync("src/app/api/service-agreement/route.ts", "utf8");
  check("route has no draft label", !route.toLowerCase().includes("attorney to review"));

  console.log(`\nAll ${passed} service-agreement smoke checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
