// Smoke test for packet assembly (back-office #10, Dec 12, 2026) — run with:
//   npx -y tsx scripts/smoke-packet-assembly.ts
//
// What it proves, with FICTIONAL EXAMPLE data only (every fixture person
// has "Example" in their name; no real person's data is used anywhere):
//
//   A. READ-BACK PROOF (the core of this build): for each of I-131,
//      I-751, I-539, I-129F, the REAL fill engine
//      (src/lib/packetAssembly.ts) fills the REAL current USCIS template
//      (normalized copy produced by scripts/ingest-uscis-template.py),
//      and the produced PDF is read back two independent ways:
//        1. field values on an unflattened copy (pdf-lib form API), and
//        2. TEXT EXTRACTION of the flattened production output
//           (scripts/packet-proof-extract.py, pypdf) — the values must
//           be visible in the PDF's own text layer, on the right pages.
//   B. Template-edition guard data: each template's pdf-lib field count
//      equals the count recorded in src/lib/packetTemplates.ts.
//   C. Honest refusals (pure logic):
//        - I-130 / I-485 have NO verified mapping (assembly stays 501);
//        - an incomplete intake lists exactly the missing answers;
//        - an I-129F "No" intent-to-marry answer blocks assembly;
//        - a status answer with no matching dropdown option is reported
//          unfilled, never forced;
//        - the route's participation gate (canGeneratePacketForCase)
//          denies a stranger to the case (cross-house refusal).
//   D. Route wiring (source assertions, the pattern this repo's smokes
//      use): /api/pdf/autofill is participation-gated, supervisor-gated,
//      stores into the vault packets path and inserts a documents row;
//      the case workspace mounts the Assemble panel for non-clients.
//
// Fixtures: normalized templates must exist in $PACKET_TEMPLATE_DIR
// (default /tmp/packet-templates) as i-131.pdf, i-751.pdf, i-539.pdf,
// i-129f.pdf — produce them with scripts/ingest-uscis-template.py.
// Text extraction needs pypdf: set $PACKET_PYTHON to a python with
// pypdf installed (the ingest venv works). If fixtures or pypdf are
// missing the smoke FAILS LOUDLY with instructions — it never fakes a
// pass.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import {
  fillPacketForm,
  missingRequiredAnswers,
  packetMappingFor,
  splitLegalName,
  toUsDate,
  matchStatusOption,
  type PacketAnswers,
} from "../src/lib/packetAssembly";
import { PACKET_TEMPLATES } from "../src/lib/packetTemplates";
import { canGeneratePacketForCase } from "../src/lib/caseAuth";
import type { MyCasesScope } from "../src/lib/caseReadiness";

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`  PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const TEMPLATE_DIR = process.env.PACKET_TEMPLATE_DIR ?? "/tmp/packet-templates";
const OUT_DIR = "/tmp/packet-proof";
mkdirSync(OUT_DIR, { recursive: true });

const FIXTURES: Record<string, PacketAnswers> = {
  "I-131": new Map([
    ["i131_document_type", "Advance Parole (pending I-485 / TPS)"],
    ["i131_pending_case", "IOE0912345678"],
    ["i131_current_status", "Pending I-485"],
    ["i131_applicant_name", "Ana Maria Example Santos"],
    ["i131_applicant_dob", "1991-03-14"],
    ["i131_passport_number", "X0000000"],
    ["i131_departure_date", "2027-02-10"],
    ["i131_trip_length", "21"],
    ["i131_countries", "Haiti, Dominican Republic"],
    ["i131_trip_purpose", "Visit a sick parent (EXAMPLE)"],
  ]),
  "I-751": new Map([
    ["i751_conditional_resident_name", "Ana Maria Example Santos"],
    ["i751_card_expiry", "2027-05-20"],
    ["i751_filing_date", "2027-03-01"],
    ["i751_filing_basis", "Joint filing with petitioning spouse"],
    ["i751_petitioning_spouse_name", "Jean Paul Example"],
    ["i751_shared_addresses", "123 Main St, Fort Pierce, FL — Jan 2024 to present (EXAMPLE)"],
  ]),
  "I-539": new Map([
    ["i539_applicant_name", "Ana Maria Example Santos"],
    ["i539_action_type", "Change to another status"],
    ["i539_change_to_status", "F-1 student"],
    ["i539_current_status_code", "B-2"],
    ["i539_i94_expiry", "2027-01-15"],
    ["i539_filing_date", "2026-12-20"],
    ["i539_requested_until", "2027-08-01"],
    ["i539_coapplicants_count", "0"],
  ]),
  "I-129F": new Map([
    ["i129f_petitioner_name", "Jean Paul Example"],
    ["i129f_petitioner_citizenship_proof", "U.S. passport"],
    ["i129f_fiance_name", "Ana Maria Example Santos"],
    ["i129f_fiance_dob", "1991-03-14"],
    ["i129f_embassy_city", "Port-au-Prince"],
    ["i129f_last_meeting_date", "2026-06-15"],
    ["i129f_filing_date", "2026-12-20"],
    ["i129f_how_met", "We met in person in Port-au-Prince in June 2026 at a family gathering (EXAMPLE)."],
    ["i129f_intent_to_marry", "Yes — we intend to marry within 90 days of entry"],
  ]),
};

// Field-value expectations on the UNFLATTENED copy: [fieldName, expected]
// where expected is a string value, "CHECKED" for a checkbox, or
// "SELECTED:<option>" for a dropdown.
const FIELD_EXPECTATIONS: Record<string, [string, string][]> = {
  "I-131": [
    ["form1[0].P1[0].CB_AppType[4]", "CHECKED"],
    ["form1[0].P1[0].P1_Line5A[0]", "IOE0912345678"],
    ["form1[0].P4[0].Part2_Line1_FamilyName[0]", "Santos"],
    ["form1[0].P4[0].Part2_Line1_GivenName[0]", "Ana"],
    ["form1[0].P4[0].Part2_Line1_MiddleName[0]", "Maria Example"],
    ["form1[0].P6[0].Part2_Line9_DateOfBirth[0]", "03/14/1991"],
    ["form1[0].P10[0].P7_Line1_DateOfDeparture[0]", "02/10/2027"],
    ["form1[0].P10[0].P7_Line5_ExpectedLengthTrip[0]", "21 days"],
  ],
  "I-751": [
    ["form1[0].#subform[0].Pt1Line1a_FamilyName[0]", "Santos"],
    ["form1[0].#subform[0].P1_Line14_CRExpiresOn[0]", "05/20/2027"],
    ["form1[0].#subform[2].Pt3Line1[0]", "CHECKED"],
    ["form1[0].#subform[2].Pt4Line2a_FamilyName2[0]", "Example"],
    ["form1[0].#subform[2].Pt4Line2b_GivenName2[0]", "Jean"],
    ["form1[0].#subform[2].Part4_Relationship[1]", "CHECKED"],
    ["form1[0].#subform[10].P8_Line3d_AdditionalInfo[0]", "123 Main St, Fort Pierce, FL — Jan 2024 to present (EXAMPLE)"],
    ["form1[0].#subform[10].P8_Line3c_ItemNumber[0]", "22"],
  ],
  "I-539": [
    ["form1[0].#subform[0].P1Line1a_FamilyName[0]", "Santos"],
    ["form1[0].#subform[1].P2_checkbox[1]", "CHECKED"],
    ["form1[0].#subform[1].Pt2Line2a_NewStatus[0]", "SELECTED: F1 - STUDENT - ACADEMIC"],
    ["form1[0].#subform[1].Pt1Line15a_NewStatus[0]", "SELECTED: B2 - TEMPORARY VISITOR FOR PLEASURE"],
    ["form1[0].#subform[1].SupA_Line1p_DateExpires[0]", "01/15/2027"],
    ["form1[0].#subform[1].P3_Line1a_DateExtended[0]", "08/01/2027"],
    ["form1[0].#subform[1].P2_checkbox4[0]", "CHECKED"],
    ["form1[0].#subform[1].P2_Line5b_TotalNumber[0]", "1"],
  ],
  "I-129F": [
    ["form1[0].#subform[0].Pt1Line4a_Checkboxes[0]", "CHECKED"],
    ["form1[0].#subform[0].Pt1Line6a_FamilyName[0]", "Example"],
    ["form1[0].#subform[0].Pt1Line6b_GivenName[0]", "Jean"],
    ["form1[0].#subform[3].Pt2Line1a_FamilyName[0]", "Santos"],
    ["form1[0].#subform[3].Pt2Line4_DateOfBirth[0]", "03/14/1991"],
    ["form1[0].#subform[7].Pt2Line53_Checkboxes[2]", "CHECKED"],
    ["form1[0].#subform[7].Pt2Line62a_CityTown[0]", "Port-au-Prince"],
  ],
};

// Text-extraction expectations on the FLATTENED production output:
// [page (1-based) | null, substring that must appear in the text layer].
const TEXT_EXPECTATIONS: Record<string, [number | null, string][]> = {
  "I-131": [
    [1, "IOE0912345678"],
    [4, "Santos"],
    [6, "03/14/1991"],
    [10, "02/10/2027"],
    [10, "Visit a sick parent (EXAMPLE)"],
    [10, "Haiti, Dominican Republic"],
    [10, "21 days"],
  ],
  "I-751": [
    [1, "Santos"],
    [1, "05/20/2027"],
    // Multiline field: pdf-lib wraps the appearance text, so assert a
    // fragment that stays on one wrapped line ("123 Main St, Fort /
    // Pierce, FL — Jan / 2024 to present / (EXAMPLE)" as extracted).
    [null, "123 Main St, Fort"],
    [null, "2024 to present"],
  ],
  "I-539": [
    [1, "Santos"],
    [null, "01/15/2027"],
    [null, "08/01/2027"],
  ],
  "I-129F": [
    [1, "Example"],
    [4, "Santos"],
    [4, "03/14/1991"],
    [8, "Port-au-Prince"],
    // Multiline Describe field wraps ("…at a family / gathering
    // (EXAMPLE).") — assert the fragment that stays on one line.
    [null, "gathering (EXAMPLE)."],
  ],
};

async function fieldValue(pdfBytes: Uint8Array, fieldName: string): Promise<string> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const form = doc.getForm();
  try {
    const f = form.getField(fieldName);
    const ctor = f.constructor.name;
    if (ctor === "PDFCheckBox") return (f as unknown as { isChecked(): boolean }).isChecked() ? "CHECKED" : "UNCHECKED";
    if (ctor === "PDFDropdown") {
      const sel = (f as unknown as { getSelected(): string[] }).getSelected();
      return `SELECTED:${sel[0] ?? ""}`;
    }
    return (f as unknown as { getText(): string | undefined }).getText() ?? "";
  } catch {
    return "<field missing>";
  }
}

async function main(): Promise<void> {
  console.log("== A/B. Per-form fill + read-back proof ==");
  const textChecks: { pdf: string; page: number | null; contains: string }[] = [];
  for (const formCode of Object.keys(FIXTURES)) {
    const file = join(TEMPLATE_DIR, `${formCode.toLowerCase()}.pdf`);
    if (!existsSync(file)) {
      check(`${formCode} template fixture present`, false,
        `missing ${file} — run scripts/ingest-uscis-template.py ${formCode} and place the normalized copy in ${TEMPLATE_DIR}`);
      continue;
    }
    const bytes = new Uint8Array(readFileSync(file));
    const answers = FIXTURES[formCode];

    const mapping = packetMappingFor(formCode);
    check(`${formCode} completeness gate passes on the full fixture`,
      mapping !== null && missingRequiredAnswers(mapping, answers).length === 0);

    const unflat = await fillPacketForm(formCode, bytes, answers, { flatten: false });
    check(`${formCode} template field count matches registry (${PACKET_TEMPLATES[formCode].acroFormFieldCount})`,
      unflat.templateFieldCount === PACKET_TEMPLATES[formCode].acroFormFieldCount,
      `engine saw ${unflat.templateFieldCount}`);
    const badUnfilled = unflat.unfilled.filter(
      (u) => u.category === "field_missing" || u.category === "write_failed" || u.category === "no_match"
    );
    check(`${formCode} no field-level fill failures`, badUnfilled.length === 0,
      badUnfilled.map((u) => `${u.label}: ${u.reason}`).join(" | "));
    for (const [field, expected] of FIELD_EXPECTATIONS[formCode]) {
      const got = await fieldValue(unflat.pdfBytes, field);
      check(`${formCode} field ${field.split(".").pop()} = ${expected}`, got === expected, `got ${got}`);
    }

    const flat = await fillPacketForm(formCode, bytes, answers);
    check(`${formCode} production output flattened`, flat.flattened === true);
    const outPath = join(OUT_DIR, `${formCode.toLowerCase()}-filled.pdf`);
    writeFileSync(outPath, flat.pdfBytes);
    for (const [page, contains] of TEXT_EXPECTATIONS[formCode]) {
      textChecks.push({ pdf: outPath, page, contains });
    }
  }

  console.log("== A2. Text extraction of the produced PDFs (pypdf) ==");
  const python = process.env.PACKET_PYTHON ?? "python3";
  const manifestPath = join(OUT_DIR, "manifest.json");
  writeFileSync(manifestPath, JSON.stringify({ checks: textChecks }));
  try {
    const out = execFileSync(python, [join(__dirname, "packet-proof-extract.py"), manifestPath], {
      encoding: "utf8",
      timeout: 180000,
    });
    const results = JSON.parse(out) as { ok: boolean; detail: string }[];
    results.forEach((r, i) => {
      check(`text: ${textChecks[i].contains} @ ${textChecks[i].pdf.split("/").pop()} p${textChecks[i].page ?? "any"}`,
        r.ok, r.detail);
    });
  } catch (e) {
    check("pypdf text extraction ran", false,
      `${e instanceof Error ? e.message : String(e)} — set PACKET_PYTHON to a python with pypdf installed`);
  }

  console.log("== A3. Variant fixtures (conditional paths) ==");
  {
    // I-131 Emergency Advance Parole → Part 12 explanation block.
    const bytes = new Uint8Array(readFileSync(join(TEMPLATE_DIR, "i-131.pdf")));
    const answers: PacketAnswers = new Map(FIXTURES["I-131"]);
    answers.set("i131_document_type", "Emergency Advance Parole");
    answers.set("i131_emergency_reason", "Parent passed away; funeral in Haiti (EXAMPLE).");
    const res = await fillPacketForm("I-131", bytes, answers, { flatten: false });
    check("I-131 emergency: umbrella AP box checked",
      (await fieldValue(res.pdfBytes, "form1[0].P1[0].CB_AppType[4]")) === "CHECKED");
    check("I-131 emergency: reason landed in Part 12 block 1",
      (await fieldValue(res.pdfBytes, "form1[0].P13[0].Part12_Line3_AdditionalInfo[0]")) ===
        "Parent passed away; funeral in Haiti (EXAMPLE).");
    check("I-131 emergency: Part 12 ref = Part 1 Item 5",
      (await fieldValue(res.pdfBytes, "form1[0].P13[0].Part12_Line3_ItemNumber[0]")) === "5");
  }
  {
    // I-751 waiver → 1.d box + Part 11 Line 4 block; joint-only fields stay empty.
    const bytes = new Uint8Array(readFileSync(join(TEMPLATE_DIR, "i-751.pdf")));
    const answers: PacketAnswers = new Map([
      ["i751_conditional_resident_name", "Ana Maria Example Santos"],
      ["i751_card_expiry", "2027-05-20"],
      ["i751_filing_date", "2027-03-01"],
      ["i751_filing_basis", "Waiver — Divorce"],
      ["i751_waiver_detail", "The marriage ended by divorce in 2026 (EXAMPLE)."],
      ["i751_shared_addresses", "123 Main St, Fort Pierce, FL — Jan 2024 to Jun 2026 (EXAMPLE)"],
    ]);
    const res = await fillPacketForm("I-751", bytes, answers, { flatten: false });
    check("I-751 waiver: 1.d divorce box checked",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[2].Pt3Line1d[0]")) === "CHECKED");
    check("I-751 waiver: detail landed in Part 11 block 2",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[10].P8_Line4d_AdditionalInfo[0]")) ===
        "The marriage ended by divorce in 2026 (EXAMPLE).");
  }
  {
    // I-539 reinstatement → Part 8 block + reinstatement box; 2 co-applicants → total 3 + family box.
    const bytes = new Uint8Array(readFileSync(join(TEMPLATE_DIR, "i-539.pdf")));
    const answers: PacketAnswers = new Map([
      ["i539_applicant_name", "Ana Maria Example Santos"],
      ["i539_action_type", "Reinstate my status"],
      ["i539_reinstate_reason", "Status lapsed during a hospital stay (EXAMPLE)."],
      ["i539_current_status_code", "F-1"],
      ["i539_i94_expiry", "2026-11-01"],
      ["i539_filing_date", "2026-12-20"],
      ["i539_requested_until", "2027-08-01"],
      ["i539_coapplicants_count", "2"],
    ]);
    const res = await fillPacketForm("I-539", bytes, answers, { flatten: false });
    check("I-539 reinstate: reinstatement box checked",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[1].P2_checkbox[2]")) === "CHECKED");
    check("I-539 reinstate: reason landed in Part 8 block",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[6].P8_Line3_D_AdditionalInfo[0]")) ===
        "Status lapsed during a hospital stay (EXAMPLE).");
    check("I-539 family: family box checked for 2 co-applicants",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[1].P2_checkbox4[1]")) === "CHECKED");
    check("I-539 family: total applicants derived as 3",
      (await fieldValue(res.pdfBytes, "form1[0].#subform[1].P2_Line5b_TotalNumber[0]")) === "3");
  }

  console.log("== C. Honest refusals (pure logic) ==");
  check("I-130 has no verified packet mapping (stays 501)", packetMappingFor("I-130") === null);
  check("I-485 has no verified packet mapping (stays 501)", packetMappingFor("I-485") === null);
  {
    const mapping = packetMappingFor("I-539");
    const partial: PacketAnswers = new Map([["i539_applicant_name", "Ana Maria Example Santos"]]);
    const missing = missingRequiredAnswers(mapping!, partial).map((m) => m.questionKey);
    check("incomplete I-539 intake lists the missing answers",
      ["i539_action_type", "i539_current_status_code", "i539_i94_expiry", "i539_filing_date",
        "i539_requested_until", "i539_coapplicants_count"].every((k) => missing.includes(k)),
      `missing=${missing.join(",")}`);
    const changePartial: PacketAnswers = new Map(partial);
    changePartial.set("i539_action_type", "Change to another status");
    check("conditional requirement appears (change_to_status)",
      missingRequiredAnswers(mapping!, changePartial).some((m) => m.questionKey === "i539_change_to_status"));
  }
  {
    const mapping = packetMappingFor("I-129F");
    const answers: PacketAnswers = new Map(FIXTURES["I-129F"]);
    answers.set("i129f_intent_to_marry", "No");
    check("I-129F intent=No blocks assembly",
      (mapping!.blockingValidation?.(answers) ?? null) !== null);
    answers.set("i129f_intent_to_marry", "Yes — we intend to marry within 90 days of entry");
    check("I-129F intent=Yes passes the blocking validation",
      (mapping!.blockingValidation?.(answers) ?? null) === null);
  }
  check("status option match: 'F-1 student' → F1 option",
    matchStatusOption([" F1 - STUDENT - ACADEMIC", " B2 - TEMPORARY VISITOR FOR PLEASURE"], "F-1 student") ===
      " F1 - STUDENT - ACADEMIC");
  check("status option match: unparseable text → null (never forced)",
    matchStatusOption([" F1 - STUDENT - ACADEMIC"], "something else entirely") === null);
  check("name split: first/middle/last",
    JSON.stringify(splitLegalName("Ana Maria Example Santos")) ===
      JSON.stringify({ family: "Santos", given: "Ana", middle: "Maria Example" }));
  check("date transform ISO → MM/DD/YYYY", toUsDate("1991-03-14") === "03/14/1991");
  {
    const clientScope: MyCasesScope = { kind: "client" } as MyCasesScope;
    const providerScope: MyCasesScope = { kind: "provider" } as MyCasesScope;
    check("cross-house: a stranger client is refused", canGeneratePacketForCase(clientScope, false, false) === false);
    check("cross-house: an unassigned provider is refused", canGeneratePacketForCase(providerScope, false, false) === false);
    check("the case's own client is allowed", canGeneratePacketForCase(clientScope, true, false) === true);
    check("the assigned provider is allowed", canGeneratePacketForCase(providerScope, false, true) === true);
  }

  console.log("== D. Route + surface wiring (source assertions) ==");
  const route = readFileSync(join(__dirname, "../src/app/api/pdf/autofill/route.ts"), "utf8");
  check("autofill route is participation-gated", route.includes("canGeneratePacketForCase"));
  check("autofill route is supervisor-sign-off gated", route.includes("checkStudentPacketApproval"));
  check("autofill route keeps unmapped forms at 501", route.includes("501"));
  check("autofill route refuses incomplete intake with the missing list", route.includes("missingRequiredAnswers"));
  check("autofill route delivers into the case documents", route.includes('.from("documents")') && route.includes("packetStoragePath"));
  const workspace = readFileSync(
    join(__dirname, "../src/app/portal/case/[caseId]/workspace/page.tsx"), "utf8");
  check("case workspace mounts AssemblePacketPanel for non-clients",
    workspace.includes("AssemblePacketPanel") && workspace.includes("isClient ? null : <AssemblePacketPanel"));

  console.log(failures === 0 ? "\nSMOKE PASSED" : `\nSMOKE FAILED — ${failures} check(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
