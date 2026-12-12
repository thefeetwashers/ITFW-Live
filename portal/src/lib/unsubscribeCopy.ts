// /unsubscribe page copy — EN / ES / HT (Dec 12, 2026).
//
// This is plain functional UI copy, not legal wording: a title, an
// email label, one button, and the honest result states. The
// Spanish and Haitian Creole texts were drafted for this page
// following the codebase precedent in lib/sponsorQualifier.ts and
// lib/floridaNotice.ts: they are PENDING native-speaker review,
// the English text is always the reference, and the page shows
// the review note in ES/HT mode (TRANSLATION_REVIEW_NOTE below).
// No legal text lives here — the statutory notices stay in
// lib/floridaNotice.ts, untouched.

export type UnsubscribeLang = "en" | "es" | "ht";

export function parseUnsubscribeLang(value: unknown): UnsubscribeLang {
  return value === "es" || value === "ht" ? value : "en";
}

export interface UnsubscribeCopy {
  title: string;
  intro: string;
  emailLabel: string;
  confirmButton: string;
  submitting: string;
  invalidEmail: string;
  successTitle: string;
  /** {email} is replaced with the recorded address. */
  successBody: string;
  alreadyTitle: string;
  alreadyBody: string;
  unavailableTitle: string;
  unavailableBody: string;
  caseMailNote: string;
  backHome: string;
}

export const UNSUBSCRIBE_COPY: Record<UnsubscribeLang, UnsubscribeCopy> = {
  en: {
    title: "Unsubscribe",
    intro:
      "Stop our update and follow-up emails. No account, no password — confirm your email address and press the button once.",
    emailLabel: "Your email address",
    confirmButton: "Unsubscribe me",
    submitting: "Saving…",
    invalidEmail:
      "That email address does not look complete. Please check it and try again.",
    successTitle: "You are unsubscribed",
    successBody: "{email} will not receive these update emails again.",
    alreadyTitle: "Already unsubscribed",
    alreadyBody:
      "That address is already off the list. You will not receive these emails.",
    unavailableTitle: "We could not record that just now",
    unavailableBody:
      "Nothing was saved. Call us at (772) 971-6129 or email nipteiapp@gmail.com and we will take you off the list by hand.",
    caseMailNote:
      "This stops update emails only. Emails about your own case are different, and they keep coming while your case is active.",
    backHome: "Back to the home page",
  },
  es: {
    title: "Cancelar la suscripción",
    intro:
      "Deje de recibir nuestros correos de novedades y seguimiento. Sin cuenta, sin contraseña: confirme su correo electrónico y pulse el botón una vez.",
    emailLabel: "Su correo electrónico",
    confirmButton: "Cancelar mi suscripción",
    submitting: "Guardando…",
    invalidEmail:
      "Esa dirección de correo no parece completa. Revísela e inténtelo de nuevo.",
    successTitle: "Suscripción cancelada",
    successBody: "No volveremos a enviar correos de novedades a {email}.",
    alreadyTitle: "Ya estaba cancelada",
    alreadyBody:
      "Esa dirección ya estaba fuera de la lista. No recibirá estos correos.",
    unavailableTitle: "No pudimos registrarlo ahora",
    unavailableBody:
      "No se guardó nada. Llámenos al (772) 971-6129 o escriba a nipteiapp@gmail.com y lo retiramos de la lista a mano.",
    caseMailNote:
      "Esto detiene solo los correos de novedades. Los correos sobre su propio caso son diferentes y continúan mientras su caso esté activo.",
    backHome: "Volver a la página principal",
  },
  ht: {
    title: "Dezabòne",
    intro:
      "Sispann resevwa imel nouvèl ak suiv nou yo. Pa gen kont, pa gen modpas: konfime adrès imel ou epi peze bouton an yon fwa.",
    emailLabel: "Adrès imel ou",
    confirmButton: "Dezabòne m",
    submitting: "N ap anrejistre…",
    invalidEmail:
      "Adrès imel sa a pa sanble konplè. Tanpri verifye l epi eseye ankò.",
    successTitle: "Dezabònman an fini",
    successBody: "Nou p ap voye imel nouvèl ba {email} ankò.",
    alreadyTitle: "Ou te deja dezabòne",
    alreadyBody:
      "Adrès sa a te deja retire nan lis la. Ou p ap resevwa imel sa yo.",
    unavailableTitle: "Nou pa t kapab anrejistre sa kounye a",
    unavailableBody:
      "Pa gen anyen ki anrejistre. Rele nou nan (772) 971-6129 oswa ekri nipteiapp@gmail.com epi n ap retire w nan lis la alamen.",
    caseMailNote:
      "Sa sispann imel nouvèl yo sèlman. Imel sou pwòp ka ou a diferan — yo kontinye toutotan ka ou a aktif.",
    backHome: "Retounen nan paj dakèy la",
  },
};

/** Shown on the page in ES/HT mode, per the sponsorQualifier
 *  precedent: the translation is drafted for this page and pending
 *  native-speaker review; English is the reference. */
export const UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE: Record<
  UnsubscribeLang,
  string
> = {
  en: "",
  es: "Nota: la traducción al español de esta página fue redactada para esta página y está pendiente de revisión por un hablante nativo. El texto en inglés es la referencia.",
  ht: "Nòt: tradiksyon kreyòl paj sa a te ekri pou paj sa a epi li poko revize pa yon moun ki pale lang lan byen. Tèks anglè a se referans lan.",
};
