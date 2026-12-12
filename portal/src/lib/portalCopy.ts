// Portal i18n framework — client-portal inner-page copy
// (Dec 12, 2026, Final Sweep B item 2).
//
// THE LESSON THIS APPLIES (the homepage's three-system fix,
// Dec 12): the portal's inner pages must read the SAME single
// language switch as everything else — the client's
// preferredLanguage on their account (set by
// PreferredLanguagePicker, read from GET /api/me). Before this
// module, the portal home header, the case workspace chrome, the
// Document Vault labels and the checklist state words were
// hardcoded English even when the client's needs-you headlines
// (lib/proactiveDetection.ts, trilingual records) already
// rendered in their language. Now the chrome reads this module
// in the same language, from the same switch.
//
// THE PATTERN is the codebase's own (lib/unsubscribeCopy.ts,
// lib/sponsorQualifier.ts, lib/floridaNotice.ts): one typed copy
// record per language, a parse function that fails safe to
// English, and the English text as the reference.
//
// TRANSLATION STATUS — read before trusting the ES/HT text:
// the English strings below are the exact words the portal
// already showed. The Spanish and Haitian Creole strings are
// DRAFTS pending native-speaker review, drafted for this module
// following the unsubscribeCopy precedent — they are flagged
// here, in PORTAL_COPY_STATUS, and the surfaces that render them
// show PORTAL_COPY_REVIEW_NOTE in ES/HT mode. Two renderings are
// NOT drafts: "Baúl de Documentos" / "Vout Dokiman" (Document
// Vault) are reused verbatim from the checked sponsor-intake
// copy (src/app/free-tools/sponsor-intake/page.tsx). No string
// in this module is legal wording — the statutory notices stay
// in lib/floridaNotice.ts, untouched. Languages beyond en/es/ht
// (fr/pt/zh/ar exist in the wider language list) fall back to
// English here until checked copy exists for them — the parse
// function says so by returning "en".
//
// SCOPE of this first wiring: portal home chrome
// (PortalHomeHeader), case workspace chrome
// (portal/case/[caseId]/workspace), the Document Vault section
// (CaseUploads — headings, states, upload box), and the bundle
// checklist states (BundleCompletionCheck). Server-returned
// strings (case status labels, next steps, error messages from
// API routes) are DATA, not chrome — they are not translated
// here and never silently machine-translated anywhere.

export type PortalLang = "en" | "es" | "ht";

/** The one parse: a stored preferredLanguage becomes a portal
 *  copy language. Anything else — unset, or a language with no
 *  checked copy in this module yet — renders English. */
export function parsePortalLang(value: unknown): PortalLang {
  return value === "es" || value === "ht" ? value : "en";
}

/** Translation status per language, stated in code so a future
 *  reader cannot mistake a draft for checked copy. When a
 *  native review lands, flip the entry and drop the note. */
export const PORTAL_COPY_STATUS: Record<PortalLang, string> = {
  en: "reference",
  es: "draft-pending-native-review",
  ht: "draft-pending-native-review",
};

export interface PortalCopy {
  home: {
    atAGlance: string;
    nextStepPrefix: string;
    /** {count} and {forms} are replaced by the component. */
    casesNote: string;
    uploadDocument: string;
    openWorkspace: string;
    needsYou: string;
    needsYouEmpty: string;
  };
  workspace: {
    title: string;
    loading: string;
    casesCouldNotLoad: string;
    notYourCase: string;
    caseTryAgain: string;
    caseCouldNotLoad: string;
    backToPortalArrow: string;
    backToPortalPlain: string;
    filingCompanion: string;
    thisCase: string;
    forms: string;
    status: string;
    client: string;
    professional: string;
    openBalance: string;
    nothingOpen: string;
    documents: string;
    nextStep: string;
    openedWord: string;
    assignedWord: string;
    /** The counts line's first word: "{total} uploaded · …". */
    uploadedWord: string;
  };
  uploads: {
    heading: string;
    intro: string;
    loadingVault: string;
    emptyVault: string;
    uploadTitle: string;
    category: string;
    fileLabel: string;
    uploadButton: string;
    uploading: string;
    whatIsWrong: string;
    uploadedBy: string;
    chooseFileFirst: string;
    signInVault: string;
    vaultNotConnected: string;
    vaultCouldNotRead: string;
    vaultCouldNotReadRetry: string;
    uploadSignIn: string;
    uploadFailed: string;
    uploadFailedRetry: string;
    /** {name} is replaced with the uploaded file's name. */
    uploadedNotice: string;
  };
  checklist: {
    complete: string;
    inProgress: string;
    missing: string;
  };
  docStates: {
    accepted: string;
    underReview: string;
    retakeRequested: string;
    waitingReview: string;
  };
}

export const PORTAL_COPY: Record<PortalLang, PortalCopy> = {
  en: {
    home: {
      atAGlance: "Your case, at a glance",
      nextStepPrefix: "Next step:",
      casesNote:
        "You have {count} cases. The line above is your {forms} case — everything that needs you, from every case, is in the list below.",
      uploadDocument: "Upload a document",
      openWorkspace: "Open case workspace",
      needsYou: "Needs you",
      needsYouEmpty:
        "Nothing needs you right now. Your provider has everything they need from you at this step — when something is needed, it will appear here, one item at a time.",
    },
    workspace: {
      title: "Case workspace",
      loading: "Loading this case…",
      casesCouldNotLoad: "Your cases could not be loaded.",
      notYourCase:
        "This case is not yours to open — it may not exist, or it belongs to someone else.",
      caseTryAgain: "This case could not be loaded. Try again.",
      caseCouldNotLoad: "This case could not be loaded.",
      backToPortalArrow: "← Back to the portal",
      backToPortalPlain: "Back to the portal →",
      filingCompanion: "Filing Companion →",
      thisCase: "This case",
      forms: "Forms:",
      status: "Status:",
      client: "Client:",
      professional: "Professional:",
      openBalance: "Open balance:",
      nothingOpen: "Nothing open",
      documents: "Documents:",
      nextStep: "Next step:",
      openedWord: "opened",
      assignedWord: "assigned",
      uploadedWord: "uploaded",
    },
    uploads: {
      heading: "Client uploads — Document Vault",
      intro:
        "Files go to the private vault (JPEG, PNG, or PDF, max 10 MB). The professional reviews each one — accepted, under review, or retake requested with a note saying what is wrong.",
      loadingVault: "Loading the vault…",
      emptyVault:
        "No documents uploaded for this case yet — upload the first one below.",
      uploadTitle: "Upload a document to this case",
      category: "Category",
      fileLabel: "File (JPEG, PNG, or PDF — max 10 MB)",
      uploadButton: "Upload to this case",
      uploading: "Uploading…",
      whatIsWrong: "What is wrong:",
      uploadedBy: "uploaded by",
      chooseFileFirst: "Choose a file to upload first.",
      signInVault:
        "Sign in first — the vault is for signed-in participants in this case.",
      vaultNotConnected:
        "Supabase is not connected in this build, so the vault cannot be read.",
      vaultCouldNotRead: "The vault could not be read.",
      vaultCouldNotReadRetry: "The vault could not be read. Try again.",
      uploadSignIn:
        "Sign in first — your login could not be verified, so nothing was uploaded.",
      uploadFailed: "That file could not be uploaded.",
      uploadFailedRetry: "That file could not be uploaded. Try again.",
      uploadedNotice: "Uploaded {name} — waiting for review.",
    },
    checklist: {
      complete: "Complete",
      inProgress: "In progress",
      missing: "Missing",
    },
    docStates: {
      accepted: "Accepted",
      underReview: "Under review",
      retakeRequested: "Retake requested",
      waitingReview: "Uploaded — waiting for review",
    },
  },
  es: {
    home: {
      atAGlance: "Su caso, de un vistazo",
      nextStepPrefix: "Siguiente paso:",
      casesNote:
        "Usted tiene {count} casos. La línea de arriba es su caso de {forms} — todo lo que necesita de usted, de cada caso, está en la lista de abajo.",
      uploadDocument: "Suba un documento",
      openWorkspace: "Abrir el espacio del caso",
      needsYou: "Necesita de usted",
      needsYouEmpty:
        "Nada necesita de usted en este momento. Su proveedor tiene todo lo que necesita de usted en este paso — cuando se necesite algo, aparecerá aquí, un punto a la vez.",
    },
    workspace: {
      title: "Espacio del caso",
      loading: "Cargando este caso…",
      casesCouldNotLoad: "Sus casos no pudieron cargarse.",
      notYourCase:
        "Este caso no es suyo para abrir — puede que no exista, o que pertenezca a otra persona.",
      caseTryAgain: "Este caso no pudo cargarse. Inténtelo de nuevo.",
      caseCouldNotLoad: "Este caso no pudo cargarse.",
      backToPortalArrow: "← Volver al portal",
      backToPortalPlain: "Volver al portal →",
      filingCompanion: "Compañero de presentación →",
      thisCase: "Este caso",
      forms: "Formularios:",
      status: "Estado:",
      client: "Cliente:",
      professional: "Profesional:",
      openBalance: "Saldo abierto:",
      nothingOpen: "Nada abierto",
      documents: "Documentos:",
      nextStep: "Siguiente paso:",
      openedWord: "abierto",
      assignedWord: "asignado",
      uploadedWord: "subidos",
    },
    uploads: {
      heading: "Documentos del cliente — Baúl de Documentos",
      intro:
        "Los archivos van al baúl privado (JPEG, PNG o PDF, máximo 10 MB). El profesional revisa cada uno — aceptado, en revisión, o con nueva toma solicitada y una nota que dice qué está mal.",
      loadingVault: "Cargando el baúl…",
      emptyVault:
        "Aún no se han subido documentos para este caso — suba el primero abajo.",
      uploadTitle: "Suba un documento a este caso",
      category: "Categoría",
      fileLabel: "Archivo (JPEG, PNG o PDF — máximo 10 MB)",
      uploadButton: "Subir a este caso",
      uploading: "Subiendo…",
      whatIsWrong: "Qué está mal:",
      uploadedBy: "subido por",
      chooseFileFirst: "Primero elija un archivo para subir.",
      signInVault:
        "Inicie sesión primero — el baúl es para participantes con sesión iniciada en este caso.",
      vaultNotConnected:
        "Supabase no está conectado en esta versión, así que el baúl no puede leerse.",
      vaultCouldNotRead: "El baúl no pudo leerse.",
      vaultCouldNotReadRetry: "El baúl no pudo leerse. Inténtelo de nuevo.",
      uploadSignIn:
        "Inicie sesión primero — su inicio de sesión no pudo verificarse, así que no se subió nada.",
      uploadFailed: "Ese archivo no pudo subirse.",
      uploadFailedRetry: "Ese archivo no pudo subirse. Inténtelo de nuevo.",
      uploadedNotice: "Subido {name} — esperando revisión.",
    },
    checklist: {
      complete: "Completo",
      inProgress: "En curso",
      missing: "Falta",
    },
    docStates: {
      accepted: "Aceptado",
      underReview: "En revisión",
      retakeRequested: "Nueva toma solicitada",
      waitingReview: "Subido — esperando revisión",
    },
  },
  ht: {
    home: {
      atAGlance: "Ka ou, yon koudèy",
      nextStepPrefix: "Pwochen etap:",
      casesNote:
        "Ou gen {count} ka. Liy anwo a se ka {forms} ou a — tout sa ki bezwen ou, nan chak ka, nan lis anba a.",
      uploadDocument: "Mete yon dokiman",
      openWorkspace: "Louvri espas ka a",
      needsYou: "Li bezwen ou",
      needsYouEmpty:
        "Anyen pa bezwen ou kounye a. Founisè ou a gen tout sa li bezwen nan men ou nan etap sa a — lè yon bagay nesesè, l ap parèt isit la, youn alafwa.",
    },
    workspace: {
      title: "Espas ka a",
      loading: "N ap chaje ka sa a…",
      casesCouldNotLoad: "Ka ou yo pa t kapab chaje.",
      notYourCase:
        "Ka sa a pa pou ou louvri — li ka pa egziste, oswa li ka pou yon lòt moun.",
      caseTryAgain: "Ka sa a pa t kapab chaje. Eseye ankò.",
      caseCouldNotLoad: "Ka sa a pa t kapab chaje.",
      backToPortalArrow: "← Retounen nan pòtay la",
      backToPortalPlain: "Retounen nan pòtay la →",
      filingCompanion: "Konpayon Depo →",
      thisCase: "Ka sa a",
      forms: "Fòmilè:",
      status: "Estati:",
      client: "Kliyan:",
      professional: "Pwofesyonèl:",
      openBalance: "Balans ouvè:",
      nothingOpen: "Anyen pa ouvè",
      documents: "Dokiman:",
      nextStep: "Pwochen etap:",
      openedWord: "louvri",
      assignedWord: "asiyen",
      uploadedWord: "mete",
    },
    uploads: {
      heading: "Dokiman kliyan an — Vout Dokiman",
      intro:
        "Fichye yo ale nan vout prive a (JPEG, PNG, oswa PDF, maksimòm 10 MB). Pwofesyonèl la revize chak youn — aksepte, anba revizyon, oswa yo mande w repran l ak yon nòt ki di sa ki pa bon.",
      loadingVault: "N ap chaje vout la…",
      emptyVault:
        "Poko gen dokiman ki mete pou ka sa a — mete premye a anba a.",
      uploadTitle: "Mete yon dokiman nan ka sa a",
      category: "Kategori",
      fileLabel: "Fichye (JPEG, PNG, oswa PDF — maksimòm 10 MB)",
      uploadButton: "Mete l nan ka sa a",
      uploading: "N ap mete l…",
      whatIsWrong: "Sa ki pa bon:",
      uploadedBy: "mete pa",
      chooseFileFirst: "Chwazi yon fichye pou mete anvan.",
      signInVault:
        "Konekte anvan — vout la se pou patisipan ki konekte nan ka sa a.",
      vaultNotConnected:
        "Supabase pa konekte nan vèsyon sa a, kidonk vout la pa ka li.",
      vaultCouldNotRead: "Vout la pa t kapab li.",
      vaultCouldNotReadRetry: "Vout la pa t kapab li. Eseye ankò.",
      uploadSignIn:
        "Konekte anvan — koneksyon ou pa t kapab verifye, kidonk anyen pa mete.",
      uploadFailed: "Fichye sa a pa t kapab mete.",
      uploadFailedRetry: "Fichye sa a pa t kapab mete. Eseye ankò.",
      uploadedNotice: "Mete {name} — n ap tann revizyon.",
    },
    checklist: {
      complete: "Konplè",
      inProgress: "An kou",
      missing: "Manke",
    },
    docStates: {
      accepted: "Aksepte",
      underReview: "Anba revizyon",
      retakeRequested: "Yo mande repran",
      waitingReview: "Mete — n ap tann revizyon",
    },
  },
};

/** Shown on the wired surfaces in ES/HT mode, per the
 *  unsubscribeCopy precedent: these translations are drafts
 *  pending native-speaker review; English is the reference. */
export const PORTAL_COPY_REVIEW_NOTE: Record<PortalLang, string> = {
  en: "",
  es: "Nota: la traducción de esta página está pendiente de revisión por un hablante nativo. El texto en inglés es la referencia.",
  ht: "Nòt: tradiksyon paj sa a poko revize pa yon moun ki pale lang lan byen. Tèks anglè a se referans lan.",
};

/** The document review-state label in the reader's language —
 *  one function so the vault list, the workspace counts and any
 *  future surface say the same word for the same state. */
export function docStatusLabel(copy: PortalCopy, status: string): string {
  if (status === "accepted") return copy.docStates.accepted;
  if (status === "under_review") return copy.docStates.underReview;
  if (status === "retake_requested") return copy.docStates.retakeRequested;
  return copy.docStates.waitingReview;
}
