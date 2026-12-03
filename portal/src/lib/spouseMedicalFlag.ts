// Spouse / beneficiary in medical care or living with a disability —
// intake flag + document request (founder, Dec 3, 2026 ~4:18 PM).
//
// The flag ONLY collects documents and tells the client, up front and
// in their language, what the doctor's letter must list. It never
// gives medical advice, never makes a diagnosis, and never decides
// whether anyone qualifies. If the flag relates to a hardship waiver
// (I-601 / I-601A), the waiver itself stays attorney / DOJ only —
// the preparer gathers the records, the attorney handles the waiver.
// If it relates to the citizenship exam, the doctor's letter is Form
// N-648 — see the N-648 Doctor Guide (src/lib/n648.ts): only a
// U.S.-licensed M.D., D.O. or clinical psychologist may sign, and the
// doctor must sign no more than 180 days before the N-400 is filed.
//
// TRANSLATIONS: the EN copy is the source. The ES / HT copy below is
// agent-drafted and UNREVIEWED — pending a native-speaker review,
// same as the sponsor qualifier pages. Do not present it as reviewed.
import type {
  InboxItemDraft,
  PacketAuditItemDraft,
} from "./formChecklists";

export const SPOUSE_MEDICAL_FLAG_STORAGE_KEY =
  "niptei-intake-spouse-medical-flag";

export const SPOUSE_MEDICAL_FLAG_QUESTION_EN =
  "Is your spouse — or the person you are filing for — in medical care or living with a disability?";

export const SPOUSE_MEDICAL_FLAG_QUESTION_ES =
  "¿Su cónyuge — o la persona para quien está presentando la solicitud — está recibiendo atención médica o vive con una discapacidad?";

export const SPOUSE_MEDICAL_FLAG_QUESTION_HT =
  "Èske mari/madanm ou — oswa moun w ap fè demann lan pou li — nan swen medikal oswa l ap viv ak yon andikap?";

/** What the client is told UP FRONT when the answer is YES. */
export const SPOUSE_MEDICAL_FLAG_YES_COPY: Record<
  "en" | "es" | "ht",
  { upFront: string; n648: string; waiver: string; noAdvice: string }
> = {
  en: {
    upFront:
      "Thank you for telling us. For this case we will need two more things, and they are now on your document checklist: (1) ALL medical records for the condition. (2) A letter from the doctor listing the condition, the diagnosis, the treatment, and how it affects daily life. Bring the records and ask the doctor for the letter — the letter must list all four things: condition, diagnosis, treatment, and how it affects daily life.",
    n648: "If this is about the citizenship (English / civics) test, the doctor's letter is Form N-648 — see the N-648 Doctor Guide. The doctor must sign it no more than 180 days before the Form N-400 is filed.",
    waiver:
      "If this is about a hardship waiver (Form I-601 / I-601A), the waiver itself is handled by a licensed attorney / DOJ-accredited representative — the preparer gathers the medical records; the attorney handles the waiver.",
    noAdvice:
      "We do not give medical advice, we do not make a diagnosis, and we do not decide whether anyone qualifies. This question only collects documents.",
  },
  es: {
    upFront:
      "Gracias por decirnos. Para este caso necesitaremos dos cosas más, y ya están en su lista de documentos: (1) TODOS los registros médicos de la condición. (2) Una carta del médico que indique la condición, el diagnóstico, el tratamiento y cómo afecta la vida diaria. Traiga los registros y pídale la carta al médico — la carta debe incluir las cuatro cosas: condición, diagnóstico, tratamiento y cómo afecta la vida diaria.",
    n648: "Si esto es sobre el examen de ciudadanía (inglés / civismo), la carta del médico es el Formulario N-648 — vea la Guía del Médico N-648. El médico debe firmarla no más de 180 días antes de presentar el Formulario N-400.",
    waiver:
      "Si esto es sobre una exención por dificultad (Formulario I-601 / I-601A), la exención la maneja un abogado con licencia o un representante acreditado por el DOJ — el preparador reúne los registros médicos; el abogado maneja la exención.",
    noAdvice:
      "No damos consejos médicos, no hacemos diagnósticos y no decidimos si alguien califica. Esta pregunta solo reúne documentos.",
  },
  ht: {
    upFront:
      "Mèsi paske ou di nou sa. Pou ka sa a, n ap bezwen de lòt bagay, epi yo deja nan lis dokiman ou an: (1) TOUT dosye medikal pou kondisyon an. (2) Yon lèt doktè a ki bay kondisyon an, dyagnostik la, tretman an, ak fason li afekte lavi chak jou. Pote dosye yo epi mande doktè a lèt la — lèt la dwe bay kat bagay yo: kondisyon, dyagnostik, tretman, ak fason li afekte lavi chak jou.",
    n648: "Si sa a konsène egzamen sitwayènte a (Anglè / sivik), lèt doktè a se Fòm N-648 — gade Gid Doktè N-648 la. Doktè a dwe siyen li pa plis pase 180 jou anvan ou depoze Fòm N-400 lan.",
    waiver:
      "Si sa a konsène yon egzanpsyon pou difikilte (Fòm I-601 / I-601A), se yon avoka ki gen lisans oswa yon reprezantan DOJ akredite ki okipe egzanpsyon an — preparatè a rasanble dosye medikal yo; avoka a okipe egzanpsyon an.",
    noAdvice:
      "Nou pa bay konsèy medikal, nou pa fè dyagnostik, epi nou pa deside si yon moun kalifye. Kesyon sa a sèlman rasanble dokiman.",
  },
};

/** The two items added to the case's document checklist automatically
 *  when the flag is YES. Case-level documents (formCode "CASE") — they
 *  are not tied to one form. */
export function spouseMedicalExtraItems(): {
  inbox: InboxItemDraft[];
  audit: PacketAuditItemDraft[];
} {
  const inbox: InboxItemDraft[] = [
    {
      type: "missing_document",
      status: "missing",
      title: "ALL medical records for the condition (spouse / person being filed for)",
      instructions:
        "Assigned to: Primary Client. Bring ALL medical records for the condition. Case-level document — added because the intake flag says the spouse / person being filed for is in medical care or living with a disability.",
      vaultCategory: "Medical/Police",
      formCode: "CASE",
    },
    {
      type: "missing_document",
      status: "missing",
      title: "Doctor's letter — condition, diagnosis, treatment, and how it affects daily life",
      instructions:
        "Assigned to: Primary Client. Ask the doctor for a letter listing all four things: the condition, the diagnosis, the treatment, and how it affects daily life. If this is about the citizenship (English / civics) test, the letter is Form N-648 — see the N-648 Doctor Guide; the doctor must sign it no more than 180 days before the Form N-400 is filed. If it is about a hardship waiver (I-601 / I-601A), the waiver itself is handled by a licensed attorney / DOJ-accredited representative.",
      vaultCategory: "Medical/Police",
      formCode: "CASE",
    },
  ];
  const audit: PacketAuditItemDraft[] = inbox.map((item) => ({
    rule: "missing_document",
    label: item.title,
    weight: 10,
    status: "fail",
    blocking: false,
    detail: item.instructions,
  }));
  return { inbox, audit };
}
