// Online signable Service Agreement / Non-Attorney Disclosure
// (founder instruction, Dec 3, 2026: the client completes it online,
// signs it online, and the signed agreement is emailed to the office).
//
// SOURCE OF TRUTH for the wording: the trilingual agreement PDF
// (service-agreement-non-attorney-disclosure/.src/index.html).
// The text below is that wording, rendered as an online form.
//
// FOUNDER CORRECTION, Dec 3, 2026 — this is the LIVE contract for
// the office, NOT a draft. There is NO "Draft — for a licensed
// attorney to review before live use" label, banner, or wording
// anywhere in this file, on the page, in the stored copy, or in the
// office email. (The installment contract's separate draft label is
// NOT in scope here and is untouched.)
//
// SERVICE AREA (founder, Dec 3, 2026): services are offered in ALL
// 67 Florida counties and NATIONWIDE — Fort Pierce / Treasure Coast
// & South Florida and nationwide — in person and virtual. It appears
// in each language's own wording, up front under the office header.
//
// CLIENT-SAFE: this file has no server imports, so the page may
// import it. PDF rendering lives in serviceAgreementPdf.ts
// (server-only, pdf-lib). DOB is accepted ONLY to print it on the
// signed document itself — it is never logged, never emailed, and
// never stored in any other column. SSN / A-Number / passport
// numbers are rejected everywhere (see validateAgreementSubmission).
import { createHash } from "crypto";

export const SERVICE_AGREEMENT_FORM_CODE = "SERVICE_AGREEMENT";
export const SERVICE_AGREEMENT_OFFICE_EMAIL = "nipteiapp@gmail.com";
/** Content version pinned on every signed copy (not a draft label). */
export const SERVICE_AGREEMENT_VERSION = "2026-12-03";

export type AgreementLanguage = "en" | "es" | "ht";
export const AGREEMENT_LANGUAGES: { code: AgreementLanguage; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "ht", label: "Kreyòl Ayisyen" },
];

export const AGREEMENT_SERVICE_KEYS = [
  "I-130",
  "I-485",
  "I-864/I-864A",
  "N-400",
  "I-90",
  "I-765",
  "I-131",
  "I-912",
  "translation",
  "foia",
  "notary",
  "other",
] as const;
export type AgreementServiceKey = (typeof AGREEMENT_SERVICE_KEYS)[number];

export interface AgreementText {
  serviceArea: string;
  intro: string;
  nonAttorneyTitle: string;
  nonAttorneyBody: string;
  floridaTitle: string;
  floridaBody: string;
  s1Title: string;
  privacyNote: string;
  s2Title: string;
  s2Intro: string;
  services: Record<AgreementServiceKey, string>;
  s3Title: string;
  s3Will: string;
  s3WillNot: string;
  s4Title: string;
  feePrep: string;
  feeTranslation: string;
  feeDeposit: string;
  feeBalance: string;
  feeNotes: string[];
  s5Title: string;
  s5Items: string[];
  s6Title: string;
  s6Body: string;
  s7Title: string;
  s7Body: string;
  s8Title: string;
  s8Body: string;
  s9Title: string;
  ackLines: [string, string, string, string];
  signaturesTitle: string;
  interpreterLine: string;
}

export const SERVICE_AGREEMENT_TEXT: Record<AgreementLanguage, AgreementText> = {
  en: {
    serviceArea:
      "Serving all 67 Florida counties and nationwide — Fort Pierce / Treasure Coast & South Florida and nationwide, in person and virtual.",
    intro:
      "Please read this agreement carefully before you sign. Sign the version in the language you understand best. Keep a signed copy for your records. Do not sign if you have questions that have not been answered.",
    nonAttorneyTitle: "IMPORTANT — WE ARE NOT ATTORNEYS.",
    nonAttorneyBody:
      "This office provides administrative immigration document preparation and certified translation services only. We are not attorneys, we are not a law firm, and we are not accredited representatives of any organization recognized by the U.S. Department of Justice. We do not provide legal advice, legal opinions, or legal strategy, and we cannot tell you whether you are eligible for an immigration benefit, which form or benefit you should choose, or how a USCIS officer will decide your case. For legal advice, consult a licensed immigration attorney or a DOJ-accredited representative.",
    floridaTitle: "Florida notice:",
    floridaBody:
      "Under Florida law, including Fla. Stat. Section 117.05, a non-attorney may not use the title notario publico, notario, or any title that implies attorney status, and may not give legal advice on immigration matters. The Spanish term notario publico does not mean attorney in the United States.",
    s1Title: "1. Client information",
    privacyNote:
      "Privacy: Do not write a full Social Security number, full A-Number, or passport number on this form. Staff will tell you how to provide sensitive documents securely.",
    s2Title: "2. Services you are asking us to prepare",
    s2Intro:
      "Check every service that applies. Only checked services are included in this agreement.",
    services: {
      "I-130": "Form I-130 — Petition for Alien Relative",
      "I-485": "Form I-485 — Adjustment of Status",
      "I-864/I-864A": "Form I-864 / I-864A — Affidavit of Support",
      "N-400": "Form N-400 — Naturalization",
      "I-90": "Form I-90 — Green Card Renewal / Replacement",
      "I-765": "Form I-765 — Work Permit",
      "I-131": "Form I-131 — Travel Document",
      "I-912": "Form I-912 — Fee Waiver Request",
      translation: "Certified English translation",
      foia: "FOIA request preparation",
      notary: "Florida notary service (separate act)",
      other: "Other",
    },
    s3Title: "3. What we will do — and what we will not do",
    s3Will:
      "We will: type and organize the forms listed above using only the information and documents you provide; assemble your packet in order; translate documents as requested and provide a signed Certificate of Translation Accuracy for translations we complete; check that the form edition you sign is the edition in use on the signing date; and give you a copy of what was prepared for your review.",
    s3WillNot:
      "We will not: give legal advice; choose a benefit or strategy for you; predict or guarantee any approval, interview result, or processing time; represent you before USCIS, the immigration court, or any agency; sign Form G-28 as your representative; or file anything in your name unless you review it, sign it, and direct us in writing to help mail or submit the packet you signed.",
    s4Title: "4. Fees — read carefully",
    feePrep: "Office preparation fee for checked services above",
    feeTranslation: "Certified translation fee (if checked)",
    feeDeposit: "Deposit paid today",
    feeBalance: "Balance due before packet is released / mailed",
    feeNotes: [
      "Government fees are separate. USCIS and other government filing fees are not included in the office fee. You pay them as USCIS directs, in the amount in effect on the filing date.",
      "No fee is charged for a form itself. USCIS forms are free from USCIS. You are paying only for preparation, typing, organization, and translation work.",
      "Work starts after deposit. If you do not provide documents or information, work pauses and any USCIS deadline remains your responsibility.",
      "Price changes: No additional office work will be added or charged without your written agreement first.",
    ],
    s5Title: "5. Your responsibilities",
    s5Items: [
      "Give true, complete, and accurate information. Do not omit facts, even if you think they may hurt your case — tell an attorney if you are unsure.",
      "Provide clear copies of all documents we request, with certified English translations for documents not in English.",
      "Review every page before you sign. Your signature means the information is yours and, to your knowledge, correct.",
      "Tell us at once if your address, phone, marital status, employment, or any answer changes.",
      "Keep your USCIS receipts, notices, and appointment letters, and attend every USCIS appointment.",
    ],
    s6Title: "6. No guarantee — and filing is your decision",
    s6Body:
      "USCIS and other agencies alone decide cases. We cannot and do not guarantee approval, a waiver, an interview outcome, or any date. Deadlines, form editions, filing addresses, fees, and eligibility rules can change. The decision to file, when to file, and what benefit to seek is yours, made with legal advice if you choose to obtain it.",
    s7Title: "7. Privacy and communication",
    s7Body:
      "We will use your information only to prepare the services checked above and to contact you about your matter. We do not sell your information. By signing, you agree we may contact you by phone, text, WhatsApp, and email at the number and the primary and alternative email addresses you wrote in Section 1 about your case, documents, appointments, and balance. Do not send Social Security numbers, passport photos, or full A-Numbers by regular text. Ask staff for the secure upload method.",
    s8Title: "8. Cancellation",
    s8Body:
      "Either you or this office may cancel in writing (text or email counts if we confirm receipt). If you cancel, you owe the office fee for work already completed up to the cancellation date, and we will return your original documents and provide copies of work completed. Government fees already paid to an agency are governed by that agency, not by this office.",
    s9Title: "9. Acknowledgment — tick each line",
    ackLines: [
      "I was told, in a language I understand, that this office is not a law firm and gives no legal advice.",
      "I understand I may consult an immigration attorney at any time, before or after signing.",
      "I understand no result is guaranteed and filing decisions and deadlines are my responsibility.",
      "The fee written in Section 4 was shown to me before I signed, and I received a copy of this agreement.",
    ],
    signaturesTitle: "Signatures",
    interpreterLine:
      "Interpreter (if used) — I interpreted fully.",
  },
  es: {
    serviceArea:
      "Servicios en los 67 condados de Florida y en todo el país — Fort Pierce / Treasure Coast y el sur de Florida y a nivel nacional, en persona y virtual.",
    intro:
      "Lea este acuerdo con cuidado antes de firmar. Firme la versión en el idioma que mejor entiende. Guarde una copia firmada para sus archivos. No firme si tiene preguntas sin responder.",
    nonAttorneyTitle: "IMPORTANTE — NO SOMOS ABOGADOS.",
    nonAttorneyBody:
      "Esta oficina ofrece únicamente servicios administrativos de preparación de documentos de inmigración y traducción certificada. No somos abogados, no somos un bufete de abogados y no somos representantes acreditados de ninguna organización reconocida por el Departamento de Justicia de EE. UU. No damos asesoramiento legal, opiniones legales ni estrategia legal, y no podemos decirle si usted es elegible para un beneficio migratorio, qué formulario o beneficio debe elegir, ni cómo decidirá USCIS su caso. Para asesoramiento legal, consulte a un abogado de inmigración con licencia o a un representante acreditado por el DOJ.",
    floridaTitle: "Aviso de Florida:",
    floridaBody:
      "Según la ley de Florida, incluida la Sección 117.05 de los Estatutos de Florida, una persona que no es abogada no puede usar el título notario publico, notario, ni ningún título que implique que es abogada, y no puede dar asesoramiento legal en asuntos de inmigración. El término notario publico no significa abogado en Estados Unidos.",
    s1Title: "1. Información del cliente",
    privacyNote:
      "Privacidad: No escriba en este formulario su número completo de Seguro Social, número A completo ni número de pasaporte. El personal le indicará cómo entregar documentos sensibles de forma segura.",
    s2Title: "2. Servicios que nos pide preparar",
    s2Intro:
      "Marque cada servicio que aplica. Solo los servicios marcados están incluidos en este acuerdo.",
    services: {
      "I-130": "Formulario I-130 — Petición de familiar",
      "I-485": "Formulario I-485 — Ajuste de estatus",
      "I-864/I-864A": "Formulario I-864 / I-864A — Declaración de Patrocinio",
      "N-400": "Formulario N-400 — Naturalización",
      "I-90": "Formulario I-90 — Renovación / reemplazo de Green Card",
      "I-765": "Formulario I-765 — Permiso de trabajo",
      "I-131": "Formulario I-131 — Documento de viaje",
      "I-912": "Formulario I-912 — Exención de tarifas",
      translation: "Traducción certificada al inglés",
      foia: "Preparación de solicitud FOIA",
      notary: "Servicio notarial de Florida (acto separado)",
      other: "Otro",
    },
    s3Title: "3. Lo que haremos — y lo que no haremos",
    s3Will:
      "Haremos: escribir y organizar los formularios marcados usando únicamente la información y los documentos que usted nos entregue; armar su paquete en orden; traducir documentos según lo solicitado y entregar un Certificado de Exactitud de Traducción firmado por las traducciones que completemos; verificar que la edición del formulario que usted firma sea la edición vigente en la fecha de firma; y darle una copia de lo preparado para su revisión.",
    s3WillNot:
      "No haremos: dar asesoramiento legal; elegir un beneficio o estrategia por usted; predecir ni garantizar una aprobación, resultado de entrevista o tiempo de procesamiento; representarlo ante USCIS, la corte de inmigración ni ninguna agencia; firmar el Formulario G-28 como su representante; ni presentar nada en su nombre a menos que usted lo revise, lo firme y nos indique por escrito que le ayudemos a enviar el paquete que firmó.",
    s4Title: "4. Tarifas — lea con cuidado",
    feePrep: "Tarifa de preparación de la oficina por los servicios marcados",
    feeTranslation: "Tarifa de traducción certificada (si aplica)",
    feeDeposit: "Depósito pagado hoy",
    feeBalance: "Saldo pendiente antes de entregar / enviar el paquete",
    feeNotes: [
      "Las tarifas del gobierno son separadas. Las tarifas de USCIS y otras tarifas gubernamentales no están incluidas en la tarifa de la oficina. Usted las paga según indique USCIS, por el monto vigente en la fecha de presentación.",
      "No se cobra por el formulario en sí. Los formularios de USCIS son gratuitos en USCIS. Usted paga únicamente por preparación, escritura, organización y traducción.",
      "El trabajo comienza después del depósito. Si usted no entrega documentos o información, el trabajo se pausa y cualquier fecha límite de USCIS sigue siendo su responsabilidad.",
      "Cambios de precio: No se agregará ni cobrará trabajo adicional sin su acuerdo por escrito previo.",
    ],
    s5Title: "5. Sus responsabilidades",
    s5Items: [
      "Dar información verdadera, completa y exacta. No omita hechos; consulte a un abogado si no está seguro.",
      "Entregar copias claras de todos los documentos que le pidamos, con traducciones certificadas al inglés para documentos que no estén en inglés.",
      "Revisar cada página antes de firmar. Su firma significa que la información es suya y, según su conocimiento, correcta.",
      "Avisarnos de inmediato si cambian su dirección, teléfono, estado civil, empleo o cualquier respuesta.",
      "Guardar sus recibos, avisos y cartas de cita de USCIS, y asistir a cada cita de USCIS.",
    ],
    s6Title: "6. Sin garantía — y presentar es su decisión",
    s6Body:
      "USCIS y otras agencias deciden los casos por sí solas. No garantizamos aprobación, exención, resultado de entrevista ni fecha alguna. Fechas límite, ediciones, direcciones, tarifas y reglas pueden cambiar. Presentar, cuándo presentar y qué beneficio buscar es su decisión, con asesoramiento legal si lo obtiene.",
    s7Title: "7. Privacidad y comunicación",
    s7Body:
      "Usaremos su información únicamente para preparar los servicios marcados y comunicarnos sobre su asunto. No vendemos su información. Al firmar, acepta contacto por teléfono, texto, WhatsApp y correo electrónico al número y a los correos principal y alternativo que escribió en la Sección 1, sobre su caso, documentos, citas y saldo. No envíe números de Seguro Social, fotos de pasaporte ni números A completos por texto regular. Pregunte al personal por el método seguro de carga.",
    s8Title: "8. Cancelación",
    s8Body:
      "Usted o esta oficina pueden cancelar por escrito (texto o correo cuentan si confirmamos recibo). Si cancela, deberá la tarifa por el trabajo ya completado, y le devolveremos sus originales y copias del trabajo completado. Las tarifas ya pagadas a una agencia se rigen por esa agencia.",
    s9Title: "9. Reconocimiento — marque cada línea",
    ackLines: [
      "Me dijeron, en un idioma que entiendo, que esta oficina no es un bufete de abogados y no da asesoramiento legal.",
      "Entiendo que puedo consultar a un abogado de inmigración en cualquier momento, antes o después de firmar.",
      "Entiendo que no se garantiza ningún resultado y que las decisiones y fechas límite de presentación son mi responsabilidad.",
      "La tarifa escrita en la Sección 4 me fue mostrada antes de firmar, y recibí una copia de este acuerdo.",
    ],
    signaturesTitle: "Firmas",
    interpreterLine: "Intérprete (si se usó) — Interpreté por completo.",
  },
  ht: {
    serviceArea:
      "Sèvis nan tout 67 konte Florid yo ak nan tout peyi a — Fort Pierce / Treasure Coast ak Sid Florid epi nan tout peyi a, an pèsòn ak sou entènèt.",
    intro:
      "Tanpri li akò sa a ak anpil atansyon anvan ou siyen. Siyen vèsyon ki nan lang ou konprann pi byen an. Kenbe yon kopi ki siyen pou dosye ou. Pa siyen si ou gen kesyon yo poko reponn.",
    nonAttorneyTitle: "ENPÒTAN — NOU PA AVOKA.",
    nonAttorneyBody:
      "Biwo sa a bay sèlman sèvis administratif preparasyon dokiman imigrasyon ak tradiksyon sètifye. Nou pa avoka, nou pa yon kabinè avoka, epi nou pa reprezantan akredite okenn òganizasyon Depatman Jistis Etazini rekonèt. Nou pa bay konsèy legal, opinyon legal, ni estrateji legal, epi nou pa ka di ou si ou kalifye pou yon avantaj imigrasyon, ki fòm oswa avantaj ou dwe chwazi, ni kijan yon ofisye USCIS ap deside dosye ou. Pou konsèy legal, konsilte yon avoka imigrasyon ki gen lisans oswa yon reprezantan DOJ akredite.",
    floridaTitle: "Avi Florid:",
    floridaBody:
      "Dapre lwa Florid, ki gen ladan Seksyon 117.05 Lwa Florid yo, yon moun ki pa avoka pa gen dwa itilize tit notario publico, notario, oswa okenn tit ki fè kwè li se avoka, epi li pa gen dwa bay konsèy legal sou kesyon imigrasyon. Mo espanyòl notario publico a pa vle di avoka Ozetazini.",
    s1Title: "1. Enfòmasyon kliyan",
    privacyNote:
      "Konfidansyalite: Pa ekri nimewo Sekirite Sosyal konplè ou, nimewo A konplè ou, oswa nimewo paspò ou sou fòm sa a. Pèsonèl la ap di ou kijan pou bay dokiman sansib yo an sekirite.",
    s2Title: "2. Sèvis w ap mande nou prepare",
    s2Intro:
      "Koche chak sèvis ki aplikab. Sèlman sèvis ki koche yo ki nan akò sa a.",
    services: {
      "I-130": "Fòm I-130 — Petisyon pou fanmi",
      "I-485": "Fòm I-485 — Ajisteman estati",
      "I-864/I-864A": "Fòm I-864 / I-864A — Afidavit sipò",
      "N-400": "Fòm N-400 — Natiralizasyon",
      "I-90": "Fòm I-90 — Renouvle / ranplase Green Card",
      "I-765": "Fòm I-765 — Pèmi travay",
      "I-131": "Fòm I-131 — Dokiman vwayaj",
      "I-912": "Fòm I-912 — Demann egzansyon frè",
      translation: "Tradiksyon anglè sètifye",
      foia: "Preparasyon demann FOIA",
      notary: "Sèvis notè Florid (yon zak separe)",
      other: "Lòt",
    },
    s3Title: "3. Sa nou pral fè — ak sa nou pap fè",
    s3Will:
      "Nou pral: tape epi òganize fòm ki koche yo sèlman ak enfòmasyon ak dokiman ou ban nou yo; rasanble pake ou a nan lòd; tradui dokiman jan ou mande epi bay yon Sètifika Presizyon Tradiksyon ki siyen pou tradiksyon nou fini yo; verifye edisyon fòm ou siyen an se edisyon ki an sèvis nan dat ou siyen an; epi ba ou yon kopi sa ki prepare a pou ou revize.",
    s3WillNot:
      "Nou pap: bay konsèy legal; chwazi yon avantaj oswa estrateji pou ou; predi oswa garanti okenn apwobasyon, rezilta entèvyou, oswa delè tretman; reprezante ou devan USCIS, tribinal imigrasyon, oswa okenn ajans; siyen Fòm G-28 kòm reprezantan ou; oswa depoze anyen nan non ou sof si ou revize li, ou siyen li, epi ou di nou alekri pou nou ede ou voye pake ou siyen an.",
    s4Title: "4. Frè — li ak atansyon",
    feePrep: "Frè preparasyon biwo a pou sèvis ki koche yo",
    feeTranslation: "Frè tradiksyon sètifye (si li koche)",
    feeDeposit: "Depo ou peye jodi a",
    feeBalance: "Balans ki rete anvan yo remèt / voye pake a",
    feeNotes: [
      "Frè gouvènman yo separe. Frè USCIS ak lòt frè gouvènman yo pa enkli nan frè biwo a. Ou peye yo jan USCIS di a, nan montan ki an sèvis nan dat depo a.",
      "Pa gen frè pou fòm nan li menm. Fòm USCIS yo gratis nan USCIS. W ap peye sèlman pou preparasyon, tapaj, òganizasyon, ak travay tradiksyon.",
      "Travay la kòmanse apre depo a. Si ou pa bay dokiman oswa enfòmasyon, travay la kanpe epi nenpòt dat limit USCIS rete responsablite ou.",
      "Chanjman pri: Yo pap ajoute ni chaje okenn travay anplis san akò alekri ou anvan.",
    ],
    s5Title: "5. Responsablite ou",
    s5Items: [
      "Bay enfòmasyon ki vre, konplè, epi egzat. Pa kache okenn fè, menm si ou panse li ka nui dosye ou; konsilte yon avoka si ou pa si.",
      "Bay kopi klè tout dokiman nou mande yo, ak tradiksyon anglè sètifye pou dokiman ki pa an anglè.",
      "Revize chak paj anvan ou siyen. Siyati ou vle di enfòmasyon an se pa ou epi, dapre sa ou konnen, li korèk.",
      "Di nou touswit si adrès, telefòn, estati marital, travay, oswa okenn repons ou chanje.",
      "Kenbe resi, avi, ak lèt randevou USCIS ou yo, epi ale nan chak randevou USCIS.",
    ],
    s6Title: "6. Pa gen garanti — epi depoze se desizyon ou",
    s6Body:
      "USCIS ak lòt ajans yo sèlman ki deside dosye yo. Nou pa ka epi nou pa garanti apwobasyon, egzansyon, rezilta entèvyou, oswa okenn dat. Dat limit, edisyon fòm, adrès depo, frè, ak règ kalifikasyon yo ka chanje. Desizyon pou depoze, ki lè pou depoze, ak ki avantaj pou mande se pa ou, ak konsèy legal si ou chwazi jwenn li.",
    s7Title: "7. Konfidansyalite ak kominikasyon",
    s7Body:
      "Nou pral itilize enfòmasyon ou sèlman pou prepare sèvis ki koche yo epi pou kontakte ou sou dosye ou. Nou pa vann enfòmasyon ou. Lè ou siyen, ou dakò nou ka kontakte ou pa telefòn, tèks, WhatsApp, ak imèl nan nimewo a ak nan imèl prensipal ak altènatif ou te ekri nan Seksyon 1 an, sou dosye ou, dokiman ou, randevou ou, ak balans ou. Pa voye nimewo Sekirite Sosyal, foto paspò, oswa nimewo A konplè pa tèks òdinè. Mande pèsonèl la metòd telechajman an sekirite a.",
    s8Title: "8. Anilasyon",
    s8Body:
      "Ou menm oswa biwo sa a ka anile alekri (tèks oswa imèl konte si nou konfime nou resevwa li). Si ou anile, ou dwe frè biwo a pou travay ki deja fini jiska dat anilasyon an, epi nou pral remèt dokiman orijinal ou yo epi ba ou kopi travay ki fini an. Frè gouvènman ki deja peye bay yon ajans se ajans sa a ki kontwole yo, pa biwo sa a.",
    s9Title: "9. Rekonesans — mete yon tik sou chak liy",
    ackLines: [
      "Yo di mwen, nan yon lang mwen konprann, biwo sa a pa yon kabinè avoka epi li pa bay konsèy legal.",
      "Mwen konprann mwen ka konsilte yon avoka imigrasyon nenpòt lè, anvan oswa apre mwen siyen.",
      "Mwen konprann pa gen okenn rezilta ki garanti epi desizyon ak dat limit depo yo se responsablite mwen.",
      "Yo te montre mwen frè ki ekri nan Seksyon 4 la anvan mwen siyen, epi mwen resevwa yon kopi akò sa a.",
    ],
    signaturesTitle: "Siyati",
    interpreterLine: "Entèprèt (si yo te itilize youn) — Mwen te entèprete konplètman.",
  },
};

export const OFFICE_HEADER: Record<AgreementLanguage, string> = {
  en: "Immigration Document Preparation & Certified Translation Service — Fort Pierce / Treasure Coast & South Florida — Text or Call (772) 971-6129",
  es: "Servicio de Preparación de Documentos de Inmigración y Traducción Certificada — Fort Pierce / Treasure Coast y Sur de la Florida — Texto o llamada (772) 971-6129",
  ht: "Sèvis Preparasyon Dokiman Imigrasyon ak Tradiksyon Sètifye — Fort Pierce / Treasure Coast ak Sid Florid — Tèks oswa Apèl (772) 971-6129",
};

export const AGREEMENT_TITLE: Record<AgreementLanguage, string> = {
  en: "Service Agreement & Non-Attorney Disclosure",
  es: "Acuerdo de Servicio y Divulgación de No Abogado",
  ht: "Akò Sèvis ak Deklarasyon Ki Pa Avoka",
};

/** Office-contract banner from the PDF source (EN p.1 / ES p.3 / HT p.5). */
export const CONTRACT_BANNER: Record<AgreementLanguage, string> = {
  en: "SERVICE AGREEMENT — OFFICE CONTRACT",
  es: "ACUERDO DE SERVICIO — CONTRATO DE LA OFICINA",
  ht: "AKÒ SÈVIS — KONTRA BIWO A",
};

// ---------------------------------------------------------------------------
// Fee mechanism — the agreed / locked price.
// ---------------------------------------------------------------------------
// The office sets the agreed fee by issuing an invoice on the case
// (invoices table, migration 0001). An invoice counts as AGREED only
// when its status is open / pending / paid / past_due — a "draft"
// invoice is not agreed yet, and void / refunded invoices never
// count. The client NEVER types a fee: the server re-derives every
// amount from the invoices rows and ignores any fee the client
// sends. When no agreed invoice exists, every amount is null,
// agreed=false, and submit is BLOCKED (fail closed) with an honest
// message telling the client the office must set the agreed fee
// first. Locked Stripe prices are unchanged (see stripePrices.ts —
// still 132); the agreement fee is the office's per-case invoice,
// never a Stripe price the client picks.
export const AGREED_INVOICE_STATUSES = ["open", "pending", "paid", "past_due"] as const;

export interface InvoiceFeeRow {
  description: string;
  service_fee_cents: number;
  status: string;
  paid_at: string | null;
}

export interface ResolvedAgreementFee {
  agreed: boolean;
  agreedInvoiceCount: number;
  preparationFeeCents: number | null;
  translationFeeCents: number | null;
  depositPaidCents: number | null;
  depositDate: string | null;
  balanceDueCents: number | null;
}

export function resolveAgreementFee(rows: InvoiceFeeRow[]): ResolvedAgreementFee {
  const agreedRows = rows.filter((r) =>
    (AGREED_INVOICE_STATUSES as readonly string[]).includes(r.status)
  );
  if (agreedRows.length === 0) {
    return {
      agreed: false,
      agreedInvoiceCount: 0,
      preparationFeeCents: null,
      translationFeeCents: null,
      depositPaidCents: null,
      depositDate: null,
      balanceDueCents: null,
    };
  }
  let prep = 0;
  let translation = 0;
  let deposit = 0;
  let depositDate: string | null = null;
  for (const r of agreedRows) {
    const cents = Math.max(0, Math.floor(Number(r.service_fee_cents) || 0));
    if (r.description.toLowerCase().includes("translation")) translation += cents;
    else prep += cents;
    if (r.status === "paid" || r.paid_at) {
      deposit += cents;
      if (r.paid_at && (!depositDate || r.paid_at > depositDate)) depositDate = r.paid_at;
    }
  }
  return {
    agreed: true,
    agreedInvoiceCount: agreedRows.length,
    preparationFeeCents: prep,
    translationFeeCents: translation,
    depositPaidCents: deposit,
    depositDate: depositDate ? depositDate.slice(0, 10) : null,
    balanceDueCents: Math.max(0, prep + translation - deposit),
  };
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------------------------------------------------------------------------
// Submission shape + validation. DOB is accepted (MM/DD/YYYY, masked on
// the page) ONLY to print on the signed document; it is never logged,
// never emailed, and never stored in any column. Any SSN / A-Number /
// passport-shaped value anywhere is rejected outright.
// ---------------------------------------------------------------------------
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/;
const A_NUMBER_RE = /\bA-?\d{8,9}\b/i;
const PASSPORT_RE = /\bpassport\b\s*(number|no\.?|#)?\s*:?\s*[A-Z0-9]{6,}/i;
const FORBIDDEN_BODY_KEYS = ["ssn", "socialSecurityNumber", "aNumber", "a_number", "alienRegistrationNumber", "passportNumber", "passport_number"];

export function containsSensitiveIdentifier(text: string): boolean {
  return SSN_RE.test(text) || A_NUMBER_RE.test(text);
}

export function isValidDob(value: string): boolean {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!m) return false;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = Number(m[3]);
  if (year < 1900 || year > new Date().getFullYear()) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export interface AgreementSubmission {
  caseId: string;
  language: AgreementLanguage;
  fullLegalName: string;
  dob: string;
  phone: string;
  preferredLanguage: AgreementLanguage;
  clientEmail: string;
  altEmail: string | null;
  mailingAddress: string;
  beneficiaryName: string | null;
  beneficiaryRelationship: string | null;
  altContactName: string | null;
  altContactRelationship: string | null;
  altContactPhoneEmail: string | null;
  contactMethods: string[];
  copyBothEmails: boolean;
  shareStatusWithAlt: boolean;
  services: AgreementServiceKey[];
  otherService: string | null;
  ack: [boolean, boolean, boolean, boolean];
  typedName: string;
  intentConfirmed: boolean;
  reviewConfirmed: boolean;
  secondSignerName: string | null;
  interpreterName: string | null;
  interpreterLanguage: string | null;
}

function str(body: Record<string, unknown>, key: string): string {
  return typeof body[key] === "string" ? (body[key] as string).trim() : "";
}
function optStr(body: Record<string, unknown>, key: string): string | null {
  const v = str(body, key);
  return v === "" ? null : v;
}

export function validateAgreementSubmission(
  body: unknown
): { ok: true; value: AgreementSubmission } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }
  const b = body as Record<string, unknown>;
  for (const k of FORBIDDEN_BODY_KEYS) {
    if (b[k] !== undefined) {
      return {
        ok: false,
        error: `Field "${k}" must never be sent. SSN, A-Number and passport numbers are never put on this form, in logs, or in email.`,
      };
    }
  }
  const langRaw = str(b, "language") || str(b, "preferredLanguage");
  const language: AgreementLanguage =
    langRaw === "es" ? "es" : langRaw === "ht" ? "ht" : "en";
  const caseId = str(b, "caseId");
  if (!caseId) return { ok: false, error: "caseId is required." };
  const fullLegalName = str(b, "fullLegalName");
  if (fullLegalName.length < 2) return { ok: false, error: "Full legal name is required." };
  const dob = str(b, "dob");
  if (!isValidDob(dob)) {
    return { ok: false, error: "Date of birth must be a valid date in MM/DD/YYYY format." };
  }
  const phone = str(b, "phone");
  if (phone.length < 7) return { ok: false, error: "Phone / WhatsApp number is required." };
  const clientEmail = str(b, "clientEmail");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    return { ok: false, error: "A valid client email address (primary) is required." };
  }
  const altEmail = optStr(b, "altEmail");
  if (altEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(altEmail)) {
    return { ok: false, error: "Alternative email address is not a valid email." };
  }
  const mailingAddress = str(b, "mailingAddress");
  if (mailingAddress.length < 5) return { ok: false, error: "Mailing address is required." };
  const contactMethods = Array.isArray(b.contactMethods)
    ? (b.contactMethods as unknown[]).filter((m): m is string => typeof m === "string")
    : [];
  const allowedMethods = ["Text", "WhatsApp", "Call", "Email"];
  const methods = Array.from(new Set(contactMethods.filter((m) => allowedMethods.includes(m))));
  if (methods.length === 0) {
    return { ok: false, error: "Choose at least one best way to reach you (Text, WhatsApp, Call or Email)." };
  }
  const servicesRaw = Array.isArray(b.services) ? b.services : [];
  const services = Array.from(new Set(
    (servicesRaw as unknown[]).filter((s): s is AgreementServiceKey =>
      typeof s === "string" && (AGREEMENT_SERVICE_KEYS as readonly string[]).includes(s)
    )
  )) as AgreementServiceKey[];
  if (services.length === 0) {
    return { ok: false, error: "Check at least one service in Section 2." };
  }
  const otherService = optStr(b, "otherService");
  if (services.includes("other") && !otherService) {
    return { ok: false, error: "You checked Other — write in the other service." };
  }
  const ackRaw = Array.isArray(b.ack) ? b.ack : [];
  const ack: [boolean, boolean, boolean, boolean] = [
    ackRaw[0] === true,
    ackRaw[1] === true,
    ackRaw[2] === true,
    ackRaw[3] === true,
  ];
  if (!ack.every(Boolean)) {
    return { ok: false, error: "Section 9: tick all four acknowledgment lines before signing." };
  }
  const typedName = str(b, "typedName");
  if (typedName.length < 2) return { ok: false, error: "Type your full name to sign." };
  if (!b.intentConfirmed) {
    return { ok: false, error: "Tick the intent checkbox — “I intend to sign this document electronically.”" };
  }
  if (!b.reviewConfirmed) {
    return { ok: false, error: "Confirm you reviewed the agreement before signing." };
  }
  // Sensitive-pattern scan over every free-text value (never logged).
  const freeText = [
    fullLegalName, phone, clientEmail, mailingAddress,
    optStr(b, "beneficiaryName") ?? "", optStr(b, "beneficiaryRelationship") ?? "",
    optStr(b, "altContactName") ?? "", optStr(b, "altContactRelationship") ?? "",
    optStr(b, "altContactPhoneEmail") ?? "", otherService ?? "",
    optStr(b, "secondSignerName") ?? "", optStr(b, "interpreterName") ?? "",
    optStr(b, "interpreterLanguage") ?? "", typedName,
  ].join("\n");
  if (containsSensitiveIdentifier(freeText) || PASSPORT_RE.test(freeText)) {
    return {
      ok: false,
      error: "The form contains a Social Security number, A-Number, or passport number. Remove it — those are never written on this form.",
    };
  }
  return {
    ok: true,
    value: {
      caseId,
      language,
      fullLegalName,
      dob,
      phone,
      preferredLanguage: language,
      clientEmail,
      altEmail,
      mailingAddress,
      beneficiaryName: optStr(b, "beneficiaryName"),
      beneficiaryRelationship: optStr(b, "beneficiaryRelationship"),
      altContactName: optStr(b, "altContactName"),
      altContactRelationship: optStr(b, "altContactRelationship"),
      altContactPhoneEmail: optStr(b, "altContactPhoneEmail"),
      contactMethods: methods,
      copyBothEmails: b.copyBothEmails === true,
      shareStatusWithAlt: b.shareStatusWithAlt === true,
      services,
      otherService,
      ack,
      typedName,
      intentConfirmed: true,
      reviewConfirmed: true,
      secondSignerName: optStr(b, "secondSignerName"),
      interpreterName: optStr(b, "interpreterName"),
      interpreterLanguage: optStr(b, "interpreterLanguage"),
    },
  };
}

// ---------------------------------------------------------------------------
// Canonical text (what was signed) + content hash. The hash pins the
// exact agreement text + field values + fee + signatures; it is the
// packetVersion passed to completeSignature().
// ---------------------------------------------------------------------------
export function buildAgreementText(
  v: AgreementSubmission,
  fee: ResolvedAgreementFee,
  signedAtIso: string
): string {
  const t = SERVICE_AGREEMENT_TEXT[v.language];
  const L: string[] = [];
  L.push(OFFICE_HEADER[v.language]);
  L.push(CONTRACT_BANNER[v.language]);
  L.push(t.serviceArea);
  L.push("");
  L.push(AGREEMENT_TITLE[v.language]);
  L.push(`Version ${SERVICE_AGREEMENT_VERSION}`);
  L.push("");
  L.push(t.intro);
  L.push("");
  L.push(`${t.nonAttorneyTitle} ${t.nonAttorneyBody}`);
  L.push("");
  L.push(`${t.floridaTitle} ${t.floridaBody}`);
  L.push("");
  L.push(t.s1Title);
  L.push(`Client full legal name: ${v.fullLegalName}`);
  L.push(`Date of birth (MM/DD/YYYY): ${v.dob}`);
  L.push(`Phone / WhatsApp: ${v.phone}`);
  L.push(`Preferred language: ${v.preferredLanguage === "en" ? "English" : v.preferredLanguage === "es" ? "Español" : "Kreyòl Ayisyen"}`);
  L.push(`Client email address (primary): ${v.clientEmail}`);
  L.push(`Alternative email address: ${v.altEmail ?? "—"}`);
  L.push(`Mailing address: ${v.mailingAddress}`);
  L.push(`Beneficiary / family member name (if different): ${v.beneficiaryName ?? "—"}`);
  L.push(`Relationship to client: ${v.beneficiaryRelationship ?? "—"}`);
  L.push(`Alternate contact person (name & relationship): ${v.altContactName ?? "—"}${v.altContactRelationship ? ` (${v.altContactRelationship})` : ""}`);
  L.push(`Alternate contact — phone / email: ${v.altContactPhoneEmail ?? "—"}`);
  L.push(`Best way to reach you: ${v.contactMethods.join(", ")}`);
  L.push(`Send copies of receipts, notices and drafts to BOTH emails: ${v.copyBothEmails ? "Yes" : "No"}`);
  L.push(`You may share my case status with my alternate contact person: ${v.shareStatusWithAlt ? "Yes" : "No"}`);
  L.push(t.privacyNote);
  L.push("");
  L.push(t.s2Title);
  L.push(t.s2Intro);
  for (const key of AGREEMENT_SERVICE_KEYS) {
    const checked = v.services.includes(key);
    const label = key === "other" && v.otherService ? `${t.services.other}: ${v.otherService}` : t.services[key];
    L.push(`[${checked ? "X" : " "}] ${label}`);
  }
  L.push("");
  L.push(t.s3Title);
  L.push(t.s3Will);
  L.push(t.s3WillNot);
  L.push("");
  L.push(t.s4Title);
  const money = (n: number | null) => (n === null ? "—" : formatUsd(n));
  L.push(`${t.feePrep}: ${money(fee.preparationFeeCents)}`);
  L.push(`${t.feeTranslation}: ${money(fee.translationFeeCents)}`);
  L.push(`${t.feeDeposit}: ${money(fee.depositPaidCents)}${fee.depositDate ? `  Date: ${fee.depositDate}` : ""}`);
  L.push(`${t.feeBalance}: ${money(fee.balanceDueCents)}`);
  for (const n of t.feeNotes) L.push(`- ${n}`);
  L.push("");
  L.push(t.s5Title);
  for (const item of t.s5Items) L.push(`- ${item}`);
  L.push("");
  L.push(t.s6Title);
  L.push(t.s6Body);
  L.push("");
  L.push(t.s7Title);
  L.push(t.s7Body);
  L.push("");
  L.push(t.s8Title);
  L.push(t.s8Body);
  L.push("");
  L.push(t.s9Title);
  v.ack.forEach((checked, i) => L.push(`[${checked ? "X" : " "}] ${t.ackLines[i]}`));
  L.push("");
  L.push(t.signaturesTitle);
  L.push(`Client signature (typed): ${v.typedName}`);
  L.push(`Client printed name: ${v.fullLegalName}`);
  L.push(`Signed at: ${signedAtIso}`);
  L.push(`Second client / spouse signature (if applicable): ${v.secondSignerName ?? "—"}`);
  L.push(`Office representative signature: PENDING — the preparer countersigns later in their dashboard; this copy is not auto-signed by the office.`);
  if (v.interpreterName) {
    L.push(`${t.interpreterLine} Name: ${v.interpreterName} Language: ${v.interpreterLanguage ?? "—"}`);
  }
  return L.join("\n");
}

export function agreementContentHash(canonicalText: string): string {
  return createHash("sha256").update(canonicalText, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// Office email (SES sendEmail — NO attachment support, so this is a
// SUMMARY only: client name, case id, services checked, signed
// timestamp, link to the vault copy. No DOB, no money amounts, and
// no PII in the subject.)
// ---------------------------------------------------------------------------
export function buildOfficeEmail(args: {
  clientName: string;
  caseId: string;
  services: AgreementServiceKey[];
  language: AgreementLanguage;
  signedAtIso: string;
  storagePath: string;
  signedUrl: string | null;
}): { subject: string; text: string } {
  const t = SERVICE_AGREEMENT_TEXT[args.language];
  const serviceLines = args.services
    .map((k) => `  - ${t.services[k]}`)
    .join("\n");
  const subject = "Signed service agreement received";
  const text = [
    "A client signed the Service Agreement online.",
    "",
    `Client: ${args.clientName}`,
    `Case ID: ${args.caseId}`,
    `Language signed in: ${args.language === "en" ? "English" : args.language === "es" ? "Español" : "Kreyòl Ayisyen"}`,
    `Signed at: ${args.signedAtIso}`,
    "",
    "Services checked:",
    serviceLines,
    "",
    `Signed copy in the vault: vault/${args.storagePath}`,
    args.signedUrl ? `Download link (expires in 24 hours): ${args.signedUrl}` : "Download link: open the case vault in the portal — the signed copy is filed under Service Agreement.",
    "",
    "The office representative signature is still pending — countersign it in the preparer dashboard.",
    "This email carries a summary only, not the document itself, because the email sender does not support attachments.",
  ].join("\n");
  return { subject, text };
}
