// Florida statutory notice — Fla. Stat. § 501.1391 (effective
// July 1, 2025). A business offering immigration services (other
// than a licensed attorney or a federally authorized representative)
// must post this notice on its main website and at its place of
// business, in English and in every other language in which it
// offers services. The ENGLISH text below is VERBATIM from the
// statute — never paraphrase it.
//
// ⚠️ TRANSLATIONS ARE DRAFTS. The Spanish and Haitian Creole texts
// were drafted Dec 10, 2026 to preserve the statutory meaning
// exactly, and are flagged here (and in the restructure report) as
// PENDING LEGAL REVIEW + native-speaker review, following the
// codebase precedent in lib/sponsorQualifier.ts
// (TRANSLATION_REVIEW_NOTE). Do not remove this flag until a
// qualified reviewer confirms both translations.

export type FloridaNoticeLang = "en" | "es" | "ht";

export const FLORIDA_STATUTORY_NOTICE: Record<FloridaNoticeLang, string> = {
  en: "I AM NOT AN ATTORNEY LICENSED TO PRACTICE LAW AND MAY NOT GIVE LEGAL ADVICE OR ACCEPT FEES FOR LEGAL ADVICE. I AM NOT ACCREDITED TO REPRESENT YOU IN IMMIGRATION MATTERS.",
  // DRAFT — pending legal review (see header).
  es: "NO SOY UN ABOGADO CON LICENCIA PARA EJERCER LA ABOGACÍA Y NO PUEDO DAR ASESORAMIENTO LEGAL NI ACEPTAR HONORARIOS POR ASESORAMIENTO LEGAL. NO ESTOY ACREDITADO PARA REPRESENTARLE EN ASUNTOS DE INMIGRACIÓN.",
  // DRAFT — pending legal review (see header).
  ht: "MWEN PA YON AVOKA KI GEN LISANS POU M PRATIKE LALWA, E MWEN PA GEN DWA BAY KONSÈY LEGAL NI AKSEPTE PÈMAN POU KONSÈY LEGAL. MWEN PA AKREDITE POU M REPREZANTE OU NAN AFÈ IMIGRASYON.",
};

/** Citation shown with the notice — the statute it comes from. */
export const FLORIDA_NOTICE_CITATION = "Fla. Stat. § 501.1391";
