// Pre-built form bundle templates (I-130, I-485, N-400, I-589, I-821)
// Prices / USCIS fees use ONLY the locked lists already in the project.
// Anything not in the locked lists is marked TO BE CONFIRMED — never
// invented. Service fee and USCIS fee are always separate.
export interface FeeBreakdownLine {
  label: string;
  // Display amount: "$120", "$999", or "TO BE CONFIRMED".
  amount: string;
  locked: boolean;
  note?: string;
}

export interface BundleTemplate {
  formCode: string;
  name: string;
  // Our service fee only — FLAT MODEL (Dec 10, 2026): one price per
  // form ({ flat: 250 } for Prepared With You; AR-11 is { flat: 19.7 }).
  // OPTIONAL: services with no locked service fee yet omit this and
  // are shown as TO BE CONFIRMED — never invent a service fee.
  serviceFee?: { flat: number };
  uscisFeeNote: string; // locked fee, or TO BE CONFIRMED
  // Short human note shown with the bundle (not a price).
  note?: string;
  checklist: { label: string; status: "locked" | "to_be_confirmed" }[];
  // Family slots covered by this service (structural, not a price).
  familySlots?: string;
  // Full fee breakdown: prep fee + USCIS/DOS government fees, kept
  // separate. Unverifiable items are TO BE CONFIRMED, never invented.
  feeBreakdown?: FeeBreakdownLine[];
}

export const BUNDLE_TEMPLATES: BundleTemplate[] = [
  {
    formCode: "I-130",
    name: "Petition for Alien Relative",
    serviceFee: { flat: 250 },
    uscisFeeNote: "TO BE CONFIRMED — USCIS fee for I-130 is not in the locked fee list; $675 TO BE CONFIRMED. Confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Petitioner passport / ID", status: "locked" },
      { label: "Beneficiary passport / ID", status: "locked" },
      { label: "Proof of relationship (birth / marriage certificate)", status: "locked" },
      { label: "5-year address & work history", status: "locked" },
      { label: "Passport photos (2x2)", status: "locked" },
    ],
    familySlots: "Petitioner + 1 principal beneficiary; derivatives listed in the Family Tree roster.",
    feeBreakdown: [
      { label: "Clerical prep fee (I-130)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-130", amount: "$675 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-130+NVC",
    name: "I-130 + NVC Consular Bundle",
    // No locked service fee for this bundle — TO BE CONFIRMED, never invented.
    uscisFeeNote: "I-130 USCIS fee $675 TO BE CONFIRMED. DOS fees paid in CEAC: $120 AOS + $325 IV per applicant (per the NVC brief) — separate from the prep fee.",
    note: "Stage 1: I-130 (+ I-130A if spouse). Stage 2 after approval: the case moves to NVC — DS-260 + I-864 + civil / police certificates in CEAC, then the embassy interview.",
    checklist: [
      { label: "Petitioner passport / ID", status: "locked" },
      { label: "Beneficiary passport / ID", status: "locked" },
      { label: "Proof of relationship (birth / marriage certificate)", status: "locked" },
      { label: "Form I-130A — only if the beneficiary is a spouse; included free with I-130", status: "locked" },
      { label: "5-year address & work history", status: "locked" },
      { label: "Passport photos (2x2)", status: "locked" },
      { label: "NVC case number + Invoice ID (CEAC)", status: "locked" },
      { label: "DS-260 confirmation page", status: "locked" },
      { label: "I-864 + IRS transcripts (petitioner; joint sponsor if below 125% HHS Poverty Guidelines)", status: "locked" },
      { label: "Civil documents uploaded to CEAC (birth / marriage / police clearance)", status: "locked" },
      { label: "Embassy interview + medical exam readiness", status: "to_be_confirmed" },
    ],
    familySlots: "Petitioner + principal beneficiary + derivative spouse / children (see Family Tree roster).",
    feeBreakdown: [
      { label: "Clerical prep fee (Consular Family bundle)", amount: "$500 — 2 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-130 + I-864 count; DS-260 is filed by the client in CEAC. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-130", amount: "$675 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
      { label: "DOS fee — AOS (CEAC)", amount: "$120 per case", locked: true, note: "Paid in CEAC, separate from the prep fee." },
      { label: "DOS fee — IV (CEAC)", amount: "$325 per applicant", locked: true, note: "Paid in CEAC, separate from the prep fee." },
    ],
  },
  {
    formCode: "I-485",
    name: "Application to Register Permanent Residence / Adjust Status",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee $1,440 — Paper only, mandatory 09/18/26 edition (locked).",
    checklist: [
      { label: "I-130 receipt / approval (if filing together, I-130 checklist applies)", status: "locked" },
      { label: "Birth certificate + certified translation if foreign", status: "locked" },
      { label: "Passport bio page + photos (2x2)", status: "locked" },
      { label: "I-693 medical exam (doctor $250–$500 to doctor — free booking)", status: "locked" },
      { label: "I-864 Affidavit of Support + sponsor tax returns", status: "locked" },
      { label: "Employment / tax history", status: "to_be_confirmed" },
    ],
    familySlots: "Principal applicant + derivatives (spouse / unmarried children — confirm eligibility; clerical help only, not legal advice).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-485)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-485 (paper)", amount: "$1,440", locked: true, note: "Paper only, mandatory 09/18/26 edition." },
    ],
  },
  {
    formCode: "N-400",
    name: "Application for Naturalization",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee: $710 online / $760 paper. Reduced fee $380 — the reduced fee is built into N-400 Part 10 (Form I-942 is no longer a separate form). $0 with an approved I-912 fee waiver. Verify the current fee at uscis.gov/fees before you pay.",
    checklist: [
      { label: "Green card (front and back)", status: "locked" },
      { label: "5-year address, work & travel history", status: "locked" },
      { label: "Tax returns", status: "locked" },
      { label: "Marriage / divorce certificates if applicable", status: "to_be_confirmed" },
      { label: "Form N-648 medical certification — only if a medical condition prevents the English / civics test", status: "to_be_confirmed" },
      { label: "Form N-600 certificate — separate filing if a certificate (not naturalization) is what is needed; prep price TO BE CONFIRMED", status: "to_be_confirmed" },
      { label: "Form I-912 fee waiver — if eligible (income at/below 150% FPG, means-tested benefit, or hardship); $0 with an approved waiver", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only (N-400 is an individual application).",
    feeBreakdown: [
      { label: "Clerical prep fee (N-400)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — N-400", amount: "$710 online / $760 paper / $380 reduced / $0 with I-912 waiver", locked: true, note: "Verified Dec 3, 2026 (Phase 0, uscis.gov/n-400). Reduced fee is built into N-400 Part 10. Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-589",
    name: "Application for Asylum and for Withholding of Removal — Clerical Prep",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee $100 + an annual asylum fee while the case is pending (H.R. 1) — the annual amount is not yet confirmed; check Form G-1055.",
    note: "The client always chooses: file it themselves (DIY $25, always unlocked), get clerical help from a preparer (typing, translating, assembling only — the preparer does NOT choose the form, does NOT advise whether the client qualifies, and does NOT write the legal claim), or hand it to a licensed attorney / DOJ-accredited representative (recommended). Asylum warning: generally file within 1 year of U.S. arrival. Form I-765 (c)(8) work permit comes only after the asylum waiting period — the timing rules have changed repeatedly; ask before filing. The I-589 trilingual checklist (I-751 / I-129F / I-589 file) covers the documents for this bundle.",
    checklist: [
      { label: "Passport / identity documents", status: "locked" },
      { label: "Detailed asylum statement (plain-language questionnaire)", status: "locked" },
      { label: "Supporting evidence — country conditions, witness statements", status: "to_be_confirmed" },
      { label: "One-year filing deadline check", status: "to_be_confirmed" },
      { label: "Form I-765 (c)(8) work permit — only after the asylum waiting period (timing rules change; ask before filing)", status: "to_be_confirmed" },
    ],
    familySlots: "Principal applicant + derivatives (spouse / unmarried children — confirm eligibility; clerical help only, not legal advice).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-589)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-589", amount: "$100 + annual asylum fee (yearly amount not yet confirmed)", locked: true },
    ],
  },
  {
    formCode: "I-821",
    name: "Application for Temporary Protected Status",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee — I-821 initial: $50 registration + $30 biometrics + $520 H.R. 1 statutory fee (non-waivable, separate payment); re-registration $0 + $30 biometrics. Per the Form G-1055 desk sheet (Ed. 11/30/26) — confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Passport / identity documents", status: "locked" },
      { label: "Birth certificate + photo ID, or national ID document (if no passport)", status: "locked" },
      { label: "Proof of nationality + continuous residence", status: "locked" },
      { label: "Date of entry evidence (entry stamp / Form I-94 / travel records)", status: "locked" },
      { label: "Proof of continuous physical presence", status: "to_be_confirmed" },
      { label: "Certified court dispositions (if ever arrested, charged, or convicted)", status: "to_be_confirmed" },
      { label: "Part 7 explanations + supporting documents (if an answer needs one)", status: "to_be_confirmed" },
      { label: "Certified English translations of foreign-language documents", status: "locked" },
    ],
    familySlots: "Applicant only — each family member files their own I-821 (confirm eligibility; clerical help only).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-821)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-821 (TPS) initial", amount: "$50 registration + $30 biometrics + $520 H.R. 1 statutory (separate payment)", locked: false, note: "Per the Form G-1055 desk sheet (Ed. 11/30/26). Re-registration $0 + $30 biometrics. Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-821+I-765",
    name: "I-821 TPS + I-765 EAD (Employment Authorization)",
    // No locked combined service fee — TO BE CONFIRMED, never invented.
    uscisFeeNote: "USCIS fee — I-821 initial: $50 registration + $30 biometrics + $520 H.R. 1 statutory fee (non-waivable, separate payment); re-registration $0 + $30 biometrics. Initial TPS I-765 H.R. 1 fee $570 (statutory portion only — the regular I-765 fee is additional). Per the Form G-1055 desk sheet (Ed. 11/30/26) — confirm at uscis.gov/fees before paying.",
    note: "TPS countries: El Salvador, Ukraine — designated, decision pending; Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027 — Sudan TPS work permits (A12/C19) stay valid through Feb 16, 2027, even if the card date has passed — check uscis.gov/TPS before filing; designations change and litigation is ongoing. Form I-131 travel document is optional. Form I-601 waiver only if it applies to the case.",
    checklist: [
      { label: "Passport / identity documents", status: "locked" },
      { label: "Birth certificate + photo ID, or national ID document (if no passport)", status: "locked" },
      { label: "Proof of nationality + continuous residence (TPS)", status: "locked" },
      { label: "Date of entry evidence (entry stamp / Form I-94 / travel records)", status: "locked" },
      { label: "Proof of continuous physical presence", status: "to_be_confirmed" },
      { label: "Certified court dispositions (if ever arrested, charged, or convicted)", status: "to_be_confirmed" },
      { label: "Certified English translations of foreign-language documents", status: "locked" },
      { label: "I-765 eligibility category + prior EAD (if renewing)", status: "locked" },
      { label: "Passport photos (2x2) for EAD", status: "locked" },
      { label: "Form I-94 / travel document copy for the EAD (not required for (c)(9) filers)", status: "locked" },
      { label: "180-day EAD / TPS renewal window check (see Deadline Radar)", status: "locked" },
      { label: "Form I-131 travel document — optional (only if travel is needed)", status: "to_be_confirmed" },
      { label: "Form I-601 waiver — only if it applies to the case (get an attorney)", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only — each family member files their own I-821 + I-765 (confirm eligibility; clerical help only).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-821 + I-765)", amount: "$250 per form — Prepared With You flat", locked: true, note: "Flat model (Dec 10, 2026): each form is $250. TPS bundle (with I-131) is $750 — see src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-821 (TPS) initial", amount: "$50 registration + $30 biometrics + $520 H.R. 1 statutory (separate payment)", locked: false, note: "Per the Form G-1055 desk sheet (Ed. 11/30/26). Confirm at uscis.gov/fees before paying." },
      { label: "USCIS fee — I-765 (EAD)", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-821D+I-765",
    name: "DACA Renewal + Work Permit (I-821D + I-765)",
    // Flat model (Dec 10, 2026): the DACA Renewal bundle is $500
    // (2 billable forms x $250) — see src/lib/bundlePrices.ts.
    // USCIS (uscis.gov/i-821d): everyone filing Form I-821D must also file
    // Form I-765 AND Form I-765WS (worksheet) — the worksheet is part of
    // the package the client signs, so it is on the checklist below.
    // Renewals only are processed: initial DACA requests are accepted but
    // not processed under the Fifth Circuit Jan 17, 2025 order.
    uscisFeeNote: "USCIS fee: see the Form G-1055 schedule for both forms — verify the current fee at uscis.gov/fees before you pay.",
    note: "DACA renewal and the work permit filed together, with Form I-765WS (required with every I-821D filing). The EAD request is filed with the DACA renewal — the same pattern as TPS + EAD. Renewals only are processed right now — check uscis.gov/i-821d.",
    checklist: [
      { label: "Prior DACA approval notices", status: "locked" },
      { label: "Government-issued photo ID", status: "locked" },
      { label: "Proof of continuous residence since last filing", status: "locked" },
      { label: "Copy of I-94 or prior EAD", status: "locked" },
      { label: "Passport-style photos (2)", status: "locked" },
      { label: "Form I-765WS worksheet (filed with I-765 — required with every I-821D filing)", status: "locked" },
    ],
    familySlots: "Applicant only — each person files their own DACA renewal + EAD (confirm eligibility; clerical help only).",
    feeBreakdown: [
      { label: "Clerical prep fee (DACA Renewal bundle)", amount: "$500 — 2 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-821D + I-765 count; the I-765WS worksheet rides with the I-765. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-821D", amount: "TO BE CONFIRMED", locked: false, note: "See the Form G-1055 schedule; confirm at uscis.gov/fees before paying." },
      { label: "USCIS fee — I-765 (EAD)", amount: "TO BE CONFIRMED", locked: false, note: "See the Form G-1055 schedule; confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-90",
    name: "Application to Replace Permanent Resident Card",
    serviceFee: { flat: 250 },
    uscisFeeNote: "TO BE CONFIRMED — USCIS fee for I-90 is not in the locked fee list; confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Current green card (front and back) or proof of LPR status", status: "locked" },
      { label: "Passport / government-issued ID", status: "locked" },
      { label: "Reason for replacement (lost / stolen / expired / damaged)", status: "locked" },
      { label: "Passport photos (2x2)", status: "locked" },
      { label: "Police report (if card was stolen)", status: "to_be_confirmed" },
      { label: "Form I-912 fee waiver — if eligible (income at/below 150% FPG, means-tested benefit, or hardship)", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only (I-90 is an individual application).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-90)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-90", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-131",
    name: "Application for Travel Document",
    serviceFee: { flat: 250 },
    uscisFeeNote: "TO BE CONFIRMED — USCIS fee for I-131 is not in the locked fee list; confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Passport bio page", status: "locked" },
      { label: "Green card / receipt notice (front and back)", status: "locked" },
      { label: "Purpose of travel + travel dates", status: "locked" },
      { label: "Passport photos (2x2)", status: "locked" },
      { label: "Prior travel document (if re-applying)", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only — each traveller files their own I-131 (confirm eligibility; clerical help only).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-131)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-131", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-864",
    name: "I-864 Only — Affidavit of Support",
    serviceFee: { flat: 250 },
    uscisFeeNote: "No separate USCIS fee — the I-864 is filed with the underlying petition / submitted to NVC. Confirm at uscis.gov/fees before paying anything.",
    checklist: [
      { label: "IRS tax transcripts (petitioner / sponsor)", status: "locked" },
      { label: "W-2s / 1099s", status: "locked" },
      { label: "Proof of U.S. citizen / LPR status", status: "locked" },
      { label: "Employment / income evidence", status: "locked" },
      { label: "Joint Sponsor I-864A (only if below 125% HHS Poverty Guidelines)", status: "to_be_confirmed" },
    ],
    familySlots: "Petitioner / sponsor + household members counted on the I-864.",
    feeBreakdown: [
      { label: "Clerical prep fee (I-864 only)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-864", amount: "No separate USCIS fee", locked: true, note: "Filed with the underlying petition / submitted to NVC." },
      { label: "DOS fee — AOS (CEAC, consular cases)", amount: "$120 per case", locked: true, note: "Paid in CEAC, separate from the prep fee." },
    ],
  },
  {
    formCode: "I-765",
    name: "Application for Employment Authorization (standalone)",
    serviceFee: { flat: 250 },
    uscisFeeNote: "TO BE CONFIRMED — USCIS fee for I-765 (EAD) is not in the locked fee list; confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Passport / identity documents", status: "locked" },
      { label: "I-765 eligibility category + prior EAD (if renewing)", status: "locked" },
      { label: "Passport photos (2x2) for EAD", status: "locked" },
      { label: "Form I-94 / travel document copy (not required for (c)(9) filers)", status: "locked" },
      { label: "Government-issued photo ID (if no prior EAD)", status: "locked" },
      { label: "Category evidence — e.g. I-485 receipt for (c)(9), I-20 with DSO recommendation for (c)(3), I-821D + I-765WS for (c)(33), TPS identity / entry / residence evidence for (a)(12) / (c)(19)", status: "to_be_confirmed" },
      { label: "Form G-28 (only if represented by an attorney or accredited representative)", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only — each person files their own I-765 (confirm eligibility; clerical help only).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-765)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-765 (EAD)", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-751",
    name: "Petition to Remove Conditions on Residence",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee $750 — Paper only (locked). File within the 90-day window before the conditional card expires.",
    checklist: [
      { label: "Conditional green card (front and back) + expiry date", status: "locked" },
      { label: "Marriage certificate (+ certified translation if foreign)", status: "locked" },
      { label: "Shared addresses timeline (with dates)", status: "locked" },
      { label: "Joint evidence — joint bank statements, lease, tax returns, photos, children's birth certificates", status: "to_be_confirmed" },
      { label: "Waiver evidence — divorce decree, police/medical records, or hardship evidence", status: "to_be_confirmed" },
      { label: "Passport photos (2x2)", status: "locked" },
      { label: "Petitioning spouse ID / status proof", status: "to_be_confirmed" },
    ],
    familySlots: "Applicant only — file within the 90-day window before the conditional card expires; joint filing or waiver (divorce / battery-cruelty / hardship).",
    feeBreakdown: [
      { label: "Clerical prep fee (I-751)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-751 (paper)", amount: "$750", locked: true, note: "Paper only." },
    ],
  },
  {
    formCode: "I-539",
    name: "Application to Extend / Change Nonimmigrant Status",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee $420 online / $470 paper — TO BE CONFIRMED. Must be filed BEFORE the current I-94 expires. Confirm at uscis.gov/fees before paying.",
    // Bundle 11 (Dec 3, 2026): I-539 + I-539A (each co-applicant) +
    // I-134 (if a host/sponsor covers expenses) + I-765 (OPT/CPT or
    // eligible dependent work auth). No locked combined price.
    note: "Bundle 11 — Extend / Change Nonimmigrant Status. File BEFORE the current I-94 expires. Each co-applicant files their own Form I-539A; Form I-134 rides along only if a host or sponsor covers expenses; Form I-765 only for OPT / CPT or an eligible dependent work authorization.",
    checklist: [
      { label: "Passport bio page + all pages with visas / stamps", status: "locked" },
      { label: "Current I-94 (record + expiry date)", status: "locked" },
      { label: "Evidence of current status (visa, prior approval notices, school / employer letter if applicable)", status: "locked" },
      { label: "Financial support evidence (bank statements / sponsor support)", status: "locked" },
      { label: "Form I-539A for each co-applicant + their passports / I-94s", status: "to_be_confirmed" },
      { label: "Form I-134 — only if a host / sponsor covers expenses", status: "to_be_confirmed" },
      { label: "Form I-765 — only for OPT / CPT or an eligible dependent work authorization", status: "to_be_confirmed" },
      { label: "Passport photos (2x2)", status: "locked" },
    ],
    familySlots: "Principal applicant + co-applicants on Form I-539A.",
    feeBreakdown: [
      { label: "Clerical prep fee (I-539)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-539 (online)", amount: "$420 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
      { label: "USCIS fee — I-539 (paper)", amount: "$470 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-129F",
    name: "Petition for Alien Fiancé(e) (K-1)",
    serviceFee: { flat: 250 },
    uscisFeeNote: "USCIS fee $675 TO BE CONFIRMED + $265 K-1 visa fee at the embassy TO BE CONFIRMED. After USCIS approval the case moves to NVC, then the embassy. Confirm at uscis.gov/fees before paying.",
    checklist: [
      { label: "Petitioner proof of U.S. citizenship (birth certificate, passport, or naturalization certificate)", status: "locked" },
      { label: "Fiancé(e) passport bio page", status: "locked" },
      { label: "Proof you met in person within 2 years (photos together, travel stamps, boarding passes, hotel receipts)", status: "locked" },
      { label: "Statements of intent to marry within 90 days of entry (petitioner + fiancé(e))", status: "locked" },
      { label: "Passport photos (2x2) — petitioner + fiancé(e)", status: "locked" },
      { label: "NVC case number + Invoice ID (after USCIS approval and transfer to NVC)", status: "to_be_confirmed" },
    ],
    familySlots: "U.S. citizen petitioner + fiancé(e) abroad; after approval the case moves to NVC, then the embassy for the K-1 interview.",
    feeBreakdown: [
      { label: "Clerical prep fee (I-129F)", amount: "$250 flat — Prepared With You (one price per form)", locked: true },
      { label: "USCIS fee — I-129F", amount: "$675 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
      { label: "K-1 visa fee at the embassy", amount: "$265 — TO BE CONFIRMED", locked: false, note: "Paid at the embassy, separate from the USCIS fee and from the prep fee." },
    ],
  },
  {
    formCode: "I-129F+K1",
    name: "Fiancé(e) K-1 & Marriage Bundle",
    // Flat model (Dec 10, 2026): the K-1 & Marriage bundle is $1,500
    // (6 billable forms x $250) — see src/lib/bundlePrices.ts. DS-160
    // is filed by the client with the State Department.
    uscisFeeNote: "USCIS fee — I-129F $675 TO BE CONFIRMED + $265 K-1 visa fee at the embassy TO BE CONFIRMED. I-485 USCIS fee $1,440 (locked). Confirm at uscis.gov/fees before paying.",
    note: "Stage 1: I-129F (petitioner must be a U.S. citizen; you must have met in person within 2 years; marry within 90 days of entry). Stage 2: DS-160 + I-134 at the embassy. Stage 3 after entry and marriage: I-485 + I-864 + I-693 + I-765 + I-131.",
    checklist: [
      { label: "Stage 1 — Form I-129F: petitioner proof of U.S. citizenship", status: "locked" },
      { label: "Stage 1 — Proof you met in person within 2 years (photos together, travel stamps, boarding passes, hotel receipts)", status: "locked" },
      { label: "Stage 1 — Statements of intent to marry within 90 days of entry (petitioner + fiancé(e))", status: "locked" },
      { label: "Stage 1 — Passport photos (2x2), petitioner + fiancé(e)", status: "locked" },
      { label: "Stage 2 — Form DS-160 (online nonimmigrant visa application)", status: "to_be_confirmed" },
      { label: "Stage 2 — Form I-134 Affidavit of Support (K-1; separate from Form I-864)", status: "to_be_confirmed" },
      { label: "Stage 3 — Form I-485 + I-864 + I-693 (medical) after marriage in the U.S.", status: "locked" },
      { label: "Stage 3 — Form I-765 (optional) + Form I-131 (optional)", status: "locked" },
    ],
    familySlots: "U.S. citizen petitioner + fiancé(e) abroad; after entry and marriage, adjustment in the U.S.",
    feeBreakdown: [
      { label: "Clerical prep fee (K-1 & Marriage bundle)", amount: "$1,500 — 6 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-129F, I-134, I-485, I-864, I-765, I-131 count; DS-160 is filed by the client; I-693 prepared with the packet. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-129F", amount: "$675 — TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
      { label: "K-1 visa fee at the embassy", amount: "$265 — TO BE CONFIRMED", locked: false, note: "Paid at the embassy, separate from the USCIS fee and from the prep fee." },
      { label: "USCIS fee — I-485 (paper)", amount: "$1,440", locked: true, note: "Paper only, mandatory 09/18/26 edition." },
    ],
  },
  {
    formCode: "I-918",
    name: "U Visa — Victim of a Qualifying Crime (I-918)",
    // No locked service fee — TO BE CONFIRMED, never invented.
    // ATTORNEY-ONLY PATH: a U visa petition needs a signed law
    // enforcement certification (Supplement B) and an admissibility
    // waiver analysis (I-192). Preparers and law students must NOT
    // present this as preparer-fileable — see the Bundles Cheatsheet.
    uscisFeeNote: "USCIS fee — Form I-918: $0. Form I-192 waiver fee TO BE CONFIRMED (sources conflict: $0 for U petitioners vs $930 standard — confirm on Form G-1055 before paying).",
    note: "Get an attorney — this bundle is attorney / DOJ-accredited-representative only. Form I-918 needs Supplement B signed by a law enforcement agency (no agency is required to sign), and USCIS must receive the petition within 6 months of the Supplement B signature. Only 10,000 principal U visas are granted per year, so most people wait — a bona fide petition can bring a work permit and deferred action while waiting. After 3 years in U status, adjustment to a green card is possible.",
    checklist: [
      { label: "Form I-918 Supplement B — law enforcement certification (REQUIRED; signed by police, prosecutor, judge, or other certifying agency)", status: "locked" },
      { label: "Form I-918 petition + personal statement + evidence of substantial harm", status: "locked" },
      { label: "Form I-192 waiver — only if a ground of inadmissibility applies (attorney decides)", status: "to_be_confirmed" },
      { label: "Form I-765 work permit — as USCIS instructs after a bona fide determination / waiting-list placement", status: "to_be_confirmed" },
      { label: "Form I-918 Supplement A — derivatives (qualifying family members), if any", status: "to_be_confirmed" },
    ],
    familySlots: "Principal applicant + derivatives on Supplement A (confirm eligibility; attorney / DOJ-accredited representative only).",
    feeBreakdown: [
      { label: "Clerical prep fee (U visa path)", amount: "$250 — 1 billable form (I-918)", locked: true, note: "Flat model (Dec 10, 2026). Attorney / DOJ recommended; preparer help is clerical only. Supplement B is the law-enforcement agency certification — not counted." },
      { label: "USCIS fee — I-918 + Supplement A", amount: "$0", locked: true, note: "No fee for the U visa petition or derivatives." },
      { label: "USCIS fee — I-192 waiver", amount: "TO BE CONFIRMED", locked: false, note: "Sources conflict ($0 for U petitioners vs $930 standard). Confirm on Form G-1055 before paying." },
    ],
  },
  {
    formCode: "I-360",
    name: "VAWA Self-Petition — Survivor of Abuse (I-360)",
    // No locked service fee — TO BE CONFIRMED, never invented.
    // ATTORNEY-ONLY PATH: VAWA self-petitions are confidential by
    // statute and need legal advice on eligibility, evidence, and
    // timing. Preparers and law students must NOT present this as
    // preparer-fileable — see the Bundles Cheatsheet.
    uscisFeeNote: "USCIS fee — Form I-360 (VAWA self-petition): $0. Form I-485 USCIS fee $1,440 (locked); VAWA self-petitioners are exempt from the I-485 fee in some cases — confirm on Form G-1055. Form I-765: no fee for VAWA self-petitioners.",
    note: "Get an attorney — this bundle is attorney / DOJ-accredited-representative only, and it is confidential by statute. A VAWA self-petitioner files Form I-360 on their own, without the abuser's knowledge, participation, or consent. Form I-864W has been discontinued — the Affidavit of Support exemption is now requested directly on Form I-485, NOT on a separate form. Work permit: category (c)(31) after I-360 approval, or (c)(9) once I-485 is pending. If the abuser is a U.S. citizen you are an immediate relative and may adjust right away; if the abuser is a lawful permanent resident you may wait for a visa number.",
    checklist: [
      { label: "Form I-360 VAWA self-petition + personal declaration describing the abuse", status: "locked" },
      { label: "Proof of qualifying relationship to the abuser (U.S. citizen or lawful permanent resident)", status: "locked" },
      { label: "Evidence of battery / extreme cruelty (police, medical, court records, witness letters)", status: "to_be_confirmed" },
      { label: "Form I-485 adjustment — when eligible (immediate relative, or when the priority date is current)", status: "locked" },
      { label: "Affidavit of Support exemption — requested ON Form I-485 (Form I-864W is discontinued; do not file it)", status: "locked" },
      { label: "Form I-765 work permit — (c)(31) after I-360 approval, or (c)(9) once I-485 is pending", status: "locked" },
      { label: "Form I-131 travel document — optional", status: "to_be_confirmed" },
    ],
    familySlots: "Self-petitioner + derivative children where eligible (confirm eligibility; attorney / DOJ-accredited representative only).",
    feeBreakdown: [
      { label: "Clerical prep fee (VAWA path)", amount: "$750 — 3 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-360, I-485, I-131 count. Attorney / DOJ recommended; preparer help is clerical only." },
      { label: "USCIS fee — I-360 (VAWA self-petition)", amount: "$0", locked: true, note: "No fee for a VAWA self-petition." },
      { label: "USCIS fee — I-485 (paper)", amount: "$1,440", locked: true, note: "Paper only. VAWA self-petitioners may be exempt — confirm on Form G-1055 before paying." },
      { label: "USCIS fee — I-765 (VAWA)", amount: "$0", locked: true, note: "No fee for VAWA self-petitioners and derivatives under (c)(9) / (c)(31)." },
    ],
  },
  {
    formCode: "G-1450",
    name: "Universal Supporting Forms — Payment, Tracking & Address",
    // No service fee: these are $0 supporting forms added to any
    // bundle, not a priced service. They carry no USCIS fee.
    uscisFeeNote: "USCIS fee: $0 — these supporting forms carry no USCIS fee. G-1450 / G-1650 pay the government fees for the bundle they ride with.",
    note: "Added to ANY bundle. USCIS no longer accepts paper checks or money orders for paper filings (unless a Form G-1651 exemption is approved) — every mailed request must be paid electronically with Form G-1450 (U.S.-issued card) or Form G-1650 (U.S. bank ACH debit), placed ON TOP of each application, one payment form per benefit request. Never combine two benefit requests on one payment form.",
    checklist: [
      { label: "Form G-1450 — electronic card payment (U.S.-issued credit / debit / prepaid card; $24,999.99 daily cap; sign in ink)", status: "locked" },
      { label: "Form G-1650 — electronic ACH debit (U.S. checking / savings; 9-digit routing + account number; sign in ink)", status: "locked" },
      { label: "Form G-1145 — e-Notification of application / petition acceptance", status: "locked" },
      { label: "Form G-639 — FOIA / Privacy Act records request ($0)", status: "locked" },
      { label: "Form AR-11 — change of address ($0; file online for fastest processing)", status: "locked" },
    ],
    familySlots: "Applies to any bundle, any applicant.",
    feeBreakdown: [
      { label: "Clerical prep fee (universal supporting forms)", amount: "$0 — included with any bundle", locked: true, note: "Supporting forms only; they carry the bundle's payment, not a separate prep fee." },
      { label: "USCIS fee — G-1450 / G-1650 / G-1145 / G-639 / AR-11", amount: "$0", locked: true, note: "These forms themselves carry no USCIS fee." },
    ],
  },

  {
    formCode: "I-485+CAA",
    name: "Cuban Adjustment Act — I-485 Adjustment (CAA)",
    // Bundle 12 (Dec 3, 2026): I-485 + I-693 + I-765 + I-131. CAA
    // applicants are generally exempt from Form I-864 — shown with a
    // uscis.gov check note, not as a settled fact. Flat model
    // (Dec 10, 2026): the Cuban Adjustment bundle is $750 (3 billable
    // forms x $250) — see src/lib/bundlePrices.ts. I-693 is a free
    // booking (doctor's fee $250–$500 paid to the doctor).
    uscisFeeNote: "USCIS fee — I-485 (paper) $1,440 (locked). I-765 / I-131 USCIS fees: confirm at uscis.gov/fees before paying. CAA applicants are generally exempt from Form I-864 — check uscis.gov before filing.",
    note: "Bundle 12 — Cuban Adjustment Act (high demand in Florida). Adjustment under the CAA: I-485 + I-693 + I-765 + I-131. CAA applicants are generally exempt from Form I-864 — check uscis.gov before filing; do not file I-864 for a CAA case without confirming the exemption applies.",
    checklist: [
      { label: "Form I-485 adjustment under the Cuban Adjustment Act", status: "locked" },
      { label: "Form I-693 medical examination (sealed envelope, upfront) — free booking; doctor's fee ($250–$500) paid to the doctor", status: "locked" },
      { label: "Form I-765 work permit", status: "locked" },
      { label: "Form I-131 travel document / Advance Parole — optional", status: "to_be_confirmed" },
      { label: "Form I-864 — generally NOT required for CAA — check uscis.gov before filing", status: "to_be_confirmed" },
    ],
    familySlots: "CAA applicant (+ derivatives where eligible).",
    feeBreakdown: [
      { label: "Clerical prep fee (Cuban Adjustment bundle)", amount: "$750 — 3 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-485, I-765, I-131 count; I-693 prepared with the packet (free booking); I-864 generally not required for CAA. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-485 (paper)", amount: "$1,440", locked: true, note: "Paper only." },
      { label: "USCIS fee — I-765 / I-131", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-131+PAROLE",
    name: "Humanitarian Parole & Re-Parole (I-131)",
    // Bundle 13 (Dec 3, 2026): I-131 + I-134 (required for initial
    // parole) + I-765 once paroled. Form I-131 edition 04/22/26 is
    // mandatory from Dec 21, 2026 (published Nov 19, 2026; 01/20/25
    // accepted through Dec 20, 2026). No locked combined service fee.
    uscisFeeNote: "USCIS fee — I-131: confirm at uscis.gov/fees before paying (parole fee $1,050 under H.R. 1, Oct 16, 2026 — confirm the current figure). I-134 carries no USCIS fee. I-765 once paroled: confirm at uscis.gov/fees.",
    note: "Bundle 13 — Humanitarian Parole & Re-Parole. Form I-131 edition 04/22/26 is mandatory from Dec 21, 2026 — USCIS rejects prior editions submitted / postmarked on or after that date (01/20/25 accepted through Dec 20, 2026). Form I-134 is required for initial parole. Re-parole applicants now file Form I-765 separately for a work permit.",
    checklist: [
      { label: "Form I-131 — 04/22/26 edition ONLY from Dec 21, 2026 (01/20/25 accepted through Dec 20, 2026)", status: "locked" },
      { label: "Form I-134 Declaration of Financial Support — REQUIRED for initial parole", status: "locked" },
      { label: "Form I-765 work permit — filed separately once paroled", status: "to_be_confirmed" },
      { label: "Evidence of urgent humanitarian reasons / significant public benefit", status: "to_be_confirmed" },
    ],
    familySlots: "Parole applicant (+ derivatives where eligible).",
    feeBreakdown: [
      { label: "Clerical prep fee (Parole & Re-Parole bundle)", amount: "$500 — 2 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-131 + I-134 count; I-765 is filed separately once paroled. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-131 (parole)", amount: "TO BE CONFIRMED", locked: false, note: "Parole fee $1,050 under H.R. 1 (Oct 16, 2026) — confirm at uscis.gov/fees before paying." },
    ],
  },
  {
    formCode: "I-914",
    name: "T Nonimmigrant Status — Victim of Human Trafficking (I-914)",
    // Bundle 14 (Dec 3, 2026): I-914 + Supplement A + I-765 (Bona Fide
    // Determination EAD) + I-192 if needed. The edition date in the
    // founder's paste is UNVERIFIED — the template says "verify the
    // current edition at uscis.gov", never a date.
    uscisFeeNote: "USCIS fee — Form I-914: $0. Form I-192 waiver fee TO BE CONFIRMED — confirm on Form G-1055 before paying.",
    note: "Bundle 14 — T Nonimmigrant Status (victim of human trafficking). Verify the current Form I-914 edition at uscis.gov before filing — do not rely on any edition date from a paste. I-765 rides on a Bona Fide Determination; I-192 only if a ground of inadmissibility applies (attorney decides).",
    checklist: [
      { label: "Form I-914 — verify the current edition at uscis.gov before filing (do not rely on any edition date from a paste)", status: "locked" },
      { label: "Form I-914 Supplement A — derivatives (qualifying family members), if any", status: "to_be_confirmed" },
      { label: "Evidence of human trafficking + physical presence + cooperation with law enforcement (where applicable)", status: "to_be_confirmed" },
      { label: "Form I-765 work permit — Bona Fide Determination EAD", status: "to_be_confirmed" },
      { label: "Form I-192 waiver — only if a ground of inadmissibility applies (attorney decides)", status: "to_be_confirmed" },
    ],
    familySlots: "Principal applicant + derivatives on Supplement A (confirm eligibility).",
    feeBreakdown: [
      { label: "Clerical prep fee (T visa bundle)", amount: "$250 — 1 billable form (I-914)", locked: true, note: "Flat model (Dec 10, 2026). Supplement A, I-765 and I-192 are conditional — not counted." },
      { label: "USCIS fee — I-914 + Supplement A", amount: "$0", locked: true, note: "No fee for the T visa application or derivatives." },
      { label: "USCIS fee — I-192 waiver", amount: "TO BE CONFIRMED", locked: false, note: "Confirm on Form G-1055 before paying." },
    ],
  },
  {
    formCode: "I-601A",
    name: "Inadmissibility Waivers — I-601A / I-601 / I-212",
    // Bundle 15 (Dec 3, 2026): I-601A (provisional, filed inside the
    // U.S. before departing) + extreme hardship evidence; I-601
    // (general); I-212 (permission to reapply). UNLOCK RULE (founder,
    // Dec 3, 2026 ~4:21 PM): these three are CLERICAL HELP ONLY for
    // preparers — typing from the client's own information, translating,
    // assembling — never choosing the form, never advising on
    // qualification, never writing the hardship statement. DIY is always
    // unlocked; attorney / DOJ recommended beside the preparer path.
    // No locked combined service fee — TO BE CONFIRMED, never invented.
    uscisFeeNote: "USCIS fee — I-601A / I-601 / I-212: TO BE CONFIRMED — confirm on Form G-1055 before paying.",
    note: "The client always chooses: file it themselves (DIY $25, always unlocked), get clerical help from a preparer (typing, translating, assembling only — the preparer does NOT choose the form, does NOT advise whether the client qualifies, and does NOT write the hardship statement), or hand it to a licensed attorney / DOJ-accredited representative (recommended — Find Attorney / DOJ). I-601A is the provisional waiver filed inside the U.S. before departing; I-601 is the general waiver; I-212 is permission to reapply after removal. Extreme hardship evidence is the core of a waiver case.",
    checklist: [
      { label: "Form I-601A provisional waiver — filed inside the U.S. before departing (clerical help only — attorney / DOJ recommended)", status: "locked" },
      { label: "Extreme hardship evidence — qualifying relative, medical / financial / country-conditions proof", status: "locked" },
      { label: "Form I-601 general waiver — if the ground of inadmissibility requires it (clerical help only — attorney / DOJ recommended)", status: "to_be_confirmed" },
      { label: "Form I-212 permission to reapply after removal — if it applies (clerical help only — attorney / DOJ recommended)", status: "to_be_confirmed" },
    ],
    familySlots: "Waiver applicant (+ qualifying relative whose hardship is shown).",
    feeBreakdown: [
      { label: "Clerical prep fee (waivers bundle)", amount: "$250 — 1 billable form (I-601A)", locked: true, note: "Flat model (Dec 10, 2026). Clerical help only; DIY $25 always available; attorney / DOJ recommended. I-601 / I-212 are conditional — not counted." },
      { label: "USCIS fee — I-601A / I-601 / I-212", amount: "TO BE CONFIRMED", locked: false, note: "Confirm on Form G-1055 before paying." },
    ],
  },
  {
    formCode: "I-140+I-485",
    name: "Employment-Based Green Card (I-140 + I-485)",
    // Bundle 16: I-140 + I-485 + I-485 Supplement J + I-693 +
    // I-765 + I-131; I-129 + I-907 optional premium processing rides
    // alongside where it applies (conditional — not counted). Flat
    // model (Dec 10, 2026): the Employment-Based bundle is $1,000
    // (4 billable forms x $250) — see src/lib/bundlePrices.ts.
    uscisFeeNote: "USCIS fee — I-485 (paper) $1,440 (locked). I-140 / I-129 / I-907 USCIS fees: TO BE CONFIRMED — confirm at uscis.gov/fees before paying.",
    note: "Bundle 16 — Employment-Based. I-140 petition first (or concurrent with I-485 when the priority date is current), then I-485 + Supplement J (job portability) + I-693 + I-765 + I-131. I-129 + I-907 optional premium processing rides alongside where it applies (conditional — not counted in the bundle price).",
    checklist: [
      { label: "Form I-140 immigrant petition (employer-sponsored) — counts at the locked $250 per-form price in this bundle", status: "locked" },
      { label: "Form I-485 adjustment — when the priority date is current", status: "locked" },
      { label: "Form I-485 Supplement J — job portability / confirmation of bona fide job offer", status: "locked" },
      { label: "Form I-693 medical examination (sealed envelope, upfront) — free booking; doctor's fee ($250–$500) paid to the doctor", status: "locked" },
      { label: "Form I-765 work permit — optional", status: "locked" },
      { label: "Form I-131 travel document / Advance Parole — optional", status: "to_be_confirmed" },
      { label: "Form I-129 nonimmigrant worker petition — where it applies; conditional — not counted in this bundle's price", status: "to_be_confirmed" },
      { label: "Form I-907 premium processing — optional; counts $0 — not counted in this bundle's price", status: "to_be_confirmed" },
    ],
    familySlots: "Principal worker + derivatives (spouse / children) where eligible.",
    feeBreakdown: [
      { label: "Clerical prep fee (Employment-Based bundle)", amount: "$1,000 — 4 billable forms x $250", locked: true, note: "Flat model (Dec 10, 2026): I-140, I-485, I-765, I-131 count; Supplement J rides with the I-485; I-129 / I-907 conditional — not counted. See src/lib/bundlePrices.ts." },
      { label: "USCIS fee — I-485 (paper)", amount: "$1,440", locked: true, note: "Paper only." },
      { label: "USCIS fee — I-140 / I-129 / I-907", amount: "TO BE CONFIRMED", locked: false, note: "Confirm at uscis.gov/fees before paying." },
    ],
  },
];

// Display order for the Master Form & Service Bundle Catalog.
export const SERVICE_CATALOG_ORDER = [
  "I-130",
  "I-130+NVC",
  "I-485",
  "I-821",
  "I-821+I-765",
  "I-821D+I-765",
  "I-589",
  "N-400",
  "I-90",
  "I-131",
  "I-864",
  "I-765",
  "I-751",
  "I-539",
  "I-129F",
  "I-129F+K1",
  "I-918",
  "I-360",
  "I-485+CAA",
  "I-131+PAROLE",
  "I-914",
  "I-601A",
  "I-140+I-485",
  "G-1450",
] as const;

// Family Adjustment Bundle — FLAT MODEL (Dec 10, 2026): ONE price,
// $999. 5 billable forms x $250 = $1,250 minus the one approved
// bundle saving of $251. No tiers. Pay in Full only.
// 7 forms: I-130, I-485, I-130A, I-864, I-765, I-131, I-693. I-130A
// included free with I-130; I-693 prepared with the packet (the
// doctor is paid separately). See src/lib/bundlePrices.ts.
export const FAMILY_ADJUSTMENT_BUNDLE = {
  name: "Family Adjustment Bundle",
  forms: ["I-130", "I-485", "I-130A", "I-864", "I-765", "I-131", "I-693"],
  priceCents: 99900,
};
