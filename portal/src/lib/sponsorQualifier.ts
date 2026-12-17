// Sponsor Qualifier — full free-tool logic + trilingual content
// (Dec 3, 2026).
//
// WHAT THIS IS: the pure logic and the content for the upgraded
// /free-tools/sponsor-income qualifier: income check (125% / 100%
// military), I-912 150% check, one-at-a-time asset questionnaire,
// net-value asset calculator with the 3x/5x multiplier, the 4-rule
// home-country assets callout, four worked examples, the document
// proof checklist, and how to present the packet to the USCIS officer.
//
// SINGLE SOURCE OF TRUTH — no figure is retyped here:
//   * 125% / 100% required income: requiredSponsorIncome() from
//     src/lib/formChecklists.ts (SPONSOR_125_2026 — the locked 2026
//     Form I-864P table, effective March 1, 2026; exact lookup, never
//     a formula — Hawaii HH3 is $39,275, not the formula's $39,276).
//   * 150% / 400% thresholds: fpgThreshold() from the same file
//     (FPG_2026 — 100/125/150/400% by region, extended Dec 3, 2026).
//   * I-912 check + scope: checkFeeWaiver() / FEE_WAIVER_SCOPE_NOTE
//     from src/lib/feeWaiverChecker.ts (150% derived from the locked
//     100% column x 1.5 — same figures, never hand-typed).
// Every USCIS claim below cites its source with a uscis.gov link
// (QUALIFIER_SOURCES). No new lockbox address is hardcoded anywhere:
// visitors are told to verify the live USCIS Lockbox chart before
// mailing. No approval or waiver is ever promised — only USCIS
// decides. Clerical / educational only; attorney / DOJ option always
// shown. Client-facing copy says "your home country" — never
// "3rd world country".
//
// TRANSLATIONS: the qualifier ships in English, Español and Kreyòl
// Ayisyen with one instant switcher (the portal standard is 7
// languages; the switcher is built to accept the other four later —
// see QUALIFIER_LANGS). The ES/HT strings here reuse the founder's
// locked ES/HT asset-calculator labels verbatim where they exist
// (workspace/your_files/itfw-sponsor-qualifier/itfw-2026-sponsor-
// qualifier-and-fees.md); the rest were drafted for this page and are
// FLAGGED pending founder / native-speaker review
// (TRANSLATION_REVIEW_NOTE, shown on the page in ES/HT mode).
// Numbers, dates and dollar amounts are never altered by translation.
// The English text is always the reference.
//
// PRIVACY: this module stores nothing. The component keeps every
// figure in browser state only — income and assets are never posted,
// stored, logged or emailed.
//
// Pure module (no Supabase, no Stripe, no secrets).
import {
  fpgThreshold,
  requiredSponsorIncome,
  type SponsorRegion,
} from "./formChecklists";
import {
  checkFeeWaiver,
  FEE_WAIVER_ELIGIBLE_FORMS,
  FEE_WAIVER_I821_NOTE,
  FEE_WAIVER_SCOPE_NOTE,
  feeWaiver150Threshold,
  type FeeWaiverCheckResult,
} from "./feeWaiverChecker";

export type { SponsorRegion };
export { requiredSponsorIncome };
export {
  checkFeeWaiver,
  FEE_WAIVER_ELIGIBLE_FORMS,
  FEE_WAIVER_I821_NOTE,
  FEE_WAIVER_SCOPE_NOTE,
};
export type { FeeWaiverCheckResult };

// ---------------------------------------------------------------------------
// Languages — EN/ES/HT first; the other four platform languages later.
// ---------------------------------------------------------------------------

export type QualifierLang = "en" | "es" | "ht";

export const QUALIFIER_LANGS: readonly {
  code: QualifierLang;
  label: string;
  native: string;
}[] = [
  { code: "en", label: "English", native: "English" },
  { code: "es", label: "Spanish", native: "Español" },
  { code: "ht", label: "Haitian Creole", native: "Kreyòl Ayisyen" },
];

/** The portal's other four languages (fr, pt, zh, ar) are not
 *  translated for this page yet. The switcher takes QualifierLang,
 *  so adding them is a dictionary addition, not a rebuild. */
export const QUALIFIER_LANGS_COMING_NOTE =
  "Français, Português, 中文 and العربية are coming to this page — English, Español and Kreyòl Ayisyen are ready now.";

/** Shown on the page whenever ES or HT is selected: the ES/HT text
 *  was drafted for this page and has NOT yet been reviewed by a
 *  native speaker. The English text is the reference. */
export const TRANSLATION_REVIEW_NOTE: Record<QualifierLang, string> = {
  en: "",
  es: "Nota: la traducción al español de esta página fue redactada para esta herramienta y está pendiente de revisión por un hablante nativo. El texto en inglés es la referencia. Los números, las fechas y los montos en dólares nunca cambian con la traducción.",
  ht: "Nòt: tradiksyon kreyòl paj sa a te ekri pou zouti sa a epi li poko revize pa yon moun ki pale lang lan byen. Tèks anglè a se referans lan. Nimewo, dat ak montan an dola pa janm chanje nan tradiksyon an.",
};

// ---------------------------------------------------------------------------
// Sources — every USCIS claim on the page cites one of these.
// ---------------------------------------------------------------------------

export interface QualifierSource {
  label: string;
  url: string;
}

export const QUALIFIER_SOURCES: Record<string, QualifierSource> = {
  i864p: {
    label: "USCIS — Form I-864P, Poverty Guidelines for Affidavit of Support (effective Mar. 1, 2026)",
    url: "https://www.uscis.gov/i-864p",
  },
  i864: {
    label: "USCIS — Form I-864, Affidavit of Support (edition 08/24/26)",
    url: "https://www.uscis.gov/i-864",
  },
  povertyGuidelines: {
    label: "USCIS — Poverty Guidelines (150% / 400% tables, effective Jan. 13, 2026)",
    url: "https://www.uscis.gov/forms/filing-fees/poverty-guidelines",
  },
  lockboxChart: {
    label: "USCIS — Lockbox Filing Locations Chart for Certain Family-Based Forms (verify before mailing)",
    url: "https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms",
  },
  feeWaiver: {
    label: "USCIS Policy Manual, Vol. 1, Part B, Ch. 4 — Fee Waivers and Fee Exemptions",
    url: "https://www.uscis.gov/node/79096",
  },
  cfr213a: {
    label: "8 CFR § 213a.2 — Use of affidavit of support (asset multipliers)",
    url: "https://www.ecfr.gov/current/title-8/section-213a.2",
  },
  cfr103: {
    label: "8 CFR § 103.2(b)(3) — Certified English translations",
    url: "https://www.ecfr.gov/current/title-8/section-103.2",
  },
  fam601: {
    label: "9 FAM 601.14 — Affidavit of Support (incl. foreign assets)",
    url: "https://fam.state.gov/fam/09FAM/09FAM060114.html",
  },
  fees: {
    label: "USCIS — Filing fees (confirm the current fee before you pay)",
    url: "https://www.uscis.gov/fees",
  },
};

// ---------------------------------------------------------------------------
// Relationship — the CORRECTED 3x label (8 CFR § 213a.2(c)(2)(iv)).
// A child counts at 3x only once they have reached 18. A child under
// 18 of a U.S. citizen who will automatically acquire citizenship
// under INA 320 typically files Form I-864W (exemption) instead of
// Form I-864 — guidance wording only, never a guarantee.
// ---------------------------------------------------------------------------

export type RelationshipCategory = "spouseOrChild18Plus" | "other";

/** Asset multiplier: 3x for a spouse or child (age 18+) of a U.S.
 *  citizen; 5x in all other cases. Certain orphans under INA 320
 *  count at 1x — note only, not a calculator path. */
export function assetMultiplier(relationship: RelationshipCategory): number {
  return relationship === "spouseOrChild18Plus" ? 3 : 5;
}

export const RELATIONSHIP_3X_LABEL: Record<QualifierLang, string> = {
  en: "Spouse or child (age 18+) of a U.S. citizen",
  es: "Cónyuge o hijo(a) (de 18 años o más) de un ciudadano estadounidense",
  ht: "Mari o pitit (ki gen 18 an oswa plis) yon sitwayen ameriken",
};

export const RELATIONSHIP_5X_LABEL: Record<QualifierLang, string> = {
  en: "All other cases (for example, a parent, sibling or other relative)",
  es: "Todos los demás casos (por ejemplo, un padre, hermano u otro familiar)",
  ht: "Tout lòt ka yo (pa egzanp, yon paran, yon frè/sè oswa yon lòt fanmi)",
};

export const I864W_NOTE: Record<QualifierLang, string> = {
  en: "A child under 18 of a U.S. citizen who will automatically acquire citizenship under the Child Citizenship Act (INA 320) usually does not need an I-864 — Form I-864W (exemption) may apply instead. Check with us or an attorney.",
  es: "Un hijo menor de 18 años de un ciudadano estadounidense que adquirirá la ciudadanía automáticamente bajo la Ley de Ciudadanía Infantil (INA 320) por lo general no necesita un I-864 — el Formulario I-864W (exención) puede aplicar en su lugar. Consúltelo con nosotros o con un abogado.",
  ht: "Yon pitit ki gen mwens pase 18 an yon sitwayen ameriken ki pral vin sitwayen otomatikman dapre Lwa Sitwayènte Timoun (INA 320) anjeneral pa bezwen yon I-864 — Fòm I-864W (egzanpsyon) ka aplike pito. Tcheke avèk nou oswa avèk yon avoka.",
};

// ---------------------------------------------------------------------------
// Income check — reuses the locked table, never retypes a figure.
// ---------------------------------------------------------------------------

export interface IncomeCheckInput {
  householdSize: number;
  region: SponsorRegion;
  /** Active-duty military sponsor: the 100% column, not 125%. */
  military: boolean;
  annualHouseholdIncome: number;
  relationship: RelationshipCategory;
  /** The intending immigrant's own continuing income, if it counts
   *  (see beneficiaryIncomeCounts() — spouse or same residence, lawful,
   *  will continue from the same source after permanent residence).
   *  0 / absent = not counted. */
  beneficiaryIncome?: number;
  /** True only when every beneficiary-income condition is met. */
  beneficiaryIncomeCounts?: boolean;
}

export interface IncomeCheckResult {
  required: number;
  /** Sponsor income + counted beneficiary income. */
  combinedIncome: number;
  shortfall: number;
  multiplier: number;
  assetsNeeded: number;
  meetsIncome: boolean;
}

/**
 * The intending immigrant's income counts only when ALL of these
 * hold (8 CFR § 213a.1, "household income"; I-864A Instructions):
 * the immigrant is the sponsor's spouse OR has the same principal
 * residence as the sponsor; the income comes from lawful employment
 * in the United States or another lawful source; and it will
 * continue from the same source after the immigrant acquires
 * permanent residence. A job that has not started yet never counts;
 * income from unauthorized employment never counts.
 */
export function beneficiaryIncomeCounts(args: {
  isSpouse: boolean;
  samePrincipalResidence: boolean;
  lawfulSource: boolean;
  willContinueSameSource: boolean;
}): boolean {
  return (
    (args.isSpouse || args.samePrincipalResidence) &&
    args.lawfulSource &&
    args.willContinueSameSource
  );
}

export function qualifierIncomeCheck(input: IncomeCheckInput): IncomeCheckResult {
  const required = requiredSponsorIncome(input.householdSize, input.region, input.military);
  const countedBeneficiary =
    input.beneficiaryIncomeCounts === true
      ? Math.max(0, input.beneficiaryIncome ?? 0)
      : 0;
  const combinedIncome = input.annualHouseholdIncome + countedBeneficiary;
  const shortfall = Math.max(0, required - combinedIncome);
  const multiplier = assetMultiplier(input.relationship);
  return {
    required,
    combinedIncome,
    shortfall,
    multiplier,
    assetsNeeded: shortfall * multiplier,
    meetsIncome: shortfall === 0,
  };
}

/** 150% threshold for the I-912 check + 400% N-400 reduced-fee
 *  line, both from the single locked FPG table (never retyped). */
export function qualifierFeeWaiver150Threshold(
  householdSize: number,
  region: SponsorRegion
): number {
  return feeWaiver150Threshold(householdSize, region);
}

export function qualifierReducedFee400Threshold(
  householdSize: number,
  region: SponsorRegion
): number {
  return fpgThreshold(householdSize, region, 400);
}

// ---------------------------------------------------------------------------
// Assets — net value only, one type at a time.
// ---------------------------------------------------------------------------

export type AssetTypeId =
  | "bankCash"
  | "stocks"
  | "retirement"
  | "realEstateUS"
  | "realEstateForeign"
  | "secondVehicle"
  | "wholeLife";

/** One confirmed asset. `gross` is the value; `debt` is everything
 *  owed against it (mortgage, loan, lien, taxes + penalties for
 *  retirement). `isForeign` marks bank / investment money held
 *  outside the U.S. (realEstateForeign is always foreign). A foreign
 *  asset counts only if it can legally reach the U.S. within 12
 *  months — `foreignTransferable` + `foreignAnnualCap` enforce the
 *  transfer-cap rule (see HOME_COUNTRY_CALLOUT). */
/** Who owns the asset. Beneficiary assets follow the same net-value,
 *  12-month and transfer-cap rules as the sponsor's, and are listed
 *  in Part 7, Items 6–10 of the petitioner's Form I-864. No I-864A
 *  is needed for the beneficiary's assets alone, even with
 *  accompanying dependents. Household-member assets need a signed
 *  Form I-864A. */
export type AssetOwner = "sponsor" | "beneficiary" | "householdMember";

export interface AssetEntry {
  type: AssetTypeId;
  owner: AssetOwner;
  gross: number;
  debt: number;
  isForeign: boolean;
  /** null = not answered yet (the UI must ask before counting it). */
  foreignTransferable: boolean | null;
  /** Home-country cap on outbound transfers per year, in dollars.
   *  null = no cap stated. Only what can reach the U.S. within 12
   *  months counts. */
  foreignAnnualCap: number | null;
}

export function newAssetEntry(type: AssetTypeId, owner: AssetOwner = "sponsor"): AssetEntry {
  return {
    type,
    owner,
    gross: 0,
    debt: 0,
    isForeign: type === "realEstateForeign",
    foreignTransferable: type === "realEstateForeign" ? null : null,
    foreignAnnualCap: null,
  };
}

/** Net value = gross minus debt / lien / penalty. Never below $0. */
export function netAssetValue(gross: number, debt: number): number {
  return Math.max(0, (Number(gross) || 0) - (Number(debt) || 0));
}

/** The 30% retirement tax + early-withdrawal penalty figure is an
 *  ESTIMATE — the page and calculator label it as such and tell the
 *  client to use their plan statement's actual net payout figure. */
export const RETIREMENT_ESTIMATE_RATE = 0.3;

export function retirementEstimatePenalty(value: number): number {
  return Math.round((Number(value) || 0) * RETIREMENT_ESTIMATE_RATE);
}

/**
 * Countable value of one asset. Foreign assets count only what can
 * legally reach the U.S. within 12 months: not transferable → $0;
 * a yearly transfer cap → at most one year's cap, even if the client
 * owns more. A foreign asset whose transferability was not answered
 * counts at $0 until the client answers — never guessed.
 */
export function countableAssetValue(entry: AssetEntry): number {
  const net = netAssetValue(entry.gross, entry.debt);
  if (!entry.isForeign) return net;
  if (entry.foreignTransferable === false) return 0;
  if (entry.foreignTransferable !== true) return 0;
  if (entry.foreignAnnualCap !== null && Number.isFinite(entry.foreignAnnualCap)) {
    return Math.min(net, Math.max(0, entry.foreignAnnualCap));
  }
  return net;
}

export interface AssetCheckResult {
  assetsNeeded: number;
  perAsset: { entry: AssetEntry; net: number; countable: number }[];
  totalCountable: number;
  gap: number;
  covers: boolean;
}

/** Shortfall auto-fills from the income check — the client never
 *  retypes it. */
export function qualifierAssetCheck(
  shortfall: number,
  multiplier: number,
  entries: AssetEntry[]
): AssetCheckResult {
  const assetsNeeded = Math.max(0, shortfall) * multiplier;
  const perAsset = entries.map((entry) => ({
    entry,
    net: netAssetValue(entry.gross, entry.debt),
    countable: countableAssetValue(entry),
  }));
  const totalCountable = perAsset.reduce((sum, a) => sum + a.countable, 0);
  return {
    assetsNeeded,
    perAsset,
    totalCountable,
    gap: Math.max(0, assetsNeeded - totalCountable),
    covers: totalCountable >= assetsNeeded,
  };
}

/** Never counted, whatever the client types: the first / primary
 *  vehicle is always $0, and so are personal belongings, term life
 *  insurance ($0 — only whole-life cash surrender value counts),
 *  unvested stock, credit-card limits and future income. */
export const NEVER_COUNTED: readonly AssetTypeId[] = [];

// ---------------------------------------------------------------------------
// Localised text — every content string carries en / es / ht together.
// Numbers are kept out of these strings wherever the value is
// computed; where a number is part of the wording (worked examples),
// the same digits appear in all three languages.
// ---------------------------------------------------------------------------

export interface LocalizedText {
  en: string;
  es: string;
  ht: string;
}

export function loc(text: LocalizedText, lang: QualifierLang): string {
  return text[lang];
}

// ---------------------------------------------------------------------------
// Asset types — one question at a time in the questionnaire. The ES/HT
// labels marked (*) are the founder's locked labels, used verbatim.
// ---------------------------------------------------------------------------

export interface AssetTypeDef {
  id: AssetTypeId;
  /** Short label for the calculator row. */
  label: LocalizedText;
  /** The one-at-a-time questionnaire question. */
  question: LocalizedText;
  /** Plain-language net-value rule shown with the question. */
  rule: LocalizedText;
  /** "Never count" reminder where it applies (first vehicle). */
  note: LocalizedText | null;
}

export const ASSET_TYPES: readonly AssetTypeDef[] = [
  {
    id: "bankCash",
    label: {
      en: "Checking & savings accounts (*)",
      es: "Cuentas Corrientes y de Ahorros (*)",
      ht: "Kont Chèk ak Epay (*)",
    },
    question: {
      en: "Do you have money in checking or savings accounts — in the U.S. or in your home country?",
      es: "¿Tiene dinero en cuentas corrientes o de ahorros — en los EE. UU. o en su país de origen?",
      ht: "Èske ou gen lajan nan kont chèk oswa kont epay — nan Etazini oswa nan peyi orijin ou?",
    },
    rule: {
      en: "Counts at full net value: the balance, minus any loan secured against it.",
      es: "Cuenta por su valor neto completo: el saldo, menos cualquier préstamo garantizado con él.",
      ht: "Li konte pou tout valè nèt li: balans lan, mwens nenpòt prè ki garanti ak li.",
    },
    note: null,
  },
  {
    id: "stocks",
    label: {
      en: "Stocks, bonds & brokerage (*)",
      es: "Acciones, bonos y corretaje",
      ht: "Aksyon, bon ak koutay",
    },
    question: {
      en: "Do you have stocks, bonds, mutual funds or a brokerage account?",
      es: "¿Tiene acciones, bonos, fondos mutuos o una cuenta de corretaje?",
      ht: "Èske ou gen aksyon, bon, fon mityèl oswa yon kont koutay?",
    },
    rule: {
      en: "Counts at net value: current market value, minus any margin loan or amount owed.",
      es: "Cuenta por su valor neto: valor actual de mercado, menos cualquier préstamo de margen o monto adeudado.",
      ht: "Li konte pou valè nèt li: valè mache aktyèl la, mwens nenpòt prè maj oswa montan ki dwe.",
    },
    note: null,
  },
  {
    id: "retirement",
    label: {
      en: "Retirement — 401(k), 403(b), IRA (*)",
      es: "Jubilación — 401(k), 403(b), IRA",
      ht: "Retrèt — 401(k), 403(b), IRA",
    },
    question: {
      en: "Do you have a retirement account you can withdraw from — a 401(k), 403(b) or IRA?",
      es: "¿Tiene una cuenta de jubilación de la que puede retirar fondos — un 401(k), 403(b) o IRA?",
      ht: "Èske ou gen yon kont retrèt ou ka retire lajan ladan l — yon 401(k), 403(b) oswa IRA?",
    },
    rule: {
      en: "Counts at net value AFTER taxes and early-withdrawal penalties. The 30% used here is an ESTIMATE — NOT a USCIS figure — use your plan statement's actual net payout figure.",
      es: "Cuenta por su valor neto DESPUÉS de impuestos y multas por retiro anticipado. El 30% usado aquí es un ESTIMADO — NO es una cifra de USCIS — use la cifra real de pago neto de su estado de cuenta.",
      ht: "Li konte pou valè nèt li APRÈ taks ak penalite pou retrè bonè. 30% yo itilize isit la se yon ESTIMASYON — li PA yon chif USCIS — itilize chif reyèl peman nèt nan deklarasyon plan ou a.",
    },
    note: null,
  },
  {
    id: "realEstateUS",
    label: {
      en: "Real estate in the U.S. — not the home you live in (*)",
      es: "Patrimonio de Casa o Terreno en EE. UU. — no la casa donde vive (*)",
      ht: "Ekite Kay oswa Tè nan Etazini — pa kay kote w ap viv la (*)",
    },
    question: {
      en: "Do you own real estate in the United States other than the home you live in — for example, a rental property or land?",
      es: "¿Es dueño de bienes raíces en los Estados Unidos además de la casa donde vive — por ejemplo, una propiedad de alquiler o un terreno?",
      ht: "Èske ou posede byen imobilye nan Etazini apa kay kote w ap viv la — pa egzanp, yon pwopriyete w ap lwe oswa yon tè?",
    },
    rule: {
      en: "Counts at net equity only: appraised value minus mortgage and liens. The home you live in is hard to count — it cannot be sold quickly without losing your home, and USCIS may still not accept it the way a second property is accepted. Do not promise it counts.",
      es: "Cuenta solo por su patrimonio neto: valor tasado menos hipoteca y gravámenes. La casa donde vive es difícil de contar — no se puede vender rápidamente sin perder su hogar, y USCIS puede no aceptarla como acepta una segunda propiedad. No prometa que cuenta.",
      ht: "Li konte sèlman pou ekite nèt li: valè evalye mwens ipotèk ak privilèj. Kay kote w ap viv la difisil pou konte — ou pa ka vann li vit san ou pa pèdi kay ou, epi USCIS ka pa aksepte li menm jan ak yon dezyèm pwopriyete. Pa pwomèt li konte.",
    },
    note: null,
  },
  {
    id: "realEstateForeign",
    label: {
      en: "Home-country property / land (*)",
      es: "Patrimonio de Propiedad / Terreno en el País de Origen (*)",
      ht: "Ekite Pwopriyete / Tè nan Peyi Orijin (*)",
    },
    question: {
      en: "Do you own a home, land, or property in your home country?",
      es: "¿Es dueño de una casa, un terreno o una propiedad en su país de origen?",
      ht: "Èske ou posede yon kay, yon tè, oswa yon pwopriyete nan peyi orijin ou?",
    },
    rule: {
      en: "YES, it CAN count — IF it can be sold and the money legally transferred to the U.S. within 12 months, net value only. Foreign real estate is harder to prove than a bank account, and some consulates have refused to include real estate. See the 4 home-country rules below.",
      es: "SÍ, PUEDE contar — SI se puede vender y el dinero transferirse legalmente a los EE. UU. dentro de 12 meses, solo por su valor neto. Los bienes raíces en el extranjero son más difíciles de probar que una cuenta bancaria, y algunos consulados se han negado a incluir bienes raíces. Vea las 4 reglas del país de origen abajo.",
      ht: "WI, LI KA konte — SI yo ka vann li epi voye lajan an legalman nan Etazini nan 12 mwa, sèlman pou valè nèt li. Byen imobilye aletranje pi difisil pou pwouve pase yon kont labank, epi kèk konsila te refize mete byen imobilye ladan l. Gade 4 règ peyi orijin yo anba a.",
    },
    note: null,
  },
  {
    id: "secondVehicle",
    label: {
      en: "Second / extra vehicle — primary car cannot be counted (*)",
      es: "Valor Neto del Segundo Vehículo — El auto principal no se puede contar (*)",
      ht: "Valè Nèt Dezyèm Machin — Machin prensipal la pa ka konte (*)",
    },
    question: {
      en: "Do you own a second vehicle — a second car, truck or motorcycle — beyond the one you drive every day?",
      es: "¿Es dueño de un segundo vehículo — un segundo auto, camioneta o motocicleta — además del que maneja todos los días?",
      ht: "Èske ou posede yon dezyèm machin — yon dezyèm oto, kamyon oswa motosiklèt — apa sa ou kondui chak jou a?",
    },
    rule: {
      en: "Only the SECOND vehicle counts, at net value: resale value minus any loan. Your first / primary vehicle is always $0 — it is excluded.",
      es: "Solo el SEGUNDO vehículo cuenta, por su valor neto: valor de reventa menos cualquier préstamo. Su primer vehículo / auto principal siempre es $0 — está excluido.",
      ht: "Sèlman DEZYÈM machin nan konte, pou valè nèt li: valè revant mwens nenpòt prè. Premye machin ou / machin prensipal ou a toujou $0 — li eskli.",
    },
    note: null,
  },
  {
    id: "wholeLife",
    label: {
      en: "Whole-life insurance — cash surrender value",
      es: "Seguro de vida entera — valor de rescate en efectivo",
      ht: "Asirans vi antye — valè lajan ou ka resevwa si ou anile li",
    },
    question: {
      en: "Do you have a whole-life insurance policy with a cash surrender value?",
      es: "¿Tiene una póliza de seguro de vida entera con valor de rescate en efectivo?",
      ht: "Èske ou gen yon kontra asirans vi antye ki gen yon valè lajan ou ka resevwa si ou anile li?",
    },
    rule: {
      en: "Counts at net cash surrender value only: the insurer's stated value, minus any loans against the policy. Term life insurance is $0 — it has no cash value.",
      es: "Cuenta solo por su valor neto de rescate en efectivo: el valor indicado por la aseguradora, menos cualquier préstamo contra la póliza. El seguro de vida a término es $0 — no tiene valor en efectivo.",
      ht: "Li konte sèlman pou valè nèt lajan ou ka resevwa si ou anile li: valè konpayi asirans lan endike, mwens nenpòt prè sou kontra a. Asirans vi pou yon peryòd se $0 — li pa gen valè lajan.",
    },
    note: null,
  },
];

export function assetTypeDef(id: AssetTypeId): AssetTypeDef {
  const def = ASSET_TYPES.find((a) => a.id === id);
  if (!def) throw new Error(`Unknown asset type: ${id}`);
  return def;
}

/** Foreign money outside the U.S. — the second home-country
 *  question, asked after the asset types. */
export const FOREIGN_ACCOUNTS_QUESTION: LocalizedText = {
  en: "Do you have bank accounts or investments outside the U.S.?",
  es: "¿Tiene cuentas bancarias o inversiones fuera de los EE. UU.?",
  ht: "Èske ou gen kont labank oswa envestisman andeyò Etazini?",
};

export const FOREIGN_ACCOUNTS_ANSWER: LocalizedText = {
  en: "YES, they CAN count — IF the money can legally be transferred to the U.S. within 12 months without currency or export restrictions, net value only. If your home country caps how much can leave each year, only what can reach the U.S. within 12 months counts. See the 4 home-country rules below.",
  es: "SÍ, PUEDEN contar — SI el dinero puede transferirse legalmente a los EE. UU. dentro de 12 meses sin restricciones de moneda o de exportación, solo por su valor neto. Si su país de origen limita cuánto puede salir cada año, solo cuenta lo que puede llegar a los EE. UU. dentro de 12 meses. Vea las 4 reglas del país de origen abajo.",
  ht: "WI, YO KA konte — SI yo ka voye lajan an legalman nan Etazini nan 12 mwa san restriksyon sou lajan oswa sou ekspòtasyon, sèlman pou valè nèt li. Si peyi orijin ou limite konbyen ki ka soti chak ane, sèlman sa ki ka rive nan Etazini nan 12 mwa konte. Gade 4 règ peyi orijin yo anba a.",
};

/** What never closes a shortfall on its own. */
export const NEVER_COUNTED_LIST: readonly LocalizedText[] = [
  {
    en: "Your only car / primary vehicle — always $0, excluded.",
    es: "Su único auto / vehículo principal — siempre $0, excluido.",
    ht: "Sèl machin ou / machin prensipal ou — toujou $0, eskli.",
  },
  {
    en: "Personal belongings — clothes, furniture, household goods.",
    es: "Pertenencias personales — ropa, muebles, artículos del hogar.",
    ht: "Afè pèsonèl — rad, mèb, bagay kay.",
  },
  {
    en: "Term life insurance — $0, it has no cash value.",
    es: "Seguro de vida a término — $0, no tiene valor en efectivo.",
    ht: "Asirans vi pou yon peryòd — $0, li pa gen valè lajan.",
  },
  {
    en: "Unvested stock — you do not own it yet.",
    es: "Acciones no consolidadas — aún no son suyas.",
    ht: "Aksyon ki poko vin pou ou — ou poko posede yo.",
  },
  {
    en: "Credit-card limits — borrowed money is not an asset.",
    es: "Límites de tarjetas de crédito — el dinero prestado no es un activo.",
    ht: "Limit kat kredi — lajan prete pa yon byen.",
  },
  {
    en: "Future income — only income and assets you have now count.",
    es: "Ingresos futuros — solo cuentan los ingresos y activos que tiene ahora.",
    ht: "Revni nan lavni — sèlman revni ak byen ou gen kounye a konte.",
  },
];

// ---------------------------------------------------------------------------
// Document proof checklist — one row per asset type. Every row: any
// document not in English needs a full certified English translation
// (8 CFR § 103.2(b)(3)).
// ---------------------------------------------------------------------------

export interface ProofRow {
  asset: AssetTypeId;
  docs: LocalizedText;
}

export const ASSET_PROOF_CHECKLIST: readonly ProofRow[] = [
  {
    asset: "bankCash",
    docs: {
      en: "12 months of consecutive bank statements + a bank letter confirming ownership and the current balance.",
      es: "12 meses de estados de cuenta bancarios consecutivos + una carta del banco que confirme la propiedad y el saldo actual.",
      ht: "12 mwa deklarasyon labank youn apre lòt + yon lèt labank ki konfime ou posede kont lan ak balans aktyèl la.",
    },
  },
  {
    asset: "stocks",
    docs: {
      en: "12 months of brokerage statements showing ownership and current market value.",
      es: "12 meses de estados de cuenta de corretaje que muestren la propiedad y el valor actual de mercado.",
      ht: "12 mwa deklarasyon koutay ki montre ou posede yo ak valè mache aktyèl la.",
    },
  },
  {
    asset: "retirement",
    docs: {
      en: "Plan statement showing the account value + the plan's net-payout calculation (taxes + early-withdrawal penalties). The 30% figure is an ESTIMATE — use the actual figure from your plan.",
      es: "Estado de cuenta del plan con el valor de la cuenta + el cálculo de pago neto del plan (impuestos + multas por retiro anticipado). El 30% es un ESTIMADO — use la cifra real de su plan.",
      ht: "Deklarasyon plan an ki montre valè kont lan + kalkil peman nèt plan an (taks + penalite pou retrè bonè). Chif 30% lan se yon ESTIMASYON — itilize chif reyèl plan ou a.",
    },
  },
  {
    asset: "realEstateUS",
    docs: {
      en: "Deed + independent appraisal (within the last 12 months) + mortgage / lien payoff statement showing the exact remaining debt.",
      es: "Escritura + tasación independiente (dentro de los últimos 12 meses) + estado de pago de hipoteca / gravamen con la deuda exacta restante.",
      ht: "Tit pwopriyete + evalyasyon endepandan (nan dènye 12 mwa yo) + deklarasyon peman ipotèk / privilèj ki montre dèt egzak ki rete a.",
    },
  },
  {
    asset: "realEstateForeign",
    docs: {
      en: "Deed + independent in-country appraisal + mortgage / lien statement + proof the sale proceeds can legally be transferred to the U.S. within 12 months (central-bank rules or a bank letter) + certified English translations of every foreign document.",
      es: "Escritura + tasación independiente en el país + estado de hipoteca / gravamen + prueba de que el dinero de la venta puede transferirse legalmente a los EE. UU. dentro de 12 meses (reglas del banco central o carta del banco) + traducciones certificadas al inglés de cada documento extranjero.",
      ht: "Tit pwopriyete + evalyasyon endepandan nan peyi a + deklarasyon ipotèk / privilèj + prèv lajan vant lan ka transfere legalman nan Etazini nan 12 mwa (règ bank santral oswa yon lèt labank) + tradiksyon anglè sètifye pou chak dokiman etranje.",
    },
  },
  {
    asset: "secondVehicle",
    docs: {
      en: "Both vehicle titles + a current independent valuation of the second vehicle + loan payoff statement.",
      es: "Ambos títulos de vehículos + una valoración independiente actual del segundo vehículo + estado de pago del préstamo.",
      ht: "De tit machin yo + yon evalyasyon endepandan aktyèl pou dezyèm machin nan + deklarasyon peman prè a.",
    },
  },
  {
    asset: "wholeLife",
    docs: {
      en: "Insurer's statement of the cash surrender value + any policy loans showing the amount owed against it.",
      es: "Declaración de la aseguradora del valor de rescate en efectivo + cualquier préstamo de la póliza con el monto adeudado.",
      ht: "Deklarasyon konpayi asirans lan sou valè lajan ou ka resevwa si ou anile kontra a + nenpòt prè sou kontra a ki montre montan ki dwe a.",
    },
  },
];

export const PROOF_TRANSLATION_ROW: LocalizedText = {
  en: "Any document not in English needs a full certified English translation — complete, word-for-word, with the translator's signed certification that it is complete and accurate and that the translator is competent (8 CFR § 103.2(b)(3)).",
  es: "Cualquier documento que no esté en inglés necesita una traducción completa certificada al inglés — completa, palabra por palabra, con la certificación firmada del traductor de que es completa y exacta y de que el traductor es competente (8 CFR § 103.2(b)(3)).",
  ht: "Nenpòt dokiman ki pa an anglè bezwen yon tradiksyon anglè konplè sètifye — konplè, mo pou mo, ak sètifikasyon tradiktè a siyen ki di li konplè epi li egzak epi tradiktè a konpetan (8 CFR § 103.2(b)(3)).",
};

// ---------------------------------------------------------------------------
// Worked examples — arithmetic verified Dec 3, 2026 (verification
// report §9 + follow-up #2 example). Each is labelled EXAMPLE on the
// page and is never presented as the visitor's own case.
// ---------------------------------------------------------------------------

export interface WorkedExampleLine {
  label: LocalizedText;
  /** Dollar amount, or null for a text-only line. */
  amount: number | null;
}

export interface WorkedExample {
  id: string;
  title: LocalizedText;
  story: LocalizedText;
  lines: WorkedExampleLine[];
  verdict: LocalizedText;
  proof: LocalizedText;
}

export const WORKED_EXAMPLES: readonly WorkedExample[] = [
  {
    id: "ex1-spouse-3x",
    title: { en: "Example 1 — Spouse, 3×", es: "Ejemplo 1 — Cónyuge, 3×", ht: "Egzanp 1 — Mari, 3×" },
    story: {
      en: "A U.S. citizen sponsors their spouse. Household of 2, contiguous U.S.",
      es: "Un ciudadano estadounidense patrocina a su cónyuge. Hogar de 2, EE. UU. contiguos.",
      ht: "Yon sitwayen ameriken patwone mari li. Kay 2 moun, Etazini kontigu.",
    },
    lines: [
      { label: { en: "Required income (HH2, 125%)", es: "Ingreso requerido (hogar de 2, 125%)", ht: "Revni yo mande (kay 2 moun, 125%)" }, amount: 27050 },
      { label: { en: "Sponsor income", es: "Ingreso del patrocinador", ht: "Revni patwone a" }, amount: 20050 },
      { label: { en: "Shortfall", es: "Déficit", ht: "Diferans lan" }, amount: 7000 },
      { label: { en: "Assets needed at 3×", es: "Activos necesarios a 3×", ht: "Byen yo mande a 3×" }, amount: 21000 },
      { label: { en: "Savings $15,000 + stocks $8,000", es: "Ahorros $15,000 + acciones $8,000", ht: "Epay $15,000 + aksyon $8,000" }, amount: 23000 },
    ],
    verdict: {
      en: "$23,000 is more than $21,000 — the assets cover the shortfall.",
      es: "$23,000 es más que $21,000 — los activos cubren el déficit.",
      ht: "$23,000 pi plis pase $21,000 — byen yo kouvri diferans lan.",
    },
    proof: {
      en: "Proof: 12 months of bank statements + 12 months of brokerage statements.",
      es: "Prueba: 12 meses de estados bancarios + 12 meses de estados de corretaje.",
      ht: "Prèv: 12 mwa deklarasyon labank + 12 mwa deklarasyon koutay.",
    },
  },
  {
    id: "ex2-parent-5x",
    title: { en: "Example 2 — Parent, 5×", es: "Ejemplo 2 — Padre/madre, 5×", ht: "Egzanp 2 — Paran, 5×" },
    story: {
      en: "A U.S. citizen sponsors their parent. Household of 3, contiguous U.S.",
      es: "Un ciudadano estadounidense patrocina a su padre/madre. Hogar de 3, EE. UU. contiguos.",
      ht: "Yon sitwayen ameriken patwone paran li. Kay 3 moun, Etazini kontigu.",
    },
    lines: [
      { label: { en: "Required income (HH3, 125%)", es: "Ingreso requerido (hogar de 3, 125%)", ht: "Revni yo mande (kay 3 moun, 125%)" }, amount: 34150 },
      { label: { en: "Sponsor income", es: "Ingreso del patrocinador", ht: "Revni patwone a" }, amount: 26150 },
      { label: { en: "Shortfall", es: "Déficit", ht: "Diferans lan" }, amount: 8000 },
      { label: { en: "Assets needed at 5×", es: "Activos necesarios a 5×", ht: "Byen yo mande a 5×" }, amount: 40000 },
      { label: { en: "Rental condo $180,000 − mortgage $130,000", es: "Condominio de alquiler $180,000 − hipoteca $130,000", ht: "Kondo w ap lwe $180,000 − ipotèk $130,000" }, amount: 50000 },
    ],
    verdict: {
      en: "$50,000 net equity is more than $40,000 — the assets cover the shortfall.",
      es: "$50,000 de patrimonio neto es más que $40,000 — los activos cubren el déficit.",
      ht: "Ekite nèt $50,000 pi plis pase $40,000 — byen yo kouvri diferans lan.",
    },
    proof: {
      en: "Proof: deed + independent appraisal + mortgage payoff statement.",
      es: "Prueba: escritura + tasación independiente + estado de pago de hipoteca.",
      ht: "Prèv: tit pwopriyete + evalyasyon endepandan + deklarasyon peman ipotèk.",
    },
  },
  {
    id: "ex3-combined",
    title: { en: "Example 3 — Sponsor + immigrant combined, 3×", es: "Ejemplo 3 — Patrocinador + inmigrante combinados, 3×", ht: "Egzanp 3 — Patwone + imigran ansanm, 3×" },
    story: {
      en: "A U.S. citizen sponsors their spouse. Household of 2. The sponsor has no income; the spouse's own assets close the gap.",
      es: "Un ciudadano estadounidense patrocina a su cónyuge. Hogar de 2. El patrocinador no tiene ingresos; los activos del cónyuge cierran la brecha.",
      ht: "Yon sitwayen ameriken patwone mari li. Kay 2 moun. Patwone a pa gen revni; byen mari a fèmen diferans lan.",
    },
    lines: [
      { label: { en: "Required income (HH2, 125%)", es: "Ingreso requerido (hogar de 2, 125%)", ht: "Revni yo mande (kay 2 moun, 125%)" }, amount: 27050 },
      { label: { en: "Sponsor income", es: "Ingreso del patrocinador", ht: "Revni patwone a" }, amount: 0 },
      { label: { en: "Shortfall", es: "Déficit", ht: "Diferans lan" }, amount: 27050 },
      { label: { en: "Assets needed at 3×", es: "Activos necesarios a 3×", ht: "Byen yo mande a 3×" }, amount: 81150 },
      { label: { en: "Sponsor assets $45,000 + immigrant assets $42,000", es: "Activos del patrocinador $45,000 + activos del inmigrante $42,000", ht: "Byen patwone a $45,000 + byen imigran an $42,000" }, amount: 87000 },
    ],
    verdict: {
      en: "$87,000 is more than $81,150 — the combined assets cover the shortfall.",
      es: "$87,000 es más que $81,150 — los activos combinados cubren el déficit.",
      ht: "$87,000 pi plis pase $81,150 — byen yo ansanm kouvri diferans lan.",
    },
    proof: {
      en: "Proof: ownership + 12-month statements for each asset, for each owner. The immigrant's assets are listed in Part 7, Items 6–10 of the petitioner's Form I-864 — no I-864A needed for assets alone.",
      es: "Prueba: propiedad + estados de 12 meses para cada activo, de cada dueño. Los activos del inmigrante se listan en la Parte 7, Puntos 6–10 del Formulario I-864 del peticionario — no se necesita I-864A solo por los activos.",
      ht: "Prèv: prèv ou posede yo + deklarasyon 12 mwa pou chak byen, pou chak pwopriyetè. Byen imigran an yo nan Pati 7, Atik 6–10 Fòm I-864 petisyonè a — pa bezwen I-864A sèlman pou byen yo.",
    },
  },
  {
    id: "ex4-car-401k",
    title: { en: "Example 4 — Second car + 401(k), 3×", es: "Ejemplo 4 — Segundo auto + 401(k), 3×", ht: "Egzanp 4 — Dezyèm machin + 401(k), 3×" },
    story: {
      en: "A spouse case with a $10,000 shortfall at 3× — $30,000 of assets needed.",
      es: "Un caso de cónyuge con un déficit de $10,000 a 3× — se necesitan $30,000 en activos.",
      ht: "Yon ka mari ak yon diferans $10,000 a 3× — yo bezwen $30,000 nan byen.",
    },
    lines: [
      { label: { en: "Assets needed ($10,000 shortfall × 3)", es: "Activos necesarios (déficit de $10,000 × 3)", ht: "Byen yo mande (diferans $10,000 × 3)" }, amount: 30000 },
      { label: { en: "Primary car $18,000 — always $0, excluded", es: "Auto principal $18,000 — siempre $0, excluido", ht: "Machin prensipal $18,000 — toujou $0, eskli" }, amount: 0 },
      { label: { en: "Second car $16,000 − loan $4,000", es: "Segundo auto $16,000 − préstamo $4,000", ht: "Dezyèm machin $16,000 − prè $4,000" }, amount: 12000 },
      { label: { en: "401(k) $30,000 − 30% ESTIMATE for taxes + penalties", es: "401(k) $30,000 − 30% ESTIMADO por impuestos + multas", ht: "401(k) $30,000 − 30% ESTIMASYON pou taks + penalite" }, amount: 21000 },
      { label: { en: "Total countable assets", es: "Total de activos contables", ht: "Total byen ki konte" }, amount: 33000 },
    ],
    verdict: {
      en: "$33,000 is more than $30,000 — the assets cover the shortfall. The 30% is an ESTIMATE — use the plan statement's actual net payout figure.",
      es: "$33,000 es más que $30,000 — los activos cubren el déficit. El 30% es un ESTIMADO — use la cifra real de pago neto de su estado de cuenta.",
      ht: "$33,000 pi plis pase $30,000 — byen yo kouvri diferans lan. 30% lan se yon ESTIMASYON — itilize chif reyèl peman nèt nan deklarasyon plan ou a.",
    },
    proof: {
      en: "Proof: both car titles + a current independent valuation + loan payoff; 401(k) plan statement + net-payout calculation.",
      es: "Prueba: ambos títulos + una valoración independiente actual + pago del préstamo; estado de cuenta del 401(k) + cálculo de pago neto.",
      ht: "Prèv: de tit machin yo + yon evalyasyon endepandan aktyèl + peman prè a; deklarasyon plan 401(k) + kalkil peman nèt.",
    },
  },
  {
    id: "ex5-beneficiary-assets",
    title: { en: "Example 5 — The beneficiary's own assets, 3×", es: "Ejemplo 5 — Los activos del propio beneficiario, 3×", ht: "Egzanp 5 — Byen benefisyè a menm, 3×" },
    story: {
      en: "A U.S. citizen sponsors their spouse. Household of 2. The sponsor's income is $17,050 — and the spouse's own savings close the gap. No I-864A is needed for the spouse's assets alone.",
      es: "Un ciudadano estadounidense patrocina a su cónyuge. Hogar de 2. El ingreso del patrocinador es $17,050 — y los ahorros del cónyuge cierran la brecha. No se necesita I-864A solo por los activos del cónyuge.",
      ht: "Yon sitwayen ameriken patwone mari li. Kay 2 moun. Revni patwone a se $17,050 — epi epay mari a fèmen diferans lan. Pa bezwen I-864A sèlman pou byen mari a.",
    },
    lines: [
      { label: { en: "Required income (HH2, 125%)", es: "Ingreso requerido (hogar de 2, 125%)", ht: "Revni yo mande (kay 2 moun, 125%)" }, amount: 27050 },
      { label: { en: "Sponsor income", es: "Ingreso del patrocinador", ht: "Revni patwone a" }, amount: 17050 },
      { label: { en: "Shortfall", es: "Déficit", ht: "Diferans lan" }, amount: 10000 },
      { label: { en: "Assets needed at 3×", es: "Activos necesarios a 3×", ht: "Byen yo mande a 3×" }, amount: 30000 },
      { label: { en: "Sponsor assets $10,000 + beneficiary assets $25,000", es: "Activos del patrocinador $10,000 + activos del beneficiario $25,000", ht: "Byen patwone a $10,000 + byen benefisyè a $25,000" }, amount: 35000 },
    ],
    verdict: {
      en: "$35,000 is more than $30,000 — the combined assets cover the shortfall.",
      es: "$35,000 es más que $30,000 — los activos combinados cubren el déficit.",
      ht: "$35,000 pi plis pase $30,000 — byen yo ansanm kouvri diferans lan.",
    },
    proof: {
      en: "Proof: the beneficiary's 12 months of bank statements + proof of ownership. Listed in Part 7, Items 6–10 of the petitioner's Form I-864 — no I-864A for assets alone, even with accompanying dependents.",
      es: "Prueba: 12 meses de estados bancarios del beneficiario + prueba de propiedad. Se listan en la Parte 7, Puntos 6–10 del Formulario I-864 del peticionario — no se necesita I-864A solo por los activos, ni siquiera con dependientes acompañantes.",
      ht: "Prèv: 12 mwa deklarasyon labank benefisyè a + prèv li posede yo. Yo nan Pati 7, Atik 6–10 Fòm I-864 petisyonè a — pa bezwen I-864A sèlman pou byen yo, menm si gen depandan k ap akonpaye.",
    },
  },
];

// ---------------------------------------------------------------------------
// Home-country assets — the 4-rule callout (verification report §11).
// 8 CFR § 213a.2(c)(2)(iv)(B); DOS I-864 FAQs; 9 FAM 601.14-6.
// ---------------------------------------------------------------------------

export interface CalloutRule {
  id: string;
  title: LocalizedText;
  body: LocalizedText;
}

export const HOME_COUNTRY_CALLOUT: readonly CalloutRule[] = [
  {
    id: "convertible-12mo",
    title: {
      en: "Rule 1 — It must turn into cash within 12 months",
      es: "Regla 1 — Debe convertirse en efectivo dentro de 12 meses",
      ht: "Règ 1 — Li dwe tounen lajan kach nan 12 mwa",
    },
    body: {
      en: "Assets must be convertible to cash within 12 months, without considerable hardship or financial loss. Liquid foreign bank accounts are the easiest foreign asset to prove — a clear balance that can move. Foreign real estate and land are harder: the officer must accept it could be sold at the stated value within a year, so bring the deed, a recent independent in-country appraisal, and the mortgage or lien balance. Caution: some consulates have refused to include real estate in the calculation.",
      es: "Los activos deben convertirse en efectivo dentro de 12 meses, sin dificultad considerable ni pérdida financiera. Las cuentas bancarias extranjeras líquidas son el activo extranjero más fácil de probar — un saldo claro que se puede mover. Los bienes raíces y terrenos en el extranjero son más difíciles: el oficial debe aceptar que se podrían vender por el valor indicado dentro de un año, así que traiga la escritura, una tasación independiente reciente en el país y el saldo de hipoteca o gravamen. Precaución: algunos consulados se han negado a incluir bienes raíces en el cálculo.",
      ht: "Byen yo dwe ka tounen lajan kach nan 12 mwa, san gwo difikilte oswa gwo pèt finansye. Kont labank etranje ki likid yo se byen etranje ki pi fasil pou pwouve — yon balans klè ki ka deplase. Byen imobilye ak tè aletranje pi difisil: ofisye a dwe aksepte yo ta ka vann pou valè yo endike a nan yon ane, kidonk pote tit pwopriyete a, yon evalyasyon endepandan resan nan peyi a, ak balans ipotèk oswa privilèj la. Atansyon: kèk konsila te refize mete byen imobilye nan kalkil la.",
    },
  },
  {
    id: "transfer-cap",
    title: {
      en: "Rule 2 — The transfer cap: only what can reach the U.S. counts",
      es: "Regla 2 — El límite de transferencia: solo cuenta lo que puede llegar a los EE. UU.",
      ht: "Règ 2 — Limit transfè a: sèlman sa ki ka rive nan Etazini konte",
    },
    body: {
      en: "The money must be removable from the country where it sits. Many countries limit how much cash or liquid assets can leave. If your home country caps outbound transfers, USCIS counts only what can actually reach the U.S. within 12 months. ILLUSTRATIVE EXAMPLE (not a USCIS figure): if the cap is $10,000 a year and you own $100,000, only $10,000 counts.",
      es: "El dinero debe poder salir del país donde está. Muchos países limitan cuánto efectivo o activos líquidos pueden salir. Si su país de origen limita las transferencias al exterior, USCIS solo cuenta lo que realmente puede llegar a los EE. UU. dentro de 12 meses. EJEMPLO ILUSTRATIVO (no es una cifra de USCIS): si el límite es $10,000 al año y usted tiene $100,000, solo cuentan $10,000.",
      ht: "Lajan an dwe ka soti nan peyi kote li ye a. Anpil peyi limite konbyen lajan kach oswa byen likid ki ka soti. Si peyi orijin ou limite transfè ki soti, USCIS konte sèlman sa ki ka rive vrèman nan Etazini nan 12 mwa. EGZANP POU ILISTRE (li pa yon chif USCIS): si limit la se $10,000 pa ane epi ou posede $100,000, sèlman $10,000 konte.",
    },
  },
  {
    id: "valuation-usd",
    title: {
      en: "Rule 3 — Valuation + U.S.-dollar conversion",
      es: "Regla 3 — Valoración + conversión a dólares estadounidenses",
      ht: "Règ 3 — Evalyasyon + konvèsyon an dola ameriken",
    },
    body: {
      en: "Show the U.S.-dollar value and the exchange rate you used. Bank and investment accounts: 12 months of statements. Real estate: deed + independent appraisal + mortgage or lien payoff. State the dollar value and the rate clearly on the cover letter so the officer does not have to guess.",
      es: "Muestre el valor en dólares estadounidenses y el tipo de cambio que usó. Cuentas bancarias y de inversión: 12 meses de estados de cuenta. Bienes raíces: escritura + tasación independiente + pago de hipoteca o gravamen. Indique el valor en dólares y el tipo de cambio claramente en la carta de presentación para que el oficial no tenga que adivinar.",
      ht: "Montre valè an dola ameriken ak to echanj ou te itilize a. Kont labank ak envestisman: 12 mwa deklarasyon. Byen imobilye: tit pwopriyete + evalyasyon endepandan + peman ipotèk oswa privilèj. Mete valè an dola a ak to a klèman nan lèt kouvèti a pou ofisye a pa bezwen devine.",
    },
  },
  {
    id: "translations",
    title: {
      en: "Rule 4 — Certified English translations",
      es: "Regla 4 — Traducciones certificadas al inglés",
      ht: "Règ 4 — Tradiksyon anglè sètifye",
    },
    body: {
      en: "Any document not in English needs a full certified English translation — complete, word-for-word — with the translator's signed certification that it is complete and accurate and that the translator is competent to translate (8 CFR § 103.2(b)(3)). A summary is not enough.",
      es: "Cualquier documento que no esté en inglés necesita una traducción completa certificada al inglés — completa, palabra por palabra — con la certificación firmada del traductor de que es completa y exacta y de que el traductor es competente para traducir (8 CFR § 103.2(b)(3)). Un resumen no basta.",
      ht: "Nenpòt dokiman ki pa an anglè bezwen yon tradiksyon anglè konplè sètifye — konplè, mo pou mo — ak sètifikasyon tradiktè a siyen ki di li konplè epi li egzak epi tradiktè a konpetan pou tradui (8 CFR § 103.2(b)(3)). Yon rezime pa sifi.",
    },
  },
];

export const HOME_COUNTRY_TIP: { title: LocalizedText; body: LocalizedText } = {
  title: {
    en: "Practical tip (not a USCIS rule) — wiring liquid cash to a U.S. account before filing",
    es: "Consejo práctico (no es una regla de USCIS) — transferir efectivo líquido a una cuenta de EE. UU. antes de presentar",
    ht: "Konsèy pratik (li pa yon règ USCIS) — voye lajan likid nan yon kont Etazini anvan ou depoze",
  },
  body: {
    en: "TIP, not a requirement: wiring liquid cash into a U.S. bank account before filing — and keeping the wire / transfer receipts as the paper trail — often avoids follow-up questions (RFEs) about whether the money can be transferred. It does not replace proof: 12 months of statements must still show the money is genuinely yours, not a temporary loan.",
    es: "CONSEJO, no un requisito: transferir efectivo líquido a una cuenta bancaria de EE. UU. antes de presentar — y guardar los recibos de la transferencia como comprobante — a menudo evita preguntas adicionales (RFE) sobre si el dinero se puede transferir. No reemplaza la prueba: los estados de 12 meses deben mostrar que el dinero es realmente suyo, no un préstamo temporal.",
    ht: "KONSÈY, pa yon egzijans: voye lajan likid nan yon kont labank Etazini anvan ou depoze — epi kenbe resi transfè yo kòm prèv — souvan evite kesyon siplemantè (RFE) sou si yo ka transfere lajan an. Li pa ranplase prèv la: deklarasyon 12 mwa yo dwe montre lajan an se ou tout bon, pa yon prè tanporè.",
  },
};

// ---------------------------------------------------------------------------
// The beneficiary's own income + assets (follow-up #2, verified Dec 3,
// 2026 — 8 CFR § 213a.1 "household income"; 8 CFR § 213a.2(c)(2)(iii)(B);
// I-864A Instructions).
// ---------------------------------------------------------------------------

export const BENEFICIARY_CALLOUT: { title: LocalizedText; body: LocalizedText; bullets: LocalizedText[] } = {
  title: {
    en: "The beneficiary's own income and assets can count too",
    es: "Los ingresos y activos del propio beneficiario también pueden contar",
    ht: "Revni ak byen benefisyè a menm ka konte tou",
  },
  body: {
    en: "If the sponsor's income alone is not enough, the person being sponsored — the beneficiary, or intending immigrant — can help with their own income and assets. The same rules apply: net value only, convertible to cash within 12 months, foreign assets only if they can legally reach the U.S. within 12 months, same 3× / 5× multiplier, first car never counts.",
    es: "Si el ingreso del patrocinador por sí solo no alcanza, la persona patrocinada — el beneficiario, o inmigrante previsto — puede ayudar con sus propios ingresos y activos. Aplican las mismas reglas: solo valor neto, convertible a efectivo dentro de 12 meses, activos extranjeros solo si pueden llegar legalmente a los EE. UU. dentro de 12 meses, mismo multiplicador 3× / 5×, el primer auto nunca cuenta.",
    ht: "Si revni patwone a pou kont li pa sifi, moun y ap patwone a — benefisyè a, oswa imigran yo prevwa a — ka ede ak pwòp revni ak byen li. Menm règ yo aplike: sèlman valè nèt, ka tounen lajan kach nan 12 mwa, byen etranje sèlman si yo ka rive legalman nan Etazini nan 12 mwa, menm miltiplikatè 3× / 5×, premye machin pa janm konte.",
  },
  bullets: [
    {
      en: "Income: counts only if the beneficiary is the sponsor's spouse OR lives at the same principal residence as the sponsor — AND the income is from lawful work in the U.S. (or another lawful source) AND will continue from the same source after the green card. A job that has not started yet never counts. Income from unauthorized work never counts.",
      es: "Ingresos: cuentan solo si el beneficiario es el cónyuge del patrocinador O vive en la misma residencia principal que el patrocinador — Y el ingreso proviene de trabajo legal en los EE. UU. (u otra fuente legal) Y continuará de la misma fuente después de la tarjeta de residencia. Un trabajo que aún no ha comenzado nunca cuenta. El ingreso de trabajo no autorizado nunca cuenta.",
      ht: "Revni: li konte sèlman si benefisyè a se mari patwone a OSWA li rete nan menm rezidans prensipal ak patwone a — EPI revni a soti nan travay legal nan Etazini (oswa yon lòt sous legal) EPI li pral kontinye soti nan menm sous la apre kat rezidans lan. Yon travay ki poko kòmanse pa janm konte. Revni nan travay san otorizasyon pa janm konte.",
    },
    {
      en: "Assets: listed in Part 7, Items 6–10 of the petitioner's Form I-864. No I-864A is needed for the beneficiary's assets alone — even if the beneficiary has accompanying dependents.",
      es: "Activos: se listan en la Parte 7, Puntos 6–10 del Formulario I-864 del peticionario. No se necesita I-864A solo por los activos del beneficiario — ni siquiera si el beneficiario tiene dependientes acompañantes.",
      ht: "Byen: yo nan Pati 7, Atik 6–10 Fòm I-864 petisyonè a. Pa bezwen I-864A sèlman pou byen benefisyè a — menm si benefisyè a gen depandan k ap akonpaye.",
    },
    {
      en: "Income is different: if the beneficiary's INCOME is being used and the beneficiary has accompanying dependents, the beneficiary signs Form I-864A. If only assets are used, no I-864A at all.",
      es: "El ingreso es diferente: si se usa el INGRESO del beneficiario y el beneficiario tiene dependientes acompañantes, el beneficiario firma el Formulario I-864A. Si solo se usan activos, no se necesita I-864A.",
      ht: "Revni diferan: si y ap itilize REVNI benefisyè a epi benefisyè a gen depandan k ap akonpaye, benefisyè a siyen Fòm I-864A. Si se sèlman byen yo itilize, pa bezwen I-864A ditou.",
    },
  ],
};

// ---------------------------------------------------------------------------
// How to present it to the USCIS officer.
// ---------------------------------------------------------------------------

export const OFFICER_PACKET_ORDER: readonly LocalizedText[] = [
  { en: "Form I-864 — the correct edition, 08/24/26 — plus Form I-864A if a household member's income or assets are used.", es: "Formulario I-864 — la edición correcta, 08/24/26 — más el Formulario I-864A si se usan ingresos o activos de un miembro del hogar.", ht: "Fòm I-864 — bon edisyon an, 08/24/26 — plis Fòm I-864A si y ap itilize revni oswa byen yon manm kay la." },
  { en: "Most recent federal tax return or IRS Tax Return Transcript (past 3 years recommended if income recently increased).", es: "La declaración federal de impuestos más reciente o la Transcripción de la Declaración de Impuestos del IRS (se recomiendan los últimos 3 años si el ingreso aumentó recientemente).", ht: "Deklarasyon taks federal ki pi resan an oswa Transkripsyon Deklarasyon Taks IRS (3 dènye ane yo rekòmande si revni an te ogmante resamman)." },
  { en: "W-2s and 1099s for that return.", es: "Formularios W-2 y 1099 de esa declaración.", ht: "Fòm W-2 ak 1099 pou deklarasyon sa a." },
  { en: "Recent pay stubs.", es: "Talones de pago recientes.", ht: "Fich peye resan yo." },
  { en: "Employment verification letter — job title and annual salary, on letterhead.", es: "Carta de verificación de empleo — título del puesto y salario anual, en papel con membrete.", ht: "Lèt verifikasyon travay — tit travay la ak salè anyèl la, sou papye ak antèt." },
  { en: "Then the asset evidence, in Form I-864 Part 7 order — one asset at a time, each with its proof from the checklist above.", es: "Luego la evidencia de activos, en el orden de la Parte 7 del Formulario I-864 — un activo a la vez, cada uno con su prueba de la lista anterior.", ht: "Apre sa, prèv byen yo, nan lòd Pati 7 Fòm I-864 la — yon byen alafwa, chak ak prèv li nan lis anwo a." },
  { en: "Certified English translations for every foreign-language document, each with the translator's signed certification.", es: "Traducciones certificadas al inglés para cada documento en otro idioma, cada una con la certificación firmada del traductor.", ht: "Tradiksyon anglè sètifye pou chak dokiman nan yon lòt lang, chak ak sètifikasyon tradiktè a siyen." },
  { en: "Cover letter on top, showing the math (see below).", es: "Carta de presentación encima, mostrando el cálculo (ver abajo).", ht: "Lèt kouvèti anwo, ki montre kalkil la (gade anba a)." },
];

export const OFFICER_COVER_OUTLINE: readonly LocalizedText[] = [
  { en: "Who the sponsor is, who is being sponsored, and the household size.", es: "Quién es el patrocinador, a quién se patrocina y el tamaño del hogar.", ht: "Ki moun patwone a ye, ki moun y ap patwone, ak gwosè kay la." },
  { en: "The required income line for that household size and region (2026 Form I-864P), and the sponsor's income.", es: "La línea de ingreso requerido para ese tamaño de hogar y región (Formulario I-864P de 2026), y el ingreso del patrocinador.", ht: "Liy revni yo mande pou gwosè kay sa a ak rejyon sa a (Fòm I-864P 2026), ak revni patwone a." },
  { en: "The shortfall, the multiplier (3× or 5×) and why, and the assets needed.", es: "El déficit, el multiplicador (3× o 5×) y por qué, y los activos necesarios.", ht: "Diferans lan, miltiplikatè a (3× oswa 5×) ak poukisa, ak byen yo bezwen." },
  { en: "Each asset, its net value, and the page where its proof sits in the packet.", es: "Cada activo, su valor neto y la página donde está su prueba en el paquete.", ht: "Chak byen, valè nèt li, ak paj kote prèv li ye nan pake a." },
  { en: "The total countable assets and the sentence: the assets cover (or do not cover) the shortfall — and the next step if they do not (joint sponsor I-864 / household member I-864A).", es: "El total de activos contables y la frase: los activos cubren (o no cubren) el déficit — y el siguiente paso si no lo cubren (patrocinador conjunto I-864 / miembro del hogar I-864A).", ht: "Total byen ki konte yo ak fraz la: byen yo kouvri (oswa pa kouvri) diferans lan — ak pwochen etap la si yo pa kouvri li (patwone konjwen I-864 / manm kay I-864A)." },
];

export const OFFICER_FREEZE_REMINDER: LocalizedText = {
  en: "Credit freeze: temporarily lift any credit freeze before filing — or promptly if USCIS asks — so verification is not delayed. (Equifax, Experian, TransUnion.) The 08/24/26 edition authorizes USCIS and the Department of State to request information from consumer reporting agencies.",
  es: "Congelamiento de crédito: levante temporalmente cualquier congelamiento de crédito antes de presentar — o de inmediato si USCIS lo pide — para que la verificación no se retrase. (Equifax, Experian, TransUnion.) La edición 08/24/26 autoriza a USCIS y al Departamento de Estado a solicitar información de las agencias de informes del consumidor.",
  ht: "Blokaj kredi: leve tanporèman nenpòt blokaj kredi anvan ou depoze — oswa rapidman si USCIS mande li — pou verifikasyon an pa pran reta. (Equifax, Experian, TransUnion.) Edisyon 08/24/26 lan otorize USCIS ak Depatman Deta a mande enfòmasyon nan men ajans rapò konsomatè yo.",
};

export const OFFICER_LOCKBOX_REMINDER: LocalizedText = {
  en: "Mailing: USCIS changed where to mail 11 forms on December 1, 2026. Forms postmarked on or before January 4, 2027 are still accepted at a prior filing location. Do NOT use an old address from memory — verify the current address on the live USCIS Lockbox chart before you mail anything.",
  es: "Envío por correo: USCIS cambió a dónde enviar 11 formularios el 1 de diciembre de 2026. Los formularios con matasellos del 4 de enero de 2027 o antes aún se aceptan en la ubicación anterior. NO use una dirección vieja de memoria — verifique la dirección actual en la tabla de Lockbox de USCIS antes de enviar nada.",
  ht: "Voye pa lapòs: USCIS chanje kote pou voye 11 fòm yo nan dat 1 desanm 2026. Fòm yo poste nan dat 4 janvye 2027 oswa anvan yo toujou aksepte nan ansyen adrès la. Pa itilize yon ansyen adrès ou sonje — verifye adrès aktyèl la nan tablo Lockbox USCIS la anvan ou voye anyen.",
};

export const OFFICER_BINDING_NOTE: LocalizedText = {
  en: "Form I-864 is a binding contract with the U.S. government: by signing, the sponsor promises to support the immigrant if it becomes necessary. Read it before you sign — and ask an attorney or DOJ-accredited representative if anything is unclear.",
  es: "El Formulario I-864 es un contrato vinculante con el gobierno de los EE. UU.: al firmar, el patrocinador promete mantener al inmigrante si es necesario. Léalo antes de firmar — y pregunte a un abogado o representante acreditado por el DOJ si algo no está claro.",
  ht: "Fòm I-864 se yon kontra ki mare ou ak gouvènman Etazini: lè ou siyen, patwone a pwomèt pou l sipòte imigran an si li vin nesesè. Li li anvan ou siyen — epi mande yon avoka oswa yon reprezantan DOJ akredite si gen yon bagay ki pa klè.",
};

// ---------------------------------------------------------------------------
// December 2026 updates.
// ---------------------------------------------------------------------------

export const DEC_2026_UPDATES: readonly { title: LocalizedText; body: LocalizedText }[] = [
  {
    title: { en: "Form I-864 edition 08/24/26 — mandatory since October 1, 2026", es: "Edición 08/24/26 del Formulario I-864 — obligatoria desde el 1 de octubre de 2026", ht: "Edisyon 08/24/26 Fòm I-864 — obligatwa depi 1 oktòb 2026" },
    body: { en: "Only the 08/24/26 edition is accepted for filings postmarked or filed on or after October 1, 2026. Check the edition date at the bottom of every page.", es: "Solo se acepta la edición 08/24/26 para presentaciones con matasellos o presentadas el 1 de octubre de 2026 o después. Verifique la fecha de edición al pie de cada página.", ht: "Sèlman edisyon 08/24/26 lan aksepte pou depo yo poste oswa depoze nan dat 1 oktòb 2026 oswa apre. Tcheke dat edisyon an anba chak paj." },
  },
  {
    title: { en: "New lockbox filing locations — December 1, 2026", es: "Nuevas ubicaciones de envío (lockbox) — 1 de diciembre de 2026", ht: "Nouvo adrès pou voye fòm yo (lockbox) — 1 desanm 2026" },
    body: { en: "USCIS changed where to mail 11 forms, including Form I-864. Grace period: forms postmarked on or before January 4, 2027 are still accepted at a prior location. Verify the live USCIS Lockbox chart before mailing — no address is printed here.", es: "USCIS cambió a dónde enviar 11 formularios, incluido el Formulario I-864. Período de gracia: los formularios con matasellos del 4 de enero de 2027 o antes aún se aceptan en la ubicación anterior. Verifique la tabla de Lockbox de USCIS antes de enviar — aquí no se imprime ninguna dirección.", ht: "USCIS chanje kote pou voye 11 fòm yo, Fòm I-864 ladan l. Peryòd gras: fòm yo poste nan dat 4 janvye 2027 oswa anvan yo toujou aksepte nan ansyen adrès la. Verifye tablo Lockbox USCIS la anvan ou voye — okenn adrès pa enprime isit la." },
  },
  {
    title: { en: "Credit / security freeze — lift it, or answer promptly", es: "Congelamiento de crédito / seguridad — levántelo o responda de inmediato", ht: "Blokaj kredi / sekirite — leve li, oswa reponn rapidman" },
    body: { en: "The 08/24/26 edition authorizes USCIS and the Department of State to request consumer reporting information. Temporarily lift any credit freeze before filing — or promptly if USCIS asks — so verification is not delayed. (Equifax, Experian, TransUnion.)", es: "La edición 08/24/26 autoriza a USCIS y al Departamento de Estado a solicitar información de informes del consumidor. Levante temporalmente cualquier congelamiento de crédito antes de presentar — o de inmediato si USCIS lo pide — para que la verificación no se retrase. (Equifax, Experian, TransUnion.)", ht: "Edisyon 08/24/26 lan otorize USCIS ak Depatman Deta a mande enfòmasyon rapò konsomatè. Leve tanporèman nenpòt blokaj kredi anvan ou depoze — oswa rapidman si USCIS mande li — pou verifikasyon an pa pran reta. (Equifax, Experian, TransUnion.)" },
  },
  {
    title: { en: "Form I-864A edition 08/24/26 — mandatory since October 1, 2026", es: "Edición 08/24/26 del Formulario I-864A — obligatoria desde el 1 de octubre de 2026", ht: "Edisyon 08/24/26 Fòm I-864A — obligatwa depi 1 oktòb 2026" },
    body: { en: "Only the 08/24/26 edition of Form I-864A is accepted beginning October 1, 2026. One separate I-864A per household member; the member must be 18 or older.", es: "Solo se acepta la edición 08/24/26 del Formulario I-864A a partir del 1 de octubre de 2026. Un I-864A por separado por cada miembro del hogar; el miembro debe tener 18 años o más.", ht: "Sèlman edisyon 08/24/26 Fòm I-864A aksepte depi 1 oktòb 2026. Yon I-864A apa pou chak manm kay; manm nan dwe gen 18 an oswa plis." },
  },
  {
    title: { en: "Fee waivers for N-400 — a June 2026 proposal is NOT final", es: "Exenciones de tarifa para N-400 — una propuesta de junio de 2026 NO es definitiva", ht: "Egzanpsyon frè pou N-400 — yon pwopozisyon jen 2026 PA final" },
    body: { en: "A June 2026 DHS proposal would end fee waivers for Form N-400 / N-336. It is a proposal only — not final law. Fee waivers are still available as listed in the I-912 section above.", es: "Una propuesta del DHS de junio de 2026 eliminaría las exenciones de tarifa para el Formulario N-400 / N-336. Es solo una propuesta — no es ley definitiva. Las exenciones de tarifa siguen disponibles como se indica en la sección I-912 anterior.", ht: "Yon pwopozisyon DHS jen 2026 ta mete fen nan egzanpsyon frè pou Fòm N-400 / N-336. Se yon pwopozisyon sèlman — li pa yon lwa final. Egzanpsyon frè yo toujou disponib jan seksyon I-912 anwo a endike li." },
  },
];

// ---------------------------------------------------------------------------
// "Before You Calculate" — six edge cases as a trilingual FAQ.
// Rendered with native <details>/<summary> (mobile-first). Every
// answer + citation was verified Dec 3, 2026 against the official
// source named — hard filter applied (see the header note in the
// report): anything that did not verify is NOT on this page.
// ---------------------------------------------------------------------------

export interface FaqItem {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
  /** Official source key in QUALIFIER_SOURCES (or "i864-instructions"). */
  sourceKey: string;
  sourceLabel: LocalizedText;
}

export const BEFORE_YOU_CALCULATE_FAQ: readonly FaqItem[] = [
  {
    id: "household-size",
    question: {
      en: "Who counts in the household size?",
      es: "¿Quiénes cuentan en el tamaño del hogar?",
      ht: "Ki moun ki konte nan gwosè kay la?",
    },
    answer: {
      en: "Count yourself, plus — no matter where they live — your spouse, your unmarried children under 21, any other dependents listed on your most recent federal tax return, every person being sponsored on this affidavit, and any immigrants you previously sponsored on Form I-864 or I-864EZ whom you are still obligated to support. The obligation ends at naturalization, 40 qualifying quarters of work, death, or permanent departure from the United States. Never count anyone twice. Additional relatives (adult children, parents, siblings) who share your principal residence count ONLY if they promise to make their income and resources available — they sign Form I-864A. Never count them by default.",
      es: "Cuente a usted mismo, más — sin importar dónde vivan — su cónyuge, sus hijos solteros menores de 21 años, cualquier otro dependiente en su declaración federal de impuestos más reciente, cada persona patrocinada en esta declaración jurada, y cualquier inmigrante que haya patrocinado antes con el Formulario I-864 o I-864EZ y a quien aún esté obligado a mantener. La obligación termina con la naturalización, 40 trimestres calificativos de trabajo, la muerte o la salida permanente de los Estados Unidos. Nunca cuente a nadie dos veces. Los familiares adicionales (hijos adultos, padres, hermanos) que compartan su residencia principal cuentan SOLO si prometen poner sus ingresos y recursos a disposición — firman el Formulario I-864A. Nunca los cuente por defecto.",
      ht: "Konte tèt ou, plis — kèlkeswa kote yo rete — mari ou, pitit ou ki poko marye epi ki gen mwens pase 21 an, nenpòt lòt depandan ki nan dènye deklarasyon taks federal ou a, chak moun y ap patwone nan deklarasyon sa a, ak nenpòt imigran ou te patwone anvan ak Fòm I-864 oswa I-864EZ epi ou toujou gen obligasyon pou sipòte. Obligasyon an fini lè moun nan vin sitwayen, lè li gen 40 trimès travay ki kalifye, lè li mouri, oswa lè li kite Etazini pou tout tan. Pa janm konte yon moun de fwa. Lòt fanmi (pitit granmoun, paran, frè/sè) ki rete nan menm rezidans prensipal avè ou konte SÈLMAN si yo pwomèt pou mete revni ak resous yo disponib — yo siyen Fòm I-864A. Pa janm konte yo otomatikman.",
    },
    sourceKey: "i864",
    sourceLabel: {
      en: "Form I-864 Instructions — “How Do I Count Household Size?”; 8 CFR § 213a.1 (never count anyone twice)",
      es: "Instrucciones del Formulario I-864 — “¿Cómo cuento el tamaño del hogar?”; 8 CFR § 213a.1 (nunca cuente a nadie dos veces)",
      ht: "Enstriksyon Fòm I-864 — “Kijan pou m konte gwosè kay la?”; 8 CFR § 213a.1 (pa janm konte yon moun de fwa)",
    },
  },
  {
    id: "i864w",
    question: {
      en: "When is Form I-864 NOT required? (Form I-864W)",
      es: "¿Cuándo NO se requiere el Formulario I-864? (Formulario I-864W)",
      ht: "Kilè Fòm I-864 PA obligatwa? (Fòm I-864W)",
    },
    answer: {
      en: "Some immigrants file Form I-864W (exemption) instead of Form I-864: an immigrant who has earned — or can be credited with — 40 qualifying quarters of work in the United States (about 10 years; quarters worked by a spouse during the marriage, or by a parent while the immigrant was under 18, can count toward the 40); a child under 18 who will automatically become a U.S. citizen upon admission as a permanent resident, in the legal and physical custody of a U.S. citizen parent (Child Citizenship Act, INA 320); an approved VAWA self-petitioner (battered spouse or child); and an approved self-petitioning widow or widower of a U.S. citizen (Form I-360). If one of these may apply to you, check with us or an attorney — this is a pointer, not a guarantee.",
      es: "Algunos inmigrantes presentan el Formulario I-864W (exención) en lugar del Formulario I-864: un inmigrante que ha ganado — o a quien se le pueden acreditar — 40 trimestres calificativos de trabajo en los Estados Unidos (unos 10 años; los trimestres trabajados por un cónyuge durante el matrimonio, o por un padre mientras el inmigrante tenía menos de 18 años, pueden contar para los 40); un niño menor de 18 años que se convertirá automáticamente en ciudadano estadounidense al ser admitido como residente permanente, bajo la custodia legal y física de un padre ciudadano estadounidense (Ley de Ciudadanía Infantil, INA 320); un autopeticionario VAWA aprobado (cónyuge o hijo maltratado); y una viuda o viudo de un ciudadano estadounidense con autopetición aprobada (Formulario I-360). Si alguno de estos puede aplicar a usted, consúltelo con nosotros o con un abogado — esto es una orientación, no una garantía.",
      ht: "Kèk imigran depoze Fòm I-864W (egzanpsyon) olye Fòm I-864: yon imigran ki te travay — oswa yo ka ba li kredi pou — 40 trimès travay ki kalifye nan Etazini (apepre 10 an; trimès mari a te travay pandan maryaj la, oswa paran an te travay pandan imigran an te gen mwens pase 18 an, ka konte pou 40 yo); yon timoun ki gen mwens pase 18 an ki pral vin sitwayen ameriken otomatikman lè yo admèt li kòm rezidan pèmanan, anba gad legal ak fizik yon paran sitwayen ameriken (Lwa Sitwayènte Timoun, INA 320); yon moun ki fè pwòp petisyon VAWA li epi yo apwouve li (mari oswa pitit yo te bat); ak yon vèv oswa yon vèf yon sitwayen ameriken ki fè pwòp petisyon li epi yo apwouve li (Fòm I-360). Si youn nan sa yo ka aplike pou ou, tcheke avèk nou oswa avèk yon avoka — sa se yon endikasyon, pa yon garanti.",
    },
    sourceKey: "i864",
    sourceLabel: {
      en: "USCIS Policy Manual, Vol. 8, Part G, Ch. 6; Form I-864 Instructions (exemptions)",
      es: "Manual de Políticas de USCIS, Vol. 8, Parte G, Cap. 6; Instrucciones del Formulario I-864 (exenciones)",
      ht: "Manyèl Règleman USCIS, Vol. 8, Pati G, Chap. 6; Enstriksyon Fòm I-864 (egzanpsyon yo)",
    },
  },
  {
    id: "domicile",
    question: {
      en: "Must the sponsor live in the United States?",
      es: "¿Debe el patrocinador vivir en los Estados Unidos?",
      ht: "Èske patwone a dwe rete nan Etazini?",
    },
    answer: {
      en: "Yes — a sponsor must be domiciled in the United States (or a U.S. territory or possession). Domicile means your principal residence is in the U.S. and you intend to keep it there. If you live abroad, you can still qualify if you will establish your U.S. domicile on or before the date the immigrant is admitted — for example, by enrolling your children in U.S. schools, applying for U.S. employment, opening a U.S. bank account, or purchasing or leasing a U.S. residence — or if you can prove by a preponderance of the evidence that your U.S. domicile remains intact. If domicile is not established by the decision date, the immigrant is inadmissible and the application must be denied — even with ample assets. A joint sponsor CANNOT fix a missing domicile: the petitioner must meet it first.",
      es: "Sí — el patrocinador debe estar domiciliado en los Estados Unidos (o un territorio o posesión de EE. UU.). Domicilio significa que su residencia principal está en los EE. UU. y tiene la intención de mantenerla allí. Si vive en el extranjero, aún puede calificar si establecerá su domicilio en EE. UU. en la fecha de admisión del inmigrante o antes — por ejemplo, inscribiendo a sus hijos en escuelas de EE. UU., solicitando empleo en EE. UU., abriendo una cuenta bancaria en EE. UU., o comprando o alquilando una residencia en EE. UU. — o si puede probar con preponderancia de la evidencia que su domicilio en EE. UU. sigue intacto. Si el domicilio no está establecido para la fecha de la decisión, el inmigrante es inadmisible y la solicitud debe ser denegada — aun con amplios activos. Un patrocinador conjunto NO puede corregir la falta de domicilio: el peticionario debe cumplirlo primero.",
      ht: "Wi — yon patwone dwe gen domisil li nan Etazini (oswa yon teritwa oswa posesyon Etazini). Domisil vle di rezidans prensipal ou nan Etazini epi ou gen entansyon kenbe li la. Si ou rete aletranje, ou ka kalifye toujou si ou pral etabli domisil ou nan Etazini nan dat yo admèt imigran an oswa anvan — pa egzanp, lè ou enskri pitit ou nan lekòl Etazini, lè ou chèche travay nan Etazini, lè ou louvri yon kont labank nan Etazini, oswa lè ou achte oswa lwe yon rezidans nan Etazini — oswa si ou ka pwouve ak prèv ki peze plis ke domisil ou nan Etazini toujou la. Si domisil la pa etabli nan dat desizyon an, imigran an pa admisib epi yo dwe refize aplikasyon an — menm si ou gen anpil byen. Yon patwone konjwen PA KA repare yon domisil ki manke: petisyonè a dwe satisfè li anvan.",
    },
    sourceKey: "cfr213a",
    sourceLabel: {
      en: "8 CFR § 213a.2(c)(1)(ii); Form I-864 Instructions (domicile); U.S. Dept. of State I-864 FAQs",
      es: "8 CFR § 213a.2(c)(1)(ii); Instrucciones del Formulario I-864 (domicilio); Preguntas frecuentes I-864 del Depto. de Estado",
      ht: "8 CFR § 213a.2(c)(1)(ii); Enstriksyon Fòm I-864 (domisil); Kesyon yo poze souvan sou I-864 Depatman Deta a",
    },
  },
  {
    id: "joint-sponsor",
    question: {
      en: "What if I still fall short — can a joint sponsor help?",
      es: "¿Y si aún no alcanzo — puede ayudar un patrocinador conjunto?",
      ht: "E si mwen poko rive — èske yon patwone konjwen ka ede?",
    },
    answer: {
      en: "Yes. A joint sponsor files their OWN separate Form I-864 and must meet 125% for THEIR OWN household — their household plus the immigrant(s) they sponsor — entirely by themselves. The 100% active-duty military line does NOT extend to joint sponsors. You cannot combine your income with a joint sponsor's income, and two joint sponsors cannot combine with each other. A joint sponsor must be a U.S. citizen, U.S. national, or lawful permanent resident, at least 18 years old, and domiciled in the United States — and does not need to be a relative. The petitioner must still file their own I-864 even with no income. At most TWO joint sponsors per family unit, and one immigrant cannot have more than one joint sponsor: a second joint sponsor is used only to split a family (the first covers the principal and some relatives, the second covers the remaining accompanying relatives). A joint sponsor accepts joint and several liability, and may use their own household member's income via Form I-864A — but still cannot combine anything with the petitioner. Different from a joint sponsor: a household member CAN combine income and assets with yours by signing Form I-864A. A qualifying household member is 18+ and is (a) the sponsor's spouse, (b) a relative sharing the sponsor's principal residence, (c) a person claimed as a dependent on the sponsor's tax return — who may qualify even without living at the same residence — or (d) the intending immigrant in the limited situations described above.",
      es: "Sí. Un patrocinador conjunto presenta su PROPIO Formulario I-864 por separado y debe alcanzar el 125% para SU PROPIO hogar — su hogar más el(los) inmigrante(s) que patrocina — totalmente por sí solo. La línea del 100% para servicio activo militar NO se extiende a los patrocinadores conjuntos. No puede combinar su ingreso con el de un patrocinador conjunto, y dos patrocinadores conjuntos no pueden combinar entre sí. Un patrocinador conjunto debe ser ciudadano estadounidense, nacional de EE. UU. o residente permanente legal, tener al menos 18 años y estar domiciliado en los Estados Unidos — y no necesita ser familiar. El peticionario aún debe presentar su propio I-864 aunque no tenga ingresos. Como máximo DOS patrocinadores conjuntos por unidad familiar, y un inmigrante no puede tener más de un patrocinador conjunto: un segundo patrocinador conjunto solo se usa para dividir una familia (el primero cubre al principal y algunos familiares, el segundo cubre a los familiares acompañantes restantes). Un patrocinador conjunto acepta responsabilidad solidaria, y puede usar el ingreso de un miembro de su propio hogar mediante el Formulario I-864A — pero aún no puede combinar nada con el peticionario. Diferente al patrocinador conjunto: un miembro del hogar SÍ puede combinar ingresos y activos con los suyos firmando el Formulario I-864A. Un miembro del hogar calificado tiene 18 años o más y es (a) el cónyuge del patrocinador, (b) un familiar que comparte la residencia principal del patrocinador, (c) una persona reclamada como dependiente en la declaración de impuestos del patrocinador — que puede calificar aun sin vivir en la misma residencia — o (d) el inmigrante previsto en las situaciones limitadas descritas arriba.",
      ht: "Wi. Yon patwone konjwen depoze PWÒP Fòm I-864 li apa epi li dwe rive 125% pou PWÒP kay li — kay li plis imigran li patwone yo — pou kont li nèt. Liy 100% pou sèvis aktif militè a PA pwolonje pou patwone konjwen yo. Ou pa ka konbine revni ou ak revni yon patwone konjwen, epi de patwone konjwen pa ka konbine youn ak lòt. Yon patwone konjwen dwe yon sitwayen ameriken, yon nasyonal Etazini, oswa yon rezidan pèmanan legal, li dwe gen omwen 18 an, epi li dwe gen domisil li nan Etazini — epi li pa bezwen yon fanmi. Petisyonè a dwe depoze pwòp I-864 li menm si li pa gen revni. Omaksimòm DE patwone konjwen pou yon inite fanmi, epi yon imigran pa ka gen plis pase yon patwone konjwen: yo itilize yon dezyèm patwone konjwen sèlman pou separe yon fanmi (premye a kouvri moun prensipal la ak kèk fanmi, dezyèm nan kouvri rès fanmi k ap akonpaye yo). Yon patwone konjwen aksepte responsablite ansanm, epi li ka itilize revni yon manm pwòp kay li atravè Fòm I-864A — men li pa ka konbine anyen ak petisyonè a. Diferan ak patwone konjwen: yon manm kay KA konbine revni ak byen avèk ou lè li siyen Fòm I-864A. Yon manm kay ki kalifye gen 18 an oswa plis epi li se (a) mari patwone a, (b) yon fanmi ki rete nan menm rezidans prensipal ak patwone a, (c) yon moun yo te reklame kòm depandan nan deklarasyon taks patwone a — ki ka kalifye menm si li pa rete nan menm rezidans lan — oswa (d) imigran yo prevwa a nan sitiyasyon limite yo dekri anwo yo.",
    },
    sourceKey: "i864",
    sourceLabel: {
      en: "Form I-864 Instructions (joint sponsor; household member I-864A); 8 CFR § 213a.2",
      es: "Instrucciones del Formulario I-864 (patrocinador conjunto; miembro del hogar I-864A); 8 CFR § 213a.2",
      ht: "Enstriksyon Fòm I-864 (patwone konjwen; manm kay I-864A); 8 CFR § 213a.2",
    },
  },
  {
    id: "alaska-hawaii",
    question: {
      en: "I live in Alaska or Hawaii — are the numbers different?",
      es: "Vivo en Alaska o Hawái — ¿son diferentes los números?",
      ht: "Mwen rete Alaska oswa Hawaii — èske chif yo diferan?",
    },
    answer: {
      en: "Yes — Alaska and Hawaii have higher poverty guidelines, so the required income is higher. Use the region selector at the top of the calculator: for a household of 4, 125% is $41,250 in the contiguous U.S., $51,563 in Alaska, and $47,438 in Hawaii. The same 3× / 5× asset rules apply everywhere.",
      es: "Sí — Alaska y Hawái tienen pautas de pobreza más altas, así que el ingreso requerido es mayor. Use el selector de región en la parte superior de la calculadora: para un hogar de 4, el 125% es $41,250 en los EE. UU. contiguos, $51,563 en Alaska y $47,438 en Hawái. Las mismas reglas de activos 3× / 5× aplican en todas partes.",
      ht: "Wi — Alaska ak Hawaii gen direktiv povrete ki pi wo, kidonk revni yo mande a pi wo. Itilize selektè rejyon an ki anwo kalkilatè a: pou yon kay 4 moun, 125% se $41,250 nan Etazini kontigu, $51,563 nan Alaska, ak $47,438 nan Hawaii. Menm règ byen 3× / 5× yo aplike tout kote.",
    },
    sourceKey: "i864p",
    sourceLabel: {
      en: "2026 Form I-864P (effective Mar. 1, 2026) — Alaska / Hawaii tables",
      es: "Formulario I-864P de 2026 (vigente desde el 1 de mar. de 2026) — tablas de Alaska / Hawái",
      ht: "Fòm I-864P 2026 (an vigè depi 1 mas 2026) — tablo Alaska / Hawaii",
    },
  },
  {
    id: "tax-transcript",
    question: {
      en: "What tax and income proof do I attach?",
      es: "¿Qué prueba de impuestos e ingresos adjunto?",
      ht: "Ki prèv taks ak revni pou mwen mete?",
    },
    answer: {
      en: "Attach your most recent federal tax return or IRS Tax Return Transcript. The income figure USCIS uses is the Total Income line — Line 9 on the 2024 and 2025 Form 1040 (the line number can change year to year). If you are self-employed, your income is the Line 9 Total Income after Schedule C deductions — not your gross business receipts — and include every schedule you filed. If you send a photocopy of the return instead of a transcript, include every W-2, 1099, and schedule filed. If you had no legal duty to file, attach a written explanation with evidence and the statute or treaty supporting the exemption. USCIS also wants to see your income is continuing: recent pay stubs and an employer letter showing that are technically optional but practically essential when the return is close to the threshold or your circumstances changed — and you must still attach the most recent tax return or IRS transcript.",
      es: "Adjunte su declaración federal de impuestos más reciente o la Transcripción de la Declaración de Impuestos del IRS. La cifra de ingresos que usa USCIS es la línea de Ingreso Total — Línea 9 en el Formulario 1040 de 2024 y 2025 (el número de línea puede cambiar año a año). Si trabaja por cuenta propia, su ingreso es el Ingreso Total de la Línea 9 después de las deducciones del Anexo C — no sus ingresos brutos — e incluya cada anexo que presentó. Si envía una fotocopia de la declaración en lugar de una transcripción, incluya cada W-2, 1099 y anexo presentado. Si no tenía obligación legal de declarar, adjunte una explicación escrita con evidencia y la ley o tratado que apoya la exención. USCIS también quiere ver que su ingreso continúa: los talones de pago recientes y una carta del empleador que lo demuestren son técnicamente opcionales pero prácticamente esenciales cuando la declaración está cerca del umbral o sus circunstancias cambiaron — y aun así debe adjuntar la declaración de impuestos más reciente o la transcripción del IRS.",
      ht: "Mete dènye deklarasyon taks federal ou a oswa Transkripsyon Deklarasyon Taks IRS. Chif revni USCIS itilize a se liy Revni Total la — Liy 9 nan Fòm 1040 2024 ak 2025 yo (nimewo liy lan ka chanje ane pa ane). Si ou travay pou kont ou, revni ou se Revni Total Liy 9 la apre dediksyon Anèks C yo — pa resi brit biznis ou yo — epi mete chak anèks ou te depoze. Si ou voye yon fotokopi deklarasyon an olye yon transkripsyon, mete chak W-2, 1099, ak anèks ou te depoze. Si ou pa t gen okenn obligasyon legal pou deklare, mete yon eksplikasyon alekri ak prèv ak lwa oswa trete ki sipòte egzanpsyon an. USCIS vle wè tou revni ou ap kontinye: fich peye resan yo ak yon lèt anplwayè ki montre sa yo teknikman opsyonèl men pratikman esansyèl lè deklarasyon an pre papòt la oswa sikonstans ou yo chanje — epi ou dwe mete dènye deklarasyon taks ou a oswa transkripsyon IRS la kanmenm.",
    },
    sourceKey: "i864",
    sourceLabel: {
      en: "Form I-864 Instructions; U.S. Dept. of State — Financial Documents (travel.state.gov); IRS Form 1040, Line 9 (Total Income)",
      es: "Instrucciones del Formulario I-864; Depto. de Estado de EE. UU. — Documentos financieros (travel.state.gov); Formulario 1040 del IRS, Línea 9 (Ingreso Total)",
      ht: "Enstriksyon Fòm I-864; Depatman Deta Etazini — Dokiman Finansye (travel.state.gov); Fòm 1040 IRS, Liy 9 (Revni Total)",
    },
  },
];

// ---------------------------------------------------------------------------
// Gap sweep — what this page covers, and what is still OPEN. An item is
// listed OPEN when it could not be verified against an official USCIS /
// immigration source in Phase 0; it is NOT published as a rule.
// ---------------------------------------------------------------------------

export interface GapSweepItem {
  topic: LocalizedText;
  status: "covered" | "open";
  note: LocalizedText;
}

export const GAP_SWEEP: readonly GapSweepItem[] = [
  {
    topic: { en: "Joint sponsor (separate I-864)", es: "Patrocinador conjunto (I-864 por separado)", ht: "Patwone konjwen (I-864 apa)" },
    status: "covered",
    note: { en: "Covered — FAQ + calculator next step. U.S. citizen/national or LPR, 18+, U.S.-domiciled, need not be related; files their own I-864; meets 125% on their own household; incomes never combined; at most two per family, one immigrant cannot have more than one; 100% military line does not extend to joint sponsors; joint and several liability.", es: "Cubierto — preguntas frecuentes + siguiente paso de la calculadora. Ciudadano/nacional de EE. UU. o residente permanente, 18+, domiciliado en EE. UU., no necesita ser familiar; presenta su propio I-864; alcanza el 125% en su propio hogar; los ingresos nunca se combinan; como máximo dos por familia, un inmigrante no puede tener más de uno; la línea del 100% militar no se extiende a los patrocinadores conjuntos; responsabilidad solidaria.", ht: "Kouvri — kesyon yo poze souvan + pwochen etap kalkilatè a. Sitwayen/nasyonal Etazini oswa rezidan pèmanan, 18+, gen domisil nan Etazini, pa bezwen yon fanmi; li depoze pwòp I-864 li; li rive 125% pou pwòp kay li; revni yo pa janm konbine; omaksimòm de pou yon fanmi, yon imigran pa ka gen plis pase youn; liy 100% militè a pa pwolonje pou patwone konjwen yo; responsablite ansanm." },
  },
  {
    topic: { en: "Household member — Form I-864A", es: "Miembro del hogar — Formulario I-864A", ht: "Manm kay — Fòm I-864A" },
    status: "covered",
    note: { en: "Covered — FAQ + calculator next step. Member must be 18+ and be (a) the sponsor's spouse, (b) a relative sharing the sponsor's principal residence, (c) a person claimed as a dependent on the sponsor's tax return (who may qualify even without the same residence), or (d) the intending immigrant in the limited situations above. Separate I-864A per member; edition 08/24/26.", es: "Cubierto — preguntas frecuentes + siguiente paso de la calculadora. El miembro debe tener 18+ y ser (a) el cónyuge del patrocinador, (b) un familiar que comparte la residencia principal del patrocinador, (c) una persona reclamada como dependiente en la declaración del patrocinador (que puede calificar aun sin la misma residencia), o (d) el inmigrante previsto en las situaciones limitadas anteriores. Un I-864A por miembro; edición 08/24/26.", ht: "Kouvri — kesyon yo poze souvan + pwochen etap kalkilatè a. Manm nan dwe gen 18 an oswa plis epi li dwe (a) mari patwone a, (b) yon fanmi ki rete nan menm rezidans prensipal ak patwone a, (c) yon moun yo te reklame kòm depandan nan deklarasyon taks patwone a (ki ka kalifye menm si li pa rete nan menm rezidans lan), oswa (d) imigran yo prevwa a nan sitiyasyon limite ki anwo yo. Yon I-864A apa pou chak manm; edisyon 08/24/26." },
  },
  {
    topic: { en: "Active-duty military — 100% line", es: "Servicio activo militar — línea del 100%", ht: "Sèvis aktif militè — liy 100%" },
    status: "covered",
    note: { en: "Covered — income check toggle. 100% column applies only to the sponsor's spouse or child, not to a joint sponsor.", es: "Cubierto — interruptor de la verificación de ingresos. La columna del 100% aplica solo al cónyuge o hijo del patrocinador, no a un patrocinador conjunto.", ht: "Kouvri — bouton verifikasyon revni an. Kolòn 100% lan aplike sèlman pou mari oswa pitit patwone a, pa pou yon patwone konjwen." },
  },
  {
    topic: { en: "U.S. domicile requirement", es: "Requisito de domicilio en EE. UU.", ht: "Egzijans domisil nan Etazini" },
    status: "covered",
    note: { en: "Covered — FAQ. Sponsor abroad must establish U.S. domicile on or before the immigrant's admission, or prove it remains intact; without domicile the application must be denied even with ample assets. A joint sponsor CANNOT fix a missing domicile.", es: "Cubierto — preguntas frecuentes. El patrocinador en el extranjero debe establecer su domicilio en EE. UU. en la fecha de admisión del inmigrante o antes, o probar que sigue intacto; sin domicilio la solicitud debe ser denegada aun con amplios activos. Un patrocinador conjunto NO puede corregir la falta de domicilio.", ht: "Kouvri — kesyon yo poze souvan. Patwone aletranje a dwe etabli domisil li nan Etazini nan dat yo admèt imigran an oswa anvan, oswa pwouve li toujou la; san domisil yo dwe refize aplikasyon an menm si ou gen anpil byen. Yon patwone konjwen PA KA repare yon domisil ki manke." },
  },
  {
    topic: { en: "Beneficiary's own income + assets", es: "Ingresos y activos del propio beneficiario", ht: "Revni ak byen benefisyè a menm" },
    status: "covered",
    note: { en: "Covered — callout, calculator fields + Example 5. Same-source continuation rule for income; assets listed on the petitioner's I-864, no I-864A for assets alone.", es: "Cubierto — aviso, campos de la calculadora + Ejemplo 5. Regla de continuación de la misma fuente para ingresos; activos en el propio I-864 del peticionario, sin I-864A solo por activos.", ht: "Kouvri — avètisman, chan kalkilatè a + Egzanp 5. Règ kontinye menm sous pou revni; byen yo nan I-864 petisyonè a menm, pa bezwen I-864A sèlman pou byen yo." },
  },
  {
    topic: { en: "Sponsor's own income earned abroad", es: "Ingresos del propio patrocinador ganados en el extranjero", ht: "Revni patwone a menm te genyen aletranje" },
    status: "covered",
    note: { en: "Covered — FAQ / domicile. Foreign income counts only if the sponsor proves it will continue in the U.S. after returning; assets may cover the shortfall.", es: "Cubierto — preguntas frecuentes / domicilio. El ingreso extranjero cuenta solo si el patrocinador prueba que continuará en los EE. UU. después de regresar; los activos pueden cubrir el déficit.", ht: "Kouvri — kesyon yo poze souvan / domisil. Revni etranje konte sèlman si patwone a pwouve li pral kontinye nan Etazini apre li retounen; byen yo ka kouvri diferans lan." },
  },
  {
    topic: { en: "Form I-765 standalone checklist", es: "Lista de verificación independiente del Formulario I-765", ht: "Lis verifikasyon Fòm I-765 pou kont li" },
    status: "open",
    note: { en: "OPEN — listed as pending on the checklists page. No standalone I-765 checklist template exists in this codebase (I-765 appears only inside the I-485 and I-821 checklists), so none was invented.", es: "PENDIENTE — se lista como pendiente en la página de listas. No existe una plantilla de lista independiente del I-765 en este código (el I-765 solo aparece dentro de las listas de I-485 e I-821), así que no se inventó ninguna.", ht: "LOUVRI — li nan lis kòm an atant nan paj lis yo. Okenn modèl lis verifikasyon Fòm I-765 pou kont li pa egziste nan kòd sa a (I-765 parèt sèlman nan lis I-485 ak I-821 yo), kidonk yo pa t envante okenn." },
  },
];

// ---------------------------------------------------------------------------
// Checklist packet — trilingual checklists as printable pages.
// EN titles come verbatim from the platform's existing templates
// (src/lib/formChecklists.ts — getTemplate); this file carries ONLY
// the ES/HT translations, keyed by checklist item id, so the English
// can never drift from the template. No checklist item is invented.
// The beneficiary checklist is new here: every item traces to a
// verified rule in this file (income / assets / translations).
// ---------------------------------------------------------------------------

/** ES/HT translations for existing template checklist items, by item id. */
export const CHECKLIST_ITEM_TRANSLATIONS: Record<string, { es: string; ht: string }> = {
  // I-130 + NVC (i130-nvc)
  "i130-pet-passport": { es: "Pasaporte / identificación del peticionario", ht: "Paspò / idantite petisyonè a" },
  "i130-ben-passport": { es: "Pasaporte / identificación del beneficiario", ht: "Paspò / idantite benefisyè a" },
  "i130-relationship": { es: "Prueba de parentesco (acta de nacimiento / matrimonio)", ht: "Prèv fanmi (ak de nesans / maryaj)" },
  "i130-history-5y": { es: "Historial de 5 años de direcciones y trabajo (peticionario + beneficiario)", ht: "Istorik 5 an adrès ak travay (petisyonè + benefisyè)" },
  "i130-photos": { es: "Fotos de pasaporte (2x2)", ht: "Foto paspò (2x2)" },
  "i130-i130a": { es: "Formulario I-130A — Información suplementaria para cónyuge beneficiario (incluido con el I-130 sin costo adicional)", ht: "Fòm I-130A — Enfòmasyon siplemantè pou mari benefisyè (li enkli ak I-130 san okenn frè anplis)" },
  "i130-nvc-numbers": { es: "Número de caso NVC + ID de factura (CEAC)", ht: "Nimewo ka NVC + ID fakti (CEAC)" },
  "i130-ds260": { es: "Página de confirmación DS-260", ht: "Paj konfimasyon DS-260" },
  "i130-i864": { es: "I-864 + transcripciones del IRS (peticionario)", ht: "I-864 + transkripsyon IRS (petisyonè)" },
  "i130-joint-sponsor": { es: "I-864 del patrocinador conjunto + I-864A (solo si está por debajo del 125% de las pautas de pobreza)", ht: "I-864 patwone konjwen + I-864A (sèlman si ou anba 125% direktiv povrete yo)" },
  "i130-ceac-civil": { es: "Documentos civiles subidos a CEAC (actas de nacimiento / matrimonio)", ht: "Dokiman sivil yo mete nan CEAC (ak de nesans / maryaj)" },
  "i130-police": { es: "Certificado(s) de antecedentes policiales", ht: "Sètifika lapolis" },
  "i130-interview": { es: "Preparación para entrevista en embajada + examen médico", ht: "Preparasyon pou entèvyou nan anbasad + egzamen medikal" },
  // N-400 (n400)
  "n400-greencard": { es: "Tarjeta de residencia (frente y reverso)", ht: "Kat rezidans (devan ak dèyè)" },
  "n400-history-5y": { es: "Historial de 5 años de direcciones, trabajo y viajes", ht: "Istorik 5 an adrès, travay ak vwayaj" },
  "n400-taxes": { es: "Declaraciones de impuestos", ht: "Deklarasyon taks" },
  "n400-marriage": { es: "Certificados de matrimonio / divorcio si aplican", ht: "Sètifika maryaj / divòs si yo aplike" },
  "n400-disclosure": { es: "Revelar arrestos, citaciones o deportaciones (si aplican)", ht: "Di si ou te arete, yo te ba ou sitasyon, oswa yo te depòte ou (si sa aplike)" },
  "n400-photos": { es: "Fotos de pasaporte (2x2)", ht: "Foto paspò (2x2)" },
  // I-90 (i90)
  "i90-greencard": { es: "Tarjeta de residencia actual (frente y reverso) o prueba de estatus de residente permanente", ht: "Kat rezidans aktyèl la (devan ak dèyè) oswa prèv ou se rezidan pèmanan" },
  "i90-id": { es: "Pasaporte / identificación emitida por el gobierno", ht: "Paspò / idantite gouvènman an bay" },
  "i90-reason": { es: "Motivo del reemplazo (perdida / robada / vencida / dañada)", ht: "Rezon pou ranplase li (li pèdi / yo vòlè li / li ekspire / li domaje)" },
  "i90-photos": { es: "Fotos de pasaporte (2x2)", ht: "Foto paspò (2x2)" },
  "i90-police": { es: "Reporte policial (si la tarjeta fue robada)", ht: "Rapò lapolis (si yo te vòlè kat la)" },
  // I-485 (i485)
  "i485-i130-receipt": { es: "Recibo / aprobación del I-130 (si se presenta junto, aplica la lista del I-130)", ht: "Resi / apwobasyon I-130 (si w ap depoze ansanm, lis I-130 la aplike)" },
  "i485-birth": { es: "Acta de nacimiento + traducción certificada si es extranjera", ht: "Ak de nesans + tradiksyon sètifye si li etranje" },
  "i485-passport": { es: "Página biográfica del pasaporte + fotos (2x2)", ht: "Paj biografik paspò + foto (2x2)" },
  "i485-history-5y": { es: "Historial de 5 años de direcciones, trabajo y viajes", ht: "Istorik 5 an adrès, travay ak vwayaj" },
  "i485-i693": { es: "Examen médico I-693 sellado (del médico)", ht: "Egzamen medikal I-693 sele (nan men doktè a)" },
  "i485-i864": { es: "I-864 Declaración de apoyo + declaraciones de impuestos del patrocinador", ht: "I-864 Deklarasyon sipò + deklarasyon taks patwone a" },
  "i485-employment": { es: "Historial de empleo / impuestos", ht: "Istorik travay / taks" },
  "i485-i765": { es: "Categoría de elegibilidad I-765 + EAD anterior (si renueva)", ht: "Kategori elijibilite I-765 + ansyen EAD (si w ap renouvle)" },
  "i485-i131": { es: "Propósito de viaje I-131 + fechas de viaje", ht: "Rezon vwayaj I-131 + dat vwayaj yo" },
  // I-131 (i131)
  "i131-passport": { es: "Página biográfica del pasaporte", ht: "Paj biografik paspò" },
  "i131-greencard-receipt": { es: "Tarjeta de residencia / aviso de recibo (frente y reverso)", ht: "Kat rezidans / avi resi (devan ak dèyè)" },
  "i131-trip-purpose": { es: "Propósito del viaje + fechas (fecha de salida, duración, países, propósito)", ht: "Rezon vwayaj la + dat yo (dat depa, dire, peyi, rezon)" },
  "i131-photos": { es: "Fotos de pasaporte (2x2)", ht: "Foto paspò (2x2)" },
  "i131-prior-travel-document": { es: "Documento de viaje anterior (si vuelve a solicitar)", ht: "Ansyen dokiman vwayaj (si w ap mande ankò)" },
  "i131-emergency-proof": { es: "Prueba de emergencia (solo Permiso Anticipado de Emergencia)", ht: "Prèv ijans (sèlman pou Pèmisyon Davans pou Ijans)" },
};

export interface PacketChecklistEntry {
  /** Template id in src/lib/formChecklists.ts, or "beneficiary". */
  templateId: string;
  formCode: string;
  title: LocalizedText;
  ready: boolean;
}

export const CHECKLIST_PACKET: readonly PacketChecklistEntry[] = [
  { templateId: "i130-nvc", formCode: "I-130", title: { en: "I-130 — Petition for Alien Relative (+ NVC consular)", es: "I-130 — Petición para familiar extranjero (+ NVC consular)", ht: "I-130 — Petisyon pou fanmi etranje (+ NVC konsila)" }, ready: true },
  { templateId: "n400", formCode: "N-400", title: { en: "N-400 — Citizenship", es: "N-400 — Ciudadanía", ht: "N-400 — Sitwayènte" }, ready: true },
  { templateId: "i90", formCode: "I-90", title: { en: "I-90 — Green Card renewal / replacement", es: "I-90 — Renovación / reemplazo de tarjeta de residencia", ht: "I-90 — Renouvèlman / ranplasman kat rezidans" }, ready: true },
  { templateId: "i485", formCode: "I-485", title: { en: "I-485 — Adjustment of Status", es: "I-485 — Ajuste de estatus", ht: "I-485 — Ajisteman estati" }, ready: true },
  { templateId: "i131", formCode: "I-131", title: { en: "I-131 — Travel Document / Advance Parole", es: "I-131 — Documento de viaje / Permiso anticipado", ht: "I-131 — Dokiman vwayaj / Pèmisyon davans" }, ready: true },
  { templateId: "beneficiary", formCode: "I-864", title: { en: "Beneficiary checklist — your own income & assets for the I-864", es: "Lista del beneficiario — sus propios ingresos y activos para el I-864", ht: "Lis benefisyè a — pwòp revni ak byen ou pou I-864 la" }, ready: true },
  { templateId: "i765", formCode: "I-765", title: { en: "I-765 — Employment Authorization (standalone checklist)", es: "I-765 — Autorización de empleo (lista independiente)", ht: "I-765 — Otorizasyon travay (lis pou kont li)" }, ready: false },
];

/** The beneficiary checklist — items trace to the verified rules in
 *  this file (BENEFICIARY_CALLOUT + HOME_COUNTRY_CALLOUT). */
export const BENEFICIARY_CHECKLIST: readonly { title: LocalizedText; note: LocalizedText | null }[] = [
  {
    title: { en: "Pay stubs from your current lawful U.S. job (most recent months)", es: "Talones de pago de su trabajo legal actual en EE. UU. (meses más recientes)", ht: "Fich peye nan travay legal ou ye kounye a nan Etazini (dènye mwa yo)" },
    note: { en: "Only if your income is being counted — and only from lawful work.", es: "Solo si se cuenta su ingreso — y solo de trabajo legal.", ht: "Sèlman si y ap konte revni ou — epi sèlman nan travay legal." },
  },
  {
    title: { en: "Employer letter — same employer, job title, salary, and that the job will continue after the green card", es: "Carta del empleador — mismo empleador, título, salario, y que el trabajo continuará después de la tarjeta de residencia", ht: "Lèt anplwayè — menm anplwayè a, tit travay la, salè a, epi travay la ap kontinye apre kat rezidans lan" },
    note: { en: "The “same source” proof — the job must continue from the same source after permanent residence.", es: "La prueba de la “misma fuente” — el trabajo debe continuar de la misma fuente después de la residencia permanente.", ht: "Prèv “menm sous” la — travay la dwe kontinye soti nan menm sous la apre rezidans pèmanan an." },
  },
  {
    title: { en: "Proof you are the sponsor's spouse OR live at the sponsor's principal residence", es: "Prueba de que es cónyuge del patrocinador O vive en la residencia principal del patrocinador", ht: "Prèv ou se mari patwone a OSWA ou rete nan rezidans prensipal patwone a" },
    note: { en: "Marriage certificate, or lease / bills showing the shared address.", es: "Acta de matrimonio, o contrato de alquiler / facturas con la dirección compartida.", ht: "Ak maryaj, oswa kontra lwaye / bòdwo ki montre adrès nou pataje a." },
  },
  {
    title: { en: "Your bank statements — 12 months, showing the money is yours", es: "Sus estados bancarios — 12 meses, que muestren que el dinero es suyo", ht: "Deklarasyon labank ou yo — 12 mwa, ki montre lajan an se ou" },
    note: null,
  },
  {
    title: { en: "Your asset ownership proof — deeds, titles, brokerage or plan statements", es: "Prueba de propiedad de sus activos — escrituras, títulos, estados de corretaje o del plan", ht: "Prèv ou posede byen ou yo — tit pwopriyete, tit machin, deklarasyon koutay oswa plan" },
    note: null,
  },
  {
    title: { en: "Your foreign-asset transfer proof — bank letter or central-bank rules showing the money can legally reach the U.S. within 12 months", es: "Prueba de transferencia de sus activos extranjeros — carta del banco o reglas del banco central que muestren que el dinero puede llegar legalmente a los EE. UU. dentro de 12 meses", ht: "Prèv transfè byen etranje ou yo — lèt labank oswa règ bank santral ki montre lajan an ka rive legalman nan Etazini nan 12 mwa" },
    note: { en: "Only if you have assets outside the U.S.", es: "Solo si tiene activos fuera de los EE. UU.", ht: "Sèlman si ou gen byen andeyò Etazini." },
  },
  {
    title: { en: "Certified English translations for every foreign-language document", es: "Traducciones certificadas al inglés para cada documento en otro idioma", ht: "Tradiksyon anglè sètifye pou chak dokiman nan yon lòt lang" },
    note: { en: "Complete, word-for-word, with the translator's signed certification (8 CFR § 103.2(b)(3)).", es: "Completas, palabra por palabra, con la certificación firmada del traductor (8 CFR § 103.2(b)(3)).", ht: "Konplè, mo pou mo, ak sètifikasyon tradiktè a siyen (8 CFR § 103.2(b)(3))." },
  },
  {
    title: { en: "Form I-864A — only if your INCOME is used AND you have accompanying dependents", es: "Formulario I-864A — solo si se usa su INGRESO Y tiene dependientes acompañantes", ht: "Fòm I-864A — sèlman si y ap itilize REVNI ou EPI ou gen depandan k ap akonpaye" },
    note: { en: "Assets alone never need an I-864A.", es: "Solo los activos nunca necesitan un I-864A.", ht: "Byen pou kont yo pa janm bezwen I-864A." },
  },
];

// ---------------------------------------------------------------------------
// The client journey (Dec 11, 2026 restructure) — Step 0 exemption
// door, the four gap doors, the joint-sponsor door, and the personal
// document list the page hands back at the end. Every rule below is
// a restatement of content already locked in this file (the I-864W
// FAQ answer, BENEFICIARY_CALLOUT, the joint-sponsor FAQ answer, the
// domicile FAQ answer, ASSET_PROOF_CHECKLIST, OFFICER_PACKET_ORDER);
// no new legal claim is introduced here.
// ---------------------------------------------------------------------------

/** Named doors the qualifier does NOT decide: the categories are
 *  named, no rule is stated for them beyond what the site already
 *  teaches (Cuban Adjustment usually needs no I-864 — bundle page),
 *  and the visitor is routed to the free 15-minute call / an
 *  attorney or DOJ-accredited nonprofit. */
export const EXEMPTION_NAMED_DOORS: LocalizedText = {
  en: "Special Immigrant Juvenile (SIJS) cases, Cuban Adjustment cases, and refugees and asylees adjusting status do not use the sponsor math on this page. Cuban Adjustment usually does not need a Form I-864 at all. We do not guess at these rules here: if one of these may be your case, ask us on the free 15-minute call, or ask an attorney or DOJ-accredited nonprofit, before you file anything.",
  es: "Los casos de Inmigrante Juvenil Especial (SIJS), los casos de Ajuste Cubano, y los refugiados y asilados que ajustan su estatus no usan el cálculo de patrocinador de esta página. El Ajuste Cubano por lo general no necesita un Formulario I-864. No adivinamos estas reglas aquí: si uno de estos puede ser su caso, pregúntenos en la llamada gratuita de 15 minutos, o pregunte a un abogado o a una organización sin fines de lucro acreditada por el DOJ, antes de presentar nada.",
  ht: "Ka Imigran Jivenil Espesyal (SIJS), ka Ajisteman Kiben, ak refijye ak moun ki jwenn azil k ap ajiste estati yo pa itilize kalkil patwone ki nan paj sa a. Ajisteman Kiben anjeneral pa bezwen yon Fòm I-864 ditou. Nou pa devine règ sa yo isit la: si youn nan sa yo ka ka ou, mande nou nan apèl gratis 15 minit la, oswa mande yon avoka oswa yon òganizasyon san bi likratif DOJ akredite, anvan ou depoze anyen.",
};

export type GapDoorDocSource =
  | "assetProof"
  | "beneficiaryAssets"
  | "beneficiaryIncome"
  | "householdMember";

export interface GapDoor {
  id: "sponsorAssets" | "beneficiaryAssets" | "beneficiaryIncome" | "householdMember";
  title: LocalizedText;
  /** Who this door fits, in one line. */
  fits: LocalizedText;
  /** The rule, in one plain passage, traced to locked content. */
  rule: LocalizedText;
  /** Where the component finds this door's document list. */
  docSource: GapDoorDocSource;
}

export const GAP_DOORS: readonly GapDoor[] = [
  {
    id: "sponsorAssets",
    title: {
      en: "Door 1 — The sponsor's own assets",
      es: "Puerta 1 — Los activos del propio patrocinador",
      ht: "Pòt 1 — Byen patwone a li menm",
    },
    fits: {
      en: "The sponsor owns things that can turn into cash — savings, investments, property, a second vehicle.",
      es: "El patrocinador posee cosas que pueden convertirse en efectivo — ahorros, inversiones, propiedades, un segundo vehículo.",
      ht: "Patwone a posede bagay ki ka tounen lajan kach — epay, envestisman, pwopriyete, yon dezyèm machin.",
    },
    rule: {
      en: "Your assets must be worth 3× the shortfall (spouse or child 18+ of a U.S. citizen) or 5× the shortfall (most other cases). Count net value only — what it is worth minus what you owe on it — and only assets that can become cash within 12 months. The home you live in is hard to count — it cannot be sold quickly without losing your home — so do not count on it.",
      es: "Sus activos deben valer 3× el déficit (cónyuge o hijo de 18 años o más de un ciudadano estadounidense) o 5× el déficit (la mayoría de los otros casos). Cuente solo el valor neto — lo que vale menos lo que debe por él — y solo los activos que pueden convertirse en efectivo dentro de 12 meses. La casa donde vive es difícil de contar — no puede venderse rápidamente sin perder su hogar — así que no cuente con ella.",
      ht: "Byen ou yo dwe vo 3× diferans lan (mari oswa pitit 18 an oswa plis yon sitwayen ameriken) oswa 5× diferans lan (pifò lòt ka). Konte sèlman valè nèt — sa li vo mwens sa ou dwe sou li — epi sèlman byen ki ka tounen lajan kach nan 12 mwa. Kay ou rete a difisil pou konte — ou pa ka vann li rapidman san ou pa pèdi kay ou — kidonk pa konte sou li.",
    },
    docSource: "assetProof",
  },
  {
    id: "beneficiaryAssets",
    title: {
      en: "Door 2 — The beneficiary's own assets",
      es: "Puerta 2 — Los activos del propio beneficiario",
      ht: "Pòt 2 — Byen benefisyè a li menm",
    },
    fits: {
      en: "The person you are sponsoring owns assets — in the U.S. or in their home country.",
      es: "La persona que patrocina posee activos — en los EE. UU. o en su país de origen.",
      ht: "Moun w ap patwone a posede byen — nan Etazini oswa nan peyi orijin li.",
    },
    rule: {
      en: "Their assets are listed on your Form I-864, Part 7, Items 6–10, under the same rules as yours: net value, cash within 12 months, the same 3× / 5× multiplier. No Form I-864A is needed for their assets alone — even if they have accompanying dependents.",
      es: "Sus activos se listan en su Formulario I-864, Parte 7, Puntos 6–10, bajo las mismas reglas que los suyos: valor neto, efectivo dentro de 12 meses, el mismo multiplicador 3× / 5×. No se necesita el Formulario I-864A solo por sus activos — ni siquiera si tienen dependientes acompañantes.",
      ht: "Byen yo nan Fòm I-864 ou a, Pati 7, Atik 6–10, anba menm règ ak byen ou yo: valè nèt, lajan kach nan 12 mwa, menm miltiplikatè 3× / 5× la. Pa bezwen Fòm I-864A sèlman pou byen yo — menm si yo gen depandan k ap akonpaye.",
    },
    docSource: "beneficiaryAssets",
  },
  {
    id: "beneficiaryIncome",
    title: {
      en: "Door 3 — The beneficiary's income that continues",
      es: "Puerta 3 — El ingreso del beneficiario que continúa",
      ht: "Pòt 3 — Revni benefisyè a ki kontinye",
    },
    fits: {
      en: "The person you are sponsoring already works lawfully in the U.S. — and will keep that same job after the green card.",
      es: "La persona que patrocina ya trabaja legalmente en los EE. UU. — y mantendrá ese mismo trabajo después de la tarjeta de residencia.",
      ht: "Moun w ap patwone a deja travay legalman nan Etazini — epi li pral kenbe menm travay sa a apre kat rezidans lan.",
    },
    rule: {
      en: "This is a narrow lane: their income counts only if they are your spouse OR live at your same principal residence, the income is from a lawful U.S. source, and it will continue from that same source. A job that has not started yet never counts. If their income is used AND they have accompanying dependents, they sign Form I-864A for the income part. The checker in Step 1 asks the four questions that decide this door.",
      es: "Es un camino estrecho: su ingreso cuenta solo si es su cónyuge O vive en su misma residencia principal, el ingreso proviene de una fuente legal en los EE. UU., y continuará de esa misma fuente. Un trabajo que aún no ha comenzado nunca cuenta. Si se usa su ingreso Y tiene dependientes acompañantes, firma el Formulario I-864A por la parte del ingreso. La verificación del Paso 1 hace las cuatro preguntas que deciden esta puerta.",
      ht: "Se yon chemen ki etwat: revni li konte sèlman si li se mari ou OSWA li rete nan menm rezidans prensipal avè ou, revni a soti nan yon sous legal nan Etazini, epi li pral kontinye soti nan menm sous sa a. Yon travay ki poko kòmanse pa janm konte. Si y ap itilize revni li EPI li gen depandan k ap akonpaye, li siyen Fòm I-864A pou pati revni a. Verifikasyon nan Etap 1 poze kat kesyon ki deside pòt sa a.",
    },
    docSource: "beneficiaryIncome",
  },
  {
    id: "householdMember",
    title: {
      en: "Door 4 — A household member signs Form I-864A",
      es: "Puerta 4 — Un miembro del hogar firma el Formulario I-864A",
      ht: "Pòt 4 — Yon manm kay siyen Fòm I-864A",
    },
    fits: {
      en: "Someone in your household, 18 or older, is willing to sign: your spouse, a relative who shares your principal residence, or a person claimed as a dependent on your tax return.",
      es: "Alguien en su hogar, de 18 años o más, está dispuesto a firmar: su cónyuge, un familiar que comparte su residencia principal, o una persona reclamada como dependiente en su declaración de impuestos.",
      ht: "Yon moun nan kay ou, 18 an oswa plis, dakò siyen: mari ou, yon fanmi ki rete nan menm rezidans prensipal avè ou, oswa yon moun ou reklame kòm depandan nan deklarasyon taks ou.",
    },
    rule: {
      en: "Unlike a joint sponsor, a household member CAN combine their income and assets with yours — they sign Form I-864A (edition 08/24/26), one for each household member who combines.",
      es: "A diferencia de un patrocinador conjunto, un miembro del hogar SÍ puede combinar sus ingresos y activos con los suyos — firma el Formulario I-864A (edición 08/24/26), uno por cada miembro del hogar que combina.",
      ht: "Diferan ak yon patwone konjwen, yon manm kay KA konbine revni ak byen li avèk ou — li siyen Fòm I-864A (edisyon 08/24/26), youn pou chak manm kay ki konbine.",
    },
    docSource: "householdMember",
  },
];

/** Door 4's own document lines (the I-864A itself — edition locked
 *  in DEC_2026_UPDATES — plus how the member's asset proof joins
 *  the personal list). */
export const HOUSEHOLD_MEMBER_DOCS: readonly LocalizedText[] = [
  {
    en: "Signed Form I-864A (edition 08/24/26) — one for each household member who combines income or assets.",
    es: "Formulario I-864A firmado (edición 08/24/26) — uno por cada miembro del hogar que combina ingresos o activos.",
    ht: "Fòm I-864A siyen (edisyon 08/24/26) — youn pou chak manm kay ki konbine revni oswa byen.",
  },
  {
    en: "In the calculator below, add the household member's assets with owner “household member” — each one's proof joins your document list at the end of this page.",
    es: "En la calculadora de abajo, agregue los activos del miembro del hogar con propietario “miembro del hogar” — la prueba de cada uno se une a su lista de documentos al final de esta página.",
    ht: "Nan kalkilatè anba a, ajoute byen manm kay la ak pwopriyetè “manm kay” — prèv chak youn antre nan lis dokiman ou nan fen paj sa a.",
  },
];

/** Verbatim closing sentence of the locked domicile FAQ answer —
 *  a joint sponsor cannot repair a petitioner's missing domicile. */
export const JOINT_DOMICILE_LINE: LocalizedText = {
  en: "A joint sponsor CANNOT fix a missing domicile: the petitioner must meet it first.",
  es: "Un patrocinador conjunto NO puede corregir la falta de domicilio: el peticionario debe cumplirlo primero.",
  ht: "Yon patwone konjwen PA KA repare yon domisil ki manke: petisyonè a dwe satisfè li anvan.",
};

/** Transfer proof for foreign assets — restates HOME_COUNTRY_CALLOUT
 *  rule 2 and the realEstateForeign proof row. */
export const FOREIGN_TRANSFER_DOC_LINE: LocalizedText = {
  en: "Proof the money can legally reach the U.S. within 12 months — a bank letter or the central-bank rules, showing any yearly limit on money leaving your country.",
  es: "Prueba de que el dinero puede llegar legalmente a los EE. UU. dentro de 12 meses — una carta del banco o las reglas del banco central, que muestren cualquier límite anual al dinero que sale de su país.",
  ht: "Prèv lajan an ka rive legalman nan Etazini nan 12 mwa — yon lèt labank oswa règ bank santral la, ki montre nenpòt limit chak ane sou lajan k ap kite peyi ou.",
};

// ---------------------------------------------------------------------------
// Your document list — assembled in the browser from what the
// visitor actually used: the base packet (OFFICER_PACKET_ORDER, in
// packet order, minus its asset-evidence pointer line and its
// translations line — both are replaced by the assembled items
// themselves), one proof row per confirmed asset (owner-aware), the
// beneficiary-income proof when that door is open, foreign transfer
// proof + the certified-translation row when anything is foreign.
// Nothing is stored: this runs on the same in-browser state as the
// rest of the qualifier.
// ---------------------------------------------------------------------------

export type PersonalDocItem =
  | { kind: "line"; text: LocalizedText }
  | { kind: "asset"; type: AssetTypeId; owner: AssetOwner; docs: LocalizedText };

export interface PersonalDocList {
  items: PersonalDocItem[];
  /** How many confirmed-asset proof rows the list carries. */
  assetCount: number;
  /** True when a Form I-864A appears anywhere in this visitor's case. */
  uses864A: boolean;
}

export function buildPersonalDocList(args: {
  entries: readonly AssetEntry[];
  foreignAccounts: boolean | null;
  beneficiaryIncomeCounts: boolean;
  beneficiaryIncome: number;
  /** Dec 17, 2026: the visitor used the home-equity bucket — its
   *  proof line joins the list. Absent/false = the list is exactly
   *  what it was before the bucket existed. */
  includeHomeProof?: boolean;
}): PersonalDocList {
  // OFFICER_PACKET_ORDER indices: 0 I-864 (+I-864A), 1 tax return,
  // 2 W-2s/1099s, 3 pay stubs, 4 employment letter, 5 asset-evidence
  // pointer, 6 translations, 7 cover letter. The assembled list
  // opens with 0–1, carries the visitor's own items, then closes
  // with 2–4 and the cover letter (7).
  const items: PersonalDocItem[] = [
    { kind: "line", text: OFFICER_PACKET_ORDER[0] },
    { kind: "line", text: OFFICER_PACKET_ORDER[1] },
  ];

  const seen = new Set<string>();
  let assetCount = 0;
  for (const entry of args.entries) {
    const key = `${entry.type}:${entry.owner}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const row = ASSET_PROOF_CHECKLIST.find((r) => r.asset === entry.type);
    if (!row) continue;
    assetCount += 1;
    items.push({ kind: "asset", type: entry.type, owner: entry.owner, docs: row.docs });
  }

  if (args.includeHomeProof === true) {
    items.push({ kind: "line", text: HOME_PROOF_DOCS });
  }

  const benIncomeUsed = args.beneficiaryIncomeCounts && args.beneficiaryIncome > 0;
  if (benIncomeUsed) {
    // Beneficiary-income proof: pay stubs, employer letter, the
    // spouse / same-residence proof, and the conditional I-864A
    // line — BENEFICIARY_CHECKLIST items 1–3 and 8.
    for (const idx of [0, 1, 2, 7]) {
      items.push({ kind: "line", text: BENEFICIARY_CHECKLIST[idx].title });
    }
  }

  const anyForeignAsset = args.entries.some((e) => e.isForeign);
  if (anyForeignAsset) items.push({ kind: "line", text: FOREIGN_TRANSFER_DOC_LINE });
  if (anyForeignAsset || args.foreignAccounts === true) {
    items.push({ kind: "line", text: PROOF_TRANSLATION_ROW });
  }

  for (const idx of [2, 3, 4, 7]) {
    items.push({ kind: "line", text: OFFICER_PACKET_ORDER[idx] });
  }

  return {
    items,
    assetCount,
    uses864A:
      benIncomeUsed || args.entries.some((e) => e.owner === "householdMember"),
  };
}

// ---------------------------------------------------------------------------
// UI strings for the qualifier page (EN/ES/HT). Numbers are never part
// of these strings — computed figures are formatted identically in
// every language.
// ---------------------------------------------------------------------------

export type QualifierStringKey =
  | "pageKicker"
  | "pageTitle"
  | "pageIntro"
  | "privacyNote"
  | "notLegalAdvice"
  | "langComing"
  | "secIncome"
  | "householdSizeLabel"
  | "householdSizeHelp"
  | "householdSizeCount"
  | "regionLabel"
  | "regionContiguous"
  | "regionAlaska"
  | "regionHawaii"
  | "militaryLabel"
  | "incomeLabel"
  | "beneficiaryIncomeLabel"
  | "beneficiaryIncomeHelp"
  | "beneficiaryIsSpouse"
  | "beneficiarySameResidence"
  | "beneficiaryLawful"
  | "beneficiaryWillContinue"
  | "beneficiaryIncomeNotCounted"
  | "relationshipLabel"
  | "checkButton"
  | "requiredLabel"
  | "shortfallLabel"
  | "noShortfall"
  | "incomeMeets"
  | "incomeBelow"
  | "assetsNeededLabel"
  | "secWaiver"
  | "waiverIntro"
  | "waiverBenefitQ"
  | "waiverHardshipQ"
  | "waiverThreshold"
  | "waiverMay"
  | "waiverNo"
  | "waiverCannotTell"
  | "waiverScopeTitle"
  | "waiverReducedFee"
  | "secQuestionnaire"
  | "questionnaireIntro"
  | "yesButton"
  | "noButton"
  | "questionnaireDone"
  | "questionnaireSkip"
  | "foreignAccountsTitle"
  | "secCalculator"
  | "calcIntro"
  | "grossLabel"
  | "debtLabel"
  | "netLabel"
  | "retirementPenaltyLabel"
  | "retirementUseEstimate"
  | "ownerLabel"
  | "ownerSponsor"
  | "ownerBeneficiary"
  | "ownerHouseholdMember"
  | "foreignLabel"
  | "foreignTransferableQ"
  | "foreignCapLabel"
  | "foreignNotCounted"
  | "foreignCapNote"
  | "totalCountable"
  | "gapClosed"
  | "stillShort"
  | "nextStepJoint"
  | "nextStep864A"
  | "neverCountedTitle"
  | "secHomeCountry"
  | "secBeneficiary"
  | "secExamples"
  | "examplesIntro"
  | "exampleLabel"
  | "secProof"
  | "proofIntro"
  | "secOfficer"
  | "officerPacketTitle"
  | "officerCoverTitle"
  | "secUpdates"
  | "secFaq"
  | "faqIntro"
  | "secGap"
  | "gapCovered"
  | "gapOpen"
  | "ctaTitle"
  | "ctaBody"
  | "ctaIntakeButton"
  | "ctaCallButton"
  | "ctaChecklistsButton"
  | "sourcesTitle"
  | "stickyWhatsapp"
  | "stickyText"
  | "printButton"
  | "secExemption"
  | "exemptionIntro"
  | "exemptionNamedTitle"
  | "crossCuban"
  | "secGapDoors"
  | "gapDoorsIntro"
  | "doorFitsLabel"
  | "doorRuleLabel"
  | "doorDocsLabel"
  | "secJoint"
  | "jointIntro"
  | "secYourList"
  | "yourListIntro"
  | "yourListEmpty"
  | "yourListBaseTitle"
  | "yourListAssetsTitle"
  | "yourListMoreLabel"
  | "yourListGateNote"
  | "sponsorHandlingTitle"
  | "sponsorHandlingBody"
  | "crossTitle"
  | "crossForm"
  | "crossFamily"
  | "crossConsular"
  | "crossMoney"
  // Deep teaching flow (Dec 17, 2026): domicile step, household
  // count walk-through, household-member step, verdict worksheet.
  | "secDomicile"
  | "domicileIntro"
  | "domicileUs"
  | "domicileReestablish"
  | "domicileNoPlan"
  | "domicileChecklistTitle"
  | "domicileBlocker"
  | "secCount"
  | "countIntro"
  | "countYou"
  | "countSpouseQ"
  | "countChildrenQ"
  | "countTaxDepsQ"
  | "countPriorQ"
  | "countBeneficiary"
  | "countDerivativesQ"
  | "countRunningLabel"
  | "countLineLabel"
  | "trapPrior"
  | "trapBeneficiaryForeign"
  | "secMember"
  | "memberIntro"
  | "memberCategoryLabel"
  | "memberCatSpouse"
  | "memberCatRelative"
  | "memberCatDependent"
  | "memberIncomeLabel"
  | "memberAdd"
  | "memberRemove"
  | "memberEmpty"
  | "memberCountedNote"
  | "memberAddsLabel"
  | "memberRaisesLabel"
  | "memberLineMovesLabel"
  | "secHomeBucket"
  | "calcHomeNote"
  | "secVerdict"
  | "wsSponsorIncome"
  | "wsMemberIncome"
  | "wsBeneficiaryCounted"
  | "wsCombined"
  | "wsMultiplierWhy3"
  | "wsMultiplierWhy5"
  | "wsCleanAssets"
  | "wsHomeEquityLine"
  | "wsLiteralAssets"
  | "verdictRoutesTitle"
  | "routeAssets"
  | "routeMember"
  | "routeJoint"
  | "routeReview"
  | "reviewButton"
  | "paperBody"
  | "passBody"
  | "notYetBody"
  | "domicileVerdictTitle";

export const QUALIFIER_STRINGS: Record<QualifierStringKey, LocalizedText> = {
  pageKicker: {
    en: "Immigration with NIPTEI — Free tool",
    es: "Immigration with NIPTEI — Herramienta gratuita",
    ht: "Immigration with NIPTEI — Zouti gratis",
  },
  pageTitle: {
    en: "Sponsor qualifier (Form I-864) — income, assets & fee waiver",
    es: "Calificador de patrocinador (Formulario I-864) — ingresos, activos y exención de tarifa",
    ht: "Kalifikatè patwone (Fòm I-864) — revni, byen ak egzanpsyon frè",
  },
  pageIntro: {
    en: "Find out whether you can be a qualifying sponsor without a joint sponsor — what income you need, what assets can close the gap, and how to show it to the USCIS officer. 2026 figures, locked to Form I-864P (effective March 1, 2026).",
    es: "Descubra si puede ser un patrocinador calificado sin un patrocinador conjunto — qué ingresos necesita, qué activos pueden cerrar la brecha y cómo mostrárselo al oficial de USCIS. Cifras de 2026, fijadas al Formulario I-864P (vigente desde el 1 de marzo de 2026).",
    ht: "Chèche konnen si ou ka yon patwone ki kalifye san yon patwone konjwen — ki revni ou bezwen, ki byen ki ka fèmen diferans lan, ak kijan pou montre li bay ofisye USCIS la. Chif 2026 yo, ki fikse nan Fòm I-864P (an vigè depi 1 mas 2026).",
  },
  privacyNote: {
    en: "Your income and assets stay in this browser — they are never stored or sent anywhere, unless you choose to save your result to your account.",
    es: "Sus ingresos y activos se quedan en este navegador — nunca se guardan ni se envían a ningún lugar, a menos que usted decida guardar su resultado en su cuenta.",
    ht: "Revni ak byen ou yo rete nan navigatè sa a — yo pa janm anrejistre oswa voye okenn kote, sof si ou chwazi sove rezilta ou a nan kont ou.",
  },
  notLegalAdvice: {
    en: "A checklist check, not legal advice. Only USCIS decides whether income or assets are sufficient, and only USCIS decides a fee waiver. Ask a licensed attorney or a DOJ-accredited representative if anything is unclear.",
    es: "Una verificación de lista, no asesoría legal. Solo USCIS decide si los ingresos o activos son suficientes, y solo USCIS decide una exención de tarifa. Pregunte a un abogado licenciado o a un representante acreditado por el DOJ si algo no está claro.",
    ht: "Yon verifikasyon lis, pa konsèy legal. Se sèlman USCIS ki deside si revni oswa byen yo sifi, epi se sèlman USCIS ki deside yon egzanpsyon frè. Mande yon avoka ki gen lisans oswa yon reprezantan DOJ akredite si gen yon bagay ki pa klè.",
  },
  langComing: {
    en: "Français, Português, 中文 and العربية are coming to this page.",
    es: "Français, Português, 中文 y العربية llegarán a esta página.",
    ht: "Français, Português, 中文 ak العربية ap vini nan paj sa a.",
  },
  secIncome: {
    en: "1 — Check the income",
    es: "1 — Verifique el ingreso",
    ht: "1 — Tcheke revni an",
  },
  householdSizeLabel: {
    en: "Household size",
    es: "Tamaño del hogar",
    ht: "Gwosè kay la",
  },
  householdSizeHelp: {
    en: "Who counts? See the counting checklist — household size is the #1 error.",
    es: "¿Quiénes cuentan? Vea la lista de conteo — el tamaño del hogar es el error #1.",
    ht: "Ki moun ki konte? Gade lis konte a — gwosè kay la se erè #1.",
  },
  householdSizeCount: {
    en: "Count: yourself + your spouse + your unmarried children under 21 + any other dependents on your most recent tax return + every person being sponsored + anyone you previously sponsored and are still obligated to support. Never count anyone twice. Relatives who live with you count ONLY if they sign Form I-864A and promise their income and resources.",
    es: "Cuente: usted + su cónyuge + sus hijos solteros menores de 21 años + cualquier otro dependiente en su declaración de impuestos más reciente + cada persona patrocinada + cualquier persona que patrocinó antes y a quien aún está obligado a mantener. Nunca cuente a nadie dos veces. Los familiares que viven con usted cuentan SOLO si firman el Formulario I-864A y prometen sus ingresos y recursos.",
    ht: "Konte: ou menm + mari ou + pitit ou ki poko marye epi ki gen mwens pase 21 an + nenpòt lòt depandan nan dènye deklarasyon taks ou a + chak moun y ap patwone + nenpòt moun ou te patwone anvan epi ou toujou gen obligasyon pou sipòte. Pa janm konte yon moun de fwa. Fanmi ki rete avè ou konte SÈLMAN si yo siyen Fòm I-864A epi yo pwomèt revni ak resous yo.",
  },
  regionLabel: {
    en: "Where the sponsor lives",
    es: "Dónde vive el patrocinador",
    ht: "Kote patwone a rete",
  },
  regionContiguous: {
    en: "48 contiguous states + D.C.",
    es: "48 estados contiguos + D.C.",
    ht: "48 eta kontigu + D.C.",
  },
  regionAlaska: { en: "Alaska", es: "Alaska", ht: "Alaska" },
  regionHawaii: { en: "Hawaii", es: "Hawái", ht: "Hawaii" },
  militaryLabel: {
    en: "Sponsor is on active duty in the U.S. Armed Forces (100% column, not 125%)",
    es: "El patrocinador está en servicio activo en las Fuerzas Armadas de EE. UU. (columna del 100%, no del 125%)",
    ht: "Patwone a nan sèvis aktif nan Fòs Ame Etazini (kolòn 100%, pa 125%)",
  },
  incomeLabel: {
    en: "Sponsor's annual household income (dollars)",
    es: "Ingreso anual del hogar del patrocinador (dólares)",
    ht: "Revni anyèl kay patwone a (dola)",
  },
  beneficiaryIncomeLabel: {
    en: "Beneficiary's own annual income (dollars, optional)",
    es: "Ingreso anual propio del beneficiario (dólares, opcional)",
    ht: "Revni anyèl benefisyè a menm (dola, si ou vle)",
  },
  beneficiaryIncomeHelp: {
    en: "The beneficiary's income counts ONLY if every box below is checked. If any box is unchecked, it counts as $0 here.",
    es: "El ingreso del beneficiario cuenta SOLO si todas las casillas abajo están marcadas. Si alguna no está marcada, cuenta como $0 aquí.",
    ht: "Revni benefisyè a konte SÈLMAN si tout kaz anba yo tcheke. Si yon kaz pa tcheke, li konte kòm $0 isit la.",
  },
  beneficiaryIsSpouse: {
    en: "The beneficiary is the sponsor's spouse",
    es: "El beneficiario es el cónyuge del patrocinador",
    ht: "Benefisyè a se mari patwone a",
  },
  beneficiarySameResidence: {
    en: "OR the beneficiary lives at the sponsor's principal residence",
    es: "O el beneficiario vive en la residencia principal del patrocinador",
    ht: "OSWA benefisyè a rete nan rezidans prensipal patwone a",
  },
  beneficiaryLawful: {
    en: "The income is from lawful work in the U.S. (or another lawful source)",
    es: "El ingreso proviene de trabajo legal en los EE. UU. (u otra fuente legal)",
    ht: "Revni a soti nan travay legal nan Etazini (oswa yon lòt sous legal)",
  },
  beneficiaryWillContinue: {
    en: "The income will continue from the same source after the green card",
    es: "El ingreso continuará de la misma fuente después de la tarjeta de residencia",
    ht: "Revni a pral kontinye soti nan menm sous la apre kat rezidans lan",
  },
  beneficiaryIncomeNotCounted: {
    en: "Not counted: a job that has not started yet never counts, and income from unauthorized work never counts.",
    es: "No se cuenta: un trabajo que aún no ha comenzado nunca cuenta, y el ingreso de trabajo no autorizado nunca cuenta.",
    ht: "Li pa konte: yon travay ki poko kòmanse pa janm konte, epi revni nan travay san otorizasyon pa janm konte.",
  },
  relationshipLabel: {
    en: "Who is the immigrant to the sponsor?",
    es: "¿Quién es el inmigrante para el patrocinador?",
    ht: "Ki moun imigran an ye pou patwone a?",
  },
  checkButton: {
    en: "Check my sponsor income",
    es: "Verificar mi ingreso de patrocinador",
    ht: "Tcheke revni patwone mwen",
  },
  requiredLabel: {
    en: "Required income",
    es: "Ingreso requerido",
    ht: "Revni yo mande",
  },
  shortfallLabel: {
    en: "Shortfall",
    es: "Déficit",
    ht: "Diferans lan",
  },
  noShortfall: {
    en: "No shortfall — income meets the required amount.",
    es: "Sin déficit — el ingreso alcanza el monto requerido.",
    ht: "Pa gen diferans — revni a rive nan montan yo mande a.",
  },
  incomeMeets: {
    en: "Meets the income line",
    es: "Alcanza la línea de ingresos",
    ht: "Li rive nan liy revni an",
  },
  incomeBelow: {
    en: "Below the income line — assets, a household member, or a joint sponsor can close the gap",
    es: "Por debajo de la línea de ingresos — los activos, un miembro del hogar o un patrocinador conjunto pueden cerrar la brecha",
    ht: "Anba liy revni an — byen, yon manm kay, oswa yon patwone konjwen ka fèmen diferans lan",
  },
  assetsNeededLabel: {
    en: "Assets needed to cover it",
    es: "Activos necesarios para cubrirlo",
    ht: "Byen yo bezwen pou kouvri li",
  },
  secWaiver: {
    en: "2 — Fee waiver quick check (Form I-912, 150%)",
    es: "2 — Verificación rápida de exención de tarifa (Formulario I-912, 150%)",
    ht: "2 — Verifikasyon rapid egzanpsyon frè (Fòm I-912, 150%)",
  },
  waiverIntro: {
    en: "Answer the same questions USCIS asks on Form I-912. A “yes” lets you ASK for a waiver — it never grants one. Only USCIS decides.",
    es: "Responda las mismas preguntas que USCIS hace en el Formulario I-912. Un “sí” le permite SOLICITAR una exención — nunca la otorga. Solo USCIS decide.",
    ht: "Reponn menm kesyon USCIS poze nan Fòm I-912. Yon “wi” pèmèt ou MANDE yon egzanpsyon — li pa janm bay li. Se sèlman USCIS ki deside.",
  },
  waiverBenefitQ: {
    en: "Do you receive a means-tested benefit (for example Medicaid, SNAP, SSI, TANF)?",
    es: "¿Recibe un beneficio basado en necesidad (por ejemplo, Medicaid, SNAP, SSI, TANF)?",
    ht: "Èske ou resevwa yon benefis yo bay dapre bezwen (pa egzanp, Medicaid, SNAP, SSI, TANF)?",
  },
  waiverHardshipQ: {
    en: "Would paying the USCIS fee cause financial hardship?",
    es: "¿Pagar la tarifa de USCIS le causaría dificultad financiera?",
    ht: "Èske peye frè USCIS la ta lakòz ou difikilte finansye?",
  },
  waiverThreshold: {
    en: "150% line for this household",
    es: "Línea del 150% para este hogar",
    ht: "Liy 150% pou kay sa a",
  },
  waiverMay: {
    en: "You may qualify — an attorney / DOJ rep should confirm.",
    es: "Podría calificar — un abogado / representante del DOJ debe confirmarlo.",
    ht: "Ou ka kalifye — yon avoka / reprezantan DOJ dwe konfime li.",
  },
  waiverNo: {
    en: "No fee-waiver ground was indicated by these answers — an attorney or DOJ-accredited representative can still check with you.",
    es: "Ningún motivo de exención fue indicado por estas respuestas — un abogado o representante acreditado por el DOJ aún puede verificarlo con usted.",
    ht: "Okenn rezon egzanpsyon pa t parèt nan repons sa yo — yon avoka oswa yon reprezantan DOJ akredite ka tcheke li avè ou toujou.",
  },
  waiverCannotTell: {
    en: "Not enough was answered to say anything — answer at least one question, or ask an attorney or DOJ-accredited representative.",
    es: "No se respondió lo suficiente para decir nada — responda al menos una pregunta, o pregunte a un abogado o representante acreditado por el DOJ.",
    ht: "Ou pa t reponn ase pou di anyen — reponn omwen yon kesyon, oswa mande yon avoka oswa yon reprezantan DOJ akredite.",
  },
  waiverScopeTitle: {
    en: "Which forms can get a fee waiver?",
    es: "¿Qué formularios pueden obtener una exención de tarifa?",
    ht: "Ki fòm ki ka jwenn yon egzanpsyon frè?",
  },
  waiverReducedFee: {
    en: "N-400 reduced-fee line (400%) for this household",
    es: "Línea de tarifa reducida N-400 (400%) para este hogar",
    ht: "Liy frè redwi N-400 (400%) pou kay sa a",
  },
  secQuestionnaire: {
    en: "3 — What assets do you have? One question at a time",
    es: "3 — ¿Qué activos tiene? Una pregunta a la vez",
    ht: "3 — Ki byen ou genyen? Yon kesyon alafwa",
  },
  questionnaireIntro: {
    en: "Answer one question at a time. Only the assets you confirm are counted — nothing is guessed. The first / primary vehicle is always $0.",
    es: "Responda una pregunta a la vez. Solo se cuentan los activos que usted confirma — nada se adivina. El primer vehículo / auto principal siempre es $0.",
    ht: "Reponn yon kesyon alafwa. Se sèlman byen ou konfime yo ki konte — yo pa devine anyen. Premye machin / machin prensipal la toujou $0.",
  },
  yesButton: { en: "Yes", es: "Sí", ht: "Wi" },
  noButton: { en: "No", es: "No", ht: "Non" },
  questionnaireDone: {
    en: "Done — your confirmed assets are in the calculator below.",
    es: "Listo — sus activos confirmados están en la calculadora abajo.",
    ht: "Fini — byen ou konfime yo nan kalkilatè anba a.",
  },
  questionnaireSkip: {
    en: "Skip the questions — go straight to the calculator",
    es: "Saltar las preguntas — ir directo a la calculadora",
    ht: "Sote kesyon yo — ale dirèk nan kalkilatè a",
  },
  foreignAccountsTitle: {
    en: "Money outside the U.S.",
    es: "Dinero fuera de los EE. UU.",
    ht: "Lajan andeyò Etazini",
  },
  secCalculator: {
    en: "4 — Asset calculator (net value only)",
    es: "4 — Calculadora de Activos y Patrimonio (solo valor neto)",
    ht: "4 — Kalkilatè Byen ak Ekite (sèlman valè nèt)",
  },
  calcIntro: {
    en: "Enter each confirmed asset at NET value: what it is worth MINUS what is owed on it. The shortfall is filled in automatically from Step 1 — you never retype it. For each asset, say whose it is: sponsor, beneficiary, or household member (Form I-864A).",
    es: "Ingrese cada activo confirmado por su valor NETO: lo que vale MENOS lo que se debe por él. El déficit se llena automáticamente desde el Paso 1 — nunca lo vuelve a escribir. Para cada activo, diga de quién es: patrocinador, beneficiario o miembro del hogar (Formulario I-864A).",
    ht: "Mete chak byen ou konfime yo pou valè NÈT li: sa li vo MWENS sa yo dwe sou li. Yo ranpli diferans lan otomatikman depi Etap 1 — ou pa janm retape li. Pou chak byen, di ki moun li ye: patwone, benefisyè, oswa manm kay (Fòm I-864A).",
  },
  grossLabel: {
    en: "Value (dollars)",
    es: "Valor (dólares)",
    ht: "Valè (dola)",
  },
  debtLabel: {
    en: "Minus: owed on it — mortgage, loan, lien (dollars)",
    es: "Menos: lo adeudado — hipoteca, préstamo, gravamen (dólares)",
    ht: "Mwens: sa ki dwe sou li — ipotèk, prè, privilèj (dola)",
  },
  netLabel: { en: "Net value", es: "Valor neto", ht: "Valè nèt" },
  retirementPenaltyLabel: {
    en: "Minus: estimated taxes + early-withdrawal penalties (dollars)",
    es: "Menos: impuestos estimados + multas por retiro anticipado (dólares)",
    ht: "Mwens: taks yo estime + penalite pou retrè bonè (dola)",
  },
  retirementUseEstimate: {
    en: "Use the 30% estimate",
    es: "Usar el estimado del 30%",
    ht: "Itilize estimasyon 30% lan",
  },
  ownerLabel: { en: "Whose asset?", es: "¿De quién es el activo?", ht: "Byen ki moun li ye?" },
  ownerSponsor: { en: "Sponsor", es: "Patrocinador", ht: "Patwone" },
  ownerBeneficiary: { en: "Beneficiary", es: "Beneficiario", ht: "Benefisyè" },
  ownerHouseholdMember: {
    en: "Household member (I-864A)",
    es: "Miembro del hogar (I-864A)",
    ht: "Manm kay (I-864A)",
  },
  foreignLabel: {
    en: "Is this asset outside the U.S.?",
    es: "¿Está este activo fuera de los EE. UU.?",
    ht: "Èske byen sa a andeyò Etazini?",
  },
  foreignTransferableQ: {
    en: "Can it legally be transferred to the U.S. within 12 months?",
    es: "¿Se puede transferir legalmente a los EE. UU. dentro de 12 meses?",
    ht: "Èske yo ka transfere li legalman nan Etazini nan 12 mwa?",
  },
  foreignCapLabel: {
    en: "Yearly transfer cap in your home country (dollars, if any — leave blank if none)",
    es: "Límite anual de transferencia en su país de origen (dólares, si hay — deje en blanco si no hay)",
    ht: "Limit transfè chak ane nan peyi orijin ou (dola, si genyen — kite vid si pa genyen)",
  },
  foreignNotCounted: {
    en: "Not counted: it cannot legally reach the U.S. within 12 months, so it counts as $0 here.",
    es: "No se cuenta: no puede llegar legalmente a los EE. UU. dentro de 12 meses, así que cuenta como $0 aquí.",
    ht: "Li pa konte: li pa ka rive legalman nan Etazini nan 12 mwa, kidonk li konte kòm $0 isit la.",
  },
  foreignCapNote: {
    en: "Only what can reach the U.S. within 12 months counts — at most one year's cap.",
    es: "Solo cuenta lo que puede llegar a los EE. UU. dentro de 12 meses — como máximo el límite de un año.",
    ht: "Sèlman sa ki ka rive nan Etazini nan 12 mwa konte — omaksimòm limit yon ane.",
  },
  totalCountable: {
    en: "Total countable net assets",
    es: "Total de activos netos contables",
    ht: "Total byen nèt ki konte",
  },
  gapClosed: {
    en: "Gap closed! Your countable assets cover the income shortfall.",
    es: "¡Brecha cerrada! Sus activos contables cubren el déficit de ingresos.",
    ht: "Diferans lan Fèmen! Byen ou yo kouvri diferans revni an.",
  },
  stillShort: {
    en: "Still short in countable assets.",
    es: "Todavía le faltan activos contables.",
    ht: "Ou poko gen ase byen ki konte.",
  },
  nextStepJoint: {
    en: "Next step: a joint sponsor files their own separate Form I-864 and must meet 125% on their own household — or a household member adds income/assets on Form I-864A.",
    es: "Siguiente paso: un patrocinador conjunto presenta su propio Formulario I-864 por separado y debe alcanzar el 125% en su propio hogar — o un miembro del hogar agrega ingresos/activos en el Formulario I-864A.",
    ht: "Pwochen etap: yon patwone konjwen depoze pwòp Fòm I-864 li apa epi li dwe rive 125% pou pwòp kay li — oswa yon manm kay ajoute revni/byen nan Fòm I-864A.",
  },
  nextStep864A: {
    en: "A household member's income or assets are added only with a signed Form I-864A (one per member, edition 08/24/26).",
    es: "Los ingresos o activos de un miembro del hogar solo se agregan con un Formulario I-864A firmado (uno por miembro, edición 08/24/26).",
    ht: "Yo ajoute revni oswa byen yon manm kay sèlman ak yon Fòm I-864A siyen (youn pou chak manm, edisyon 08/24/26).",
  },
  neverCountedTitle: {
    en: "What never counts",
    es: "Lo que nunca cuenta",
    ht: "Sa ki pa janm konte",
  },
  secHomeCountry: {
    en: "Home-country assets — the 4 rules",
    es: "Activos del país de origen — las 4 reglas",
    ht: "Byen nan peyi orijin — 4 règ yo",
  },
  secBeneficiary: {
    en: "The beneficiary's own income and assets",
    es: "Los ingresos y activos del propio beneficiario",
    ht: "Revni ak byen benefisyè a menm",
  },
  secExamples: {
    en: "Worked examples — each one is an EXAMPLE, not your case",
    es: "Ejemplos resueltos — cada uno es un EJEMPLO, no su caso",
    ht: "Egzanp yo rezoud — chak se yon EGZANP, pa ka ou",
  },
  examplesIntro: {
    en: "Every number below was recomputed from the locked 2026 figures. Your numbers will be different — run the calculator above with your own.",
    es: "Cada número abajo fue recalculado con las cifras fijas de 2026. Sus números serán diferentes — use la calculadora de arriba con los suyos.",
    ht: "Chak nimewo anba a te rekalkile ak chif 2026 yo ki fikse. Nimewo ou yo ap diferan — itilize kalkilatè anwo a ak nimewo ou yo.",
  },
  exampleLabel: { en: "EXAMPLE", es: "EJEMPLO", ht: "EGZANP" },
  secProof: {
    en: "Document proof checklist — one row per asset",
    es: "Lista de documentos de prueba — una fila por activo",
    ht: "Lis dokiman prèv — yon liy pou chak byen",
  },
  proofIntro: {
    en: "Gather the proof for each asset you counted. Any document not in English needs a full certified English translation (see the last row).",
    es: "Reúna la prueba de cada activo que contó. Cualquier documento que no esté en inglés necesita una traducción completa certificada al inglés (ver la última fila).",
    ht: "Rasanble prèv pou chak byen ou te konte yo. Nenpòt dokiman ki pa an anglè bezwen yon tradiksyon anglè konplè sètifye (gade dènye liy lan).",
  },
  secOfficer: {
    en: "How to present it to the USCIS officer",
    es: "Cómo presentarlo al oficial de USCIS",
    ht: "Kijan pou prezante li bay ofisye USCIS la",
  },
  officerPacketTitle: {
    en: "Packet order — top to bottom",
    es: "Orden del paquete — de arriba a abajo",
    ht: "Lòd pake a — depi anwo jouk anba",
  },
  officerCoverTitle: {
    en: "Cover-letter outline — show the math",
    es: "Esquema de la carta de presentación — muestre el cálculo",
    ht: "Plan lèt kouvèti a — montre kalkil la",
  },
  secUpdates: {
    en: "December 2026 updates",
    es: "Actualizaciones de diciembre de 2026",
    ht: "Mizajou desanm 2026 yo",
  },
  secFaq: {
    en: "Before you calculate — six questions that cause wrong filings",
    es: "Antes de calcular — seis preguntas que causan presentaciones incorrectas",
    ht: "Anvan ou kalkile — sis kesyon ki lakòz depo ki mal fèt",
  },
  faqIntro: {
    en: "Read these first — household size is the #1 error. Tap a question to open it.",
    es: "Lea esto primero — el tamaño del hogar es el error #1. Toque una pregunta para abrirla.",
    ht: "Li sa yo anvan — gwosè kay la se erè #1. Peze yon kesyon pou louvri li.",
  },
  secGap: {
    en: "What this page covers — and what is still open",
    es: "Lo que cubre esta página — y lo que sigue pendiente",
    ht: "Sa paj sa a kouvri — ak sa ki toujou louvri",
  },
  gapCovered: { en: "Covered", es: "Cubierto", ht: "Kouvri" },
  gapOpen: { en: "Open — not published as a rule", es: "Pendiente — no se publica como regla", ht: "Louvri — li pa pibliye kòm yon règ" },
  ctaTitle: {
    en: "What happens next?",
    es: "¿Qué sigue?",
    ht: "Kisa k ap pase apre?",
  },
  ctaBody: {
    en: "Whether the numbers work or you are still short, the next step is the same: start the guided intake, gather the documents from the checklist above, and upload them. We prepare documents — we do not give legal advice and we never guarantee an approval.",
    es: "Ya sea que los números funcionen o aún le falte, el siguiente paso es el mismo: inicie la admisión guiada, reúna los documentos de la lista anterior y súbalos. Preparamos documentos — no damos asesoría legal y nunca garantizamos una aprobación.",
    ht: "Kit chif yo mache oswa ou poko rive, pwochen etap la menm: kòmanse admisyon gide a, rasanble dokiman yo nan lis anwo a, epi mete yo. Nou prepare dokiman — nou pa bay konsèy legal epi nou pa janm garanti yon apwobasyon.",
  },
  ctaIntakeButton: {
    en: "Start intake & upload →",
    es: "Iniciar admisión y subida →",
    ht: "Kòmanse admisyon ak mete dokiman →",
  },
  ctaCallButton: {
    en: "Text or call (772) 971-6129",
    es: "Texto o llamada (772) 971-6129",
    ht: "Tèks oswa rele (772) 971-6129",
  },
  ctaChecklistsButton: {
    en: "All checklists — I-130, N-400, I-90, I-485, I-131 & beneficiary →",
    es: "Todas las listas — I-130, N-400, I-90, I-485, I-131 y beneficiario →",
    ht: "Tout lis yo — I-130, N-400, I-90, I-485, I-131 ak benefisyè →",
  },
  sourcesTitle: {
    en: "Sources — official only",
    es: "Fuentes — solo oficiales",
    ht: "Sous — ofisyèl sèlman",
  },
  stickyWhatsapp: {
    en: "WhatsApp us",
    es: "WhatsApp",
    ht: "WhatsApp",
  },
  stickyText: { en: "Text us", es: "Texto", ht: "Tèks" },
  printButton: {
    en: "Print / save as PDF",
    es: "Imprimir / guardar como PDF",
    ht: "Enprime / anrejistre kòm PDF",
  },
  secExemption: {
    en: "Step 0 — Do you even need a sponsor?",
    es: "Paso 0 — ¿Necesita siquiera un patrocinador?",
    ht: "Etap 0 — Èske ou bezwen yon patwone menm?",
  },
  exemptionIntro: {
    en: "Some people qualify with no sponsor at all. Check this door first — it is free.",
    es: "Algunas personas califican sin ningún patrocinador. Revise esta puerta primero — es gratis.",
    ht: "Kèk moun kalifye san okenn patwone. Tcheke pòt sa a anvan — li gratis.",
  },
  exemptionNamedTitle: {
    en: "Other cases follow different rules — ask before you file",
    es: "Otros casos siguen reglas diferentes — pregunte antes de presentar",
    ht: "Lòt ka swiv règ diferan — mande anvan ou depoze",
  },
  crossCuban: {
    en: "See the Cuban Adjustment bundle in full →",
    es: "Vea el paquete de Ajuste Cubano completo →",
    ht: "Gade pake Ajisteman Kiben an an antye →",
  },
  secGapDoors: {
    en: "Income is short? Four ways to close the gap — without a joint sponsor",
    es: "¿El ingreso no alcanza? Cuatro maneras de cerrar la brecha — sin un patrocinador conjunto",
    ht: "Revni an pa sifi? Kat fason pou fèmen diferans lan — san yon patwone konjwen",
  },
  gapDoorsIntro: {
    en: "Before you ask anyone else to sign for you, check these four doors. Each one uses income or assets already inside your own case. The questionnaire and calculator right below are the working tool for Doors 1, 2 and 4 — Door 3 is decided by the four questions in Step 1.",
    es: "Antes de pedirle a otra persona que firme por usted, revise estas cuatro puertas. Cada una usa ingresos o activos que ya están dentro de su propio caso. El cuestionario y la calculadora justo debajo son la herramienta de trabajo para las Puertas 1, 2 y 4 — la Puerta 3 se decide con las cuatro preguntas del Paso 1.",
    ht: "Anvan ou mande yon lòt moun siyen pou ou, tcheke kat pòt sa yo. Chak youn itilize revni oswa byen ki deja nan pwòp ka ou. Kesyonè a ak kalkilatè a jis anba a se zouti travay pou Pòt 1, 2 ak 4 — se kat kesyon nan Etap 1 yo ki deside Pòt 3.",
  },
  doorFitsLabel: {
    en: "Who it fits",
    es: "A quién le sirve",
    ht: "Ki moun li mache pou yo",
  },
  doorRuleLabel: {
    en: "The rule",
    es: "La regla",
    ht: "Règ la",
  },
  doorDocsLabel: {
    en: "Documents for this door",
    es: "Documentos para esta puerta",
    ht: "Dokiman pou pòt sa a",
  },
  secJoint: {
    en: "Still short? A joint sponsor",
    es: "¿Aún no alcanza? Un patrocinador conjunto",
    ht: "Ou poko rive? Yon patwone konjwen",
  },
  jointIntro: {
    en: "A joint sponsor is a separate person who qualifies on their own and files their own Form I-864 for the immigrant. These are the full rules — they are strict, and incomes are never combined.",
    es: "Un patrocinador conjunto es una persona separada que califica por su cuenta y presenta su propio Formulario I-864 para el inmigrante. Estas son las reglas completas — son estrictas, y los ingresos nunca se combinan.",
    ht: "Yon patwone konjwen se yon moun apa ki kalifye pou kont li epi ki depoze pwòp Fòm I-864 li pou imigran an. Sa yo se règ konplè yo — yo strik, epi revni yo pa janm konbine.",
  },
  secYourList: {
    en: "Your document list",
    es: "Su lista de documentos",
    ht: "Lis dokiman ou",
  },
  yourListIntro: {
    en: "Built from the doors and assets you used on this page — only the proof for what you actually have. Nothing you typed here is stored or sent anywhere; the list lives in your browser, like everything else on this page.",
    es: "Construida con las puertas y los activos que usó en esta página — solo la prueba de lo que realmente tiene. Nada de lo que escribió aquí se guarda ni se envía a ningún lado; la lista vive en su navegador, como todo lo demás en esta página.",
    ht: "Li konstwi ak pòt ak byen ou te itilize nan paj sa a — sèlman prèv pou sa ou genyen reyèlman. Anyen ou te tape isit la pa sere epi li pa ale okenn kote; lis la rete nan navigatè ou, tankou tout lòt bagay nan paj sa a.",
  },
  yourListEmpty: {
    en: "Your list starts with the base packet below. Answer the asset questions above and tick what you have — the proof for each asset joins this list automatically.",
    es: "Su lista empieza con el paquete base de abajo. Responda las preguntas de activos de arriba y marque lo que tiene — la prueba de cada activo se une a esta lista automáticamente.",
    ht: "Lis ou a kòmanse ak pake baz ki anba a. Reponn kesyon byen yo anwo epi make sa ou genyen — prèv chak byen antre nan lis sa a otomatikman.",
  },
  yourListBaseTitle: {
    en: "The base packet — every sponsor",
    es: "El paquete base — cada patrocinador",
    ht: "Pake baz la — chak patwone",
  },
  yourListAssetsTitle: {
    en: "Proof for the assets you ticked",
    es: "Prueba de los activos que marcó",
    ht: "Prèv pou byen ou te make yo",
  },
  yourListMoreLabel: {
    en: "more items on your full list",
    es: "artículos más en su lista completa",
    ht: "atik an plis nan lis konplè ou a",
  },
  yourListGateNote: {
    en: "The first items are free to read. The full list comes with membership or with any case — and before anything is filed, your assigned professional checks every document and tells you what is missing.",
    es: "Los primeros artículos son gratis para leer. La lista completa viene con la membresía o con cualquier caso — y antes de presentar nada, su profesional asignado revisa cada documento y le dice qué falta.",
    ht: "Premye atik yo gratis pou li. Lis konplè a vini ak manm oswa ak nenpòt ka — epi anvan yo depoze anyen, pwofesyonèl yo ba ou a verifye chak dokiman epi li di ou sa ki manke.",
  },
  sponsorHandlingTitle: {
    en: "Want us to handle the sponsor packet for you?",
    es: "¿Quiere que nos encarguemos del paquete del patrocinador por usted?",
    ht: "Èske ou vle nou okipe pake patwone a pou ou?",
  },
  sponsorHandlingBody: {
    en: "“Do It For Me” sponsor handling is $75 per case: we prepare the sponsor's packet with you and check every document before it is filed. The Sponsor Qualifier itself stays free — and uploading your own documents through your secure link is always free.",
    es: "El manejo del patrocinador “Hágalo por mí” cuesta $75 por caso: preparamos el paquete del patrocinador con usted y revisamos cada documento antes de presentarlo. El Calificador de Patrocinador en sí sigue siendo gratis — y subir sus propios documentos por su enlace seguro siempre es gratis.",
    ht: "Jesyon patwone “Fè li pou mwen” se $75 pou chak ka: nou prepare pake patwone a avèk ou epi nou verifye chak dokiman anvan yo depoze li. Kalifikatè Patwone a li menm rete gratis — epi voye pwòp dokiman ou yo atravè lyen sekirize ou a toujou gratis.",
  },
  crossTitle: {
    en: "Keep going — the I-864 across the site",
    es: "Siga adelante — el I-864 en todo el sitio",
    ht: "Kontinye — I-864 la nan tout sit la",
  },
  crossForm: {
    en: "See Form I-864 in full — its own page, checklist and prices",
    es: "Vea el Formulario I-864 completo — su propia página, lista y precios",
    ht: "Gade Fòm I-864 la an antye — pwòp paj li, lis li ak pri li yo",
  },
  crossFamily: {
    en: "See the Family Adjustment bundle in full",
    es: "Vea el paquete de Ajuste Familiar completo",
    ht: "Gade pake Ajisteman Fanmi an an antye",
  },
  crossConsular: {
    en: "See the Consular Family bundle in full",
    es: "Vea el paquete de Familia Consular completo",
    ht: "Gade pake Fanmi Konsila a an antye",
  },
  crossMoney: {
    en: "What the I-864 really commits you to — the contract, in plain English",
    es: "Lo que el I-864 realmente lo compromete — el contrato, en lenguaje sencillo",
    ht: "Sa I-864 la reyèlman angaje ou — kontra a, nan lang senp",
  },
  // --- Deep teaching flow (Dec 17, 2026) -------------------------------
  secDomicile: {
    en: "Before the math — where do you live? (domicile)",
    es: "Antes del cálculo — ¿dónde vive usted? (domicilio)",
    ht: "Anvan kalkil la — ki kote ou rete? (domisil)",
  },
  domicileIntro: {
    en: "Every sponsor must be domiciled in the United States — your principal residence is there and you intend to keep it there. Domicile is asked BEFORE income on purpose: a sponsor who fails domicile fails the whole affidavit, no matter how much money they have. No income and no assets can cure a missing domicile.",
    es: "Cada patrocinador debe estar domiciliado en los Estados Unidos — su residencia principal está allí y tiene la intención de mantenerla allí. El domicilio se pregunta ANTES del ingreso a propósito: un patrocinador que no cumple el domicilio no cumple toda la declaración jurada, sin importar cuánto dinero tenga. Ningún ingreso y ningún activo pueden corregir un domicilio faltante.",
    ht: "Chak patwone dwe gen domisil li nan Etazini — rezidans prensipal ou la epi ou gen entansyon kenbe li la. Yo poze kesyon domisil la ANVAN revni a espre: yon patwone ki pa satisfè domisil la pa satisfè tout deklarasyon an, kèlkeswa konbyen lajan li genyen. Okenn revni epi okenn byen pa ka repare yon domisil ki manke.",
  },
  domicileUs: {
    en: "I live in the United States (or a U.S. territory)",
    es: "Vivo en los Estados Unidos (o un territorio de EE. UU.)",
    ht: "Mwen rete nan Etazini (oswa yon teritwa Etazini)",
  },
  domicileReestablish: {
    en: "I live abroad now, but I will re-establish my U.S. domicile on or before the day the immigrant is admitted",
    es: "Vivo en el extranjero ahora, pero restableceré mi domicilio en EE. UU. en la fecha de admisión del inmigrante o antes",
    ht: "Mwen rete aletranje kounye a, men mwen pral retabli domisil mwen nan Etazini nan dat yo admèt imigran an oswa anvan",
  },
  domicileNoPlan: {
    en: "I live abroad and I have not started re-establishing a U.S. domicile",
    es: "Vivo en el extranjero y no he empezado a restablecer un domicilio en EE. UU.",
    ht: "Mwen rete aletranje epi mwen poko kòmanse retabli yon domisil nan Etazini",
  },
  domicileChecklistTitle: {
    en: "How sponsors re-establish domicile — the steps USCIS looks for",
    es: "Cómo los patrocinadores restablecen el domicilio — los pasos que USCIS busca",
    ht: "Kijan patwone yo retabli domisil — etap USCIS ap chèche yo",
  },
  domicileBlocker: {
    en: "Stop here first: without a U.S. domicile — or a real plan to re-establish it by the admission date — the affidavit cannot succeed, even with ample income and assets. Work through the checklist above, or ask an attorney or DOJ-accredited representative before you file anything.",
    es: "Deténgase aquí primero: sin un domicilio en EE. UU. — o un plan real de restablecerlo para la fecha de admisión — la declaración jurada no puede prosperar, ni siquiera con amplios ingresos y activos. Trabaje en la lista de arriba, o pregunte a un abogado o representante acreditado por el DOJ antes de presentar nada.",
    ht: "Kanpe isit la anvan: san yon domisil nan Etazini — oswa yon plan reyèl pou retabli li nan dat admisyon an — deklarasyon an pa ka reyisi, menm si ou gen anpil revni ak byen. Travay sou lis anwo a, oswa mande yon avoka oswa yon reprezantan DOJ akredite anvan ou depoze anyen.",
  },
  secCount: {
    en: "Count your household — one question at a time",
    es: "Cuente su hogar — una pregunta a la vez",
    ht: "Konte kay ou — yon kesyon alafwa",
  },
  countIntro: {
    en: "Do not guess this number. Undercounting your household is the #1 silent failure: the line USCIS holds you to is higher than the one you calculated. Answer each line — the count builds itself, and you see exactly who was counted.",
    es: "No adivine este número. Contar de menos su hogar es el error silencioso #1: la línea que USCIS le exige es más alta que la que usted calculó. Responda cada línea — el conteo se construye solo, y usted ve exactamente quiénes fueron contados.",
    ht: "Pa devine nimewo sa a. Konte kay ou twò piti se erè an silans #1: liy USCIS ap mande ou a pi wo pase sa ou te kalkile a. Reponn chak liy — konte a konstwi li menm, epi ou wè egzakteman ki moun yo te konte.",
  },
  countYou: {
    en: "You, the sponsor — always counted",
    es: "Usted, el patrocinador — siempre cuenta",
    ht: "Ou menm, patwone a — ou toujou konte",
  },
  countSpouseQ: {
    en: "Do you have a spouse who is NOT the person you are sponsoring? (The person you are sponsoring is counted on their own line below — never count anyone twice.)",
    es: "¿Tiene un cónyuge que NO es la persona que está patrocinando? (La persona que patrocina se cuenta en su propia línea abajo — nunca cuente a nadie dos veces.)",
    ht: "Èske ou gen yon mari ki PA moun w ap patwone a? (Moun w ap patwone a konte nan pwòp liy li anba a — pa janm konte yon moun de fwa.)",
  },
  countChildrenQ: {
    en: "How many of your children are unmarried and under 21? (Count them wherever they live.)",
    es: "¿Cuántos de sus hijos son solteros y menores de 21 años? (Cuéntelos dondequiera que vivan.)",
    ht: "Konbyen nan pitit ou yo ki poko marye epi ki gen mwens pase 21 an? (Konte yo kèlkeswa kote yo rete.)",
  },
  countTaxDepsQ: {
    en: "How many OTHER dependents did you claim on your most recent federal tax return — people not already counted on the lines above?",
    es: "¿Cuántos OTROS dependientes reclamó en su declaración federal de impuestos más reciente — personas que aún no se contaron en las líneas de arriba?",
    ht: "Konbyen LÒT depandan ou te reklame nan dènye deklarasyon taks federal ou a — moun yo poko konte nan liy anwo yo?",
  },
  countPriorQ: {
    en: "Have you ever signed a Form I-864 (or I-864EZ) for someone else before — and how many of those people are you STILL obligated to support?",
    es: "¿Ha firmado antes un Formulario I-864 (o I-864EZ) para otra persona — y a cuántas de esas personas AÚN está obligado a mantener?",
    ht: "Èske ou te janm siyen yon Fòm I-864 (oswa I-864EZ) pou yon lòt moun anvan — epi konbyen nan moun sa yo ou TOUJOU gen obligasyon pou sipòte?",
  },
  countBeneficiary: {
    en: "The person you are sponsoring now — always counted",
    es: "La persona que está patrocinando ahora — siempre cuenta",
    ht: "Moun w ap patwone kounye a — li toujou konte",
  },
  countDerivativesQ: {
    en: "How many family members are immigrating WITH the person you are sponsoring, arriving within 6 months of them? (Their spouse or children who come with them.)",
    es: "¿Cuántos familiares inmigran CON la persona que patrocina, llegando dentro de los 6 meses siguientes? (Su cónyuge o hijos que vienen con ella.)",
    ht: "Konbyen fanmi ap imigre ANSANM ak moun w ap patwone a, k ap rive nan 6 mwa apre li? (Mari li oswa pitit li ki vini avè li.)",
  },
  countRunningLabel: {
    en: "Your household count",
    es: "Su conteo de hogar",
    ht: "Konte kay ou",
  },
  countLineLabel: {
    en: "Your required income line for this household",
    es: "Su línea de ingreso requerido para este hogar",
    ht: "Liy revni yo mande ou pou kay sa a",
  },
  trapPrior: {
    en: "Trap: a prior I-864 obligation ends only when that person becomes a U.S. citizen, is credited with 40 qualifying quarters of work, dies, or leaves the United States for good. If none of those has happened, they still count — forgetting them is the #1 silent failure.",
    es: "Trampa: una obligación previa del I-864 termina solo cuando esa persona se convierte en ciudadano estadounidense, se le acreditan 40 trimestres calificativos de trabajo, muere, o sale de los Estados Unidos para siempre. Si nada de eso ha pasado, aún cuenta — olvidarlos es el error silencioso #1.",
    ht: "Pyèj: yon obligasyon I-864 anvan fini sèlman lè moun sa a vin sitwayen ameriken, yo ba li kredi pou 40 trimès travay ki kalifye, li mouri, oswa li kite Etazini pou tout tan. Si okenn nan sa yo poko pase, li toujou konte — bliye yo se erè an silans #1.",
  },
  trapBeneficiaryForeign: {
    en: "Trap: income from a job in the beneficiary's home country never counts here — it is not lawful U.S. employment and it will not continue after the move. A job offer that has not started yet counts for nothing, however real the offer is.",
    es: "Trampa: el ingreso de un trabajo en el país de origen del beneficiario nunca cuenta aquí — no es empleo legal en EE. UU. y no continuará después de la mudanza. Una oferta de trabajo que aún no ha comenzado no cuenta para nada, por real que sea la oferta.",
    ht: "Pyèj: revni nan yon travay nan peyi orijin benefisyè a pa janm konte isit la — li pa travay legal nan Etazini epi li pa pral kontinye apre demenajman an. Yon òf travay ki poko kòmanse pa konte pou anyen, kèlkeswa jan òf la reyèl.",
  },
  secMember: {
    en: "A household member can add their income — Form I-864A",
    es: "Un miembro del hogar puede agregar su ingreso — Formulario I-864A",
    ht: "Yon manm kay ka ajoute revni li — Fòm I-864A",
  },
  memberIntro: {
    en: "A household member combines their income and assets with yours by signing Form I-864A, and becomes jointly responsible for the support obligation. The member must be 18 or older and be your spouse, a relative who shares your principal residence, or a person you claimed as a dependent on your most recent tax return. The trade is always shown honestly: each member ADDS their income — and ADDS 1 to your household size, which raises your required line.",
    es: "Un miembro del hogar combina sus ingresos y activos con los suyos firmando el Formulario I-864A, y se hace conjuntamente responsable de la obligación de mantener. El miembro debe tener 18 años o más y ser su cónyuge, un familiar que comparte su residencia principal, o una persona que usted reclamó como dependiente en su declaración de impuestos más reciente. El intercambio siempre se muestra con honestidad: cada miembro AGREGA su ingreso — y AGREGA 1 a su tamaño de hogar, lo que sube su línea requerida.",
    ht: "Yon manm kay konbine revni ak byen li avèk ou lè li siyen Fòm I-864A, epi li vin responsab ansanm pou obligasyon sipò a. Manm nan dwe gen 18 an oswa plis epi li dwe mari ou, yon fanmi ki rete nan menm rezidans prensipal avè ou, oswa yon moun ou te reklame kòm depandan nan dènye deklarasyon taks ou a. Yo toujou montre echanj la ak onètete: chak manm AJOUTE revni li — epi li AJOUTE 1 nan gwosè kay ou, sa ki monte liy yo mande ou a.",
  },
  memberCategoryLabel: {
    en: "Who is this member to you?",
    es: "¿Quién es este miembro para usted?",
    ht: "Ki moun manm sa a ye pou ou?",
  },
  memberCatSpouse: {
    en: "My spouse",
    es: "Mi cónyuge",
    ht: "Mari mwen",
  },
  memberCatRelative: {
    en: "A relative who shares my principal residence (parent, adult child, sibling)",
    es: "Un familiar que comparte mi residencia principal (padre/madre, hijo adulto, hermano)",
    ht: "Yon fanmi ki rete nan menm rezidans prensipal avè m (paran, pitit granmoun, frè/sè)",
  },
  memberCatDependent: {
    en: "A person I claimed as a dependent on my most recent tax return",
    es: "Una persona que reclamé como dependiente en mi declaración de impuestos más reciente",
    ht: "Yon moun mwen te reklame kòm depandan nan dènye deklarasyon taks mwen an",
  },
  memberIncomeLabel: {
    en: "This member's annual income (dollars)",
    es: "Ingreso anual de este miembro (dólares)",
    ht: "Revni anyèl manm sa a (dola)",
  },
  memberAdd: {
    en: "Add a household member",
    es: "Agregar un miembro del hogar",
    ht: "Ajoute yon manm kay",
  },
  memberRemove: {
    en: "Remove",
    es: "Quitar",
    ht: "Retire",
  },
  memberEmpty: {
    en: "No household member added. This door is optional — add a member only if they are willing to sign Form I-864A and share the support obligation.",
    es: "Ningún miembro del hogar agregado. Esta puerta es opcional — agregue un miembro solo si está dispuesto a firmar el Formulario I-864A y compartir la obligación de mantener.",
    ht: "Okenn manm kay pa ajoute. Pòt sa a opsyonèl — ajoute yon manm sèlman si li dakò siyen Fòm I-864A epi pataje obligasyon sipò a.",
  },
  memberCountedNote: {
    en: "Each member is counted in your household size (+1) and signs their own Form I-864A (edition 08/24/26) — one form per member.",
    es: "Cada miembro cuenta en su tamaño de hogar (+1) y firma su propio Formulario I-864A (edición 08/24/26) — un formulario por miembro.",
    ht: "Chak manm konte nan gwosè kay ou (+1) epi li siyen pwòp Fòm I-864A li (edisyon 08/24/26) — yon fòm pou chak manm.",
  },
  memberAddsLabel: {
    en: "This member adds income of",
    es: "Este miembro agrega un ingreso de",
    ht: "Manm sa a ajoute yon revni",
  },
  memberRaisesLabel: {
    en: "and raises your household size",
    es: "y sube su tamaño de hogar",
    ht: "epi li monte gwosè kay ou",
  },
  memberLineMovesLabel: {
    en: "so your required line moves",
    es: "así que su línea requerida se mueve",
    ht: "kidonk liy yo mande ou a deplase",
  },
  secHomeBucket: {
    en: "The home you live in — its own bucket",
    es: "La casa donde vive — su propio grupo",
    ht: "Kay kote w ap viv la — pwòp gwoup li",
  },
  calcHomeNote: {
    en: "This total never includes the home you live in — the home has its own bucket, in the verdict below.",
    es: "Este total nunca incluye la casa donde vive — la casa tiene su propio grupo, en el resultado abajo.",
    ht: "Total sa a pa janm mete kay kote w ap viv la — kay la gen pwòp gwoup li, nan rezilta anba a.",
  },
  secVerdict: {
    en: "Your result — the full worksheet",
    es: "Su resultado — la hoja de cálculo completa",
    ht: "Rezilta ou — fèy kalkil konplè a",
  },
  wsSponsorIncome: {
    en: "Sponsor income",
    es: "Ingreso del patrocinador",
    ht: "Revni patwone a",
  },
  wsMemberIncome: {
    en: "Household member income (Form I-864A)",
    es: "Ingreso del miembro del hogar (Formulario I-864A)",
    ht: "Revni manm kay la (Fòm I-864A)",
  },
  wsBeneficiaryCounted: {
    en: "Beneficiary income counted (narrow lane only)",
    es: "Ingreso del beneficiario contado (solo el camino estrecho)",
    ht: "Revni benefisyè a yo konte (chemen etwat la sèlman)",
  },
  wsCombined: {
    en: "Income counted, total",
    es: "Ingreso contado, total",
    ht: "Revni yo konte, total",
  },
  wsMultiplierWhy3: {
    en: "spouse or child (18+) of a U.S. citizen → 3× the shortfall",
    es: "cónyuge o hijo (18+) de un ciudadano estadounidense → 3× el déficit",
    ht: "mari oswa pitit (18+) yon sitwayen ameriken → 3× diferans lan",
  },
  wsMultiplierWhy5: {
    en: "all other cases → 5× the shortfall",
    es: "todos los demás casos → 5× el déficit",
    ht: "tout lòt ka yo → 5× diferans lan",
  },
  wsCleanAssets: {
    en: "Countable assets — NOT counting the home you live in (the conservative total)",
    es: "Activos contables — SIN contar la casa donde vive (el total conservador)",
    ht: "Byen ki konte — SAN konte kay kote w ap viv la (total konsèvatè a)",
  },
  wsHomeEquityLine: {
    en: "Net equity in the home you live in — listable, high scrutiny",
    es: "Patrimonio neto de la casa donde vive — se puede listar, alto escrutinio",
    ht: "Ekite nèt nan kay kote w ap viv la — yo ka mete li, gwo egzamen",
  },
  wsLiteralAssets: {
    en: "Assets WITH the home counted (the instruction-literal total)",
    es: "Activos CON la casa contada (el total literal de las instrucciones)",
    ht: "Byen AK kay la konte (total literal enstriksyon yo)",
  },
  verdictRoutesTitle: {
    en: "Your lawful next routes, in order",
    es: "Sus siguientes rutas legales, en orden",
    ht: "Pwochen wout legal ou yo, nan lòd",
  },
  routeAssets: {
    en: "Check the countable assets you may have missed — work the questionnaire and calculator above",
    es: "Revise los activos contables que puede haber pasado por alto — trabaje el cuestionario y la calculadora de arriba",
    ht: "Tcheke byen ki konte ou ka te rate yo — travay kesyonè a ak kalkilatè anwo a",
  },
  routeMember: {
    en: "A household member adds their income on Form I-864A — the step above",
    es: "Un miembro del hogar agrega su ingreso en el Formulario I-864A — el paso de arriba",
    ht: "Yon manm kay ajoute revni li nan Fòm I-864A — etap anwo a",
  },
  routeJoint: {
    en: "A joint sponsor files their OWN Form I-864 — the full rules are below",
    es: "Un patrocinador conjunto presenta su PROPIO Formulario I-864 — las reglas completas están abajo",
    ht: "Yon patwone konjwen depoze PWÒP Fòm I-864 li — règ konplè yo anba a",
  },
  routeReview: {
    en: "If the facts are complicated, have a professional review the packet before anything is filed",
    es: "Si los hechos son complicados, haga que un profesional revise el paquete antes de presentar nada",
    ht: "Si fè yo konplike, fè yon pwofesyonèl revize pake a anvan yo depoze anyen",
  },
  reviewButton: {
    en: "See Review for Form I-864 — $150",
    es: "Ver la Revisión para el Formulario I-864 — $150",
    ht: "Gade Revizyon pou Fòm I-864 — $150",
  },
  paperBody: {
    en: "Your numbers clear the line ONLY when the home you live in is counted. The form lets you list your home's net equity — but an officer tests whether it can become cash within 12 months without considerable hardship, and selling the home you live in is the hardest asset to pass that test with. Do not file on the home alone: have the packet reviewed first, or ask an attorney, before you rely on it.",
    es: "Sus números alcanzan la línea SOLO cuando se cuenta la casa donde vive. El formulario le permite listar el patrimonio neto de su casa — pero un oficial verifica si puede convertirse en efectivo dentro de 12 meses sin dificultad considerable, y vender la casa donde vive es el activo más difícil de pasar esa prueba. No presente basándose solo en la casa: haga revisar el paquete primero, o pregunte a un abogado, antes de depender de ella.",
    ht: "Chif ou yo rive nan liy la SÈLMAN lè yo konte kay kote w ap viv la. Fòm lan pèmèt ou mete ekite nèt kay ou a — men yon ofisye ap verifye si li ka tounen lajan kach nan 12 mwa san gwo difikilte, epi vann kay kote w ap viv la se byen ki pi difisil pou pase tès sa a. Pa depoze sou kay la pou kont li: fè yo revize pake a anvan, oswa mande yon avoka, anvan ou konte sou li.",
  },
  passBody: {
    en: "On the numbers you entered, your income — or your countable assets without the home — clears the required line. Gather the proof for every figure: the document list below is built from what you used. USCIS still decides your case; this result is a checklist check, not an approval.",
    es: "Con los números que ingresó, su ingreso — o sus activos contables sin la casa — alcanza la línea requerida. Reúna la prueba de cada cifra: la lista de documentos abajo se construye con lo que usted usó. USCIS aún decide su caso; este resultado es una verificación de lista, no una aprobación.",
    ht: "Ak nimewo ou te mete yo, revni ou — oswa byen ou ki konte san kay la — rive nan liy yo mande a. Rasanble prèv pou chak chif: lis dokiman anba a konstwi ak sa ou te itilize. USCIS toujou deside ka ou; rezilta sa a se yon verifikasyon lis, pa yon apwobasyon.",
  },
  notYetBody: {
    en: "Your numbers do not clear the line yet. That is not a dead end — work the lawful routes below, in order. Never invent income or assets, and never pay anyone who promises to 'fix' the numbers: USCIS checks the proof, and a false figure can end the case.",
    es: "Sus números aún no alcanzan la línea. Eso no es un callejón sin salida — trabaje las rutas legales abajo, en orden. Nunca invente ingresos o activos, y nunca pague a nadie que prometa 'arreglar' los números: USCIS verifica la prueba, y una cifra falsa puede terminar el caso.",
    ht: "Chif ou yo poko rive nan liy la. Sa pa yon bout chemen — travay wout legal anba yo, nan lòd. Pa janm envante revni oswa byen, epi pa janm peye okenn moun ki pwomèt pou 'ranje' chif yo: USCIS verifye prèv la, epi yon fo chif ka fini ka a.",
  },
  domicileVerdictTitle: {
    en: "Domicile comes first — before any of this math",
    es: "El domicilio va primero — antes de todo este cálculo",
    ht: "Domisil vini anvan — anvan tout kalkil sa a",
  },
};

export function qs(key: QualifierStringKey, lang: QualifierLang): string {
  return QUALIFIER_STRINGS[key][lang];
}

/** Household-size counting help, shown next to the household-size
 *  input (the #1 client error — §14 item 1). */
export const HOUSEHOLD_SIZE_HELP: LocalizedText = {
  en: "Count: yourself + spouse + unmarried children under 21 + dependents on your most recent tax return + everyone being sponsored + anyone you previously sponsored and are still obligated to support (obligation ends at naturalization, 40 quarters, death, or permanent departure). Never count anyone twice.",
  es: "Cuente: usted + cónyuge + hijos solteros menores de 21 años + dependientes en su declaración de impuestos más reciente + cada persona patrocinada + cualquier persona que patrocinó antes y a quien aún está obligado a mantener (la obligación termina con la naturalización, 40 trimestres, la muerte o la salida permanente). Nunca cuente a nadie dos veces.",
  ht: "Konte: ou menm + mari ou + pitit ou ki poko marye epi ki gen mwens pase 21 an + depandan nan dènye deklarasyon taks ou a + chak moun y ap patwone + nenpòt moun ou te patwone anvan epi ou toujou gen obligasyon pou sipòte (obligasyon an fini lè moun nan vin sitwayen, lè li gen 40 trimès, lè li mouri, oswa lè li kite pou tout tan). Pa janm konte yon moun de fwa.",
};

// ---------------------------------------------------------------------------
// Sticky contact button — public number only, no new provider.
// WhatsApp first; SMS as the fallback. Mobile-first, fixed to the
// bottom-right, and pages using it add bottom padding so it never
// covers calculator inputs.
// ---------------------------------------------------------------------------

export const STICKY_CONTACT_PHONE_DISPLAY = "(772) 971-6129";
export const STICKY_CONTACT_WHATSAPP_URL = "https://wa.me/17729716129";
export const STICKY_CONTACT_SMS_URL = "sms:+17729716129";

// ---------------------------------------------------------------------------
// Deep teaching flow (Dec 17, 2026) — the step-by-step build the
// founder asked for: domicile FIRST, the household count walked
// line by line (never a bare number), the home you live in in its
// OWN bucket with the two totals, a household-member step that
// re-runs the worksheet live, and one verdict in the spec's exact
// three states. Every rule here restates content already locked in
// this file (B1/B8/B9/B10/B13 of the governing spec, the domicile
// and joint-sponsor FAQ answers, and the home-equity Correction
// Box); no new legal claim is introduced. All math still comes from
// the single locked 2026 I-864P table via requiredSponsorIncome().
// ---------------------------------------------------------------------------

/** Where the sponsor stands on domicile — asked before any math. */
export type DomicileStatus = "us" | "reestablish" | "noplan";

/** The steps USCIS looks for when a sponsor living abroad
 *  re-establishes U.S. domicile — restated from the locked
 *  domicile FAQ answer in this file (B10). */
export const DOMICILE_REESTABLISH_CHECKLIST: readonly LocalizedText[] = [
  {
    en: "A U.S. home — a lease or a home purchase in your name.",
    es: "Una vivienda en EE. UU. — un alquiler o una compra de casa a su nombre.",
    ht: "Yon kay nan Etazini — yon lwaye oswa yon acha kay sou non ou.",
  },
  {
    en: "U.S. employment — a job, an application in progress, or a transfer letter from your employer.",
    es: "Empleo en EE. UU. — un trabajo, una solicitud en curso, o una carta de transferencia de su empleador.",
    ht: "Travay nan Etazini — yon djòb, yon aplikasyon k ap mache, oswa yon lèt transfè nan men anplwayè ou.",
  },
  {
    en: "Children enrolled in a U.S. school, if you have school-age children.",
    es: "Hijos inscritos en una escuela de EE. UU., si tiene hijos en edad escolar.",
    ht: "Pitit ou enskri nan yon lekòl Etazini, si ou gen pitit ki nan laj lekòl.",
  },
  {
    en: "A U.S. bank account, and your everyday ties — tax filings as a resident, voter registration, accounts — kept or moved back.",
    es: "Una cuenta bancaria en EE. UU., y sus vínculos diarios — declaraciones de impuestos como residente, registro de votante, cuentas — mantenidos o trasladados de vuelta.",
    ht: "Yon kont labank nan Etazini, ak lyen chak jou ou yo — deklarasyon taks kòm rezidan, enskripsyon votè, kont — ou kenbe oswa ou retounen avè yo.",
  },
  {
    en: "Steps that show the move is real — resigning the foreign job, shipping household goods, ending the foreign lease.",
    es: "Pasos que muestran que la mudanza es real — renunciar al trabajo en el extranjero, enviar los muebles del hogar, terminar el alquiler en el extranjero.",
    ht: "Etap ki montre demenajman an reyèl — kite travay aletranje a, voye mèb kay yo, fini lwaye aletranje a.",
  },
  {
    en: "A short written explanation with the evidence, filed with the Form I-864 whenever the sponsor's address is outside the U.S.",
    es: "Una breve explicación escrita con la evidencia, presentada con el Formulario I-864 siempre que la dirección del patrocinador esté fuera de los EE. UU.",
    ht: "Yon ti eksplikasyon alekri ak prèv yo, depoze ak Fòm I-864 la chak fwa adrès patwone a andeyò Etazini.",
  },
];

// --- Household count, walked line by line ---------------------------------

export interface HouseholdCountParts {
  /** A spouse who is NOT the person being sponsored. */
  spouse: boolean;
  /** Unmarried children under 21, wherever they live. */
  childrenUnder21: number;
  /** Other dependents on the most recent tax return, not already
   *  counted on another line. */
  taxDependents: number;
  /** People the sponsor already supports under a prior I-864 /
   *  I-864EZ whose obligation has not terminated. */
  priorI864Obligations: number;
  /** Family members immigrating with the beneficiary, arriving
   *  within 6 months of them. */
  derivativesWithin6Months: number;
}

export type HouseholdCountLineId =
  | "sponsor"
  | "spouse"
  | "children"
  | "taxDependents"
  | "priorObligations"
  | "beneficiary"
  | "derivatives";

export interface HouseholdCountLine {
  id: HouseholdCountLineId;
  count: number;
}

function wholeCount(n: number): number {
  const v = Math.floor(Number(n) || 0);
  return v > 0 ? v : 0;
}

/**
 * The household size, built from the counting questions — the
 * sponsor and the principal beneficiary are always counted (1
 * each), and no line can go negative. Household members who sign
 * Form I-864A are added by the caller (+1 each): they are counted
 * in the household size too (spec B8).
 */
export function countHouseholdSize(parts: HouseholdCountParts): {
  size: number;
  lines: HouseholdCountLine[];
} {
  const lines: HouseholdCountLine[] = [
    { id: "sponsor", count: 1 },
    { id: "spouse", count: parts.spouse ? 1 : 0 },
    { id: "children", count: wholeCount(parts.childrenUnder21) },
    { id: "taxDependents", count: wholeCount(parts.taxDependents) },
    { id: "priorObligations", count: wholeCount(parts.priorI864Obligations) },
    { id: "beneficiary", count: 1 },
    { id: "derivatives", count: wholeCount(parts.derivativesWithin6Months) },
  ];
  return { size: lines.reduce((sum, l) => sum + l.count, 0), lines };
}

// --- The home you live in — its own bucket ---------------------------------

/** The home bucket's teaching def — deliberately NOT one of the
 *  ASSET_TYPES questionnaire entries: the spec's Correction Box
 *  puts the home in its own bucket, shown with two totals. */
export const HOME_EQUITY_DEF: {
  label: LocalizedText;
  question: LocalizedText;
  rule: LocalizedText;
  note: LocalizedText;
} = {
  label: {
    en: "The home you live in — net equity",
    es: "La casa donde vive — patrimonio neto",
    ht: "Kay kote w ap viv la — ekite nèt",
  },
  question: {
    en: "Do you own the home you live in?",
    es: "¿Es dueño de la casa donde vive?",
    ht: "Èske ou posede kay kote w ap viv la?",
  },
  rule: {
    en: "The I-864 instructions let you list the net value of your home: its appraised value minus every mortgage, trust deed, or other lien on it. But the home sits in its own bucket. Every asset must be convertible into cash within 12 months without considerable hardship or financial loss — and selling the home you live in is the hardest asset to pass that test with, so officers scrutinise home equity hardest. It is never part of the clean total below.",
    es: "Las instrucciones del I-864 le permiten listar el valor neto de su casa: su valor tasado menos cada hipoteca, escritura de fideicomiso u otro gravamen sobre ella. Pero la casa está en su propio grupo. Cada activo debe poder convertirse en efectivo dentro de 12 meses sin dificultad considerable ni pérdida financiera — y vender la casa donde vive es el activo más difícil de pasar esa prueba, así que los oficiales examinan el patrimonio de la casa con más rigor. Nunca forma parte del total limpio de abajo.",
    ht: "Enstriksyon I-864 yo pèmèt ou mete valè nèt kay ou a: valè evalye li mwens chak ipotèk, ak fidikomis, oswa lòt privilèj sou li. Men kay la chita nan pwòp gwoup li. Chak byen dwe ka tounen lajan kach nan 12 mwa san gwo difikilte oswa gwo pèt finansye — epi vann kay kote w ap viv la se byen ki pi difisil pou pase tès sa a, kidonk ofisye yo egzamine ekite kay la pi plis. Li pa janm fè pati total pwòp anba a.",
  },
  note: {
    en: "Listable on the form — high scrutiny.",
    es: "Se puede listar en el formulario — alto escrutinio.",
    ht: "Yo ka mete li nan fòm lan — gwo egzamen.",
  },
};

/** Proof for the home bucket — joins the personal document list
 *  when the visitor uses the bucket (spec B4: deed/ownership proof,
 *  a recent appraisal by a licensed appraiser, every loan/lien
 *  balance). */
export const HOME_PROOF_DOCS: LocalizedText = {
  en: "The home you live in: deed or other proof of ownership + a recent appraisal by a licensed appraiser + the current balance of every mortgage or lien against it.",
  es: "La casa donde vive: escritura u otra prueba de propiedad + una tasación reciente de un tasador licenciado + el saldo actual de cada hipoteca o gravamen sobre ella.",
  ht: "Kay kote w ap viv la: tit pwopriyete oswa lòt prèv ou posede li + yon evalyasyon resan nan men yon evalyatè ki gen lisans + balans aktyèl chak ipotèk oswa privilèj sou li.",
};

// --- The verdict ------------------------------------------------------------

/** The spec's exact result states (B13) — never paraphrased in the
 *  UI; the component renders these constants. */
export const VERDICT_PASS_LABEL: LocalizedText = {
  en: "PASS — on the numbers you entered",
  es: "APROBADO — con los números que ingresó",
  ht: "PASE — ak nimewo ou te mete yo",
};

export const VERDICT_PAPER_LABEL: LocalizedText = {
  en: "PASS ON PAPER — OFFICER SCRUTINY RISK",
  es: "APROBADO EN PAPEL — RIESGO DE ESCRUTINIO DEL OFICIAL",
  ht: "PASE SOU PAPYE — RISK EGZAMEN OFISYE",
};

export const VERDICT_NOTYET_LABEL: LocalizedText = {
  en: "NOT YET QUALIFIED — here are your lawful next routes",
  es: "AÚN NO CALIFICA — estas son sus siguientes rutas legales",
  ht: "POKO KALIFYE — men pwochen wout legal ou yo",
};

/** Trap 12, stated safely: passing the qualifier is the I-864
 *  floor, not an approval. (The spec's public-charge detail stays
 *  untaught until it is confirmed against the USCIS Policy Manual —
 *  see spec B11.) */
export const VERDICT_FLOOR_NOTE: LocalizedText = {
  en: "Passing this qualifier clears the Form I-864 income floor on the numbers you entered — nothing more. USCIS reviews the whole case and makes the decision. A pass here is never an approval promise, and this tool is not legal advice.",
  es: "Aprobar este calificador alcanza el piso de ingresos del Formulario I-864 con los números que ingresó — nada más. USCIS revisa todo el caso y toma la decisión. Un aprobado aquí nunca es una promesa de aprobación, y esta herramienta no es asesoría legal.",
  ht: "Pase kalifikatè sa a rive nan papòt revni Fòm I-864 la ak nimewo ou te mete yo — anyen an plis. USCIS revize tout ka a epi li pran desizyon an. Yon pase isit la pa janm yon pwomès apwobasyon, epi zouti sa a pa konsèy legal.",
};

/** What a joint sponsor is actually promising — shown BEFORE anyone
 *  asks a relative (spec B9). Restates the joint-sponsor FAQ. */
export const JOINT_SPONSOR_OBLIGATION: LocalizedText = {
  en: "A joint sponsor signs a legal support contract with the U.S. government — the same binding promise the petitioner makes. Their income is never combined with yours: a joint sponsor must reach 125% for their own household plus the immigrants they sponsor, entirely on their own, and files their own separate Form I-864. Show them this before you ask.",
  es: "Un patrocinador conjunto firma un contrato legal de manutención con el gobierno de los EE. UU. — la misma promesa vinculante que hace el peticionario. Su ingreso nunca se combina con el suyo: un patrocinador conjunto debe alcanzar el 125% para su propio hogar más los inmigrantes que patrocina, totalmente por sí solo, y presenta su propio Formulario I-864 por separado. Muéstrele esto antes de pedírselo.",
  ht: "Yon patwone konjwen siyen yon kontra legal sipò ak gouvènman Etazini — menm pwomès ki mare a petisyonè a fè. Revni li pa janm konbine ak revni ou: yon patwone konjwen dwe rive 125% pou pwòp kay li plis imigran li patwone yo, pou kont li nèt, epi li depoze pwòp Fòm I-864 li apa. Montre li sa anvan ou mande li.",
};

export interface QualifierVerdictInput {
  householdSize: number;
  region: SponsorRegion;
  military: boolean;
  /** The sponsor's own annual income (dollars). */
  sponsorIncome: number;
  /** Combined annual income of household members signing I-864A. */
  memberIncome: number;
  beneficiaryIncome?: number;
  beneficiaryIncomeCounts?: boolean;
  relationship: RelationshipCategory;
  /** Confirmed assets — never includes the home (its own bucket). */
  entries: readonly AssetEntry[];
  /** The home bucket: value + what is owed on it, or null. */
  home: { gross: number; debt: number } | null;
  domicile: DomicileStatus | null;
}

export type QualifierVerdictState = "pass" | "passOnPaper" | "notYet";

export interface QualifierVerdict {
  required: number;
  sponsorIncome: number;
  memberIncome: number;
  countedBeneficiaryIncome: number;
  combinedIncome: number;
  shortfall: number;
  multiplier: number;
  assetsNeeded: number;
  /** Countable assets WITHOUT the home — the conservative total. */
  conservativeTotal: number;
  /** Net equity in the home the sponsor lives in (0 if none). */
  homeNet: number;
  /** conservativeTotal + homeNet — the instruction-literal total. */
  literalTotal: number;
  coversConservative: boolean;
  coversLiteral: boolean;
  state: QualifierVerdictState;
  /** Still missing after the conservative total (0 when covered). */
  gapConservative: number;
  /** Still missing even with the home counted (0 when covered). */
  gapLiteral: number;
  /** True when the sponsor has no U.S. domicile and no plan to
   *  re-establish it — the affidavit fails before any math. */
  domicileBlocks: boolean;
}

/**
 * The one verdict for the deep flow. A clean PASS is earned only on
 * the conservative total (income, or countable assets WITHOUT the
 * home). If the numbers clear the line only with the home counted,
 * the state is "passOnPaper" — never a clean PASS. The member's
 * income is combined with the sponsor's (Form I-864A); the
 * beneficiary's income counts only through the narrow B7 gate.
 */
export function qualifierVerdict(input: QualifierVerdictInput): QualifierVerdict {
  const incomeCheck = qualifierIncomeCheck({
    householdSize: input.householdSize,
    region: input.region,
    military: input.military,
    annualHouseholdIncome:
      Math.max(0, input.sponsorIncome) + Math.max(0, input.memberIncome),
    relationship: input.relationship,
    beneficiaryIncome: input.beneficiaryIncome,
    beneficiaryIncomeCounts: input.beneficiaryIncomeCounts,
  });
  const assetCheck = qualifierAssetCheck(
    incomeCheck.shortfall,
    incomeCheck.multiplier,
    [...input.entries]
  );
  const homeNet = input.home
    ? netAssetValue(input.home.gross, input.home.debt)
    : 0;
  const literalTotal = assetCheck.totalCountable + homeNet;
  const coversLiteral = literalTotal >= incomeCheck.assetsNeeded;
  const state: QualifierVerdictState =
    incomeCheck.meetsIncome || assetCheck.covers
      ? "pass"
      : coversLiteral
        ? "passOnPaper"
        : "notYet";
  return {
    required: incomeCheck.required,
    sponsorIncome: Math.max(0, input.sponsorIncome),
    memberIncome: Math.max(0, input.memberIncome),
    countedBeneficiaryIncome:
      incomeCheck.combinedIncome -
      Math.max(0, input.sponsorIncome) -
      Math.max(0, input.memberIncome),
    combinedIncome: incomeCheck.combinedIncome,
    shortfall: incomeCheck.shortfall,
    multiplier: incomeCheck.multiplier,
    assetsNeeded: incomeCheck.assetsNeeded,
    conservativeTotal: assetCheck.totalCountable,
    homeNet,
    literalTotal,
    coversConservative: assetCheck.covers,
    coversLiteral,
    state,
    gapConservative: assetCheck.gap,
    gapLiteral: Math.max(0, incomeCheck.assetsNeeded - literalTotal),
    domicileBlocks: input.domicile === "noplan",
  };
}
